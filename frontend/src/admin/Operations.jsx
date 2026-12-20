import { Business } from "../Commerce";
import { StudioEditor } from "../Studio";
import React, { useState } from "react";
import { api, money, imageUrl } from "../store";
import {
  useData,
  params,
  date,
  Badge,
  Table,
  Pager,
  download,
  Field,
} from "./shared";
import { Printer } from "lucide-react";
function AllPages({ path, filters, run, total }) {
  return (
    <button
      disabled={!total}
      onClick={() =>
        run(async () => {
          const rows = [];
          for (let page = 0; rows.length < total; page++) {
            const { data } = await api.get(
              "/admin/" + path + "?" + params({ ...filters, page }),
            );
            if (!data.items.length) break;
            rows.push(...data.items);
          }
          download(path, rows);
        })
      }
    >
      Export CSV
    </button>
  );
}
const transitions = {
  PENDING: ["CANCELLED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: ["RETURNED"],
};
function Order({ id, back, run, revision }) {
  const [d, loading] = useData("orders/" + id, revision);
  if (loading) return loading;
  return (
    <section className="printOrder">
      <div className="bar">
        <button onClick={back}>← Orders</button>
        <h2>Order #{id}</h2>
        <button onClick={() => window.print()}>
          <Printer /> Print
        </button>
      </div>
      <p>
        {d.email} · {date(d.created_at)}
      </p>
      <div className="bar">
        Payment <Badge value={d.status} /> Fulfillment{" "}
        <Badge value={d.fulfillment} />
      </div>
      <Table
        heads={["Item", "SKU", "Qty", "Price", "Total"]}
        rows={d.lines.map((l) => [
          l.name + " " + (l.choice || ""),
          l.sku,
          l.quantity,
          money(l.price),
          money(l.quantity * l.price),
        ])}
      />
      <h2>Total {money(d.total)}</h2>
      <Business admin id={id} />
      <div className="bar">
        {transitions[d.fulfillment]?.map((next) => (
          <button
            key={next}
            onClick={() => {
              if (
                confirm(
                  "Change order #" +
                    id +
                    " to " +
                    next +
                    "? No money will move.",
                )
              )
                run(
                  () =>
                    api.post("/admin/orders/" + id, {
                      next,
                      expected: d.fulfillment,
                    }),
                  "Order updated",
                );
            }}
          >
            Mark {next.toLowerCase()}
          </button>
        ))}
      </div>
      <h3>Timeline</h3>
      <p>{date(d.created_at)} · Placed</p>
      {d.events
        .filter((e) => e.operation !== "Created")
        .map((e, i) => (
          <p key={i}>
            {date(e.happened)} · {e.operation} · {e.new_value}
          </p>
        ))}
    </section>
  );
}
export function People({ customers, run, revision, initial = "" }) {
  const [customer, setCustomer] = useState(null),
    [id, open] = useState(null),
    [page, set] = useState(0),
    [filters, change] = useState({ q: initial });
  const model = {
    model: filters,
    change: (v) => {
      change({ ...filters, ...v });
      set(0);
    },
  };
  const users = customers && !customer;
  const [d, loading] = useData(
    (users ? "customers" : "orders") +
      "?" +
      params({ ...filters, page, customer: customer?.id }),
    revision,
  );
  if (id) return <Order {...{ id, run, revision }} back={() => open(null)} />;
  function view(c) {
    setCustomer(c);
    set(0);
    change({});
  }
  return (
    <section>
      {customer && (
        <div className="bar">
          <button onClick={() => view(null)}>← Customers</button>
          <h2>{customer.email}</h2>
        </div>
      )}
      <div className="bar">
        <Field
          title={users ? "Search email" : "Order or email"}
          k="q"
          {...model}
        />
        {users ? (
          <Field title="Buyers only" type="checkbox" k="buyers" {...model} />
        ) : (
          <>
            <label>
              Status
              <select
                value={filters.state || ""}
                onChange={(e) => model.change({ state: e.target.value })}
              >
                <option value="">All statuses</option>
                {[
                  ...Object.keys(transitions),
                  "CANCELLED",
                  "RETURNED",
                  "PAID",
                  "PAYMENT_FAILED",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <Field title="From" type="date" k="from" {...model} />
            <Field title="To" type="date" k="to" {...model} />
            {d && (
              <AllPages
                path="orders"
                filters={{ ...filters, customer: customer?.id }}
                run={run}
                total={d.total}
              />
            )}
          </>
        )}
      </div>
      {loading || (
        <>
          <Table
            heads={
              users
                ? ["Customer", "Joined", "Purchases", "Spent", "Last order"]
                : [
                    "Order",
                    "Customer",
                    "Date",
                    "Payment",
                    "Fulfillment",
                    "Total",
                  ]
            }
            rows={d.items.map((x) =>
              users
                ? [
                    <button key="u" onClick={() => view(x)}>
                      {x.email}
                    </button>,
                    date(x.registered_at),
                    x.purchases || 0,
                    money(x.spent || 0),
                    x.latest ? date(x.latest) : "—",
                  ]
                : [
                    <button key="o" onClick={() => open(x.id)}>
                      #{x.id}
                    </button>,
                    x.email,
                    date(x.created_at),
                    <Badge key="p" value={x.status} />,
                    <Badge key="f" value={x.fulfillment} />,
                    money(x.total),
                  ],
            )}
          />
          <Pager {...{ page, set, total: d.total }} />
        </>
      )}
    </section>
  );
}
export function Logs({ stock = false, revision, initial = "" }) {
  const [page, set] = useState(0),
    [q, search] = useState(initial);
  const [rows, loading] = useData(
    "activity?" + params({ q, stock, page }),
    revision,
  );
  return (
    <section>
      <div className="bar">
        <h2>{stock ? "Inventory movements" : "Recent activity"}</h2>
        <input
          type="search"
          aria-label="Search log"
          placeholder="Action, entity or actor"
          value={q}
          onChange={(e) => {
            search(e.target.value);
            set(0);
          }}
        />
      </div>
      {loading || (
        <>
          <Table
            heads={[
              "When",
              "Actor",
              "Action",
              "Entity",
              "Before",
              "After",
              "Reason",
            ]}
            rows={rows.map((x) => [
              date(x.happened),
              x.actor,
              x.operation,
              x.subject,
              ...[x.previous_value, x.new_value].map((v, i) =>
                v?.length > 45 ? (
                  <details key={i}>
                    <summary>Details</summary>
                    <div className="logvalue">{v}</div>
                  </details>
                ) : (
                  v
                ),
              ),
              x.reason,
            ])}
          />
          <Pager
            page={page}
            set={set}
            total={page * 50 + rows.length + (rows.length === 50 ? 1 : 0)}
            size={50}
          />
        </>
      )}
    </section>
  );
}
export function Stock({ revision, run, initial = "" }) {
  const [q, search] = useState(initial),
    [filter, choose] = useState("All"),
    [sort, order] = useState("Low first"),
    [selected, select] = useState({}),
    [delta, amount] = useState(""),
    [reason, why] = useState("");
  const [page, set] = useState(0);
  const [result, loading] = useData(
    "stock?" + params({ q, filter, sort, page }),
    revision,
  );
  const data = result?.items || [];
  return (
    <>
      <section>
        <div className="bar">
          <input
            aria-label="Search stock"
            placeholder="Search stock or SKU"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              set(0);
            }}
          />
          {[
            [filter, choose, ["All", "LOW", "OUT", "Available", "Disabled"]],
            [sort, order, ["Low first", "High first", "Name"]],
          ].map(([v, fn, opts], i) => (
            <select
              key={i}
              aria-label={i ? "Sort stock" : "Stock filter"}
              value={v}
              onChange={(e) => {
                fn(e.target.value);
                set(0);
              }}
            >
              {opts.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          ))}
          <AllPages
            path="stock"
            filters={{ q, filter, sort }}
            run={run}
            total={result?.total}
          />
        </div>
        <Table
          heads={["", "Item", "SKU", "On hand", "Threshold", "State"]}
          rows={data.map((x) => [
            <input
              key="pick"
              type="checkbox"
              aria-label={"Adjust " + x.sku}
              checked={x.id in selected}
              onChange={() => {
                const next = { ...selected };
                if (x.id in next) delete next[x.id];
                else next[x.id] = x.version;
                select(next);
              }}
            />,
            x.name,
            x.sku,
            x.stock,
            x.threshold,
            <Badge key="s" value={x.status} />,
          ])}
        />
        {loading || <Pager page={page} set={set} total={result.total} />}
        <form
          className="bar"
          onSubmit={(e) => {
            e.preventDefault();
            if (confirm("Apply this change to all selected SKUs?"))
              run(async () => {
                await api.post("/admin/batch", {
                  versions: selected,
                  delta,
                  reason,
                  action: "ADJUST",
                });
                select({});
                amount("");
                why("");
              }, "Stock adjusted");
          }}
        >
          <label>
            Change per SKU
            <input
              required
              type="number"
              value={delta}
              placeholder="+5 or -2"
              onChange={(e) => amount(e.target.value)}
            />
          </label>
          <label>
            Reason
            <input
              required
              maxLength="240"
              value={reason}
              onChange={(e) => why(e.target.value)}
            />
          </label>
          <button className="solid" disabled={!Object.keys(selected).length}>
            Adjust {Object.keys(selected).length} selected
          </button>
        </form>
      </section>
      <Logs stock revision={revision} />
    </>
  );
}
export function Assets({ revision, run, initial = "" }) {
  const [rows, loading] = useData("media", revision),
    [q, search] = useState(initial),
    [filter, choose] = useState("All"),
    [list, toggle] = useState(false),
    [preview, show] = useState("");
  function upload(files, old) {
    const batch = [...files];
    if (!batch.length) return;
    run(async () => {
      for (const f of batch) {
        const body = new FormData();
        body.append("file", f);
        await api.post("/admin/library", body, { timeout: 60000 });
      }
      if (old) await api.delete("/admin/media/" + old);
    }, "Library updated");
  }
  if (loading) return loading;
  const data = rows.filter(
    (x) =>
      ((x.filename || "") + x.id + x.uses.join(" "))
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (filter === "All" || (filter === "Used") === !!x.uses.length),
  );
  return (
    <section>
      <StudioEditor />
      <div className="bar">
        <input
          placeholder="Search file or product"
          aria-label="Search media"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Usage"
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          <option>All</option>
          <option>Used</option>
          <option>Unused</option>
        </select>
        <button onClick={() => toggle(!list)}>
          {list ? "Grid" : "List"} view
        </button>
      </div>
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          upload(e.dataTransfer.files);
        }}
      >
        Drop images or browse files
        <input
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            upload(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {preview && (
        <div className="preview">
          <button onClick={() => show("")}>Close preview</button>
          <img src={imageUrl(preview)} alt="Full preview" />
        </div>
      )}
      {!data.length && (
        <p className="empty">
          No files here. Upload a photo or change the filter.
        </p>
      )}
      <div className={list ? "assetlist" : "assets"}>
        {data.map((x) => (
          <div key={x.id}>
            <button onClick={() => show(x.id)}>
              <img src={imageUrl(x.id)} alt={x.filename || x.id} />
            </button>
            <div>
              <strong>{x.filename || x.id}</strong>
              <small>
                JPEG ·{" "}
                {x.bytes_count
                  ? Math.ceil(x.bytes_count / 1024) + " KB"
                  : "Legacy size unknown"}
              </small>
              <small>
                {x.uses.join(", ") ||
                  (x.retained ? "Saved to library" : "Temporary · 24 h")}
              </small>
            </div>
            {!x.uses.length && (
              <div className="bar">
                <label className="replace">
                  Replace
                  <input
                    className="visually-hidden"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      if (confirm("Replace this unused image?"))
                        upload(e.target.files, x.id);
                    }}
                  />
                </label>
                <button
                  onClick={() => {
                    if (confirm("Delete this unused file?"))
                      run(
                        () => api.delete("/admin/media/" + x.id),
                        "Image deleted",
                      );
                  }}
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
