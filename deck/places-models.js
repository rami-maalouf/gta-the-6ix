import * as T from "./three.js";
import { canvasMap, randomStream } from "./surfaces.js";
import { plantTrees } from "./trees.js";
import { streetClearance } from "./spatial.js";

const sides = [-1, 1];
const parked = [
  [-1, -5],
  [-1, -4],
  [-1, -2],
  [-1, 1],
  [-1, 2],
  [-1, 5],
  [1, -4],
  [1, -1],
  [1, 0],
  [1, 2],
  [1, 4],
  [1, 5],
];
const bays = [-14.4, -4.8, 4.8, 14.4];

// constrain the chase camera to the parking aisle, even when looking backwards.
export function garageCamera(camera, pose) {
  if (pose.walking) return;
  const start = pose.x + 8000;
  const dx = camera.position.x - pose.x,
    dz = camera.position.z - pose.z;
  if (Math.hypot(dx, dz) < 1) return;
  let clear = 1;
  for (const [v, d, w] of [
    [start, dx, 15.65],
    [pose.z, dz, 20.65],
  ]) {
    if (d) clear = Math.min(clear, (Math.sign(d) * w - v) / d);
  }
  for (const side of sides) {
    for (const z of bays) {
      const x = start - side * 8;
      const offset = pose.z - z;
      const a = dx * dx + dz * dz;
      const b = x * dx + offset * dz;
      const det = b * b - a * (x * x + offset * offset - 0.72);
      if (b < 0 && det > 0) clear = Math.min(clear, (-b - Math.sqrt(det)) / a);
    }
  }
  camera.position.x = pose.x + dx * clear;
  camera.position.z = pose.z + dz * clear;
  camera.position.y = Math.min(3.18 + (pose.roadY ?? 0), camera.position.y);
  if (clear < 1) camera.rotateX((clear - 1) * 0.19);
}

function kit(group, maps) {
  const batches = new Map(),
    cube = new T.BoxGeometry(),
    temp = new T.Object3D();
  function box(material, x, y, z, w, h, d, yaw = 0) {
    if (!batches.has(material)) batches.set(material, []);
    temp.position.set(x, y, z);
    temp.rotation.y = yaw;
    temp.scale.set(w, h, d);
    temp.updateMatrix();
    batches.get(material).push(temp.matrix.clone());
  }
  function finish() {
    for (const [paint, transforms] of batches) {
      const mat = paint.isMaterial ? paint : new T.MeshStandardMaterial({ color: paint, roughness: 0.57 });
      const part = new T.InstancedMesh(cube, mat, transforms.length);
      transforms.forEach((matrix, i) => part.setMatrixAt(i, matrix));
      part.receiveShadow = true;
      group.add(part);
    }
  }
  function sign(text, x, y, z, w, h, bg = "#15242c", ink = "white", yaw = 0) {
    const map = canvasMap(Math.round((128 * w) / h), 128, (ctx, width, height) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = ink;
      ctx.font = "bold 78px Helvetica Neue,Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, width / 2, height / 2 + 4, width * 0.91);
    });
    map.flipY = true;
    const panel = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, toneMapped: false }));
    panel.position.set(x, y, z);
    panel.rotation.y = yaw;
    group.add(panel);
  }
  function floor(w, d, color, tile, scale = 4, y = 0) {
    const tex = maps[tile].clone();
    tex.repeat.set(w / scale, d / scale);
    const slab = new T.Mesh(
      new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
      new T.MeshStandardMaterial({ map: tex, color, roughness: 0.78 }),
    );
    slab.receiveShadow = true;
    slab.position.y = y;
    group.add(slab);
    return slab;
  }
  const led = new T.MeshBasicMaterial({ color: 0xe5f9ff, toneMapped: false });
  const glow = new T.MeshBasicMaterial({ color: 0xffdda0, toneMapped: false });
  return { box, floor, sign, finish, led, glow, group };
}

