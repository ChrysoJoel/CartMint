import React, { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { reportUnexpected } from "./monitoring";
import { api, session, message, money } from "./store";

function ErrorBox({ error }) {
  return error ? (
    <div role="alert" className="error">
      {error}
    </div>
  ) : null;
}
function SignInLink() {
  return (
    <div className="panel">
      <Link to="/account">Sign in to view your account</Link>
    </div>
  );
}
export function Account({ onUser, demo }) {
  const [signup, setSignup] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [params] = useSearchParams(),
    navigate = useNavigate();
  const destination = params.get("next") === "cart" ? "/cart" : "/";
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget),
      email = fields.get("email"),
      password = fields.get("password");
    try {
      if (signup) await api.post("/register", { email, password });
      else
        await api.post(
          "/login",
          new URLSearchParams({ username: email, password }),
        );
      onUser(await session());
      navigate(destination);
    } catch (e) {
      setError(
        e.response?.status === 401
          ? "Email or password is incorrect."
          : message(e),
      );
    } finally {
      setBusy(false);
    }
  }
  async function enterDemo() {
    setBusy(true);
    setError("");
    try {
      await demo();
      navigate(destination);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page narrow">
      <h1>{signup ? "Create an account" : "Welcome back"}</h1>
      <form className="panel formgrid" onSubmit={submit}>
        <label>
          Email
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            minLength={signup ? 10 : 1}
            autoComplete={signup ? "new-password" : "current-password"}
          />
        </label>
        {signup && <small>Use at least 10 characters.</small>}
        <ErrorBox error={error} />
        <button className="primary" disabled={busy}>
          {signup ? "Create account" : "Sign in"}
        </button>
        <button
          className="secondary"
          type="button"
          onClick={enterDemo}
          disabled={busy}
        >
          Try demo
        </button>
      </form>
      <button
        className="plain"
        onClick={() => {
          setSignup(!signup);
          setError("");
        }}
      >
        {signup ? "Already registered? Sign in" : "New here? Create an account"}
      </button>
    </div>
  );
}
const statuses = {
  PENDING: "Awaiting payment",
  PAID: "Paid",
  PAYMENT_FAILED: "Payment failed",
};
export function OrderHistory({ user }) {
  const [orders, setOrders] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    if (user?.email)
      api
        .get("/orders")
        .then((r) => setOrders(r.data))
        .catch((e) => setError(message(e)));
  }, [user?.email]);
  if (!user?.email) return <SignInLink />;
  return (
    <div className="page">
      <h1>Your orders</h1>
      <ErrorBox error={error} />
      <div className="panel">
        {orders === null ? (
          !error && "Loading orders…"
        ) : !orders.length ? (
          <p>
            No orders yet. <Link to="/">Explore the shop</Link>
          </p>
        ) : (
          orders.map((o) => (
            <Link className="orderrow" key={o.id} to={"/orders/" + o.id}>
              <strong>Order #{o.id}</strong>
              <span>{statuses[o.status]}</span>
              <b>{money(o.total)} →</b>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
export function OrderDetail({ user, refresh }) {
  const { id } = useParams(),
    [receipt, setReceipt] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setReceipt(null);
    setError("");
    if (user?.email)
      api
        .get("/orders/" + id)
        .then((r) => {
          if (active) setReceipt(r.data);
        })
        .catch((e) => {
          if (active) setError(message(e));
        });
    return () => {
      active = false;
    };
  }, [id, user?.email]);
  async function pay(outcome) {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/orders/" + id + "/payments", {
        outcome,
      });
      setReceipt(data);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (!user?.email) return <SignInLink />;
  return (
    <div className="page narrow">
      <Link to="/orders">← Order history</Link>
      <h1>Order #{id}</h1>
      <ErrorBox error={error} />
      {receipt ? (
        <div className="panel">
          <p className="state">{statuses[receipt.order.status]}</p>
          {receipt.items.map((l) => (
            <div className="orderrow" key={l.productId}>
              <span>
                {l.quantity} × {l.name}
              </span>
              <b>{money(l.price * l.quantity)}</b>
            </div>
          ))}
          <div className="orderrow">
            <strong>Total</strong>
            <strong>{money(receipt.order.total)}</strong>
          </div>
          {receipt.order.status === "PAID" ? (
            <Link to="/">Continue shopping →</Link>
          ) : (
            <div className="pay">
              <h2>Simulated payment</h2>
              <p>Choose an outcome to test checkout. No money moves.</p>
              <button
                className="primary"
                disabled={busy}
                onClick={() => pay("SUCCESS")}
              >
                {receipt.order.status === "PAYMENT_FAILED"
                  ? "Retry payment"
                  : "Pay"}{" "}
                {money(receipt.order.total)}
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => pay("FAIL")}
              >
                Simulate failure
              </button>
            </div>
          )}
        </div>
      ) : (
        !error && <p>Loading order…</p>
      )}
    </div>
  );
}
const blank = {
  name: "",
  category: "Workspace",
  description: "",
  price: "",
  stock: 0,
  imageKey: "lamp",
};
export function Inventory({ user, products, refresh }) {
  const [draft, setDraft] = useState({ ...blank }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState("");
  if (user?.role !== "ADMIN")
    return <div className="panel">Administrator access required.</div>;
  function edit(p) {
    setDraft({ ...p });
    setError("");
    setSaved("");
  }
  function field(key) {
    return {
      value: draft[key],
      onChange: (e) => setDraft({ ...draft, [key]: e.target.value }),
    };
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const data = {
        ...draft,
        price: Number(draft.price),
        stock: Number(draft.stock),
      };
      if (draft.id) await api.put("/admin/products/" + draft.id, data);
      else await api.post("/admin/products", data);
      await refresh();
      setDraft({ ...blank });
      setSaved("Inventory saved.");
    } catch (ex) {
      setError(message(ex));
      await refresh().catch(reportUnexpected);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <h1>Inventory</h1>
      <div className="adminGrid">
        <div className="panel">
          <button className="secondary" onClick={() => edit(blank)}>
            New product
          </button>
          {products.map((p) => (
            <button key={p.id} className="inventoryRow" onClick={() => edit(p)}>
              <strong>{p.name}</strong>
              <span>{p.stock} in stock</span>
            </button>
          ))}
        </div>
        <form className="panel formgrid" onSubmit={save}>
          <h2>{draft.id ? "Edit product" : "New product"}</h2>
          <label>
            Name
            <input required maxLength={120} {...field("name")} />
          </label>
          <label>
            Category
            <input required maxLength={60} {...field("category")} />
          </label>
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
            <input
              type="number"
              required
              min="0"
              step="1"
              {...field("stock")}
            />
          </label>
          <label>
            Product image
            <select {...field("imageKey")}>
              {["notebooks", "lamp", "tote", "cup", "pens", "flask"].map(
                (k) => (
                  <option key={k}>{k}</option>
                ),
              )}
            </select>
          </label>
          <ErrorBox error={error} />
          {saved && <p role="status">{saved}</p>}
          <button className="primary" disabled={busy}>
            Save product
          </button>
        </form>
      </div>
    </div>
  );
}
