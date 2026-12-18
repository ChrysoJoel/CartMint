import { reportUnexpected } from "./monitoring";
import React, { useState, useEffect, useCallback } from "react";
import { api, imageUrl, message } from "./store";
import { pathOf } from "./tree";

const product = {
  name: "",
  categoryId: "",
  description: "",
  price: "",
  stock: 0,
  gallery: [],
  imageKey: "",
  specs: {},
};
const category = {
  name: "",
  parentId: null,
  positionIndex: 0,
  enabled: true,
  archived: false,
  featured: false,
  definitions: [],
};
const attribute = {
  name: "",
  type: "text",
  unit: "",
  options: [],
  required: false,
  filterable: false,
};

export function Gallery({
  items,
  primary,
  onChange,
  run,
  label = "Product images",
  single = false,
}) {
  function change(list, key = primary) {
    onChange(list, list.includes(key) ? key : list[0] || null);
  }
  function upload(files, index) {
    const batch = Array.from(files);
    if (!batch.length) return;
    run(async () => {
      if (!single && index == null && items.length + batch.length > 20) {
        throw {
          response: { data: { detail: "Choose up to 20 images per product." } },
        };
      }
      const next = [...items];
      let key = primary;
      for (const file of batch) {
        const body = new FormData();
        body.append("file", file);
        const { data } = await api.post("/admin/media", body, {
          timeout: 60000,
        });
        if (single) next.splice(0, 1, data.id);
        else if (index != null) {
          if (key === next[index]) key = data.id;
          next[index] = data.id;
        } else next.push(data.id);
        change([...next], key);
      }
    });
  }
  function move(i, offset) {
    const list = [...items];
    list.splice(i + offset, 0, ...list.splice(i, 1));
    change(list);
  }
  const accept = "image/jpeg,image/png,image/webp";
  return (
    <div className="upload">
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          upload(
            single
              ? [...e.dataTransfer.files].slice(0, 1)
              : e.dataTransfer.files,
          );
        }}
      >
        <strong>{label}</strong>
        <small>
          Drop here or choose files · JPG, PNG, WebP · 8 MiB each
          {single ? "" : " · Up to 20"}
        </small>
        <input
          aria-label={label}
          type="file"
          accept={accept}
          multiple={!single}
          onChange={(e) => {
            upload(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {items.map((key, i) => (
        <div className="tools" key={key}>
          <img
            className="thumb"
            src={imageUrl(key)}
            alt={label + " " + (i + 1)}
          />
          {!single && (
            <>
              <button
                type="button"
                aria-pressed={key === primary}
                onClick={() => change(items, key)}
              >
                {key === primary ? "★ Primary" : "Set primary"}
              </button>
              <button
                type="button"
                aria-label="Move earlier"
                disabled={!i}
                onClick={() => move(i, -1)}
              >
                ←
              </button>
              <button
                type="button"
                aria-label="Move later"
                disabled={i === items.length - 1}
                onClick={() => move(i, 1)}
              >
                →
              </button>
              <label className="replace">
                Replace
                <input
                  className="visually-hidden"
                  type="file"
                  aria-label={"Replace image " + (i + 1)}
                  accept={accept}
                  onChange={(e) => upload(e.target.files, i)}
                />
              </label>
            </>
          )}
          <button
            type="button"
            onClick={() => change(items.filter((x) => x !== key))}
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}

function CategorySelect({ categories, value, onChange, root = false }) {
  return (
    <select
      aria-label={root ? "Parent category" : "Category"}
      required={!root}
      value={value ?? ""}
      onChange={(e) => onChange(Number(e.target.value) || null)}
    >
      <option value="">{root ? "Top level" : "Choose category"}</option>
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {pathOf(categories, c.id)
            .map((x) => x.name)
            .join(" / ")}
        </option>
      ))}
    </select>
  );
}

function Attributes({ fields, set }) {
  return (
    <div className="formgrid">
      <h3>Product attributes</h3>
      {fields.map((a, i) => {
        function update(data) {
          set(fields.map((x, j) => (i === j ? { ...x, ...data } : x)));
        }
        return (
          <div key={i} className="panel formgrid">
            <label>
              Attribute name
              <input
                required
                maxLength={48}
                value={a.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </label>
            <label>
              Type
              <select
                value={a.type}
                onChange={(e) => update({ type: e.target.value, options: [] })}
              >
                {["text", "number", "select", "boolean", "date"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Unit
              <input
                maxLength={16}
                value={a.unit || ""}
                onChange={(e) => update({ unit: e.target.value })}
              />
            </label>
            {a.type === "select" && (
              <label>
                Choices (comma separated)
                <input
                  required
                  value={a.options.join(",")}
                  onChange={(e) =>
                    update({ options: e.target.value.split(",") })
                  }
                />
              </label>
            )}
            <div className="tools">
              {["required", "filterable"].map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={a[k]}
                    onChange={() => update({ [k]: !a[k] })}
                  />
                  {k}
                </label>
              ))}
              <button
                type="button"
                onClick={() => set(fields.filter((_, j) => j !== i))}
              >
                Remove attribute
              </button>
            </div>
          </div>
        );
      })}
      <button
        className="secondary"
        type="button"
        onClick={() => set([...fields, attribute])}
      >
        Add attribute
      </button>
    </div>
  );
}

function SpecFields({ fields, values, set }) {
  return fields.map((a) => {
    const props = {
      required: a.required,
      value: values[a.name] || "",
      onChange: (e) => set({ ...values, [a.name]: e.target.value }),
    };
    return (
      <label key={a.name}>
        {a.name}
        {a.unit ? " (" + a.unit + ")" : ""}
        {["select", "boolean"].includes(a.type) ? (
          <select {...props}>
            <option value="">Choose</option>
            {(a.type === "boolean" ? ["Yes", "No"] : a.options).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ) : (
          <input {...props} maxLength={160} type={a.type} step="any" />
        )}
      </label>
    );
  });
}

export function Inventory({ user, refresh }) {
  if (user?.role !== "ADMIN")
    return <div className="panel">Administrator access required.</div>;
  return <Editor refresh={refresh} />;
}

function Editor({ refresh }) {
  const [categories, setCategories] = useState([]),
    [products, setProducts] = useState([]),
    [isCat, mode] = useState(false),
    [draft, setDraft] = useState(product),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [saved, report] = useState(""),
    [query, search] = useState(""),
    [status, filter] = useState(""),
    [selection, select] = useState({}),
    [target, aim] = useState(null);
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      api.get("/admin/categories"),
      api.get("/admin/products"),
    ]);
    setCategories(a.data);
    setProducts(b.data);
  }, []);
  useEffect(() => {
    load().catch((e) => fail(message(e)));
  }, [load]);
  async function run(fn) {
    setBusy(true);
    fail("");
    report("");
    try {
      await fn();
    } catch (e) {
      reportUnexpected(e);
      fail(message(e));
      await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  function edit(item) {
    setDraft(item);
    fail("");
    report("");
  }
  function tab(cat) {
    mode(cat);
    edit(cat ? category : product);
    search("");
    filter("");
    select({});
  }
  function patch(data) {
    setDraft((d) => ({ ...d, ...data }));
  }
  function field(key) {
    return {
      value: draft[key],
      onChange: (e) => patch({ [key]: e.target.value }),
    };
  }
  async function done(text) {
    await Promise.all([refresh(), load()]);
    edit(isCat ? category : product);
    select({});
    report(text);
  }
  function save(e) {
    e.preventDefault();
    run(async () => {
      if (isCat)
        await api.post("/admin/categories", {
          ...draft,
          definitions: (draft.definitions || []).map((a) => ({
            ...a,
            options: a.options.map((v) => v.trim()),
          })),
        });
      else {
        if (!draft.gallery.length) {
          fail("Add at least one product image.");
          return;
        }
        if (draft.id) await api.put("/admin/products/" + draft.id, draft);
        else await api.post("/admin/products", draft);
      }
      await done(isCat ? "Category saved." : "Inventory saved.");
    });
  }
  const state = (c) =>
    c.archived ? "Archived" : c.enabled ? "Enabled" : "Disabled";
  const current = categories.find((c) => c.id === draft.categoryId);
  return (
    <fieldset className="page manager" disabled={busy}>
      <h1>Inventory</h1>
      <div className="filters">
        {["Products", "Categories"].map((name, i) => (
          <button
            key={name}
            className={isCat === !!i ? "chosen" : ""}
            onClick={() => tab(!!i)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="adminGrid">
        <div className="panel formgrid">
          <button
            className="secondary"
            onClick={() => edit(isCat ? category : product)}
          >
            New {isCat ? "category" : "product"}
          </button>
          <input
            type="search"
            placeholder={isCat ? "Search categories" : "Search inventory"}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {isCat ? (
            <>
              <select
                aria-label="Category status"
                value={status}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">Any status</option>
                {["Enabled", "Disabled", "Archived"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              {categories
                .filter(
                  (c) =>
                    (!status || state(c) === status) &&
                    c.name.toLowerCase().includes(query.toLowerCase()),
                )
                .map((c) => (
                  <button
                    key={c.id}
                    className="inventoryRow"
                    onClick={() => edit(c)}
                  >
                    <strong>
                      {pathOf(categories, c.id)
                        .map((x) => x.name)
                        .join(" / ")}
                    </strong>
                    <small>{state(c)}</small>
                  </button>
                ))}
            </>
          ) : (
            <>
              {products
                .filter((p) =>
                  p.name.toLowerCase().includes(query.toLowerCase()),
                )
                .map((p) => (
                  <div className="pick" key={p.id}>
                    <input
                      type="checkbox"
                      aria-label={"Select " + p.name}
                      checked={p.id in selection}
                      onChange={() => {
                        const next = { ...selection };
                        if (p.id in next) delete next[p.id];
                        else next[p.id] = p.version;
                        select(next);
                      }}
                    />
                    <button
                      className="inventoryRow"
                      onClick={() =>
                        edit({
                          ...p,
                          gallery: p.gallery || [p.imageKey],
                          specs: p.specs || {},
                        })
                      }
                    >
                      <strong>{p.name}</strong>
                      <span>{p.stock} in stock</span>
                    </button>
                  </div>
                ))}
              {!!Object.keys(selection).length && (
                <>
                  <CategorySelect
                    categories={categories}
                    value={target}
                    onChange={aim}
                  />
                  <button
                    className="secondary"
                    disabled={!target}
                    onClick={() =>
                      run(async () => {
                        await api.post("/admin/reassign", {
                          categoryId: target,
                          versions: selection,
                        });
                        await done("Products moved.");
                      })
                    }
                  >
                    Move selected ({Object.keys(selection).length})
                  </button>
                </>
              )}
            </>
          )}
        </div>
        <form className="panel formgrid" onSubmit={save}>
          <h2>
            {draft.id ? "Edit" : "New"} {isCat ? "category" : "product"}
          </h2>
          <label>
            Name
            <input required maxLength={isCat ? 60 : 120} {...field("name")} />
          </label>
          {isCat ? (
            <>
              <label>
                Parent category
                <CategorySelect
                  root
                  categories={categories.filter(
                    (c) =>
                      !pathOf(categories, c.id).some((x) => x.id === draft.id),
                  )}
                  value={draft.parentId}
                  onChange={(parentId) => patch({ parentId })}
                />
              </label>
              <label>
                Display order
                <input type="number" required {...field("positionIndex")} />
              </label>
              <div className="tools">
                {["enabled", "featured", "archived"].map((k) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={draft[k]}
                      onChange={() => patch({ [k]: !draft[k] })}
                    />
                    {k}
                  </label>
                ))}
              </div>
              <Attributes
                fields={draft.definitions || []}
                set={(definitions) => patch({ definitions })}
              />
              {["image", "banner", "icon"].map((k) => (
                <Gallery
                  key={k}
                  label={"Category " + k}
                  single
                  run={run}
                  items={draft[k] ? [draft[k]] : []}
                  onChange={(list) => patch({ [k]: list[0] || null })}
                />
              ))}
              {draft.id && (
                <button
                  className="plain"
                  type="button"
                  onClick={() => {
                    if (confirm("Delete this empty category?"))
                      run(async () => {
                        await api.delete(
                          "/admin/categories/" +
                            draft.id +
                            "?version=" +
                            draft.version,
                        );
                        await done("Category deleted.");
                      });
                  }}
                >
                  Delete category
                </button>
              )}
            </>
          ) : (
            <>
              <label>
                Category
                <CategorySelect
                  categories={categories}
                  value={draft.categoryId}
                  onChange={(categoryId) => patch({ categoryId, specs: {} })}
                />
              </label>
              <SpecFields
                fields={current?.definitions || []}
                values={draft.specs}
                set={(specs) => patch({ specs })}
              />
              <label>
                Description
                <textarea required maxLength={500} {...field("description")} />
              </label>
              <label>
                Price (₹)
                <input
                  type="number"
                  required
                  min=".01"
                  step=".01"
                  {...field("price")}
                />
              </label>
              <label>
                Stock
                <input type="number" required min="0" {...field("stock")} />
              </label>
              <Gallery
                items={draft.gallery}
                primary={draft.imageKey}
                run={run}
                onChange={(gallery, imageKey) => patch({ gallery, imageKey })}
              />
            </>
          )}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {(saved || busy) && <p role="status">{busy ? "Working…" : saved}</p>}
          <button className="primary">
            Save {isCat ? "category" : "product"}
          </button>
        </form>
      </div>
    </fieldset>
  );
}
