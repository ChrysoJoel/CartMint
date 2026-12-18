import "./monitoring";
import { pathOf } from "./tree";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  HashRouter,
  Link,
  NavLink,
  Routes,
  Route,
  useNavigate,
  useParams,
  useLocation,
} from "react-router-dom";
import "bootstrap/dist/css/bootstrap.min.css";
import "./style.css";
import { api, session, money, message, read, imageUrl } from "./store";
import { Account, OrderDetail, OrderHistory } from "./screens";

import { Admin } from "./admin/Admin";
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
  useEffect(() => {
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
  async function checkout() {
    if (!user?.email) {
      navigate("/account?next=cart");
      return;
    }
    const items = Object.entries(cart)
      .filter(([id]) => products.some((p) => p.id === Number(id)))
      .map(([id, quantity]) => ({ productId: Number(id), quantity }))
      .sort((a, b) => a.productId - b.productId);
    const signature = JSON.stringify([user.email, items]);
    let saved = read("cm.checkout", null);
    if (saved?.signature !== signature) {
      saved = { signature, key: crypto.randomUUID() };
      sessionStorage.setItem("cm.checkout", JSON.stringify(saved));
    }
    const { data } = await api.post("/orders", {
      requestKey: saved.key,
      items,
    });
    setCart({});
    sessionStorage.removeItem("cm.checkout");
    navigate("/orders/" + data.order.id);
  }
  if (ready && location.pathname.startsWith("/admin"))
    return user?.role === "ADMIN" ? (
      <Admin {...{ refresh, user, settings }} logout={() => action(logOut)} />
    ) : (
      <div className="panel">Administrator access required.</div>
    );
  const available = products.filter((p) => cart[p.id]);
  const count = available.map((p) => cart[p.id]).reduce((a, b) => a + b, 0);
  return (
    <>
      <header>
        <div className="wrap navrow">
          <Link className="brand" to="/">
            {settings.logo ? (
              <img width="32" alt="" src={imageUrl(settings.logo)} />
            ) : (
              <span className="sprout" aria-hidden="true" />
            )}
            {settings.name || "CartMint"}
          </Link>
          <nav aria-label="Main navigation">
            <NavLink end to="/">
              Shop
            </NavLink>
            {user?.email && <NavLink to="/orders">Orders</NavLink>}
            {user?.role === "ADMIN" && (
              <NavLink to="/admin/products">Inventory</NavLink>
            )}
          </nav>
          <div className="actions">
            {user?.email ? (
              <button
                className="plain"
                disabled={working}
                onClick={() => action(logOut)}
              >
                Sign out
              </button>
            ) : (
              <Link className="plain" to="/account">
                Sign in
              </Link>
            )}
            <Link className="bag" to="/cart">
              Bag <span>{count}</span>
            </Link>
          </div>
        </div>
      </header>
      <main className="wrap">
        {loadingError ? (
          <div role="alert" className="panel">
            {loadingError} <button onClick={load}>Retry</button>
          </div>
        ) : !ready ? (
          <p role="status" className="panel">
            Opening the shop…
          </p>
        ) : (
          <Routes>
            <Route
              path="/:section?/:id?"
              element={
                <Shop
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
                  checkout={() => action(checkout)}
                />
              }
            />
            <Route
              path="/account"
              element={<Account onUser={setUser} demo={demo} />}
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
      <footer className="wrap">
        {settings.name}{" "}
        <span>
          {settings.support} {settings.contact} · Prices in INR
        </span>
      </footer>
      {notice && (
        <div className="toastmsg" role="status">
          {notice}
          <button onClick={() => setNotice("")} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}
    </>
  );
}
function Shop({
  categories,
  settings,
  products: all,
  cart,
  change,
  user,
  demo,
  working,
  notify,
}) {
  const { section, id } = useParams();
  const navigate = useNavigate();
  const [category, setCategory] = useState(0),
    [query, setQuery] = useState(""),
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
  const scope = products.filter((p) => !active || belongs(p, active));
  const facets = current?.definitions?.filter((a) => a.filterable) || [];
  const list = scope.filter(
    (p) =>
      matches(p) &&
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
          gallery: parent.gallery,
          details: parent.details,
        }
      : parent;
    if (!p) return unavailable;
    const gallery = p.gallery || [p.imageKey];
    return (
      <div className="page">
        {crumbs(p.categoryId)}
        <div className="adminGrid">
          <div>
            <img
              className="detailImage"
              alt={p.name}
              src={imageUrl(gallery.includes(photo) ? photo : p.imageKey)}
            />
            <div className="tools">
              {gallery.map((k, i) => (
                <button key={k} onClick={() => setPhoto(k)}>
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
            <button
              className="primary"
              disabled={(cart[p.id] || 0) >= Math.min(99, p.stock)}
              onClick={() => {
                change(p.id, (cart[p.id] || 0) + 1);
                notify(p.name + " added to your bag.");
              }}
            >
              {p.stock ? "Add to bag" : "Sold out"}
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (section && (section !== "category" || !current)) return unavailable;
  return (
    <>
      {section ? (
        <div className="page categoryHead">
          {crumbs(active)}
          <h1>{current.name}</h1>
          {current.banner && <img alt="" src={imageUrl(current.banner)} />}
        </div>
      ) : (
        <section className="hero">
          <div>
            <h1>
              Everyday
              <br />
              <em>essentials.</em>
            </h1>
            <p>
              {settings.description ||
                "Explore new arrivals and find your next favorite."}
            </p>
            <div className="heroActions">
              <button
                className="primary"
                onClick={() =>
                  document
                    .getElementById("collection")
                    .scrollIntoView({ behavior: "smooth" })
                }
              >
                Shop collection <b aria-hidden="true">↗</b>
              </button>
              {!user?.email && (
                <button className="secondary" disabled={working} onClick={demo}>
                  Try demo
                </button>
              )}
            </div>
          </div>
          <img
            src="/products/collection.webp"
            alt="Collection of notebooks, a ceramic cup, and a green desk lamp"
          />
        </section>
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
            <article key={p.id}>
              <Link to={"/product/" + p.id} className="productImage">
                <img src={imageUrl(p.imageKey)} alt={p.name} />
              </Link>
              <div className="category">
                {p.featured ? "★ Featured · " : ""}
                {p.category}
              </div>
              <div className="productTitle">
                <h3>
                  <Link to={"/product/" + p.id}>{p.name}</Link>
                </h3>
                <strong>{money(p.price)}</strong>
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
          ))}
        </div>
        {list.length > limit * settings.page_size && (
          <button className="secondary mt-3" onClick={() => more(limit + 1)}>
            Show more
          </button>
        )}
        {!list.length && <p>No products match your search.</p>}
      </section>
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
              </div>
            ))}
          </div>
          <div className="summary">
            <h2>Subtotal {money(total)}</h2>
            <p>Stock is confirmed at payment.</p>
            <button className="primary" disabled={working} onClick={checkout}>
              {user?.email ? "Create order" : "Continue to checkout"}
            </button>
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
    <App />
  </HashRouter>,
);
