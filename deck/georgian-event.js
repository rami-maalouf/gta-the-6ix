import { rushMark } from "./georgian-rush-art.js";
import * as T from "./three.js";

function canvas(width, height) {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  const map = new T.CanvasTexture(el);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Tie the stage screens and roll-up to the mark in the playable event.
function emblem(c, x, y, size) {
  c.save();
  c.translate(x, y);
  c.scale(size / 48, size / 48);
  for (const [color, path] of rushMark) {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  }
  c.restore();
}

function graphics(screen, banner) {
  for (const map of [screen, banner]) {
    const c = map.image.getContext("2d");
    const { width: w, height: h } = map.image;
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.52, "#f6faff");
    g.addColorStop(1, "#d4ecff");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#2746da";
    c.font = "bold 58px Avenir Next, Arial";
    c.fillText("Fan game", 40, 86);
    c.font = "32px Arial";
    c.fillText("2 St Clair W   /   Toronto", 42, 136, w - 78);
    for (let i = 0; i < 38; i++) {
      c.fillStyle = "#2746da40";
      const height = 25 + 64 * Math.sin(i * 0.28) ** 2;
      c.fillRect(i * 35, h - height, 19, height);
    }
  }
  const c = screen.image.getContext("2d");
  emblem(c, 855, 115, 382);
  c.font = "bold 158px Arial";
  c.fillStyle = "#101937";
  c.fillText("Compute", 32, 300);
  c.fillStyle = "#2746da";
  c.fillText("Rush", 32, 450);
  c.fillStyle = "#101937";
  c.font = "46px Arial";
  c.fillText("12 quarters to reach AGI", 42, 555);
  const poster = banner.image.getContext("2d");
  emblem(poster, 42, 228, 300);
  poster.font = "bold 62px Arial";
  poster.fillStyle = "#101937";
  ["Back a", "startup.", "Build AI."].forEach((s, i) => poster.fillText(s, 34, 653 + 70 * i, 308));
}

