import { Promotions } from "../Commerce";
import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Box,
  Shapes,
  Tags,
  Warehouse,
  ShoppingBag,
  Users,
  Images,
  ChartNoAxesCombined,
  History,
  Settings,
  ArrowUpRight,
  LogOut,
  Menu,
  Search,
  Moon,
  Sun,
  ChevronRight,
} from "lucide-react";
import { api, message, imageUrl } from "../store";
import { Field, useData } from "./shared";
import { Overview } from "./Overview";
import { People, Stock, Assets, Logs } from "./Operations";
import { Gallery, Inventory } from "../inventory";
import "./admin.css";
const modules = [
  ["Overview", LayoutDashboard],
  ["Products", Box],
  ["Categories", Shapes],
  ["Brands", Tags],
  ["Inventory", Warehouse],
  ["Orders", ShoppingBag],
  ["Customers", Users],
  ["Media Library", Images],
  ["Analytics", ChartNoAxesCombined],
  ["Activity Logs", History],
  ["Coupons", Settings],
  ["Reviews", Settings],
  ["Settings", Settings],
];
const slug = (t) => t.split(" ")[0].toLowerCase();
const fresh = { name: "", visible: true, archived: false, description: "" };
function Store({ brands, settings, revision, run, go, initial }) {
  const [data, loading] = useData("brands", revision);
  const [model, update] = useState(
      brands ? fresh : { ...settings, pageSize: settings.page_size },
    ),
    [q, search] = useState(initial);
  const change = (v) => update((m) => ({ ...m, ...v }));
  const f = (title, k, type, props) => (
    <Field {...{ model, change, title, k, type, ...props }} />
  );
  if (loading) return loading;
  return (
    <div className="duo equal">
      <section>
        <form
          className="formgrid"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              async () => {
                if (brands) {
                  await api.post("/admin/brands", model);
                  update(fresh);
                } else {
                  await api.put("/admin/settings", model);
                  change({ version: model.version + 1 });
                }
              },
              brands ? "Brand saved" : "Settings saved",
            );
          }}
        >
          <h2>
            {brands ? (model.id ? "Edit brand" : "New brand") : "Store details"}
          </h2>
          {f(brands ? "Brand name" : "Store name", "name", "text", {
            required: true,
          })}
          {f("Description", "description")}
          <Gallery
            single
            run={run}
            label="Logo"
            items={model.logo ? [model.logo] : []}
            onChange={(list) => change({ logo: list[0] || null })}
          />
          {brands ? (
            <div className="bar">
              {f("Visible", "visible", "checkbox")}
              {f("Archived", "archived", "checkbox")}
            </div>
          ) : (
            <>
              {f("Contact email", "contact", "email")}
              {f("Support information", "support")}
              {f("Default low-stock threshold", "threshold", "number", {
                required: true,
                min: 0,
              })}
              {f("Products per page", "pageSize", "number", {
                min: 1,
                max: 100,
                required: true,
              })}
            </>
          )}
          <button className="solid">
            Save {brands ? "brand" : "settings"}
          </button>
        </form>
      </section>
      {brands ? (
        <section>
          <div className="bar">
            <h2>Brands</h2>
            <button onClick={() => update(fresh)}>New brand</button>
          </div>
          <input
            placeholder="Search brands"
            aria-label="Search brands"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {!data.length && (
            <p className="empty">Create a brand to assign it to products.</p>
          )}
          {data
            .filter((x) => x.name.toLowerCase().includes(q.toLowerCase()))
            .map((x) => (
              <button className="rowbtn" key={x.id} onClick={() => update(x)}>
                {x.logo && (
                  <img className="thumb" src={imageUrl(x.logo)} alt="" />
                )}
                {x.name} · {x.quantity} products ·{" "}
                {x.archived ? "Archived" : x.visible ? "Visible" : "Hidden"}
              </button>
            ))}
        </section>
      ) : (
        <section>
          <h2>Featured collections</h2>
          <p>
            Use the Featured checkbox on products and categories to prioritize
            them on the storefront.
          </p>
          <div className="bar">
            <button onClick={() => go("products")}>Manage products</button>
            <button onClick={() => go("categories")}>Manage categories</button>
          </div>
          <small>Credentials are managed outside the dashboard.</small>
        </section>
      )}
    </div>
  );
}
export function Admin({ refresh, settings, logout, user }) {
  const location = useLocation(),
    navigate = useNavigate(),
    current = location.pathname.split("/")[2] || "overview";
  const [compact, collapse] = useState(false),
    [dark, theme] = useState(() => localStorage.getItem("cm.theme") === "dark"),
    [text, search] = useState(""),
    [notice, tell] = useState(""),
    [revision, bump] = useState(0),
    [busy, block] = useState(false);
  const input = useRef(null);
  const initial = new URLSearchParams(location.search).get("q") || "";
  function go(section, q = "") {
    navigate("/admin/" + section + (q ? "?q=" + encodeURIComponent(q) : ""));
    search("");
    if (window.innerWidth < 901) collapse(false);
  }
  const title = modules.find(([t]) => slug(t) === current)?.[0] || "Overview";
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key === "Escape") {
        search("");
        collapse(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => tell(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  async function run(fn, msg) {
    if (busy) return;
    block(true);
    try {
      await fn();
      if (msg) {
        tell(msg);
        bump((x) => x + 1);
        await refresh();
      }
    } catch (e) {
      tell(message(e));
    } finally {
      block(false);
    }
  }
  const props = { revision, go, run, initial, user, settings, refresh };
  return (
    <div
      className={
        "console " + (dark ? "night " : "") + (compact ? "compact" : "")
      }
    >
      <aside>
        <Link to="/admin" className="wordmark">
          <span className="sprout" /> <b>CartMint</b>
        </Link>
        <small>Workspace</small>
        {modules.map(([t, Icon], i) => (
          <React.Fragment key={t}>
            {i === 8 && <small>Insights & tools</small>}
            <button
              aria-current={title === t ? "page" : undefined}
              title={t}
              aria-label={t}
              onClick={() => go(slug(t))}
            >
              <Icon />
              <span>{t}</span>
            </button>
          </React.Fragment>
        ))}
        <div className="bottom">
          <Link to="/" aria-label="View Store">
            <ArrowUpRight />
            <span>View Store</span>
          </Link>
          <button aria-label="Sign out" onClick={logout}>
            <LogOut />
            <span>Sign out</span>
          </button>
        </div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <button
            aria-label="Toggle sidebar"
            onClick={() => collapse(!compact)}
          >
            <Menu />
          </button>
          <div className="trail">
            <Link to="/admin">Admin</Link>
            <ChevronRight />
            {title}
          </div>
          <div className="global">
            <Search />
            <input
              ref={input}
              type="search"
              value={text}
              placeholder="Search admin…"
              aria-label="Global search"
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && text) go("products", text);
              }}
            />
            <kbd>⌘ K</kbd>
            {text && (
              <div className="results">
                {modules
                  .filter(([t]) => t.toLowerCase().includes(text.toLowerCase()))
                  .map(([t]) => (
                    <button key={t} onClick={() => go(slug(t))}>
                      Open {t}
                    </button>
                  ))}
                {[
                  "Products",
                  "Orders",
                  "Customers",
                  "Categories",
                  "Brands",
                  "Inventory",
                  "Media",
                  "Activity",
                ].map((t) => (
                  <button key={t} onClick={() => go(slug(t), text)}>
                    Search {t} for “{text}”
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            aria-label="Switch theme"
            onClick={() => {
              theme(!dark);
              localStorage.setItem("cm.theme", dark ? "light" : "dark");
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <span className="avatar" title={user.email}>
            {user.email[0].toUpperCase()}
          </span>
        </div>
        <main key={location.key}>
          <div className="bar">
            <h1>{title}</h1>
            {current === "overview" && (
              <button className="solid" onClick={() => go("products")}>
                ＋ Add product
              </button>
            )}
          </div>
          <fieldset disabled={busy}>
            {["coupons", "reviews"].includes(current) ? (
              <Promotions {...props} reviews={current === "reviews"} />
            ) : ["products", "categories"].includes(current) ? (
              <Inventory {...props} section={current} />
            ) : current === "inventory" ? (
              <Stock {...props} />
            ) : current === "orders" || current === "customers" ? (
              <People {...props} customers={current === "customers"} />
            ) : current === "activity" ? (
              <Logs {...props} />
            ) : current === "media" ? (
              <Assets {...props} />
            ) : current === "brands" || current === "settings" ? (
              <Store {...props} brands={current === "brands"} />
            ) : (
              <Overview {...props} analytics={current === "analytics"} />
            )}
          </fieldset>
        </main>
      </div>
      {notice && (
        <div className="toastmsg" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
