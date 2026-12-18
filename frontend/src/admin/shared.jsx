import React, { useEffect, useState } from "react";
import Papa from "papaparse";
import { api, message } from "../store";
import { Download, ChevronLeft, ChevronRight } from "lucide-react";
export function useData(url, revision = 0) {
  const [state, set] = useState({});
  useEffect(() => {
    if (!url) return;
    let live = true;
    const controller = new AbortController();
    const t = setTimeout(
      () =>
        api
          .get("/admin/" + url, {signal: controller.signal})
          .then((r) => {
            if (live) set({ url, data: r.data });
          })
          .catch((e) => {
            if (live) set({ url, error: message(e) });
          }),
      120,
    );
    return () => {
      live = false;
      controller.abort();
      clearTimeout(t);
    };
  }, [url, revision]);
  if (state.url !== url) return [null, <Loading />];
  return [
    state.data,
    state.error ? (
      <p role="alert" className="error">
        {state.error}
      </p>
    ) : null,
  ];
}
export function Loading() {
  return (
    <div className="skeleton" role="status">
      Loading…
    </div>
  );
}
export function date(t) {
  return t
    ? new Date(t).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Unknown";
}
export function Badge({ value }) {
  return (
    <span className={"tag " + value}>
      {value?.toLowerCase().replaceAll("_", " ")}
    </span>
  );
}
export function Table({
  heads,
  rows,
  empty = "No matches. Try another search or date range.",
}) {
  return rows.length ? (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="empty">{empty}</p>
  );
}
export function Pager({ page, set, total, size = 20 }) {
  return (
    <div className="bar foot">
      <small>
        {total != null ? total + " results · " : ""}Page {page + 1}
      </small>
      <button
        aria-label="Previous"
        disabled={!page}
        onClick={() => set(page - 1)}
      >
        <ChevronLeft />
      </button>
      <button
        aria-label="Next"
        disabled={total != null && (page + 1) * size >= total}
        onClick={() => set(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
export function csv(rows) {
  const escape = (v) =>
    typeof v === "string" && /^(?:\s*[=+@-]|[\t\r\n])/.test(v) ? "'" + v : v;
  return Papa.unparse(
    rows.map((r) =>
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, escape(v)])),
    ),
    { escapeFormulae: true },
  );
}
export function download(name, rows) {
  if (!rows.length) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF", csv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Export({ name, rows }) {
  return (
    <button disabled={!rows.length} onClick={() => download(name, rows)}>
      <Download /> Export CSV
    </button>
  );
}
export function Field({ title, model, change, k, type = "text", ...props }) {
  const check = type === "checkbox";
  return (
    <label className={check ? "check" : ""}>
      {title}
      <input
        type={type}
        {...(check ? { checked: !!model[k] } : { value: model[k] ?? "" })}
        onChange={(e) =>
          change({ [k]: check ? e.target.checked : e.target.value })
        }
        {...props}
      />
    </label>
  );
}
export const params = (obj) =>
  new URLSearchParams(
    Object.entries(obj).filter(([, v]) => v !== "" && v != null),
  ).toString();