export function createEvent() {
  const group = new T.Group(),
    obstacles = [];
  const screen = canvas(1280, 720),
    banner = canvas(384, 1024),
    ao = canvas(128, 128);
  graphics(screen, banner);
  const shade = ao.image.getContext("2d");
  const fade = shade.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "#100b08b0");
  fade.addColorStop(0.52, "#100b0858");
  fade.addColorStop(1, "#100b0800");
  shade.fillStyle = fade;
  shade.fillRect(0, 0, 128, 128);

  const metal = new T.MeshStandardMaterial({ color: 0x25262c, roughness: 0.41, metalness: 0.4 });
  const seat = new T.MeshStandardMaterial({ color: 0x22242b, roughness: 0.64 });
  const felt = new T.MeshStandardMaterial({ color: 0x484950, roughness: 1 });
  const ceramic = new T.MeshStandardMaterial({ color: 0xd6d4c9 });
  const oak = new T.MeshStandardMaterial({ color: 0xa9774d });
  const leaf = [0x3b6435, 0x24482b, 0x668443].map(
    (color) => new T.MeshStandardMaterial({ color, side: T.DoubleSide }),
  );
  const light = new T.MeshBasicMaterial({ color: 0xffedd3, toneMapped: false });
  const shadows = new T.MeshBasicMaterial({ map: ao, transparent: true, depthWrite: false });
  const display = new T.MeshBasicMaterial({ map: screen, toneMapped: false });
  const print = new T.MeshStandardMaterial({ map: banner });
  const cube = new T.BoxGeometry(),
    flat = new T.PlaneGeometry();
  const tube = new T.CylinderGeometry(1, 1, 1, 12);
  const round = new T.RoundedBoxGeometry(0.46, 0.05, 0.42, 2, 0.023);
  const back = new T.RoundedBoxGeometry(0.46, 0.203, 0.035, 2, 0.017);
  const planter = new T.CylinderGeometry(0.21, 0.172, 0.46, 30);
  const frond = new T.SphereGeometry(1, 8, 5);
  const batches = new Map(),
    object = new T.Object3D();
  function piece(geo, mat, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    if (!batches.has(geo)) batches.set(geo, new Map());
    const byMat = batches.get(geo);
    if (!byMat.has(mat)) byMat.set(mat, []);
    object.position.set(x, y, z);
    object.rotation.set(rx, ry, rz, "YXZ");
    object.scale.set(w, h, d);
    object.updateMatrix();
    byMat.get(mat).push(object.matrix.clone());
  }
  function shadow(x, z, w, d) {
    piece(flat, shadows, x, 0.004, z, w, d, 1, -Math.PI / 2);
  }
  function obstacle(x, z, w, d) {
    obstacles.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
  }

  // Angled groups of hanging felt fins alternate across the ceiling tracks.
  for (const sign of [-1, 1]) {
    for (const z of [-1.63, 0.12, 1.87]) {
      const yaw = sign * (z === 0.12 ? -0.27 : 0.27);
      for (let i = -4; i <= 4; i++) {
        piece(
          cube,
          felt,
          sign * 1.94 + i * 0.144 * Math.sin(yaw),
          3.05,
          z + i * 0.144 * Math.cos(yaw),
          2.83,
          0.225,
          0.054,
          0,
          yaw,
        );
      }
      for (const dx of [-0.82, 0.82]) piece(cube, metal, sign * 1.94 + dx, 3.177, z, 0.042, 0.04, 1.62);
    }
    for (const x of [sign * 0.38, sign * 3.62]) {
      piece(cube, metal, x, 3.15, 0, 0.045, 0.06, 6);
      for (const z of [-2.05, -0.35, 1.34]) {
        piece(tube, metal, x, 2.98, z, 0.068, 0.29, 0.068);
        piece(tube, light, x, 2.833, z, 0.057, 0.006, 0.057);
      }
    }

    // Four compact rows per bank. The middle and outside aisles stay open.
    for (let row = 0; row < 4; row++) {
      const z = -0.56 + row * 0.79;
      obstacle(sign * 1.785, z, 2.29, 0.53);
      for (let i = 0; i < 4; i++) {
        const x = sign * (0.87 + i * 0.61);
        shadow(x, z, 0.85, 0.84);
        piece(round, seat, x, 0.45, z, 1, 1, 1);
        piece(back, seat, x, 0.76, z + 0.23, 1, 1, 1, 0.13);
        for (const side of [-1, 1]) {
          const leg = x + side * 0.201;
          piece(tube, metal, leg, 0.227, z, 0.012, 0.58, 0.012, -0.69);
          piece(tube, metal, leg, 0.227, z, 0.012, 0.58, 0.012, 0.69);
          piece(tube, metal, leg, 0.62, z + 0.207, 0.012, 0.39, 0.012, 0.14);
        }
        piece(tube, metal, x, 0.116, z + 0.097, 0.009, 0.4, 0.009, 0, 0, Math.PI / 2);
      }
    }

    // Two synchronized displays on wheeled steel stands.
    const x = sign * 1.54;
    obstacle(x, -2.47, 1.83, 0.65);
    shadow(x, -2.47, 1.45, 0.92);
    piece(cube, metal, x, 1.64, -2.47, 1.83, 1.045, 0.08);
    piece(flat, display, x, 1.64, -2.427, 1.8, 1.0125, 1);
    piece(cube, metal, x, 0.13, -2.47, 0.97, 0.06, 0.08);
    for (const side of [-1, 1]) {
      piece(cube, metal, x + 0.21 * side, 0.67, -2.47, 0.046, 1.08, 0.05);
      piece(cube, metal, x + 0.46 * side, 0.11, -2.47, 0.053, 0.05, 0.63);
      for (const dz of [-0.265, 0.265])
        piece(tube, metal, x + 0.46 * side, 0.047, -2.47 + dz, 0.047, 0.045, 0.047, 0, 0, Math.PI / 2);
    }
  }

  // A narrow lectern with a silver laptop and gooseneck microphone.
  obstacle(0, -2.07, 0.68, 0.54);
  shadow(0, -2.07, 1.13, 0.84);
  piece(cube, oak, 0, 0.53, -2.07, 0.49, 1.04, 0.36);
  piece(cube, metal, 0, 0.03, -2.07, 0.56, 0.06, 0.44);
  piece(cube, oak, 0, 1.06, -2.07, 0.68, 0.054, 0.54);
  piece(cube, ceramic, 0, 1.095, -2.07, 0.33, 0.016, 0.21);
  piece(cube, ceramic, 0, 1.205, -1.933, 0.33, 0.216, 0.012, 0.29);
  piece(tube, metal, -0.24, 1.235, -2.07, 0.005, 0.34, 0.005, -0.45);
  piece(tube, seat, -0.24, 1.401, -2.165, 0.02, 0.068, 0.02, -0.83);

  obstacle(3.07, -2.41, 0.82, 0.32);
  piece(cube, metal, 3.07, 0.04, -2.41, 0.84, 0.08, 0.32);
  piece(cube, ceramic, 3.07, 1.09, -2.41, 0.79, 2.05, 0.024);
  piece(flat, print, 3.07, 1.09, -2.396, 0.78, 2.04, 1);
  shadow(3.07, -2.41, 1.17, 0.56);

  for (const [x, z] of [
    [-3.34, -2.31],
    [3.55, -1.51],
  ]) {
    obstacle(x, z, 0.46, 0.46);
    shadow(x, z, 0.96, 0.96);
    piece(planter, ceramic, x, 0.23, z, 1, 1, 1);
    piece(tube, seat, x, 0.46, z, 0.2, 0.01, 0.2);
    for (let j = 0; j < 3; j++) {
      const h = 1.1 + j * 0.35,
        tx = x + j * 0.095 - 0.095;
      piece(tube, oak, tx, h / 2, z, 0.018, h, 0.018);
      for (let i = 0; i < 16; i++) {
        const angle = i * 2.4 + j,
          tilt = i * 0.105 - 0.7;
        const r = Math.cos(tilt) * 0.22;
        piece(
          frond,
          leaf[i % 3],
          tx + Math.sin(angle) * r,
          h + Math.sin(tilt) * 0.22,
          z + Math.cos(angle) * r,
          0.049,
          0.009,
          0.24,
          -tilt,
          angle,
        );
      }
    }
  }

  for (const [geo, byMat] of batches) {
    for (const [mat, transforms] of byMat) {
      const mesh = new T.InstancedMesh(geo, mat, transforms.length);
      transforms.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  function dispose() {
    const materials = new Set();
    for (const [geo, byMat] of batches) {
      geo.dispose();
      for (const mat of byMat.keys()) materials.add(mat);
    }
    for (const mat of materials) mat.dispose();
    for (const mesh of group.children) mesh.dispose();
    for (const map of [ao, banner, screen]) map.dispose();
    group.clear();
  }
  return { group, obstacles, dispose };
}
