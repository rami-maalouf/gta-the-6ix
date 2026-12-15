import * as T from "./three.js";

// local positive z faces the visitor. keep type on one sheet so all the
// entrances share a draw call, even looking back across the whole quad.
export function wayfinding(group, solid, height, data) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const c = canvas.getContext("2d");
  const positions = [],
    uv = [];
  function frame(x, z, angle, floor = height(x, z)) {
    const s = Math.sin(angle),
      co = Math.cos(angle);
    const at = (u, y, v) => [x + u * co + v * s, floor + y, z - u * s + v * co];
    function box(u, y, v, w, h, d, color) {
      const a = u - w / 2,
        b = u + w / 2,
        l = v - d / 2,
        r = v + d / 2;
      const corners = [
        [a, l],
        [a, r],
        [b, r],
        [b, l],
      ];
      const bottom = corners.map(([i, j]) => at(i, y, j));
      const top = corners.map(([i, j]) => at(i, y + h, j));
      solid.face(...top, color);
      solid.face(...bottom.toReversed(), color);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        solid.face(bottom[i], bottom[j], top[j], top[i], color);
      }
    }
    function sign(text, y, w, h, red = false) {
      const row = positions.length / 18;
      c.save();
      c.translate(0, row * 128);
      c.fillStyle = red ? "#bb1532" : "#202c37";
      c.fillRect(0, 0, 2048, 128);
      c.fillStyle = red ? "#ffc132" : "#e6313f";
      c.fillRect(0, 117, 2048, 11);
      c.fillStyle = "#fffdf2";
      c.textAlign = "center";
      c.font = "bold 78px Arial";
      c.scale((16 * h) / w, 1);
      c.fillText(text, (64 * w) / h, 86, (112 * w) / h);
      c.restore();
      box(0, y, 0, w, h, 0.34, 0x343538);
      for (const [i, j] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [1, 1],
        [0, 1],
        [0, 0],
      ]) {
        positions.push(...at((i - 0.5) * w, y + h * j, 0.19));
        uv.push(i, 1 - (row + 0.99 - 0.98 * j) / 16);
      }
    }
    return { box, sign };
  }
  const [cx, cz, width, depth, , angle] = data.entry;
  const entry = frame(cx, cz, -angle);
  entry.box(0, -0.3, 0, width, 0.95, depth, 0x827e76);
  entry.box(0, 0.65, 0, 8.1, 1.94, 0.64, 0x484441);
  entry.box(0, 2.59, 0, 8.4, 0.13, 0.85, 0xc7bfb0);
  frame(cx - 0.36 * Math.sin(angle), cz + 0.36 * Math.cos(angle), -angle, height(cx, cz)).sign(
    "University of Calgary",
    0.81,
    7.85,
    1.64,
    true,
  );
  // the wall centres follow the survey edges. facade lettering is illustrative.
  for (const [name, x, z, yaw, w, y] of [
    ["CRAIGIE HALL", -3341.1, 4687.33, 0.516, 8.7, 3.93],
    ["TAYLOR FAMILY DIGITAL LIBRARY", -3410.3, 4660.95, 0.397, 21, 8],
    ["MACEWAN HALL", -3467.9, 4665.3, 0.54, 14, 6],
    ["MACEWAN HALL", -3528.1, 4690.8, -1.05, 17, 5],
    ["OLYMPIC OVAL", -3362.8, 4947.85, 2.09, 19, 7],
    ["SCHULICH SCHOOL OF ENGINEERING", -3746.1, 4707.4, Math.PI, 22, 7],
    ["CASCADE HALL", -3217.9, 5140.9, 1.57, 9, 5],
    ["KINESIOLOGY", -3344.7, 4763, -2.62, 19, 7],
    ["UNIVERSITY STATION", -3674.1, 4135.8, 0.46, 19, 7],
  ]) {
    const f = frame(x + 0.25 * Math.sin(yaw), z + 0.25 * Math.cos(yaw), yaw);
    f.sign(name, y, w, w / 9, name !== "CRAIGIE HALL");
    if (name === "UNIVERSITY STATION") continue;
    f.box(0, 3.5, 0.95, w * 0.77, 0.32, 2.4, 0x51575a);
    f.box(0, 0, 0.05, 5.6, 3.5, 0.4, 0x243643);
    for (const u of [-2.8, -1.4, 0, 1.4, 2.8]) f.box(u, 0, 0.26, 0.09, 3.5, 0.1, 0xc8c7bd);
  }
  // benches beside the reflecting pools and the two stretches of taylor quad.
  for (const [x, z, yaw] of [
    [-3367, 4704, -0.54],
    [-3374, 4708, -0.54],
    [-3394, 4687, -2.95],
    [-3403, 4685, -2.95],
    [-3354, 4710, 1.29],
  ]) {
    const { box } = frame(x, z, yaw);
    for (const u of [-1, 1]) box(u, -0.15, 0, 0.13, 0.6, 0.55, 0x323637);
    for (const t of [-0.2, 0, 0.2]) {
      box(0, 0.45, t, 2.65, 0.09, 0.17, 0x975f39);
      box(0, 0.82 + t, -0.26, 2.65, 0.17, 0.09, 0xa26c43);
    }
  }
  // the enclosed station is above the red line. the elevated span
  // crosses crowchild beside the station, with space for trains below.
  const deck = height(-3669.2, 4125.2) + 5.5;
  const station = frame(-3669.2, 4125.2, 0.46, deck);
  station.box(0, -0.58, 0, 43, 0.58, 10, 0x828789);
  for (const u of [-16, -6, 6, 16]) for (const v of [-4, 4]) station.box(u, -9, v, 0.8, 9, 0.8, 0x939696);
  const bridge = frame(-3687.9, 4138.2, -1.1, deck);
  bridge.box(0, -0.55, 0, 72, 0.55, 4.3, 0xa3a299);
  for (const v of [-2, 2]) {
    bridge.box(0, 1.05, v, 72, 0.13, 0.14, 0xa3222c);
    for (let u = -36; u <= 36; u += 2) bridge.box(u, 0, v, 0.09, 1.1, 0.1, 0x5b5c5e);
  }
  for (const u of [-32, 32]) bridge.box(u, -12, 0, 1.4, 12, 2, 0x999996);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  group.add(new T.Mesh(geo, new T.MeshBasicMaterial({ map, toneMapped: false })));
}