function lift({ box, led, sign }, z, label, y = 0, yaw = 0) {
  const f = Math.cos(yaw);
  box(0x1f2729, 0, y + 1.46, z, 3.12, 2.92, 0.18);
  for (const s of sides) {
    box(0x8d9092, s * 0.56, y + 1.17, z + f * 0.1, 1.1, 2.34, 0.09);
    box(0x53585e, s * 1.19, y + 1.17, z + f * 0.12, 0.12, 2.34, 0.1);
  }
  box(0x383d43, 1.4, y + 1.15, z + 0.11 * f, 0.14, 0.41, 0.07);
  box(led, 1.4, y + 1.2, z + 0.15 * f, 0.06, 0.06, 0.02);
  sign(label, 0, y + 2.62, z + 0.14 * f, 2.45, 0.45, "#121b1e", "#ffd399", yaw);
}

// bake the ceiling light pools, expansion seams, bay numbering and markings
// into one floor print rather than adding a light source for each luminaire.
function parkingFloor(group, surface) {
  const map = canvasMap(1536, 2016, (ctx, w, h) => {
    ctx.scale(48, 48);
    ctx.translate(16, 21);
    ctx.fillStyle = "#242a32";
    ctx.fillRect(-16, -21, 32, 42);
    for (const x of [-12, 0, 12])
      for (let z = -19.2; z <= 19.3; z += 6.4) {
        const light = ctx.createRadialGradient(x, z, 0, x, z, 8);
        light.addColorStop(0, "#949da7");
        light.addColorStop(1, "#66788e00");
        ctx.fillStyle = light;
        ctx.fillRect(x - 8, z - 8, 16, 16);
      }
    ctx.fillStyle = "#17253066";
    for (let z = -20.8; z <= 20.9; z += 3.2) ctx.fillRect(-16, z, 32, 0.03);
    for (let x = -16; x <= 16; x += 4) ctx.fillRect(x, -21, 0.03, 42);
    ctx.fillStyle = "#dce3de";
    for (const s of sides) {
      ctx.save();
      ctx.scale(s, 1);
      ctx.fillRect(8.9, -20.8, 0.1, 41.6);
      for (let z = -20.8; z <= 20.9; z += 3.2) ctx.fillRect(9, z, 6.7, 0.1);
      ctx.restore();
      for (let j = -6; j <= 6; j++) {
        ctx.save();
        ctx.translate(s * 9.66, j * 3.2);
        ctx.rotate((-s * Math.PI) / 2);
        ctx.font = "bold 0.68px Arial";
        ctx.textAlign = "center";
        ctx.fillText(String(120 + j + 20 * s), 0, 0);
        ctx.restore();
      }
    }
    for (const z of [-10, 0, 10]) {
      ctx.fillStyle = "#ffcb4f";
      ctx.fillRect(-0.13, z - 0.6, 0.26, 1.6);
      ctx.beginPath();
      ctx.moveTo(-0.85, z - 0.4);
      ctx.lineTo(0, z - 1.43);
      ctx.lineTo(0.85, z - 0.4);
      ctx.fill();
    }
    for (const [s, j] of parked) {
      ctx.fillStyle = "#070c1566";
      ctx.fillRect(s * 12.85 - 2.32, j * 3.2 - 1.05, 4.64, 2.1);
    }
  });
  map.flipY = true;
  const print = new T.Mesh(
    new T.PlaneGeometry(32, 42).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map, toneMapped: false, transparent: true, opacity: 0.69, depthWrite: false }),
  );
  print.position.y = surface.position.y + 0.003;
  group.add(print);
}

