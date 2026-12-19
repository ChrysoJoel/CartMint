import React, { useEffect, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  Environment,
  Lightformer,
  ContactShadows,
  OrbitControls,
} from "@react-three/drei";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Box3, Vector3, LoadingManager, MathUtils } from "three";
import { Maximize, Minus, Plus, RotateCcw, Play, Pause } from "lucide-react";
import "./viewer.css";

function dispose(scene) {
  const resources = new Set();
  scene.traverse((o) => {
    if (o.isMesh) {
      resources.add(o.geometry);
      resources.add(o.material);
    }
  });
  resources.forEach((x) => x.dispose());
}
function ObjectView({ scene, studio, tint, hero, motion }) {
  const group = useRef();
  useEffect(() => {
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (!m.userData.original) m.userData.original = m.color.clone();
      if (tint) m.color.set(tint);
      else m.color.copy(m.userData.original);
    });
  }, [scene, tint]);
  useFrame((state, dt) => {
    if (!hero || !motion) return;
    const el = state.gl.domElement.getBoundingClientRect();
    group.current.rotation.y = MathUtils.damp(
      group.current.rotation.y,
      state.pointer.x * 0.35,
      4,
      dt,
    );
    group.current.rotation.x = state.pointer.y * 0.11;
    group.current.position.y = Math.sin(state.clock.elapsedTime * 1.2) * 0.034;
    state.camera.position.z = 5.7 + Math.max(0, -el.top) / el.height;
  });
  return (
    <group ref={group}>
      <group
        rotation-y={((studio.angle || 0) * Math.PI) / 180}
        scale={(studio.zoom || 100) / (hero ? 89 : 109)}
      >
        <primitive object={scene} />
      </group>
    </group>
  );
}
export default function Viewer({ item, hero }) {
  const [scene, set] = useState(null),
    [tint, color] = useState(""),
    [failed, fail] = useState(false);
  const studio = item.studio || {},
    motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [rotate, toggle] = useState(!!studio.rotate && motion);
  const controls = useRef(),
    box = useRef();
  useEffect(() => {
    const stop = new AbortController();
    let object;
    const manager = new LoadingManager();
    manager.setURLModifier((url) => {
      if (!url.startsWith("data:application/octet-stream;base64,"))
        throw Error("External resource blocked");
      return url;
    });
    fetch("/api/media/models/" + item.modelId, { signal: stop.signal })
      .then((r) => r.arrayBuffer())
      .then((data) => new GLTFLoader(manager).parseAsync(data, ""))
      .then(({ scene: s }) => {
        if (stop.signal.aborted) {
          dispose(s);
          return;
        }
        const b = new Box3().setFromObject(s);
        const ratio = 3 / Math.max(...b.getSize(new Vector3()).toArray());
        s.position.sub(b.getCenter(new Vector3())).multiplyScalar(ratio);
        s.scale.multiplyScalar(ratio);
        object = s;
        set(s);
      })
      .catch(() => {
        if (!stop.signal.aborted) fail(true);
      });
    return () => {
      stop.abort();
      if (object) dispose(object);
    };
  }, [item.modelId]);
  if (failed) return <small>3D unavailable</small>;
  if (!scene) return null;
  const zoom = (k) => {
    const c = controls.current;
    c.object.position.setLength(
      MathUtils.clamp(c.object.position.length() * k, 2, 12),
    );
    c.update();
  };
  return (
    <div className={"viewer " + (hero ? "floating" : "")} ref={box}>
      <Canvas
        dpr={[1, hero || navigator.hardwareConcurrency <= 4 ? 1 : 1.5]}
        frameloop={rotate || (hero && motion) ? "always" : "demand"}
        camera={{ position: [0, 0, 5.7], fov: 34 }}
        gl={{ antialias: true, alpha: true }}
        onCreated={({ gl }) =>
          gl.domElement.addEventListener("webglcontextlost", () => fail(true), {
            once: true,
          })
        }
      >
        <ambientLight intensity={0.55} />
        <directionalLight intensity={3} position={[-4, 5, 3]} />
        <directionalLight color="#98ffce" intensity={5} position={[4, 2, -3]} />
        <Environment resolution={128} frames={1}>
          <Lightformer
            position={[0, 4, 0]}
            rotation-x={Math.PI / 2}
            scale={[8, 3, 1]}
            intensity={5}
          />
          <Lightformer
            position={[-4, 0, 2]}
            rotation-y={Math.PI / 2}
            scale={[2, 8, 1]}
            intensity={4}
          />
          <Lightformer
            position={[3, 0, 2]}
            rotation-y={-Math.PI / 2}
            scale={[1, 6, 1]}
            intensity={3}
          />
          <Lightformer
            position={[2, 0, -4]}
            scale={[4, 8, 1]}
            intensity={2.8}
            color="#98ffce"
          />
        </Environment>
        <ObjectView {...{ studio, tint, scene, hero, motion }} />
        <ContactShadows
          frames={1}
          scale={8}
          position={[0, -1.56, 0]}
          blur={2}
          opacity={0.7}
          far={4}
          resolution={256}
        />
        {!hero && (
          <OrbitControls
            ref={controls}
            enablePan={false}
            minDistance={2}
            maxDistance={12}
            autoRotate={rotate}
            autoRotateSpeed={1}
            onStart={() => toggle(false)}
          />
        )}
      </Canvas>
      {!hero && (
        <div className="viewtools">
          {[
            [Minus, "Zoom out", () => zoom(1.2)],
            [Plus, "Zoom in", () => zoom(0.84)],
            [
              RotateCcw,
              "Reset camera",
              () => {
                toggle(false);
                controls.current.reset();
                color("");
              },
            ],
            [rotate ? Pause : Play, "Toggle rotation", () => toggle(!rotate)],
            [
              Maximize,
              "Fullscreen model",
              () =>
                document.fullscreenElement
                  ? document.exitFullscreen()
                  : box.current.requestFullscreen(),
            ],
          ].map(([Icon, label, fn]) => (
            <button type="button" key={label} aria-label={label} onClick={fn}>
              <Icon size={18} />
            </button>
          ))}
          {studio.tint && (
            <input
              type="color"
              aria-label="Material tint"
              value={tint || "#888888"}
              onChange={(e) => color(e.target.value)}
            />
          )}
        </div>
      )}
    </div>
  );
}
