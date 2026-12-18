// Run from frontend with node demo/headphones.mjs. No network or catalog writes.
import * as T from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { writeFileSync } from "node:fs";
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const root = new T.Group(),
  pi = Math.PI;
function finish(color, metalness, roughness, name = "") {
  const m = new T.MeshStandardMaterial({ color, metalness, roughness });
  m.name = name;
  return m;
}
const graphite = finish(0x38383b, 0.9, 0.29, "Shell"),
  alum = finish(0x989391, 1, 0.26, "Shell"),
  leather = finish(0x18181c, 0.03, 0.54),
  black = finish(0x060608, 0.2, 0.68),
  edge = finish(0xc8c5bf, 1, 0.18),
  mint = finish(0x85ebbe, 0.4, 0.3);
function part(group, g, m, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(g, m);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}
function band(radius, width, depth, start, end, m) {
  const arc = new T.CatmullRomCurve3(
    Array.from({ length: 65 }, (_, i) => {
      const a = start + ((end - start) * i) / 64;
      return new T.Vector3(
        radius * Math.cos(a),
        0.22 + radius * 1.17 * Math.sin(a),
        0,
      );
    }),
  );
  part(root, new T.TubeGeometry(arc, 80, width, 20), m).scale.z = depth / width;
}
band(1.34, 0.07, 0.32, 0, pi, graphite);
band(1.35, 0.115, 0.335, 0.4, pi - 0.4, alum);
band(1.26, 0.139, 0.34, 0.49, pi - 0.49, leather);
for (const side of [-1, 1]) {
  const cup = new T.Group();
  root.add(cup);
  cup.position.set(side * 1.07, -0.43, 0);
  cup.rotation.z = -side * 0.25;
  function plate(x, r, w, m) {
    const p = part(
      cup,
      new T.CylinderGeometry(r, r, w, 96),
      x === 0 ? graphite : m,
      side * x,
    );
    p.rotation.z = pi / 2;
    p.scale.x = 1.14;
  }
  function ring(x, r, w, m, segments = 96) {
    const p = part(
      cup,
      new T.TorusGeometry(r, w, w < 0.005 ? 4 : 24, segments),
      m,
      side * x,
    );
    p.rotation.y = pi / 2;
    p.scale.y = 1.14;
    return p;
  }
  plate(0, 0.796, 0.31, graphite);
  plate(0.17, 0.769, 0.08, black);
  plate(0.217, 0.746, 0.063, alum);
  // Radial brush highlights on a separate machined face.
  const face = new T.CircleGeometry(0.72, 160);
  const colors = [];
  for (let i = 0; i < face.attributes.position.count; i++) {
    const a = ((i - 1) * pi) / 80;
    const intensity =
      i === 0
        ? 0.33
        : 0.14 +
          0.74 * Math.cos(a + 0.65) ** 10 +
          0.16 * Math.cos(2 * a - 0.3) ** 8;
    colors.push(intensity, intensity * 0.97, intensity * 0.96);
  }
  face.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const brushed = finish(0xffffff, 0.53, 0.38, "Shell");
  brushed.vertexColors = true;
  const cap = part(cup, face, brushed, side * 0.255);
  cap.rotation.y = (side * pi) / 2;
  cap.scale.y = 1.14;
  ring(0.147, 0.78, 0.014, edge);
  ring(0.25, 0.72, 0.009, edge);
  for (let i = 1; i < 23; i++) ring(0.255, i * 0.0285, 0.00065, alum, 64);
  plate(-0.17, 0.72, 0.08, black);
  ring(-0.21, 0.735, 0.025, graphite);
  const pad = ring(-0.38, 0.559, 0.222, leather, 128);
  const pos = pad.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getY(i), pos.getX(i));
    pos.setZ(
      i,
      pos.getZ(i) * (1 + 0.013 * Math.cos(96 * a) + 0.008 * Math.cos(141 * a)),
    );
  }
  pad.geometry.computeVertexNormals();
  ring(-0.415, 0.775, 0.006, black);
  part(cup, new T.BoxGeometry(0.18, 0.42, 0.36), graphite, side * 0.11, 0.896);
  part(cup, new T.BoxGeometry(0.19, 0.024, 0.37), edge, side * 0.11, 1.02);
  for (let i = 0; i < 7; i++)
    part(
      cup,
      new T.SphereGeometry(0.013, 10, 8),
      black,
      side * 0.043,
      0.03 * i,
      -0.796 + (0.03 * i) ** 2 * 0.48,
    );
  part(
    cup,
    new T.BoxGeometry(0.072, 0.16, 0.026),
    black,
    side * 0.01,
    -0.23,
    -0.766,
  );
  part(
    cup,
    new T.SphereGeometry(0.019, 12, 8),
    mint,
    side * 0.06,
    0.32,
    -0.746,
  );
}
root.rotation.set(-0.42, -0.91, -0.5, "ZXY");
const scene = new T.Scene();
scene.add(root);
const bytes = await new GLTFExporter().parseAsync(scene, { binary: true });
writeFileSync("demo/Studio.glb", Buffer.from(bytes));