function garage(parts, cars, site) {
  const { group, box, led, sign, floor } = parts;
  group.add(new T.HemisphereLight(0xcde6ff, 0x595b71, 1.05));
  parkingFloor(group, floor(32, 42, 0xa9b1ba, "concrete"));
  box(0x58616c, 0, 4.44, 0, 32.5, 0.4, 42.5);
  const grey = 0x8e979d,
    teal = site?.accent ?? 0x08685f;
  for (const s of sides) {
    box(grey, 0, 2.2, s * 21.12, 32.48, 4.42, 0.24);
    box(grey, s * 16.12, 2.2, 0, 0.24, 4.42, 42.48);
    box(teal, 0, 1.65, s * 20.94, 32, 0.95, 0.1);
    box(teal, s * 15.94, 1.65, 0, 0.1, 0.95, 42);
    box(0x272e35, 0, 0.32, s * 20.91, 32, 0.64, 0.18);
    box(0x272e35, s * 15.91, 0.32, 0, 0.18, 0.64, 42);
    for (const z of bays) {
      box(grey, 8 * s, 2.14, z, 0.8, 4.28, 0.8);
      box(teal, 8 * s, 1.72, z, 0.82, 1.54, 0.82);
      box(0x1a2126, 8 * s, 0.3, z, 0.87, 0.6, 0.87);
      for (const h of [0.25, 0.48]) box(0xffbd29, 8 * s, h, z, 0.88, 0.09, 0.88);
      for (const side of sides)
        sign(
          "P1",
          8 * s,
          1.82,
          z + 0.415 * side,
          0.76,
          0.55,
          site?.accent ?? "#05645c",
          "#ffffff",
          side > 0 ? 0 : Math.PI,
        );
    }
    for (let j = -6; j <= 6; j++) {
      box(0xcab35e, 14.93 * s, 0.095, j * 3.2, 0.2, 0.19, 1.84);
      box(0x263241, s * 5.8, 3.96, j * 3.2, 0.95, 0.08, 3.18);
      box(0xbd4133, s * 4.61, 3.74, j * 3.2, 0.12, 0.12, 3.2);
      box(0x384249, s * 4.61, 3.89, j * 3.2, 0.19, 0.34, 0.06);
    }
    sign(
      site?.name.toUpperCase() ?? "BREMNER",
      s * 9,
      1.68,
      -20.86,
      5,
      0.85,
      site?.accent ?? "#0b4144",
      "#edf8f6",
    );
    sign("P1   /   EXIT", s * 8, 1.68, 20.86, 5, 0.85, "#0b4144", "#edf8f6", Math.PI);
  }
  for (const z of bays) box(0x697077, 0, 3.96, z, 32, 0.55, 0.8);
  for (const x of [-12, 0, 12])
    for (let z = -19.2; z <= 19.3; z += 6.4) {
      box(0x293241, x, 3.77, z, 3.24, 0.18, 0.5);
      box(led, x, 3.66, z, 3, 0.052, 0.32);
    }
  box(0x364451, 0, 1.55, 20.71, 6, 3.1, 0.28);
  for (let j = 1; j <= 20; j++) box(0x646e72, 0, 0.14 * j, 20.55, 5.48, 0.112, 0.07);
  sign((site?.road ?? "BREMNER BLVD") + "   ↑", 0, 3.34, 20.5, 4, 0.56, "#146349", "#ffffff", Math.PI);
  lift(parts, -20.65, "↑   LOBBY   /   ROOF");
  sign(
    site?.city === "New York" ? "↑   PARKING   /   ELEVATORS" : "↑    PARKING      /      LIFTS",
    0,
    3.01,
    -8.5,
    4.8,
    0.55,
  );
  for (const x of [-1.9, 1.9]) box(0x38444a, x, 3.74, -8.5, 0.035, 1, 0.035);
  parked.forEach(([s, j], i) => {
    const source = cars[i % 3 ? 0 : 1];
    const mesh = source.clone();
    mesh.material = source.material.clone();
    if (i % 3) mesh.material.color.setHex([0xcbd2cc, 0x384352, 0x899ca2, 0xb1aba4, 0xd5d1cb][i % 5]);
    mesh.scale.setScalar(i % 3 ? 2.39 : 2.16);
    mesh.rotation.y = -s * Math.PI * 0.5;
    mesh.position.set(12.85 * s, 0.02 - source.geometry.boundingBox.min.y * mesh.scale.y, j * 3.2);
    mesh.castShadow = false;
    group.add(mesh);
  });
}

