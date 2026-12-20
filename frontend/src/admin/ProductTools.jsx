import React, { useState } from "react";
import Papa from "papaparse";
import { api, imageUrl, message, money } from "../store";
import { Field, download, params, Pager } from "./shared";

export function combinations(text) {
  let rows = [""];
  const seen = new Set();
  for (const line of text.trim().split("\n")) {
    const [key, values, ...extra] = line.split(":").map((s) => s.trim());
    const list = values?.split(",").map((x) => x.trim());
    if (
      !key ||
      !values ||
      extra.length ||
      seen.has(key.toLowerCase()) ||
      list.some((x) => !x || x.includes(" / ")) ||
      new Set(list.map((x) => x.toLowerCase())).size !== list.length
    )
      throw new Error("Use one distinct option per line, like Size: S, M");
    seen.add(key.toLowerCase());
    if (rows.length * list.length > 100)
      throw new Error("Maximum 100 combinations");
    rows = rows.flatMap((prefix) =>
      list.map((value) => prefix + (prefix ? " / " : "") + key + ": " + value),
    );
  }
  return rows;
}
export function parseCSV(text) {
  const parsed = Papa.parse(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (x) => x.trim(),
  });
  if (parsed.errors.length || !parsed.data.length || parsed.data.length > 200)
    throw new Error("Upload 1–200 well-formed CSV rows with a header.");
  return parsed.data;
}
export function Transfers({ filters, load, run }) {
  const [results, report] = useState("");
  async function upload(file) {
    if (!file) return;
    if (file.size > 1000000) {
      report("Maximum CSV size is 1 MB.");
      return;
    }
    let rows;
    try {
      rows = parseCSV(await file.text());
    } catch (e) {
      report(e.message);
      return;
    }
    if (
      !confirm(
        "Import " +
          rows.length +
          " rows as separate drafts? Valid rows will be kept.",
      )
    )
      return;
    run(async () => {
      const errors = [];
      for (const [i, x] of rows.entries()) {
        try {
          if (
            !x.sku ||
            !x.name ||
            !x.description ||
            !x.imageKey ||
            !Number.isInteger(+x.categoryId) ||
            !(+x.price > 0) ||
            !/^\d+$/.test(x.stock)
          )
            throw new Error("Missing or invalid required column");
          const specs = JSON.parse(x.specs || "{}");
          await api.post("/admin/products", {
            name: x.name,
            sku: x.sku,
            description: x.description,
            price: x.price,
            stock: x.stock,
            categoryId: x.categoryId,
            brandId: x.brandId || null,
            imageKey: x.imageKey,
            gallery: [x.imageKey],
            specs,
            publication: "DRAFT",
          });
        } catch (e) {
          errors.push(
            "Row " + (i + 2) + " · " + (e.response ? message(e) : e.message),
          );
        }
      }
      report(rows.length - errors.length + " imported. " + errors.join(" | "));
      await load();
    });
  }
  async function exportAll() {
    let page = 0,
      rows = [],
      total;
    do {
      const { data } = await api.get(
        "/admin/catalog?" + params({ ...filters, page: page++, size: 100 }),
      );
      total = data.total;
      rows.push(
        ...data.items.map((x) => ({
          name: x.name,
          sku: x.sku,
          description: x.description,
          categoryId: x.categoryId,
          brandId: x.brandId,
          price: x.price,
          stock: x.stock,
          imageKey: x.imageKey,
          specs: JSON.stringify(x.specs || {}),
          publication: x.publication,
        })),
      );
      if (!data.items.length) break;
    } while (rows.length < total);
    if (rows.length) download("products", rows);
    else report("No products to export.");
  }
  return (
    <details>
      <summary>Import or export CSV</summary>
      <p>
        Export filtered products for column names. Import creates single-SKU
        drafts with an existing primary image and unique SKU. Use JSON for
        specs.
      </p>
      <div className="bar">
        <button onClick={() => run(exportAll)}>Export products</button>
        <label>
          Import CSV
          <input
            type="file"
            accept=".csv"
            onChange={(e) => {
              upload(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <p role="status">{results}</p>
    </details>
  );
}
export function Filters({
  filters,
  set,
  categories,
  brands,
  page,
  turn,
  total,
}) {
  const model = { model: filters, change: (v) => set({ ...filters, ...v }) };
  return (
    <>
      <details>
        <summary>Filters and sorting</summary>
        <div className="pairs">
          {[
            ["Category", "category", categories],
            ["Brand", "brand", brands],
            ["Publication", "state", ["DRAFT", "PUBLISHED", "ARCHIVED"]],
            ["Sort by", "sort", ["id", "sku", "name", "price", "stock"]],
          ].map(([label, k, list]) => (
            <label key={k}>
              {label}
              <select
                value={filters[k] || ""}
                onChange={(e) => model.change({ [k]: e.target.value })}
              >
                <option value="">{k === "sort" ? "Default" : "All"}</option>
                {list.map((x) => (
                  <option key={x.id || x} value={x.id || x}>
                    {x.name || x}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {["minPrice", "maxPrice", "minStock", "maxStock"].map((k) => (
            <Field
              key={k}
              k={k}
              title={k.replace(/([A-Z])/, " $1")}
              type="number"
              min="0"
              {...model}
            />
          ))}
          <Field title="Descending" k="desc" type="checkbox" {...model} />
        </div>
      </details>
      <Pager page={page} set={turn} total={total} />
    </>
  );
}
function Variants({ draft, patch }) {
  const [text, set] = useState(""),
    [error, fail] = useState("");
  const rows = draft.variants || [];
  function generate() {
    try {
      const combos = combinations(text);
      const added = combos.filter(
        (x) => !rows.some((r) => r.combination === x),
      );
      if (!added.length || rows.length + added.length > 100)
        throw new Error("Use new choices within the 100 variant limit.");
      if (!draft.sku || !draft.price || !draft.imageKey)
        throw new Error("Enter SKU, price and an image first.");
      if (
        +draft.stock &&
        !confirm(
          "Move to variant inventory? Parent stock will be set to zero. Enter quantities for each SKU.",
        )
      )
        return;
      patch({
        stock: 0,
        variants: [
          ...rows,
          ...added.map((combination, i) => ({
            combination,
            sku: draft.sku + "-" + (rows.length + i + 1),
            price: draft.price,
            stock: 0,
            imageKey: draft.imageKey,
            enabled: true,
          })),
        ],
      });
      fail("");
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <>
      <label>
        Options · one per line
        <textarea
          value={text}
          onChange={(e) => set(e.target.value)}
          placeholder={"Size: S, M\nColor: Navy, White"}
        />
      </label>
      <button type="button" onClick={generate}>
        Generate variants
      </button>
      {error && <p role="alert">{error}</p>}
      {rows.map((r, i) => {
        const change = (v) =>
          patch({
            variants: rows.map((a, n) => (n === i ? { ...a, ...v } : a)),
          });
        return (
          <div key={r.combination} className="variant">
            <strong>{r.combination}</strong>
            <div className="pairs">
              {["sku", "price", "stock", "threshold"].map((k) => (
                <Field
                  key={k}
                  model={r}
                  change={change}
                  title={"Variant " + k}
                  k={k}
                  type={k === "sku" ? "text" : "number"}
                  required={k !== "threshold"}
                  min={k === "price" ? 0.01 : 0}
                  step={k === "price" ? 0.01 : 1}
                />
              ))}
              <label>
                Variant image
                <select
                  required
                  value={r.imageKey}
                  onChange={(e) => change({ imageKey: e.target.value })}
                >
                  {draft.gallery.map((x, j) => (
                    <option key={x} value={x}>
                      Image {j + 1}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                title="Available"
                k="enabled"
                type="checkbox"
                change={change}
                model={r}
              />
            </div>
            {!r.id && (
              <button
                type="button"
                onClick={() => patch({ variants: rows.filter((x) => x !== r) })}
              >
                Remove variant
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
export function Details({
  draft,
  patch,
  brands,
  category,
  attributes,
  gallery,
  library,
  field,
}) {
  const [preview, show] = useState(false);
  const f = (title, k, type, props) => (
    <Field {...{ title, k, model: draft, change: patch, type, ...props }} />
  );
  return (
    <>
      <div className="pairs">
        {f("SKU", "sku", "text", {
          maxLength: 64,
          placeholder: "Auto-generated if blank",
        })}
        {f("Barcode", "barcode")}
      </div>
      <h3>Category & brand</h3>
      <div className="pairs">
        {category}
        <label>
          Brand
          <select
            value={draft.brandId || ""}
            onChange={(e) => patch({ brandId: e.target.value || null })}
          >
            <option value="">Unbranded</option>
            {brands
              .filter((b) => !b.archived || b.id === draft.brandId)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      <h3>Description</h3>
      <label>
        Description
        <textarea required maxLength={500} {...field("description")} />
      </label>
      <label>
        Full details
        <textarea
          maxLength={5000}
          value={draft.details || ""}
          onChange={(e) => patch({ details: e.target.value })}
        />
      </label>
      <h3>Images & media</h3>
      {gallery}
      <details>
        <summary>Choose from media library</summary>
        <div className="tools">
          {library.length
            ? library.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  disabled={
                    draft.gallery.includes(x.id) || draft.gallery.length >= 20
                  }
                  onClick={() =>
                    patch({
                      gallery: [...draft.gallery, x.id],
                      imageKey: draft.imageKey || x.id,
                    })
                  }
                >
                  <img
                    className="thumb"
                    src={imageUrl(x.id)}
                    alt={x.filename || x.id}
                  />
                </button>
              ))
            : "Upload images to reuse them here."}
        </div>
      </details>
      <h3>Pricing</h3>
      <div className="pairs">
        {f("Original price", "originalPrice", "number", {
          min: 0.01,
          step: 0.01,
        })}
        {f("Price (₹)", "price", "number", {
          min: 0.01,
          step: 0.01,
          required: true,
        })}
        {f("Internal cost", "cost", "number", { min: 0, step: 0.01 })}
        <small>
          {+draft.originalPrice
            ? Math.round(100 * (1 - draft.price / draft.originalPrice)) +
              "% discount"
            : "No discount"}
        </small>
      </div>
      <h3>Inventory</h3>
      <div className="pairs">
        {f("Stock", "stock", "number", {
          min: 0,
          required: true,
          disabled: !!draft.variants?.length,
        })}
        {f("Low-stock threshold", "threshold", "number", { min: 0 })}
        {f("Weight (g)", "weightGrams", "number", { min: 0, step: 0.01 })}
        {f("Dimensions", "dimensions")}
      </div>
      {draft.id &&
        f("Adjustment reason", "reason", "text", {
          placeholder: "Inventory recount",
        })}
      <h3>Variants</h3>
      <Variants key={draft.id || draft.gallery.length} {...{ draft, patch }} />
      <h3>Custom attributes</h3>
      {attributes}
      <h3>Visibility</h3>
      <div className="bar">
        <label>
          Publication
          <select
            value={draft.publication || "PUBLISHED"}
            onChange={(e) => patch({ publication: e.target.value })}
          >
            {["DRAFT", "PUBLISHED", "ARCHIVED"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {f("Visible", "visible", "checkbox")}
        {f("Featured", "featured", "checkbox")}
      </div>
      <button type="button" onClick={() => show(!preview)}>
        Preview product
      </button>
      {preview && (
        <section>
          {draft.imageKey && (
            <img className="thumb" alt="" src={imageUrl(draft.imageKey)} />
          )}
          <h2>{draft.name}</h2>
          {money(draft.price)}
          <p>{draft.description}</p>
          <p>{draft.details}</p>
          {draft.variants?.map((r) => (
            <p key={r.sku}>
              {r.combination} · {money(r.price)} ·{" "}
              {r.enabled ? r.stock : "Disabled"}
            </p>
          ))}
        </section>
      )}
    </>
  );
}
