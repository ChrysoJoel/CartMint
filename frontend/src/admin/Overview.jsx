import React, { useState } from "react";
import {
  IndianRupee,
  ShoppingBag,
  Users,
  Package,
  ArrowUpRight,
} from "lucide-react";
import { useData, Badge, Table, Export, date } from "./shared";
import { money, imageUrl } from "../store";
const iso = (d) => d.toISOString().slice(0, 10);
function days(n) {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() - n);
  return iso(day);
}
function Chart({ rows, metric, from, to }) {
  const lookup = new Map(
    rows.map((r) => [String(r.sale_day).slice(0, 10), Number(r[metric])]),
  );
  const count = 1 + Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
  const stride = Math.max(1, Math.ceil(count / 56)),
    points = [];
  for (let i = 0; i < count; i += stride) {
    let value = 0;
    const day = (j) => iso(new Date(Date.parse(from) + j * 86400000));
    for (let j = i; j < Math.min(i + stride, count); j++)
      value += lookup.get(day(j)) || 0;
    points.push({ day: day(i), value });
  }
  const max = Math.max(1, ...points.map((p) => p.value));
  return (
    <>
      <div className="plot" aria-label="Trend by date">
        {points.map((p) => (
          <div
            key={p.day}
            className="column"
            tabIndex="0"
            aria-label={p.day + " · " + p.value}
          >
            <div style={{ height: (100 * p.value) / max + "%" }} />
            <span>
              {p.day}
              <br />
              {metric === "revenue" ? money(p.value) : p.value}
            </span>
          </div>
        ))}
        {!rows.length && <small>No activity in this period</small>}
      </div>
      <div className="axis">
        <span>{from}</span>
        <span>{stride}-day totals · UTC</span>
        <span>{to}</span>
      </div>
    </>
  );
}
export function Overview({ go, analytics, revision }) {
  const [period, periodSet] = useState("30"),
    [start, setStart] = useState(days(29)),
    [end, setEnd] = useState(days(0)),
    [metric, setMetric] = useState("revenue");
  const from =
      period === "custom"
        ? start
        : period === "year"
          ? days(0).slice(0, 4) + "-01-01"
          : days(+period - 1),
    to = period === "custom" ? end : days(0);
  const [d, loading] = useData("reports?from=" + from + "&to=" + to, revision);
  const chart = d && (metric === "quantity" ? d.growth : d.daily);
  return (
    <>
      <div className="bar">
        <span className="eyeline">
          Demo and test only · Orders placed in UTC
        </span>
        <select
          aria-label="Period"
          value={period}
          onChange={(e) => periodSet(e.target.value)}
        >
          {[
            ["1", "Today"],
            ["7", "Last 7 days"],
            ["30", "Last 30 days"],
            ["90", "Last 90 days"],
            ["year", "This year"],
            ["custom", "Custom range"],
          ].map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        {period === "custom" && (
          <>
            <input
              aria-label="Start date"
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
            <input
              aria-label="End date"
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </>
        )}
        {d && <Export name="sales" rows={chart} />}{analytics && !!d?.breakdown?.length && <Export name="settlement" rows={d.breakdown} />}
      </div>
      {loading || (
        <>
          {d.breakdown?.map((b) => (
            <section key={b.mode_name}>
              <b>{b.mode_name}</b> · Gross {money(b.gross)} · Discounts{" "}
              {money(b.discounts)} · Refunds {money(b.refunds)} · Net{" "}
              {money(b.net)} · Cancelled {b.cancelled} · Returned {b.returned} ·
              Pending {b.pending} · Failed {b.failed}
            </section>
          ))}
          <div className="kpis">
            {[
              [IndianRupee, "Net sales", money(d.revenue), "Paid orders only"],
              [ShoppingBag, "Orders", d.orders_count, d.pending + " pending"],
              [
                Users,
                "Customers",
                d.customers,
                d.growth.reduce((a, r) => a + Number(r.quantity), 0) +
                  " new in period",
              ],
              [
                Package,
                "Products",
                d.products,
                d.active + " published & visible",
              ],
            ].map(([Icon, title, v, n]) => (
              <section key={title}>
                <div className="bar">
                  <Icon />
                  {title}
                </div>
                <strong>{v}</strong>
                <small>{n}</small>
              </section>
            ))}
          </div>
          <div className="duo">
            <section>
              <div className="bar">
                <h2>Performance</h2>
                <select
                  aria-label="Metric"
                  value={metric}
                  onChange={(e) => setMetric(e.target.value)}
                >
                  <option value="revenue">Paid sales</option>
                  <option value="orders_count">Orders</option>
                  <option value="quantity">New customers</option>
                </select>
              </div>
              <small>Average paid order · {money(d.average_value)}</small>
              <Chart {...{ rows: chart, metric, from, to }} />
            </section>
            <section>
              <div className="bar">
                <h2>Stock alerts</h2>
                <button
                  onClick={() => go("inventory")}
                  aria-label="Open inventory"
                >
                  <ArrowUpRight />
                </button>
              </div>
              <small>
                {d.low_count} low · {d.empty_count} out of stock
              </small>
              <div className="alertList">
                {d.alerts.map((x) => (
                  <div key={x.sku} className="bar line">
                    <img src={imageUrl(x.image_key)} alt="" />
                    <div>
                      {x.name}
                      <small>{x.sku}</small>
                    </div>
                    <Badge value={x.stock ? x.stock + " left" : "OUT"} />
                  </div>
                ))}
                {!d.alerts.length && (
                  <p className="empty">
                    No stock alerts. Set thresholds in Inventory.
                  </p>
                )}
              </div>
            </section>
          </div>
          {!analytics && (
            <section>
              <div className="bar">
                <h2>Recent orders</h2>
                <button onClick={() => go("orders")}>
                  View orders <ArrowUpRight />
                </button>
              </div>
              <Table
                heads={["Order", "Placed", "Payment", "Fulfillment", "Total"]}
                rows={d.recent.map((x) => [
                  "#" + x.id,
                  date(x.created_at),
                  <Badge key="p" value={x.status} />,
                  <Badge key="f" value={x.fulfillment} />,
                  money(x.total),
                ])}
              />
            </section>
          )}
          <div className="duo equal">
            {[
              ["Best sellers", d.best],
              ["Category performance", d.categories],
            ].map(([label, list]) => (
              <section key={label}>
                <div className="bar">
                  <h2>{label}</h2>
                  {analytics && <Export name={label} rows={list} />}
                </div>
                <Table
                  heads={["Name", "Units", "Sales"]}
                  rows={list.map((r) => [
                    r.name + (r.choice ? " · " + r.choice : ""),
                    r.units,
                    money(r.revenue),
                  ])}
                />
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
