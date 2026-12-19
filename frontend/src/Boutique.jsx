import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  Search,
  Heart,
  UserRound,
  ShoppingBag,
  Sun,
  Moon,
  ChevronDown,
  Pause,
  Play,
  Box,
  X,
  Menu,
} from "lucide-react";
import { imageUrl, money } from "./store";
import { Stage } from "./Studio";
import { gsap } from "gsap";

export function Modal({ close, children, drawer = false }) {
  const ref = useRef();
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={drawer ? "sidebag" : ""}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <button className="icon exit" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}
export function Nav({
  settings,
  user,
  logout,
  categories,
  products,
  count,
  theme,
  toggle,
  bag,
}) {
  const [open, show] = useState(""),
    [term, type] = useState("");
  const location = useLocation();
  useEffect(() => {
    show("");
    window.scrollTo(0, 0);
  }, [location]);
  const menu = (k) => () => show(open === k ? "" : k);
  return (
    <header
      className="mast"
      onKeyDown={(e) => {
        if (e.key === "Escape") show("");
      }}
    >
      <Link
        className="wordmark"
        to="/"
        aria-label={settings.name || "CartMint"}
      >
        {settings.logo ? (
          <img width="32" alt="" src={imageUrl(settings.logo)} />
        ) : (
          <svg width="38" height="42" viewBox="0 0 40 42" aria-hidden="true">
            <path
              d="M12 15V9a8 8 0 0 1 16 0v6"
              stroke="#98ffb3"
              strokeWidth="2"
              fill="none"
            />
            <path d="M5 11h30l5 29H0" fill="#98ffb3" />
            <path d="M5 11l15 29 15-29-15 12" fill="#57c681" />
          </svg>
        )}
        {settings.name || "CartMint"}
      </Link>
      <nav>
        <Link to="/">Shop</Link>
        <button
          className="icon"
          aria-label="Browse departments"
          aria-expanded={open === "shop"}
          onClick={menu("shop")}
        >
          <ChevronDown className="desktop" />
          <Menu className="mobile" />
        </button>
        <Link className="desktop" to="/new">
          New arrivals
        </Link>
        <Link className="desktop" to="/collections">
          Collections
        </Link>
      </nav>
      <div className="utilities">
        <button
          className="icon desktop"
          aria-label="Toggle theme"
          onClick={toggle}
        >
          {theme === "night" ? <Sun /> : <Moon />}
        </button>
        <button
          className="icon"
          aria-label="Find items"
          onClick={menu("search")}
        >
          <Search />
        </button>
        <Link to="/wishlist" aria-label="Wishlist">
          <Heart />
        </Link>
        {user?.email ? (
          <button
            className="icon"
            aria-label="Account menu"
            onClick={menu("account")}
          >
            <UserRound />
          </button>
        ) : (
          <Link aria-label="Sign in" to="/account">
            <UserRound />
          </Link>
        )}
        <Link className="baglink" aria-label={"Bag " + count} to="/cart">
          <ShoppingBag />
          <span
            key={count}
            onClick={(e) => {
              e.preventDefault();
              bag();
            }}
          >
            {count}
          </span>
        </Link>
      </div>
      {user?.email && (
        <div className="signed">
          <Link to="/orders">Orders</Link>
          {user.role === "ADMIN" && <Link to="/admin/products">Inventory</Link>}
          <button className="icon" onClick={logout}>
            Sign out
          </button>
        </div>
      )}
      {open && (
        <div
          className="fly"
          onClick={(e) => {
            if (e.target.closest("a")) show("");
          }}
        >
          {open === "account" ? (
            <>
              <Link to="/account">My profile</Link>
              <button
                className="icon"
                onClick={() => {
                  show("");
                  bag();
                }}
              >
                Preview bag
              </button>
            </>
          ) : open === "shop" ? (
            <>
              <Link to="/new">New arrivals</Link>
              <Link to="/collections">Collections</Link>
              <Link to="/best">Best sellers</Link>
              {categories.map((c) => (
                <Link key={c.id} to={"/category/" + c.id}>
                  {c.name}
                </Link>
              ))}
              <button className="icon mobile" onClick={toggle}>
                Switch theme
              </button>
            </>
          ) : (
            <>
              <input
                autoFocus
                type="search"
                aria-label="Find a product"
                placeholder="What are you looking for?"
                value={term}
                onChange={(e) => type(e.target.value)}
              />
              {products
                .filter(
                  (x) =>
                    !x.parentId &&
                    x.name.toLowerCase().includes(term.trim().toLowerCase()),
                )
                .slice(0, 6)
                .map((p) => (
                  <Link key={p.id} to={"/product/" + p.id}>
                    {p.name}
                  </Link>
                ))}
              <Link to={"/collections?q=" + encodeURIComponent(term)}>
                See results ↗
              </Link>
            </>
          )}
        </div>
      )}
    </header>
  );
}
export function Love({ p, wish, save }) {
  return (
    <button
      className="icon favorite"
      aria-label={"Save " + p.name}
      aria-pressed={wish.includes(p.id)}
      onClick={() => save(p.id)}
    >
      <Heart size={21} fill={wish.includes(p.id) ? "#98ffb3" : "none"} />
    </button>
  );
}
export function Rail({ title, items, wish, save, to = "/collections" }) {
  if (!items.length) return null;
  return (
    <section className="rail">
      <div>
        <h2>{title}</h2>
        <Link to={to}>View all ↗</Link>
      </div>
      <div className="shelf">
        {items.slice(0, 4).map((p) => (
          <div key={p.id}>
            <Link to={"/product/" + p.id}>
              <div
                className="cover"
                style={{ backgroundImage: "url(" + imageUrl(p.imageKey) + ")" }}
              />
              {p.name}
              <br />
              {p.grouped ? "From " : ""}
              {money(p.price)}
            </Link>
            <Love {...{ p, wish, save }} />
          </div>
        ))}
      </div>
    </section>
  );
}
export function Hero({ products }) {
  const [step, go] = useState(0),
    [paused, pause] = useState(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  const ref = useRef();
  const picks = products
    .filter((x) => x.studio?.hero)
    .sort((a, b) => a.studio.position - b.studio.position);
  const slides = picks.length
    ? [...picks,...products.filter(x=>!x.studio).slice(0,Math.max(0,3-picks.length))]
    : products.filter((x) => !x.studio).slice(0, 3);
  const n = slides.length,
    i = step % n,
    p = slides[i];
  useEffect(() => {
    if (paused || n < 2) return;
    const id = setInterval(() => go((s) => (s + 1) % n), 8500);
    return () => clearInterval(id);
  }, [paused, n]);
  useEffect(() => {
    if (!ref.current || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const ctx = gsap.context(
      () =>
        gsap.from(".story>*", {
          y: 14,
          opacity: 0,
          stagger: 0.045,
          duration: 0.46,
          clearProps: "all",
        }),
      ref,
    );
    return () => ctx.revert();
  }, [p?.id]);
  if (!p) return null;
  const s = p.studio || {},
    path = "/product/" + p.id;
  const turn = (d) => {
    pause(true);
    go((i + d + n) % n);
  };
  return (
    <section
      className="campaign"
      ref={ref}
      aria-label="Featured products"
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) pause(true);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") turn(1);
        if (e.key === "ArrowLeft") turn(-1);
      }}
    >
      <div className="visual" key={p.id}>
        {s.live && p.modelId ? (
          <Stage item={p} hero />
        ) : (
          <img fetchpriority="high" src={imageUrl(s.poster || p.imageKey)} alt={p.name} />
        )}
      </div>
      <div className="story">
        <div>{s.eyebrow || p.category}</div>
        <h1 className={s.headline?.length > 22 ? "long" : ""}>
          {s.headline || "Everyday essentials"}
          <span>.</span>
        </h1>
        <p>
          {p.name} / {p.grouped ? "From " : ""}
          {money(p.price)}
        </p>
        <Link className="primary" to={path}>
          Shop {p.category?.toLowerCase()} <ArrowUpRight size={20} />
        </Link>
        {p.modelId && (
          <Link to={path + "?view=3d"}>
            <Box /> View in 3D
          </Link>
        )}
      </div>
      {n > 1 && (
        <div className="slidebar">
          <span>
            {String(i + 1).padStart(2, "0")} — {String(n).padStart(2, "0")}
          </span>
          <div>
            {slides.map((x, j) => (
              <button
                className="icon"
                key={x.id}
                aria-label={"Slide " + (j + 1)}
                aria-current={i === j}
                onClick={() => turn(j - i)}
              />
            ))}
          </div>
          <button
            className="icon"
            aria-label="Toggle slideshow"
            onClick={() => pause((v) => !v)}
          >
            {paused ? <Play size={15} /> : <Pause size={15} />}
          </button>
          <button
            className="circle"
            aria-label="Previous slide"
            onClick={() => turn(-1)}
          >
            <ArrowLeft />
          </button>
          <button
            className="circle"
            aria-label="Next slide"
            onClick={() => turn(1)}
          >
            <ArrowRight />
          </button>
        </div>
      )}
    </section>
  );
}
