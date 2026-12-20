import { Addresses, CheckoutExtras, Reviews } from "./Commerce";
import "./monitoring";
import { pathOf } from "./tree";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  HashRouter,
  Link,
  Routes,
  Route,
  useNavigate,
  useParams,
  useLocation,
} from "react-router-dom";
import "bootstrap/dist/css/bootstrap-reboot.min.css";
import "./style.css";
import { api, session, money, message, read, imageUrl } from "./store";
import { Account, OrderDetail, OrderHistory } from "./screens";

import { Nav, Love, Rail, Hero, Modal } from "./Boutique";
import { Stage } from "./Studio";
import "@fontsource-variable/dm-sans/index.css";
import "./boutique.css";
const Admin = React.lazy(() =>
  import("./admin/Admin").then((m) => ({ default: m.Admin })),
);
function saved(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || [];
  } catch {
    return [];
  }
}
function App() {
  const location = useLocation();
  const [settings, configure] = useState({});
  const [user, setUser] = useState(null),
    [categories, setCategories] = useState([]),
    [products, setProducts] = useState([]),
    [ready, setReady] = useState(false);
  const [cart, setCart] = useState(() => read("cm.cart", {})),
    [notice, setNotice] = useState(""),
    [loadingError, setLoadingError] = useState("");
  const [working, setWorking] = useState(false);
  const [theme, setTheme] = useState(
      () => localStorage.getItem("cm.theme") || "night",
    ),
    [drawer, bag] = useState(false);
  const toggle = () => {
    const value = theme === "night" ? "day" : "night";
    localStorage.setItem("cm.theme", value);
    setTheme(value);
  };
  useEffect(() => bag(false), [location]);
  const gate = useRef(false),
    navigate = useNavigate();
  const refresh = useCallback(async () => {
    const [{ data }, tree, config] = await Promise.all([
      api.get("/products"),
      api.get("/categories"),
      api.get("/settings"),
    ]);
    configure(config.data);
    document.title = config.data.name;
    setCategories(tree.data);
    setProducts(data);
  }, []);
  const load = useCallback(async () => {
    setLoadingError("");
    try {
      const [u] = await Promise.all([session(), refresh()]);
      setUser(u);
      setReady(true);
    } catch (e) {
      setLoadingError(message(e));
    }
  }, [refresh]);
  useEffect(() => {
    load();
  }, [load]);
  React.useLayoutEffect(() => {
    sessionStorage.setItem("cm.cart", JSON.stringify(cart));
  }, [cart]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => setNotice(""), 3800);
      return () => clearTimeout(t);
    }
  }, [notice]);
  async function action(fn) {
    if (gate.current) return;
    gate.current = true;
    setWorking(true);
    try {
      await fn();
    } catch (e) {
      setNotice(message(e));
    } finally {
      gate.current = false;
      setWorking(false);
    }
  }
  function change(id, value) {
    setCart((current) => {
      const next = { ...current };
      if (value > 0) next[id] = value;
      else delete next[id];
      return next;
    });
    sessionStorage.removeItem("cm.checkout");
  }
  async function logOut() {
    await api.post("/logout");
    setCart({});
    sessionStorage.removeItem("cm.checkout");
    setUser(await session());
    navigate("/");
  }
  async function demo() {
    await api.post("/demo");
    setUser(await session());
    setNotice("Your private demo session is ready.");
  }
  async function checkout(extra = {}) {
    if (!user?.email) {
      navigate("/account?next=cart");
      return;
    }
    const items = Object.entries(cart)
      .filter(([id]) => products.some((p) => p.id === Number(id)))
      .map(([id, quantity]) => ({ productId: Number(id), quantity }))
      .sort((a, b) => a.productId - b.productId);
    const signature = JSON.stringify([user.email, items, extra]);
    let saved = read("cm.checkout", null);
    if (saved?.signature !== signature) {
      saved = { signature, key: crypto.randomUUID() };
      sessionStorage.setItem("cm.checkout", JSON.stringify(saved));
    }
    const { data } = await api.post("/orders", {
      requestKey: saved.key,
      ...extra,
      items,
    });
    setCart({});
    sessionStorage.removeItem("cm.checkout");
    navigate("/orders/" + data.order.id);
  }
  if (working && location.pathname.startsWith("/admin"))
    return <p role="status">Signing out…</p>;
  if (ready && location.pathname.startsWith("/admin"))
    return user?.role === "ADMIN" ? (
      <Admin {...{ refresh, user, settings }} logout={() => action(logOut)} />
    ) : (
      <div className="panel">Administrator access required.</div>
    );
  const available = products.filter((p) => cart[p.id]);
  const count = available.map((p) => cart[p.id]).reduce((a, b) => a + b, 0);
  return (
    <div className={"boutique " + theme}>
      <Nav
        {...{ user, products, settings, categories, count, theme, toggle }}
        bag={() => bag(true)}
        logout={() => action(logOut)}
      />
      <main className="wrap">
        {loadingError ? (
          <div role="alert" className="panel">
            {loadingError} <button onClick={load}>Retry</button>
          </div>
        ) : !ready ? (
          <p role="status" className="panel">
            Opening the shop…
            <span className="skeleton" />
          </p>
        ) : (
          <Routes>
            <Route
              path="/:section?/:id?"
              element={
                <Shop
                  key={location.pathname + location.search + user?.email}
                  {...{
                    products,
                    categories,
                    settings,
                    cart,
                    change,
                    user,
                    working,
                  }}
                  demo={() => action(demo)}
                  notify={setNotice}
                />
              }
            />
            <Route
              path="/cart"
              element={
                <Cart
                  {...{ products, cart, change, user, working }}
                  checkout={(extra) => action(() => checkout(extra))}
                />
              }
            />
            <Route
              path="/account"
              element={
                user?.email ? (
                  <div className="page narrow">
                    <h1>My profile</h1>
                    <Addresses />
                    <div className="panel">
                      <p>{user.email}</p>
                      <Link to="/orders">Purchase history →</Link>
                    </div>
                  </div>
                ) : (
                  <Account onUser={setUser} demo={demo} />
                )
              }
            />
            <Route path="/orders" element={<OrderHistory user={user} />} />
            <Route
              path="/orders/:id"
              element={<OrderDetail user={user} refresh={refresh} />}
            />
            <Route
              path="*"
              element={
                <div className="panel">
                  <h1>Page unavailable</h1>
                  <Link to="/">Return to shop</Link>
                </div>
              }
            />
          </Routes>
        )}
      </main>
      {drawer && (
        <Modal drawer close={() => bag(false)}>
          <Cart
            {...{ products, cart, change, user, working }}
            checkout={(extra) => {
              bag(false);
              action(() => checkout(extra));
            }}
          />
          <Link to="/cart" onClick={() => bag(false)}>
            View full bag →
          </Link>
        </Modal>
      )}
      <footer className="wrap">
        <div>
          <b>{settings.name}</b>
          <p>{settings.description}</p>
        </div>
        <Link to="/collections">Explore collections ↗</Link>
        {!user?.email && !location.pathname.startsWith("/account") && (
          <button
            className="icon"
            disabled={working}
            onClick={() => action(demo)}
          >
            Try demo
          </button>
        )}

        <span>
          {settings.support} {settings.contact} · Prices in INR
        </span>
      </footer>
      {notice && (
        <div className="toastmsg" role="status">
          {notice}{" "}
          {count > 0 && (
            <button
              onClick={() => {
                bag(true);
                setNotice("");
              }}
            >
              Preview bag
            </button>
          )}
          <button onClick={() => setNotice("")} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}
    </div>
  );
}
function Shop({
  categories,
  settings,
  products: all,
  cart,
  change,
  user,

  notify,
}) {
  const { section, id } = useParams();
  const params = new URLSearchParams(useLocation().search);
  const [model, showModel] = useState(params.get("view") === "3d"),
    [quick, preview] = useState(null),
    [zoom, enlarge] = useState(false),
    [qty, quantity] = useState(1);
  const [range, restrict] = useState({});
  const storageKey = "cm.wish." + (user?.email || "guest");
  const [wish, update] = useState(() => saved(storageKey));
  useEffect(() => {
    if (!user?.email) return;
    let live = true;
    const pending = [
      ...new Set([...saved("cm.wish.guest"), ...saved(storageKey)]),
    ];
    const load = () =>
      api
        .get("/wishlist")
        .then((r) => {
          if (live) update(r.data);
        })
        .catch(() => {});
    if (pending.length)
      api
        .put("/wishlist", pending)
        .then((r) => {
          localStorage.removeItem("cm.wish.guest");
          localStorage.removeItem(storageKey);
          if (live) update(r.data);
        })
        .catch(() => {});
    else load();
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
    };
  }, [storageKey, user?.email]);
  function save(key) {
    const next = wish.includes(key)
      ? wish.filter((v) => v !== key)
      : [key, ...wish];
    if (user?.email)
      (wish.includes(key)
        ? api.delete("/wishlist/" + key)
        : api.put("/wishlist", [key])
      ).catch(() => {
        update(wish);
        notify("Could not save wishlist");
      });
    else localStorage.setItem(storageKey, JSON.stringify(next));
    update(next);
  }
  const historyKey = "cm.recent." + (user?.email || "guest");
  const recent = saved(historyKey);
  useEffect(() => {
    if (section === "product")
      localStorage.setItem(
        historyKey,
        JSON.stringify(
          [
            Number(id),
            ...saved(historyKey).filter((v) => v !== Number(id)),
          ].slice(0, 12),
        ),
      );
  }, [section, id, historyKey]);

  const navigate = useNavigate();
  const [category, setCategory] = useState(0),
    [query, setQuery] = useState(params.get("q") || ""),
    [sort, setSort] = useState(""),
    [filters, setFilters] = useState({}),
    [photo, setPhoto] = useState(null);
  const [chosen, choose] = useState(null),
    [limit, more] = useState(1);
  const variants = new Map();
  for (const x of all)
    if (x.parentId) {
      if (!variants.has(x.parentId)) variants.set(x.parentId, []);
      variants.get(x.parentId).push(x);
    }
  const products = all
    .filter((x) => !x.parentId)
    .map((x) => {
      const options = variants.get(x.id) || [];
      return x.grouped
        ? {
            ...x,
            price: options.length
              ? Math.min(...options.map((v) => v.price))
              : x.price,
            stock: options.reduce((sum, v) => sum + v.stock, 0),
          }
        : x;
    })
    .sort((a, b) => Number(b.featured) - Number(a.featured));
  const active = section === "category" ? Number(id) : category;
  const current = categories.find((c) => c.id === active);
  const paths = new Map(
    categories.map((c) => [c.id, pathOf(categories, c.id)]),
  );
  function belongs(p, key) {
    return paths.get(p.categoryId)?.some((c) => c.id === key);
  }
  const stats = new Map();
  for (const p of products)
    for (const node of paths.get(p.categoryId) || []) {
      const entry = stats.get(node.id) || { count: 0, image: p.imageKey };
      entry.count++;
      stats.set(node.id, entry);
    }
  const term = query.trim().toLowerCase();
  const matches = (p) =>
    p.name.toLowerCase().includes(term) ||
    paths.get(p.categoryId)?.some((c) => c.name.toLowerCase().includes(term));
  const lookup = (ids) =>
    ids.map((k) => products.find((p) => p.id === k)).filter(Boolean);
  const best = lookup(settings.popular || []),
    newest = [...products].sort((a, b) => b.id - a.id);
  const source =
    section === "new"
      ? newest
      : section === "best"
        ? best
        : section === "wishlist"
          ? lookup(wish)
          : products;
  const scope = source.filter((p) => !active || belongs(p, active));
  const facets = current?.definitions?.filter((a) => a.filterable) || [];
  let list = scope.filter(
    (p) =>
      matches(p) &&
      (!range.brand || p.brandId === range.brand) &&
      (!range.stock || p.stock > 0) &&
      (!range.min || p.price >= +range.min) &&
      (!range.max || p.price <= +range.max) &&
      facets.every(
        (a) =>
          !filters[active]?.[a.name] ||
          p.specs?.[a.name] === filters[active][a.name],
      ),
  );
  if (sort)
    list.sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "low"
          ? a.price - b.price
          : b.price - a.price,
    );
  const [result, received] = useState(null);
  const params56 = new URLSearchParams({
    q: term,
    sort: sort || (section === "new" ? "new" : ""),
    size: settings.page_size,
  });
  if (active) params56.set("category", active);
  for (const [k, v] of Object.entries(range)) if (v) params56.set(k, v);
  for (const [k, v] of Object.entries(filters[active] || {}))
    if (v) params56.set("attr." + k, v);
  const url = ["best", "wishlist", "product"].includes(section)
    ? null
    : "/discover?" + params56;
  useEffect(() => {
    if (!url) return;
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        api
          .get(url + "&page=" + (limit - 1), { signal: c.signal })
          .then(({ data }) =>
            received((previous) => ({
              url,
              total: data.total,
              ids: [
                ...new Set([
                  ...(limit > 1 && previous?.url === url ? previous.ids : []),
                  ...data.ids,
                ]),
              ],
            })),
          )
          .catch(() => {}),
      120,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [url, limit]);
  useEffect(() => {
    more(1);
  }, [url]);
  const remote = url && result?.url === url;
  if (remote) list = lookup(result.ids);
  const cards = categories
    .filter((c) =>
      term
        ? c.name.toLowerCase().includes(term)
        : active
          ? c.parentId === active
          : !c.parentId || c.featured,
    )
    .sort((a, b) => Number(b.featured) - Number(a.featured));
  const crumbs = (key) => (
    <div className="crumbs">
      <Link
        to="/"
        onClick={() => {
          setCategory(0);
          setQuery("");
          setFilters({});
        }}
      >
        Shop
      </Link>
      {paths.get(key)?.map((c) => (
        <React.Fragment key={c.id}>
          {" "}
          / <Link to={"/category/" + c.id}>{c.name}</Link>
        </React.Fragment>
      ))}
    </div>
  );
  const unavailable = (
    <div className="panel">
      <Link to="/">Return to shop</Link>
    </div>
  );
  if (section === "product") {
    const parent = products.find((x) => x.id === Number(id)),
      options = variants.get(Number(id)) || [];
    const variant =
      options.find((x) => x.id === chosen) ||
      options.find((x) => x.stock) ||
      options[0];
    const p = variant
      ? {
          ...parent,
          ...variant,
          modelId: variant.modelId || parent.modelId,
          studio: variant.modelId ? variant.studio : parent.studio,
          gallery: parent.gallery,
          details: parent.details,
        }
      : parent;
    if (!p || !parent) return unavailable;
    const gallery = p.gallery || [p.imageKey];
    return (
      <div className="page">
        {crumbs(p.categoryId)}
        <div className="adminGrid">
          <div>
            {model && p.modelId ? (
              <div className="stagebox">
                <Stage item={p} />
              </div>
            ) : (
              <button
                className="icon zoomphoto"
                aria-label="Enlarge photo"
                onClick={() => enlarge(true)}
              >
                <img
                  className="detailImage"
                  alt={p.name}
                  src={imageUrl(gallery.includes(photo) ? photo : p.imageKey)}
                />
              </button>
            )}
            {zoom && (
              <Modal close={() => enlarge(false)}>
                <button
                  className="icon"
                  onClick={(e) =>
                    document.fullscreenElement
                      ? document.exitFullscreen()
                      : e.currentTarget.parentElement.requestFullscreen()
                  }
                >
                  Fullscreen
                </button>
                <img
                  className="enlarged"
                  src={imageUrl(photo || p.imageKey)}
                  alt={p.name}
                />
              </Modal>
            )}
            <div className="tools">
              {p.modelId && (
                <button onClick={() => showModel(!model)}>
                  {model ? "View photos" : "View in 3D"}
                </button>
              )}
              {gallery.map((k, i) => (
                <button
                  key={k}
                  onClick={() => {
                    showModel(false);
                    setPhoto(k);
                  }}
                >
                  <img
                    className="thumb"
                    src={imageUrl(k)}
                    alt={"View image " + (i + 1)}
                  />
                </button>
              ))}
            </div>
          </div>
          <div>
            <h1>{p.name}</h1>
            <h2>{money(p.price)}</h2>
            <p>{settings.brands?.find((b) => b.id === p.brandId)?.name}</p>
            <p>{p.description}</p>
            <p>{p.details}</p>
            {parent.grouped && (
              <label className="d-block mb-3">
                Variant{" "}
                <select
                  value={p.id}
                  onChange={(e) => {
                    choose(Number(e.target.value));
                    setPhoto(null);
                    quantity(1);
                  }}
                >
                  {options.map((v) => (
                    <option key={v.id} value={v.id} disabled={!v.stock}>
                      {v.combination} · {money(v.price)} · {v.stock} available
                    </option>
                  ))}
                </select>
              </label>
            )}
            {categories
              .find((c) => c.id === p.categoryId)
              ?.definitions?.map(
                (a) =>
                  p.specs?.[a.name] && (
                    <p key={a.name}>
                      <strong>{a.name}</strong> · {p.specs[a.name]} {a.unit}
                    </p>
                  ),
              )}
            <div className="purchase">
              <Love {...{ p: parent, wish, save }} />
              <label>
                Qty{" "}
                <input
                  type="number"
                  min="1"
                  max={Math.min(99, p.stock)}
                  value={qty}
                  onChange={(e) =>
                    quantity(Math.max(1, Math.floor(+e.target.value)))
                  }
                />
              </label>
              <button
                className="primary"
                disabled={(cart[p.id] || 0) + qty > Math.min(99, p.stock)}
                onClick={() => {
                  change(p.id, (cart[p.id] || 0) + qty);
                  notify(p.name + " added to your bag.");
                }}
              >
                {p.stock ? "Add to bag" : "Sold out"}
              </button>
            </div>
            <small>{p.stock} available</small>
          </div>
        </div>
        <Reviews id={parent.id} user={user} />
        <Rail
          {...{ wish, save }}
          title="Related products"
          items={products.filter(
            (x) => x.id !== parent.id && x.categoryId === p.categoryId,
          )}
          to={"/category/" + p.categoryId}
        />
        <Rail
          {...{ wish, save }}
          title="Recently viewed"
          items={lookup(recent).filter((x) => x.id !== parent.id)}
        />
      </div>
    );
  }
  const titles = {
    new: "New arrivals",
    wishlist: "Wishlist",
    best: "Best sellers",
    collections: "Collections",
  };
  if (section && !Object.hasOwn(titles, section) && !current)
    return unavailable;
  const trending = [...new Set([...best, ...products])];
  return (
    <>
      {section ? (
        <div className="page categoryHead">
          {crumbs(active)}
          <h1>{current?.name || titles[section]}</h1>
          {current?.banner && <img alt="" src={imageUrl(current.banner)} />}
        </div>
      ) : (
        <>
          <Hero products={products} />
          <Rail
            {...{ wish, save }}
            title={best.length ? "Trending now" : "Editor's picks"}
            items={trending}
          />
        </>
      )}
      {quick && (
        <Modal close={() => preview(null)}>
          <img className="detailImage" src={imageUrl(quick.imageKey)} alt="" />
          <h2>{quick.name}</h2>
          <p>{quick.description}</p>
          <Link to={"/product/" + quick.id}>
            View product · {money(quick.price)} ↗
          </Link>
        </Modal>
      )}
      <section id="collection">
        <div className="sectionTop">
          <h2>
            {active
              ? scope.length +
                " " +
                (scope.length === 1 ? "product" : "products")
              : "The collection"}
          </h2>
          <input
            aria-label="Search products"
            type="search"
            placeholder="Search products"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="filters">
          <button
            className={!active ? "chosen" : ""}
            onClick={() => {
              setCategory(0);
              setFilters({});
              navigate("/");
            }}
          >
            All
          </button>
          {categories
            .filter((c) => !c.parentId)
            .map((c) => (
              <button
                key={c.id}
                aria-pressed={active === c.id}
                className={active === c.id ? "chosen" : ""}
                onClick={() => {
                  setCategory(c.id);
                  setFilters({});
                  if (section) navigate("/category/" + c.id);
                }}
              >
                {c.name}
              </button>
            ))}
          <select
            aria-label="Browse categories"
            value={active}
            onChange={(e) => {
              setCategory(0);
              setQuery("");
              setFilters({});
              navigate(
                e.target.value === "0" ? "/" : "/category/" + e.target.value,
              );
            }}
          >
            <option value="0">Browse categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {paths
                  .get(c.id)
                  .map((x) => x.name)
                  .join(" / ")}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort products"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="">Default order</option>
            <option value="low">Price · low first</option>
            <option value="high">Price · high first</option>
            <option value="name">Name</option>
          </select>
          {["min", "max"].map((k) => (
            <input
              key={k}
              type="number"
              min="0"
              aria-label={k + " price"}
              placeholder={k + " ₹"}
              value={range[k] || ""}
              onChange={(e) => restrict({ ...range, [k]: e.target.value })}
            />
          ))}
          {settings.brands?.length > 0 && (
            <select
              aria-label="Filter by brand"
              value={range.brand || ""}
              onChange={(e) => restrict({ ...range, brand: e.target.value })}
            >
              <option value="">All brands</option>
              {settings.brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <label>
            <input
              type="checkbox"
              checked={!!range.stock}
              onChange={(e) => restrict({ ...range, stock: e.target.checked })}
            />{" "}
            In stock
          </label>
          <button
            onClick={() => {
              restrict({});
              setQuery("");
              setFilters({});
              setSort("");
              setCategory(0);
              if (current) navigate("/collections");
            }}
          >
            Clear filters
          </button>
          {facets.map((a) => (
            <select
              key={a.name}
              aria-label={a.name}
              value={filters[active]?.[a.name] || ""}
              onChange={(e) =>
                setFilters({
                  [active]: { ...filters[active], [a.name]: e.target.value },
                })
              }
            >
              <option value="">{a.name} · All</option>
              {[
                ...new Set(scope.map((p) => p.specs?.[a.name]).filter(Boolean)),
              ].map((v) => (
                <option value={v} key={v}>
                  {v} {a.unit}
                </option>
              ))}
            </select>
          ))}
        </div>
        {(term ||
          active ||
          Object.values(range).some(Boolean) ||
          Object.values(filters[active] || {}).some(Boolean)) && (
          <p role="status">
            {list.length} matching ·{" "}
            {[
              current?.name,
              term,
              range.min && "From " + money(range.min),
              range.max && "To " + money(range.max),
              range.stock && "In stock",
              settings.brands?.find((b) => b.id === range.brand)?.name,
              ...Object.values(filters[active] || {}),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {cards.length > 0 && <h2>Shop by category</h2>}
        <div className="tiles">
          {cards.map((c) => {
            const sample = stats.get(c.id);
            const key = c.image || sample?.image;
            return (
              <Link
                key={c.id}
                to={"/category/" + c.id}
                onClick={() => {
                  setQuery("");
                  setFilters({});
                }}
                style={
                  key
                    ? {
                        backgroundImage:
                          "linear-gradient(90deg,#153b2ee8,#153b2e44),url(" +
                          imageUrl(key) +
                          ")",
                      }
                    : {}
                }
              >
                <small>
                  {c.featured ? "★ Featured · " : ""}
                  {sample?.count || 0}{" "}
                  {sample?.count === 1 ? "product" : "products"}
                </small>
                <span>
                  {c.icon && <img alt="" src={imageUrl(c.icon)} />} {c.name} ↗
                </span>
              </Link>
            );
          })}
        </div>
        <div className="grid">
          {list.slice(0, limit * settings.page_size).map((p) => (
            <div className="cardwrap" key={p.id}>
              <div className="cardtools">
                <Love {...{ p, wish, save }} />
                <button className="icon peek" onClick={() => preview(p)}>
                  Quick view
                </button>
              </div>
              <article>
                <Link to={"/product/" + p.id} className="productImage">
                  <img src={imageUrl(p.imageKey)} alt={p.name} />
                  {p.gallery?.length > 1 && (
                    <span
                      className="alternate"
                      style={{
                        backgroundImage:
                          "url(" +
                          imageUrl(p.gallery.find((k) => k !== p.imageKey)) +
                          ")",
                      }}
                    />
                  )}
                </Link>
                <div className="category">
                  {p.featured ? "★ Featured · " : ""}
                  {p.category}{" "}
                  {p.originalPrice > p.price &&
                    Math.round(100 * (1 - p.price / p.originalPrice)) + "% off"}
                </div>
                <div className="productTitle">
                  <h3>
                    <Link to={"/product/" + p.id}>{p.name}</Link>
                  </h3>
                  <strong>
                    {p.grouped ? "From " : ""}
                    {money(p.price)}
                  </strong>
                </div>
                <p>{p.description}</p>
                {p.grouped ? (
                  <Link className="add" to={"/product/" + p.id}>
                    Choose options
                  </Link>
                ) : (
                  <button
                    className="add"
                    disabled={(cart[p.id] || 0) >= Math.min(p.stock, 99)}
                    onClick={() => {
                      change(p.id, (cart[p.id] || 0) + 1);
                      notify(p.name + " added to your bag.");
                    }}
                  >
                    {!p.stock
                      ? "Sold out"
                      : (cart[p.id] || 0) >= Math.min(99, p.stock)
                        ? "Limit reached"
                        : "Add to bag"}{" "}
                    <span aria-hidden="true">＋</span>
                  </button>
                )}
              </article>
            </div>
          ))}
        </div>
        {(remote ? result.total : list.length) > limit * settings.page_size && (
          <button className="secondary mt-3" onClick={() => more(limit + 1)}>
            Show more
          </button>
        )}
        {!list.length && <p>No products match your search.</p>}
      </section>
      {!section && (
        <>
          <Rail
            {...{ wish, save }}
            title="New arrivals"
            items={newest}
            to="/new"
          />
          <Rail
            {...{ wish, save }}
            title="Best sellers"
            items={best}
            to="/best"
          />
          <Rail
            {...{ wish, save }}
            title="Recently viewed"
            items={lookup(recent)}
          />
          <Rail
            {...{ wish, save }}
            title="For you"
            items={products.filter(
              (x) =>
                !recent.includes(x.id) &&
                lookup(recent).some((r) => r.categoryId === x.categoryId),
            )}
          />
        </>
      )}
    </>
  );
}
function Cart({ products, cart, change, user, working, checkout }) {
  const list = products.filter((p) => cart[p.id]);
  const total = list.reduce((n, p) => n + p.price * cart[p.id], 0);
  return (
    <div className="page">
      <h1>Your bag</h1>
      {list.length ? (
        <>
          <div className="panel">
            {list.map((p) => (
              <div className="cartline" key={p.id}>
                <img src={imageUrl(p.imageKey)} alt="" />
                <div className="grow">
                  <h3>{p.name}</h3>
                  <small>
                    {p.combination} {money(p.price)} each
                  </small>
                </div>
                <div className="step">
                  <button
                    aria-label={"Decrease " + p.name}
                    onClick={() => change(p.id, cart[p.id] - 1)}
                  >
                    −
                  </button>
                  {cart[p.id]}
                  <button
                    aria-label={"Increase " + p.name}
                    disabled={cart[p.id] >= Math.min(99, p.stock)}
                    onClick={() => change(p.id, cart[p.id] + 1)}
                  >
                    +
                  </button>
                </div>
                <strong>{money(p.price * cart[p.id])}</strong>
                <button
                  className="icon"
                  aria-label={"Remove " + p.name}
                  onClick={() => change(p.id, 0)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="summary">
            <h2>Subtotal {money(total)}</h2>
            <p>Stock is confirmed at payment.</p>
            {user?.email ? (
              <CheckoutExtras {...{ list, cart, checkout, working }} />
            ) : (
              <button
                className="primary"
                disabled={working}
                onClick={() => checkout()}
              >
                Continue to checkout
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="panel">
          <p>Your bag is empty.</p>
          <Link to="/">Explore the collection →</Link>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <React.Suspense fallback={<p role="status">Loading…</p>}>
      <App />
    </React.Suspense>
  </HashRouter>,
);