// brass reliefs above the wall signs share the lobby's instanced box batch.
function relief({ box, glow }, site, x) {
  box(site.accent, x, 3.31, -6.82, 3.4, 1.64, 0.09);
  const line = (dx, y, w, h) => box(glow, x + dx, 3.31 + y, -6.75, w, h, 0.04);
  if (site.city === "Beirut") {
    line(0, -0.15, 0.105, 1.08);
    for (let i = 0; i < 5; i++) line(0, 0.56 - i * 0.21, 0.38 + i * 0.4, 0.09);
    line(0, -0.66, 1.05, 0.06);
  } else {
    const levels =
      site.city === "Dubai" ? [2, 3, 2, 5, 9, 19, 10, 3, 4, 2, 3] : [4, 8, 5, 12, 8, 19, 11, 6, 9, 7, 4];
    levels.forEach((n, i) => {
      const h = n * 0.067;
      line((i - 5) * 0.235, h / 2 - 0.62, 0.115, h);
      if (n >= 12) line((i - 5) * 0.235, h - 0.6, 0.038, 0.16);
    });
  }
}

function lobby(parts, site) {
  const { group, box, sign, glow, floor } = parts;
  group.add(new T.HemisphereLight(0xffedd4, 0xc89076, 1.1));
  const tile = floor(16, 14, 0x827974, "concrete", 4);
  tile.material.roughness = 0.37;
  for (let x = -8; x <= 8; x += 2) box(0x2d2724, x, 0.006, 0, 0.018, 0.008, 14);
  for (let z = -6; z <= 6; z += 2) box(0x2d2724, 0, 0.006, z, 16, 0.008, 0.018);
  box(0x39312c, 0, 4.71, 0, 16.2, 0.24, 14.3);
  for (const side of sides) {
    box(0x322720, 0, 2.3, side * 7.12, 16.24, 4.6, 0.26);
    box(0x393839, side * 8.12, 2.3, 0, 0.26, 4.6, 14.24);
    for (let i = -37; i <= 37; i++) {
      if (Math.abs(i) < 10) continue;
      box(i % 2 ? 0x945e35 : 0x91603a, i * 0.21, 2.32, side * 6.95, 0.142, 4.55, 0.12);
    }
    for (const x of [2.1, 7.5]) box(glow, side * x, 4.55, 0, 0.05, 0.03, 13.9);
    for (let z = -6; z <= 6; z += 2) {
      box(0x897965, side * 7.99, 2.29, z, 0.08, 4.53, 1.96);
      box(0x352d28, side * 7.88, 1.25, z, 0.18, 1.46, 1.83);
      box(glow, side * 7.86, 2.3, z, 0.21, 0.046, 1.75);
    }
    const text = site ? (side < 0 ? site.name : site.city).toUpperCase() : side < 0 ? "BREMNER" : "TORONTO";
    sign(text, side * 4.75, 2, -6.81, 3.4, 0.65, "#1d1f20", "#fce7c2");
    if (site) relief(parts, site, side * 4.75);
    box(glow, side * 1.81, 2, -6.85, 0.052, 3.85, 0.065);
  }
  lift(parts, -6.68, "↑   SKY TERRACE");
  lift(parts, 6.68, "↓   P1   /   STREET", 0, Math.PI);
  for (const x of [-4.7, 4.7]) {
    box(0x58402e, x, 3.95, 0, 0.05, 1.3, 0.05);
    for (const r of [0.62, 0.91]) {
      const ring = new T.Mesh(new T.TorusGeometry(r, 0.038, 8, 48), glow);
      ring.position.set(x, 3.14 + r * 0.3, 0);
      ring.rotation.x = -Math.PI * 0.5;
      group.add(ring);
    }
  }
}

