import React, { lazy, Suspense, useState, useEffect } from "react";
import { api, imageUrl, message } from "./store";
const Viewer = lazy(() => import("./Viewer"));
class Boundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <small role="status">3D unavailable</small>
    ) : (
      this.props.children
    );
  }
}
export function Stage({ item, hero = false }) {
  const [target, setTarget] = useState(null),
    [visible, show] = useState(false);
  useEffect(() => {
    if (
      !target ||
      !window.WebGL2RenderingContext ||
      (hero &&
        (matchMedia("(prefers-reduced-motion: reduce)").matches ||
          matchMedia("(max-width: 767px)").matches ||
          navigator.connection?.saveData))
    )
      return;
    let active = false;
    const update = () => show(active && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      active = entry.isIntersecting;
      update();
    });
    document.addEventListener("visibilitychange", update);
    observer.observe(target);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [target, hero]);
  const poster = item.studio?.poster || item.imageKey;
  return (
    <div
      ref={setTarget}
      className="stage"
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {poster && (
        <img
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
          fetchpriority={hero ? "high" : "auto"}
          alt={item.name || ""}
          src={imageUrl(poster)}
        />
      )}
      {visible && item.modelId && (
        <Boundary key={item.modelId}>
          <Suspense fallback={null}>
            <Viewer {...{ item, hero }} />
          </Suspense>
        </Boundary>
      )}
    </div>
  );
}
export function StudioEditor({ draft, patch }) {
  const [models, set] = useState([]),
    [error, fail] = useState(""),
    [index, select] = useState(-1),
    [preview, view] = useState(""),
    [busy, wait] = useState(false);
  const variants = draft?.variants || [],
    item = variants[index] || draft,
    studio = item?.studio || {};
  const update = (data) =>
    index < 0
      ? patch(data)
      : patch({
          variants: variants.map((v, i) =>
            i === index ? { ...v, ...data } : v,
          ),
        });
  const config = (data) => update({ studio: { ...studio, ...data } });
  async function load() {
    try {
      set((await api.get("/admin/models")).data);
    } catch (e) {
      fail(message(e));
    }
  }
  useEffect(() => {
    load();
  }, []);
  async function upload(file) {
    if (!file) return;
    fail("");
    wait(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const { data } = await api.post("/admin/models", body, {
        timeout: 60000,
      });
      await load();
      if (draft) update({ modelId: data.id });
      else view(data.id);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const id = draft ? item.modelId : preview;
  return (
    <details className="panel">
      <summary>
        {draft ? "Homepage & 3D presentation" : "3D model library"}
      </summary>
      <div
        inert={busy ? "" : undefined}
        style={{ display: "grid", gap: 12, paddingBlock: 16 }}
      >
        {variants.length > 0 && (
          <label>
            Configure
            <select value={index} onChange={(e) => select(+e.target.value)}>
              <option value="-1">Main product</option>
              {variants.map((v, i) => (
                <option key={i} value={i}>
                  {v.combination}
                </option>
              ))}
            </select>
          </label>
        )}
        {draft && index < 0 && (
          <>
            <label>
              <input
                type="checkbox"
                checked={!!studio.hero}
                onChange={(e) => config({ hero: e.target.checked })}
              />{" "}
              Show in homepage carousel
            </label>
            {studio.hero && (
              <>
                {["eyebrow", "headline", "position"].map((k) => (
                  <label key={k}>
                    Hero {k}
                    <input
                      type={k === "position" ? "number" : "text"}
                      value={studio[k] ?? ""}
                      onChange={(e) =>
                        config({
                          [k]:
                            k === "position" ? +e.target.value : e.target.value,
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  <input
                    type="checkbox"
                    checked={!!studio.live}
                    onChange={(e) => config({ live: e.target.checked })}
                  />{" "}
                  Interactive homepage model
                </label>
              </>
            )}
          </>
        )}
        {draft && (
          <label>
            Fallback / hero photo
            <select
              value={studio.poster || ""}
              onChange={(e) => config({ poster: e.target.value || null })}
            >
              <option value="">Primary</option>
              {draft.gallery.map((k, i) => (
                <option value={k} key={k}>
                  Photo {i + 1}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Upload model · embedded GLB or glTF, 8 MiB max
          <input
            type="file"
            accept=".glb,.gltf"
            onChange={(e) => {
              upload(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
        <label>
          3D asset
          <select
            value={id || ""}
            onChange={(e) =>
              draft
                ? update({ modelId: e.target.value || null })
                : view(e.target.value)
            }
          >
            <option value="">No model</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.filename} · {Math.ceil(m.bytes_count / 1024)} KB ·{" "}
                {m.uses_count} uses
              </option>
            ))}
          </select>
        </label>
        {id && (
          <>
            {draft && (
              <>
                {["angle", "zoom"].map((k) => (
                  <label key={k}>
                    {k} {studio[k] ?? (k === "angle" ? 0 : 100)}
                    <input
                      type="range"
                      min={k === "angle" ? -180 : 50}
                      max={k === "angle" ? 180 : 200}
                      value={studio[k] ?? (k === "angle" ? 0 : 100)}
                      onChange={(e) => config({ [k]: +e.target.value })}
                    />
                  </label>
                ))}
                {["rotate", "tint"].map((k) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={!!studio[k]}
                      onChange={(e) => config({ [k]: e.target.checked })}
                    />{" "}
                    {k === "rotate" ? "Auto-rotate" : "Allow material tint"}
                  </label>
                ))}
              </>
            )}
            <div style={{ height: 340 }}>
              <Stage item={item || { modelId: id }} />
            </div>
            {!draft && (
              <button
                type="button"
                disabled={!!models.find((m) => m.id === id)?.uses_count}
                onClick={async () => {
                  if (confirm("Delete unused model?"))
                    try {
                      await api.delete("/admin/models/" + id);
                      view("");
                      await load();
                    } catch (e) {
                      fail(message(e));
                    }
                }}
              >
                Delete unused model
              </button>
            )}
          </>
        )}
        {busy && "Uploading…"}
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}
