import { StudioEditor } from "./Studio";
import { reportUnexpected } from "./monitoring";
import React, { useState, useEffect, useCallback } from "react";
import { api, imageUrl, message } from "./store";
import { Details, Filters, Transfers } from "./admin/ProductTools";
import { params } from "./admin/shared";
import { pathOf } from "./tree";

const product = {
  name: "",
  categoryId: "",
  description: "",
  price: "",
  stock: 0,
  visible: true,
  variants: [],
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

export function Inventory({ user, refresh, section, initial }) {
  if (user?.role !== "ADMIN")
    return <div className="panel">Administrator access required.</div>;
  return <Editor refresh={refresh} section={section} initial={initial} />;
}

function Editor({ refresh, section, initial = "" }) {
  const [filters, setFilters] = useState({}),
    [page, turn] = useState(0),
    [total, count] = useState(0),
    [brands, setBrands] = useState([]),
    [library, setLibrary] = useState([]),
    [counts, totals] = useState({}),
    [action, act] = useState("DRAFT");
  const initialCat = section === "categories";

  const [categories, setCategories] = useState([]),
    [products, setProducts] = useState([]),
    [isCat, mode] = useState(initialCat),
    [draft, setDraft] = useState(initialCat ? category : product),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [saved, report] = useState(""),
    [query, search] = useState(initial),
    [status, filter] = useState(""),
    [selection, select] = useState({}),
    [target, aim] = useState(null);
  const url =
    "/admin/catalog?" + params({ ...filters, q: isCat ? "" : query, page });
  const load = useCallback(
    async (signal) => {
      const get = (path) =>
        api.get("/admin/" + path, { signal }).then((r) => r.data);
      const [cats, br, images, data] = await Promise.all([
        get("categories"),
        get("brands"),
        get("media"),
        isCat ? get("products") : api.get(url, { signal }).then((r) => r.data),
      ]);
      if (signal?.aborted) return;
      setCategories(cats);
      setBrands(br);
      setLibrary(images);
      if (isCat) {
        const counts = {};
        for (const x of data)
          if (!x.parentId)
            counts[x.categoryId] = (counts[x.categoryId] || 0) + 1;
        totals(counts);
      } else {
        count(data.total || 0);
        setProducts(
          (data.items || []).map((p) => ({
            ...p,
            cost: data.costs[p.id],
            variants: data.variants.filter((x) => x.parentId === p.id),
          })),
        );
      }
    },
    [url, isCat],
  );
  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(
      () =>
        load(controller.signal).catch((e) => {
          if (!controller.signal.aborted) fail(message(e));
        }),
      100,
    );
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [load]);
  function reorder(from, to) {
    const list = [...categories];
    list.splice(to, 0, ...list.splice(from, 1));
    run(async () => {
      await api.post(
        "/admin/positions",
        list.map(({ id, version }) => ({ id, version })),
      );
      await done("Order updated.");
    });
  }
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
        const payload = {
          ...draft,
          sku: draft.sku || null,
          reason: draft.reason || "Inventory editor correction",
        };
        if (draft.id) await api.put("/admin/products/" + draft.id, payload);
        else await api.post("/admin/products", payload);
      }
      await done(isCat ? "Category saved." : "Inventory saved.");
    });
  }
  const state = (c) =>
    c.archived ? "Archived" : c.enabled ? "Enabled" : "Disabled";
  const current = categories.find((c) => c.id === draft.categoryId);
  return (
    <fieldset className="page manager" disabled={busy}>
      {!section && (
        <>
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
        </>
      )}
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
            onChange={(e) => {
              search(e.target.value);
              turn(0);
            }}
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
                  <div
                    key={c.id}
                    className="pick"
                    draggable
                    onDragStart={(e) =>
                      e.dataTransfer.setData(
                        "text/plain",
                        String(categories.indexOf(c)),
                      )
                    }
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const n = Number(e.dataTransfer.getData("text/plain"));
                      if (categories[n]) reorder(n, categories.indexOf(c));
                    }}
                  >
                    <button
                      aria-label={"Move up " + c.name}
                      disabled={categories.indexOf(c) === 0}
                      onClick={() =>
                        reorder(
                          categories.indexOf(c),
                          categories.indexOf(c) - 1,
                        )
                      }
                    >
                      ↑
                    </button>
                    <button
                      aria-label={"Move down " + c.name}
                      disabled={categories.indexOf(c) === categories.length - 1}
                      onClick={() =>
                        reorder(
                          categories.indexOf(c),
                          categories.indexOf(c) + 1,
                        )
                      }
                    >
                      ↓
                    </button>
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
                      <small>
                        {counts[c.id] || 0} · {state(c)}
                      </small>
                    </button>
                  </div>
                ))}
            </>
          ) : (
            <>
              <Filters
                {...{
                  filters,
                  set: (v) => {
                    setFilters(v);
                    turn(0);
                  },
                  categories,
                  brands,
                  page,
                  turn,
                  total,
                }}
              />
              <Transfers
                {...{ filters: { ...filters, q: query }, load, run }}
              />
              {!products.length && (
                <p>No matching products. Clear filters or add a product.</p>
              )}
              {products.map((p) => (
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
                    <img className="thumb" alt="" src={imageUrl(p.imageKey)} />
                    <strong>
                      {p.name}
                      <small>
                        {p.sku} · {p.publication}
                      </small>
                    </strong>
                    <span>
                      {p.grouped
                        ? p.variants.reduce(
                            (n, v) => n + (v.enabled ? v.stock : 0),
                            0,
                          )
                        : p.stock}{" "}
                      in stock
                    </span>
                  </button>
                </div>
              ))}
              {!!Object.keys(selection).length && (
                <>
                  <div className="bar">
                    <select
                      aria-label="Bulk action"
                      value={action}
                      onChange={(e) => act(e.target.value)}
                    >
                      {[
                        "DRAFT",
                        "PUBLISHED",
                        "ARCHIVED",
                        "FEATURE",
                        "UNFEATURE",
                        "DELETE",
                      ].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                    <button
                      onClick={() => {
                        if (
                          confirm("Apply " + action + " to selected products?")
                        )
                          run(async () => {
                            await api.post("/admin/batch", {
                              versions: selection,
                              action,
                            });
                            await done("Products updated.");
                          });
                      }}
                    >
                      Apply selected
                    </button>
                  </div>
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
          {!isCat && draft.id && (
            <button
              type="button"
              onClick={() =>
                edit({
                  ...draft,
                  id: null,
                  version: null,
                  sku: "",
                  name: draft.name + " copy",
                  publication: "DRAFT",
                  stock: 0,
                  variants: draft.variants.map((v) => ({
                    ...v,
                    id: null,
                    version: null,
                    sku: "",
                    stock: 0,
                  })),
                })
              }
            >
              Duplicate product
            </button>
          )}
          {!isCat && <h3>Basic information</h3>}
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
            <Details
              {...{ draft, patch, brands, field, library }}
              category={
                <label>
                  Category
                  <CategorySelect
                    categories={categories}
                    value={draft.categoryId}
                    onChange={(categoryId) => patch({ categoryId, specs: {} })}
                  />
                </label>
              }
              attributes={
                <SpecFields
                  fields={current?.definitions || []}
                  values={draft.specs}
                  set={(specs) => patch({ specs })}
                />
              }
              gallery={
                <Gallery
                  items={draft.gallery}
                  primary={draft.imageKey}
                  run={run}
                  onChange={(gallery, imageKey) =>
                    patch({
                      gallery,
                      studio: draft.studio && {
                        ...draft.studio,
                        poster: gallery.includes(draft.studio.poster)
                          ? draft.studio.poster
                          : null,
                      },
                      imageKey,
                      variants: draft.variants.map((v) => ({
                        ...v,
                        imageKey: gallery.includes(v.imageKey)
                          ? v.imageKey
                          : imageKey,
                        studio: v.studio && {
                          ...v.studio,
                          poster: gallery.includes(v.studio.poster)
                            ? v.studio.poster
                            : null,
                        },
                      })),
                    })
                  }
                />
              }
            />
          )}
          {!isCat && (
            <StudioEditor key={draft.id || "new"} {...{ draft, patch }} />
          )}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {(saved || busy) && (
            <p className={busy ? "" : "toastmsg"} role="status">
              {busy ? "Working…" : saved}
            </p>
          )}
          <button className="primary">
            Save {isCat ? "category" : "product"}
          </button>
        </form>
      </div>
    </fieldset>
  );
}