function terrace(parts, site) {
  const { group, box, sign, glow, floor } = parts;
  floor(20.5, 20.5, 0x97978e, "paving", 4);
  box(0x484549, 0, -0.18, 0, 20.6, 0.31, 20.6);
  const steel = 0x2b3640;
  const glass = new T.MeshStandardMaterial({
    color: 0x97cce2,
    metalness: 0.34,
    roughness: 0.23,
    transparent: true,
    opacity: 0.21,
    depthWrite: false,
  });
  for (const s of sides) {
    for (let i = -10; i <= 10; i += 2) {
      box(steel, i, 0.59, s * 10, 0.055, 1.18, 0.055);
      box(steel, s * 10, 0.59, i, 0.055, 1.18, 0.055);
    }
    for (const h of [0.085, 1.17]) {
      box(steel, 0, h, s * 10, 20, 0.064, 0.08);
      box(steel, s * 10, h, 0, 0.08, 0.064, 20);
    }
    box(glass, 0, 0.64, s * 10, 20, 1.03, 0.028);
    box(glass, s * 10, 0.64, 0, 0.028, 1.03, 20);
    box(glow, 0, 0.053, s * 9.95, 20, 0.015, 0.019);
    box(glow, s * 9.95, 0.053, 0, 0.019, 0.015, 20);
  }
  box(0x384247, 0, 1.5, 10.86, 4.5, 3.1, 1.88);
  lift(parts, 9.91, "↓   LOBBY", 0, Math.PI);
  sign(
    site ? site.name.toUpperCase() + "   /   SKY TERRACE" : "SKY TERRACE",
    site ? -5 : 0,
    1,
    -9.94,
    site ? 3.2 : 2.2,
    0.27,
    site?.accent ?? "#172832",
    "#fff8db",
  );
}

