import React, { useEffect, useState } from "react";
import { api, message, money } from "./store";

function useRows(url, revision = 0) {
  const [data, set] = useState(null),
    [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    api
      .get(url)
      .then((r) => {
        if (live) set(r.data);
      })
      .catch((e) => {
        if (live) fail(message(e));
      });
    return () => {
      live = false;
    };
  }, [url, revision]);
  return [data, error];
}
function fields(data, patch, names) {
  return names.map(([k, label, type = "text", pattern]) => (
    <label key={k}>
      {label}
      <input
        type={type}
        required={!["line2", "url", "eta", "product", "category"].includes(k)}
        pattern={pattern}
        min={type === "number" ? 0 : undefined}
        step={type === "number" ? "0.01" : undefined}
        value={data[k] ?? ""}
        onChange={(e) => patch({ ...data, [k]: e.target.value || null })}
      />
    </label>
  ));
}
export function Addresses({ select, value }) {
  const [version, bump] = useState(0),
    [draft, edit] = useState({}),
    [err, fail] = useState("");
  const [rows, error] = useRows("/addresses", version);
  useEffect(() => {
    if (select && rows && !rows.some((a) => a.id === value))
      select(rows.find((a) => a.preferred)?.id || null);
  }, [rows, select, value]);
  async function change(id) {
    try {
      if (id) await api.delete("/addresses/" + id);
      else await api.post("/addresses", draft);
      bump(version + 1);
      edit({});
      fail("");
    } catch (e) {
      fail(message(e));
    }
  }
  return (
    <section>
      <h3>Delivery · India</h3>
      {rows?.map((r) => {
        const a = JSON.parse(r.details);
        return (
          <div key={r.id}>
            <label>
              {select && (
                <input
                  type="radio"
                  name="address"
                  checked={value === r.id}
                  onChange={() => select(r.id)}
                />
              )}{" "}
              {a.recipient} · {a.line1}, {a.city} {a.pin}{" "}
              {r.preferred ? "★" : ""}
            </label>{" "}
            <button
              className="plain"
              onClick={() => edit({ ...a, id: r.id, preferred: r.preferred })}
            >
              Edit
            </button>{" "}
            <button className="plain" onClick={() => change(r.id)}>
              Delete
            </button>
          </div>
        );
      })}
      <details key={draft.id || "new"} open={!!draft.id}>
        <summary>{draft.id ? "Edit" : "Add"} address</summary>
        <form
          className="formgrid"
          onSubmit={(e) => {
            e.preventDefault();
            change();
          }}
        >
          {fields(draft, edit, [
            ["recipient", "Recipient"],
            ["phone", "Mobile", "tel", "[6-9][0-9]{9}"],
            ["line1", "Address line 1"],
            ["line2", "Address line 2"],
            ["city", "City"],
            ["state", "State"],
            ["pin", "PIN code", "text", "[1-9][0-9]{5}"],
          ])}
          <label>
            <input
              type="checkbox"
              checked={!!draft.preferred}
              onChange={(e) => edit({ ...draft, preferred: e.target.checked })}
            />{" "}
            Default address
          </label>
          <button className="secondary">Save address</button>
        </form>
      </details>
      {err || error}
    </section>
  );
}
export function CheckoutExtras({ list, cart, checkout, working }) {
  const [code, type] = useState(""),
    [quote, set] = useState(null),
    [addressId, select] = useState(null),
    [error, fail] = useState("");
  const items = list.map((p) => ({ productId: p.id, quantity: cart[p.id] }));
  const sig = JSON.stringify(items),
    active = quote?.sig === sig ? quote : null;
  async function apply() {
    try {
      const r = await api.post("/quote", {
        requestKey: crypto.randomUUID(),
        items,
        coupon: code,
      });
      set({ ...r.data, sig, code });
      fail("");
    } catch (e) {
      set(null);
      fail(message(e));
    }
  }
  return (
    <>
      <Addresses {...{ select, value: addressId }} />
      <div className="my-3">
        <input
          style={{ width: "60%" }}
          aria-label="Coupon"
          placeholder="Coupon code"
          value={code}
          onChange={(e) => {
            type(e.target.value.toUpperCase());
            set(null);
          }}
        />
        <button
          className="secondary"
          disabled={!code}
          onClick={() => (active ? set(null) : apply())}
        >
          {active ? "Remove" : "Apply"}
        </button>
        {active && (
          <p>
            Saved {money(active.discount)} · Pay {money(active.total)}
          </p>
        )}
        {error}
      </div>
      <button
        className="primary"
        disabled={working}
        onClick={() => checkout({ coupon: active?.code, addressId })}
      >
        Create order
      </button>
    </>
  );
}
export function Reviews({ id, user }) {
  const [page, turn] = useState(0),
    [sort, order] = useState("recent"),
    [notice, tell] = useState("");
  const [data] = useRows(
    "/ratings/" + id + "?page=" + page + "&sort=" + sort,
    notice,
  );
  async function submit(e) {
    e.preventDefault();
    try {
      if (e.nativeEvent.submitter.value === "delete")
        await api.delete("/reviews/" + id);
      else
        await api.put(
          "/reviews/" + id,
          Object.fromEntries(new FormData(e.target)),
        );
      tell("Review updated. New submissions require approval.");
    } catch (x) {
      tell(message(x));
    }
  }
  return (
    <section className="panel">
      <h2>
        Reviews ·{" "}
        {data?.quantity
          ? Number(data.rating).toFixed(1) + " ★ (" + data.quantity + ")"
          : "No ratings yet"}
      </h2>
      <button
        className="plain"
        onClick={() => {
          order(sort === "top" ? "recent" : "top");
          turn(0);
        }}
      >
        {sort === "top" ? "Most recent" : "Highest first"}
      </button>
      {data?.reviews.map((r, i) => (
        <p key={i}>
          {r.stars} ★ · Verified purchase
          <br />
          {r.body}
        </p>
      ))}
      {page > 0 && <button onClick={() => turn(page - 1)}>Previous</button>}
      {data?.quantity > (page + 1) * 10 && (
        <button onClick={() => turn(page + 1)}>Next</button>
      )}
      {user?.email && (
        <details>
          <summary>Write or update your review</summary>
          <form className="formgrid" onSubmit={submit}>
            <input
              aria-label="Stars"
              type="number"
              required
              min="1"
              max="5"
              name="stars"
            />
            <textarea
              aria-label="Review text"
              name="body"
              required
              maxLength={1000}
            />
            <button className="secondary">Submit review</button>
            <button className="plain" formNoValidate value="delete">
              Delete my review
            </button>
            {notice}
          </form>
        </details>
      )}
    </section>
  );
}
export function Business({ id, admin = false, refresh }) {
  const [rev, bump] = useState(0),
    [err, fail] = useState(""),
    [shipping, edit] = useState({}),
    [amount, set] = useState(""),
    [busy, block] = useState(false);
  const [o, error] = useRows("/orders/" + id + "/business", rev);
  async function run(fn) {
    block(true);
    fail("");
    try {
      await fn();
      bump((v) => v + 1);
      if (refresh) await refresh();
    } catch (e) {
      fail(message(e));
    } finally {
      block(false);
    }
  }
  if (!o) return error;
  const test = o.mode_name === "RAZORPAY_TEST",
    paid = o.status === "PAID",
    base = "/orders/" + id;
  const a = o.delivery && JSON.parse(o.delivery),
    s = o.shipment && JSON.parse(o.shipment);
  async function pay() {
    const { data } = await api.post(base + "/gateway");
    if (!window.Razorpay)
      await new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = "https://checkout.razorpay.com/v1/checkout.js";
        el.onload = resolve;
        el.onerror = reject;
        document.head.append(el);
      });
    new window.Razorpay({
      ...data,
      name: "CartMint TEST",
      handler: (r) =>
        run(() =>
          api.post(base + "/verify", {
            payment: r.razorpay_payment_id,
            signature: r.razorpay_signature,
          }),
        ),
      modal: {
        ondismiss: () => fail("Checkout closed. Check status before retrying."),
      },
    }).open();
  }
  const path = [
    "PENDING",
    "CONFIRMED",
    "PROCESSING",
    "SHIPPED",
    "DELIVERED",
    "RETURNED",
  ];
  return (
    <fieldset disabled={busy} className="formgrid">
      <b>
        {test ? "Razorpay TEST" : "Simulated demo"} · {o.status}
      </b>
      <div>
        {o.fulfillment === "CANCELLED"
          ? "Placed → Cancelled"
          : o.fulfillment === "REVIEW"
            ? "Late capture · refund review required"
            : path.slice(0, path.indexOf(o.fulfillment) + 1).map((x, i) => (
                <span key={x}>
                  {i ? " → " : ""}
                  {
                    [
                      "Placed",
                      "Payment confirmed",
                      "Processing",
                      "Shipped",
                      "Delivered",
                      "Returned",
                    ][i]
                  }
                </span>
              ))}
      </div>
      {a && (
        <p>
          {[
            a.recipient,
            a.phone,
            a.line1,
            a.line2,
            a.city,
            a.state,
            a.pin,
            "India",
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
      )}
      {s && (
        <p>
          {s.courier} · {s.number} {s.eta}{" "}
          {s.url && (
            <a href={s.url} rel="noreferrer" target="_blank">
              Track delivery
            </a>
          )}
        </p>
      )}
      {o.coupon && (
        <p>
          {o.coupon} · Saved {money(o.discount)}
        </p>
      )}
      {paid && <a href={"/api" + base + "/invoice"}>Download PDF invoice</a>}
      {o.refunds.map((r, i) => (
        <span key={i}>
          Refund {money(r.amount)} · {r.state}
        </span>
      ))}
      {test && !admin && !paid && o.fulfillment === "PENDING" && (
        <>
          <button className="primary" onClick={() => run(pay)}>
            Pay with Razorpay TEST
          </button>
          <button
            className="plain"
            onClick={() => run(() => api.post(base + "/reconcile"))}
          >
            Check payment status
          </button>
        </>
      )}
      {admin && paid && (
        <>
          <details>
            <summary>Shipment details</summary>
            <form
              className="formgrid"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => api.put("/admin" + base + "/shipping", shipping));
              }}
            >
              {fields(shipping, edit, [
                ["courier", "Courier"],
                ["number", "Tracking number"],
                ["url", "Tracking URL", "url"],
                ["eta", "Estimated delivery", "date"],
              ])}
              <button>Save shipment</button>
            </form>
          </details>
          <details>
            <summary>Refund · {money(o.total - o.refunded)} remaining</summary>
            <input
              aria-label="Refund amount"
              type="number"
              min=".01"
              step=".01"
              value={amount}
              onChange={(e) => set(e.target.value)}
            />
            <button
              disabled={!amount}
              onClick={() => {
                if (confirm("Record " + money(amount) + " refund?"))
                  run(async () => {
                    const pending = "cm.refund."+id+"."+Number(amount);
                    const key=sessionStorage.getItem(pending)||crypto.randomUUID();
                    sessionStorage.setItem(pending,key);
                    await api.post("/admin" + base + "/refund", {key, amount});
                    sessionStorage.removeItem(pending);
                    set("");
                  });
              }}
            >
              Record refund
            </button>
            {test && (
              <button
                onClick={() =>
                  run(() => api.post("/admin" + base + "/refunds/sync"))
                }
              >
                Submit or reconcile test refunds
              </button>
            )}
          </details>
        </>
      )}
      {err && <p role="alert">{err}</p>}
    </fieldset>
  );
}
export function Promotions({ revision, run, reviews }) {
  const [rows] = useRows(
    reviews ? "/admin/reviews" : "/admin/coupons",
    revision,
  );
  const [d, set] = useState({
    active: true,
    minimum: 0,
    cap: 0,
    perUser: 1,
    quota: 100,
  });
  if (reviews)
    return (
      <section>
        {rows?.map((r) => (
          <p key={r.owner_id + "-" + r.product_id}>
            Product #{r.product_id} · {r.stars} ★ {r.body}{" "}
            <button
              onClick={() =>
                run(
                  () =>
                    api.put(
                      "/admin/reviews/" +
                        r.product_id +
                        "/" +
                        r.owner_id +
                        "?approved=" +
                        !r.approved,
                    ),
                  "Review updated",
                )
              }
            >
              {r.approved ? "Hide" : "Approve"}
            </button>
          </p>
        ))}
        {!rows?.length && "No reviews yet."}
      </section>
    );
  return (
    <section>
      <div className="bar">
        {rows?.map((c) => (
          <button
            key={c.code}
            onClick={() =>
              set({
                ...c,
                percent: c.percent_off,
                perUser: c.per_user,
                product: c.product_id,
                category: c.category_id,
              })
            }
          >
            {c.code} · {c.active ? "Active" : "Inactive"}
          </button>
        ))}
      </div>
      <form
        className="formgrid"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => api.post("/admin/coupons", d), "Coupon saved");
        }}
      >
        {fields(d, set, [
          ["code", "Coupon code", "text", "[A-Z0-9_]{1,32}"],
          ["amount", "Value", "number"],
          ["minimum", "Minimum INR", "number"],
          ["cap", "Maximum savings INR (0 unlimited)", "number"],
          ["starts", "Starts", "date"],
          ["ends", "Expires", "date"],
          ["quota", "Total uses", "number"],
          ["perUser", "Uses per customer", "number"],
          ["product", "Eligible product ID", "number"],
          ["category", "Eligible category ID", "number"],
        ])}
        {["percent", "active"].map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={!!d[k]}
              onChange={(e) => set({ ...d, [k]: e.target.checked })}
            />
            {k}
          </label>
        ))}
        <button className="solid">Save coupon</button>
      </form>
    </section>
  );
}
