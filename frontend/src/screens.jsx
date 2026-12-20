import { Business } from "./Commerce";
import React, { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api, session, message, money, imageUrl } from "./store";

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
              <span>
                {statuses[o.status]} · {o.fulfillment}
              </span>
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
          <Business
            id={id}
            key={id + receipt.order.status}
            refresh={() =>
              api.get("/orders/" + id).then((r) => {
                setReceipt(r.data);
                refresh();
              })
            }
          />
          {receipt.items.map((l) => (
            <div className="orderrow" key={l.productId}>
              <img className="thumb" alt="" src={imageUrl(l.imageKey)} />
              <span>
                {l.quantity} × {l.name} {l.choice}
              </span>
              <b>{money(l.price * l.quantity)}</b>
            </div>
          ))}
          <div className="orderrow">
            <strong>Total</strong>
            <strong>{money(receipt.order.total)}</strong>
          </div>
          {receipt.order.status === "PAID" ||
          receipt.order.fulfillment === "CANCELLED" ||
          receipt.order.mode === "RAZORPAY_TEST" ? (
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
export { Inventory } from "./inventory";