function harbour(parts, maps) {
  const { group, box, sign, floor } = parts;
  const grass = floor(400, 300, 0x9dbf80, "grass", 9, -0.12);
  grass.position.z = 123;
  const board = floor(138, 12, 0xb7ad9b, "paving");
  board.position.z = -33;
  box(0x67574a, 0, -1.17, -39, 138, 2.35, 0.4);
  const path = floor(7, 110, 0xbbaf96, "paving", 4, -0.03);
  path.position.z = 27;
  for (const s of sides) {
    box(0x584733, 5 * s, 2.05, -22, 0.28, 4.2, 0.28);
    box(0x4a4a37, 5 * s, 4.2, -22, 0.53, 0.13, 0.53);
    box(0x2e4a3a, s * 4.3, 0.75, -22, 1.9, 1.5, 0.12);
    sign(s > 0 ? "FERRY" : "DOCK", s * 4.3, 0.97, -21.92, 1.76, 0.48, "#1f4b36");
  }
  box(0x3e553e, 0, 3.45, -22, 10, 1.05, 0.28);
  sign("CENTRE ISLAND", 0, 3.45, -21.83, 9.5, 1.02, "#134a35", "#fcf3d7");
  for (let i = -17; i <= 17; i++) {
    box(0x353e40, 4 * i, 0.59, -38.35, 0.084, 1.18, 0.084);
    if (i % 3 === 1 || i % 3 === -1) {
      box(0x353e40, 4 * i, 1.8, -38.45, 0.09, 3.6, 0.09);
      box(parts.glow, 4 * i, 3.72, -38.45, 0.3, 0.42, 0.3);
      box(0x24323a, 4 * i, 4, -38.45, 0.47, 0.14, 0.47);
    }
  }
  for (const h of [0.26, 0.54, 0.82, 1.14]) box(0x323b40, 0, h, -38.35, 138, 0.038, 0.05);
  const positions = [];
  for (const s of sides) for (let i = 0; i < 8; i++) positions.push([7 * s, -17 + i * 7.5]);
  const random = randomStream(398);
  for (let i = 0; i < 72; i++) {
    const sign = random() > 0.5 ? 1 : -1;
    positions.push([sign * (66 + random() * 54), -21 + random() * 110]);
  }
  const trees = plantTrees(group, positions, maps);
  const boat = new T.Object3D();
  const deck = kit(boat, maps);
  deck.box(0x1f5b4b, 0, 1.4, 0, 8, 2.5, 20);
  deck.box(0xf6efe6, 0, 2.65, 0, 8.4, 0.26, 20.4);
  deck.box(0xf5f4e9, 0, 4.1, 0, 7.7, 3.1, 16);
  deck.box(0x295964, 0, 4.5, 0, 7.8, 1.35, 16.2);
  for (const s of sides) for (let k = -7; k <= 7; k++) deck.box(0xfcf3df, s * 3.94, 4.5, k, 0.12, 1.4, 0.084);
  deck.box(0x116f58, 0, 5.68, 0, 8.18, 0.27, 16.4);
  deck.box(0xf5eee1, 0, 6.6, -1, 4.8, 2.05, 5.4);
  deck.box(0x274454, 0, 6.95, -1, 4.88, 0.84, 5.5);
  deck.box(0x1a2b33, 0, 8, 1.6, 1, 2, 1);
  deck.box(0x993126, 0, 8.14, 1.6, 1.08, 0.6, 1.08);
  for (const s of sides) {
    for (let i = -4; i <= 4; i++) deck.box(0xf3ecdd, s * 4, 3.24, i * 2.35, 0.06, 1.12, 0.06);
    for (const y of [3.15, 3.78]) {
      deck.box(0xe0edee, s * 4, y, 0, 0.06, 0.06, 20);
      deck.box(0xe0edee, 0, y, 10 * s, 8, 0.06, 0.06);
    }
  }
  for (let j = -3; j <= 3; j++) deck.box(0xf4f3ee, j, 3.28, -10, 0.06, 1.1, 0.06);
  deck.finish();
  group.add(boat);
  function ferry(camera, left) {
    const fraction = left / 5.5;
    boat.position.set(19, -1.5, -52 - 1580 * fraction);
    if (left <= 0) return;
    camera.position.set(0, 4.32 + 0.036 * Math.cos(5 * left), -8.55);
    camera.position.add(boat.position);
    group.localToWorld(camera.position);
    camera.lookAt(-220, 102, -710);
    camera.rotateZ(0.008 * Math.sin(4 * left));
  }
  return { trees, ferry };
}

function roomCamera(room, origin) {
  const outlines = [], obstacles = [];
  if (room === "garage") {
    outlines.push([[-16, -21], [16, -21], [16, 21], [-16, 21]]);
    for (const side of sides) for (const z of bays) obstacles.push([side * 8, z, 0.55]);
  } else if (room === "lobby") {
    outlines.push([[-8, -6.6], [8, -6.6], [8, 6.6], [-8, 6.6]]);
  } else if (room === "roof") {
    // the camera can look over the glass railing but must stay in front of the lift.
    outlines.push([[-2.25, 9.8], [2.25, 9.8], [2.25, 11.8], [-2.25, 11.8]]);
  } else {
    for (const side of sides) {
      obstacles.push([side * 5, -22, 0.19]);
      for (let i = 0; i < 8; i++) obstacles.push([side * 7, -17 + i * 7.5, 0.29]);
    }
  }
  const sweep = streetClearance({ buildings: outlines, obstacles });
  return (x, z, dx, dz, reach) => sweep(x - origin, z, dx, dz, reach);
}

export function buildPlace(room, cars, maps, site, origin) {
  const group = new T.Object3D();
  group.name = room;
  const parts = kit(group, maps);
  let extra;
  if (room === "garage") garage(parts, cars, site);
  if (room === "lobby") lobby(parts, site);
  if (room === "roof") terrace(parts, site);
  if (room === "island") extra = harbour(parts, maps);
  parts.finish();
  return { group, cameraClearance: roomCamera(room, origin), ...extra };
}
