import "./monitoring";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  HashRouter,
  Link,
  NavLink,
  Routes,
  Route,
  useNavigate,
} from "react-router-dom";
import "bootstrap/dist/css/bootstrap.min.css";
import "./style.css";
import { api, session, money, message, read, imageUrl } from "./store";
import { Account, OrderDetail, OrderHistory, Inventory } from "./screens";

function App() {
  const [user, setUser] = useState(null),
    [products, setProducts] = useState([]),
    [ready, setReady] = useState(false);
  const [cart, setCart] = useState(() => read("cm.cart", {})),
    [notice, setNotice] = useState(""),
    [loadingError, setLoadingError] = useState("");
  const [working, setWorking] = useState(false);
  const gate = useRef(false),
    navigate = useNavigate();
  const refresh = useCallback(async () => {
    const { data } = await api.get("/products");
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
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  return (
    <>
      <header>
        <div className="wrap navrow">
          <Link className="brand" to="/">
            <span className="sprout" aria-hidden="true" />
            CartMint
          </Link>
          <nav aria-label="Main navigation">
            <NavLink end to="/">
              Shop
            </NavLink>
            {user?.email && <NavLink to="/orders">Orders</NavLink>}
            {user?.role === "ADMIN" && <NavLink to="/admin">Inventory</NavLink>}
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
              path="/"
              element={
                <Shop
                  {...{ products, cart, change, user, working }}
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
              path="/admin"
              element={<Inventory {...{ user, products, refresh }} />}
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
        CartMint <span>Everyday goods · Prices in INR</span>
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
function Shop({ products, cart, change, user, demo, working, notify }) {
  const [category, setCategory] = useState("All"),
    [query, setQuery] = useState("");
  const list = products.filter(
    (p) =>
      (category === "All" || p.category === category) &&
      p.name.toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Everyday
            <br />
            <em>essentials.</em>
          </h1>
          <p>Desk goods, stationery, and daily carry.</p>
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
      <section id="collection">
        <div className="sectionTop">
          <h2>The collection</h2>
          <input
            aria-label="Search products"
            type="search"
            placeholder="Search products"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="filters">
          {["All", ...new Set(products.map((p) => p.category))].map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              className={category === c ? "chosen" : ""}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="grid">
          {list.map((p) => (
            <article key={p.id}>
              <div className="productImage">
                <img src={imageUrl(p.imageKey)} alt={p.name} />
              </div>
              <div className="category">{p.category}</div>
              <div className="productTitle">
                <h3>{p.name}</h3>
                <strong>{money(p.price)}</strong>
              </div>
              <p>{p.description}</p>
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
            </article>
          ))}
        </div>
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
                  <small>{money(p.price)} each</small>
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
  <HashRouter>
    <App />
  </HashRouter>,
);
