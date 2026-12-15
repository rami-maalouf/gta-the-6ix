import * as T from "./three.js";
import { wayfinding } from "./campus-details.js";
import { atlas, ground } from "./campus-ground.js";
import { attachNightWindows } from "./night-windows.js";
import { sunlight } from "./time.js";

// one repeating bay per material. the glass curtain walls, lecture halls and
// brick residences have different window rhythms but share the night cycle.
function facade(kind) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d");
  const rect = (color, ...args) => {
    c.fillStyle = color;
    c.fillRect(...args);
  };
  const glass = kind === "glass",
    brick = kind === "brick",
    concrete = kind === "tower";
  rect(glass ? "#466476" : brick ? "#a35a42" : concrete ? "#dbccb3" : "#ccb091", 0, 0, 256, 256);
  if (brick) {
    for (let y = 0; y < 256; y += 6) {
      rect("#b87e68", 0, y, 256, 1);
      for (let x = y % 12 ? 0 : 8; x < 256; x += 16) rect("#b87e68", x, y, 1, 6);
    }
  }
  const side = glass ? 3 : concrete ? 24 : brick ? 44 : 10;
  const top = glass ? 4 : 32;
  const bottom = glass ? 250 : brick ? 183 : 165;
  rect("#303b43", side, top, 256 - 2 * side, bottom - top);
  const gradient = c.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, glass ? "#9fc7d4" : "#718a9a");
  gradient.addColorStop(0.68, glass ? "#528699" : "#405264");
  gradient.addColorStop(1, glass ? "#325b6e" : "#28343c");
  rect(gradient, side + 5, top + 5, 246 - 2 * side, bottom - top - 10);
  rect(glass ? "#d1d7d7" : "#36434d", 126, top, 5, bottom - top);
  rect("#314552", side, top + 30, 256 - 2 * side, 4);
  if (glass) {
    rect("#99b4bb", 0, 185, 256, 42);
    rect("#d7e1e0", 0, 222, 256, 6);
    rect("#e2eceb", 0, 0, 6, 256);
  } else {
    rect("#675b53", side - 4, bottom, 264 - 2 * side, 5);
    rect("#e4dbc8", side - 4, bottom + 5, 264 - 2 * side, 6);
    if (!brick) rect("#917f70", 0, 240, 256, 4);
    if (concrete) rect("#a79681", 0, 0, 8, 256);
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function batch() {
  const positions = [],
    uv = [],
    colors = [];
  const tint = new T.Color();
  function vertex(p, u, v, color) {
    positions.push(...p);
    uv.push(u, v);
    tint.setHex(color);
    colors.push(tint.r, tint.g, tint.b);
  }
  function face(a, b, c, d, color, w = 1, h = 1) {
    vertex(a, 0, 0, color);
    vertex(b, w, 0, color);
    vertex(c, w, h, color);
    vertex(c, w, h, color);
    vertex(d, 0, h, color);
    vertex(a, 0, 0, color);
  }
  function finish(material) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  return { vertex, face, finish };
}

function materialFor(name, kind, base) {
  if (base || /MacKimmie|Taylor|Hunter|Mathison|EEEL|ICT|CCIT|Engineering Block G/.test(name)) return "glass";
  if (kind === "residential" || kind === "dormitory" || /MacEwan|Kinesiology|Engineering|Rozsa/.test(name))
    return "brick";
  if (/Sciences|Tower|Science B/.test(name)) return "tower";
  return "stone";
}

// the barrel roof spans the long axis of the oval. taper the end bays to the
// curved perimeter and run a standing seam across each structural bay.
function ovalRoof(solid, y) {
  const at = (u, v, lift = 0) => [
    -3337 + 0.868 * u + 0.497 * v,
    y + 6 * (1 - (v / 42) ** 2) + lift,
    5024 - 0.497 * u + 0.868 * v,
  ];
  const span = (u) => Math.sqrt(42 ** 2 - Math.max(0, Math.abs(u) - 59) ** 2);
  for (let u = -100; u < 100; u += 5) {
    for (let j = -10; j < 10; j++) {
      const point = (a, b, h) => at(a, (span(a) * b) / 10, h);
      solid.face(point(u, j), point(u, j + 1), point(u + 5, j + 1), point(u + 5, j), 0xe2e3dc);
      solid.face(
        point(u, j, 0.12),
        point(u, j + 1, 0.12),
        point(u + 0.29, j + 1, 0.12),
        point(u + 0.29, j, 0.12),
        0x8e9da4,
      );
    }
  }
}

function buildings(group, data, height) {
  const solid = batch(),
    walls = new Map();
  for (const [name, x, z, kind, base, volumes] of data.buildings) {
    const key = materialFor(name, kind, base);
    if (!walls.has(key)) walls.set(key, batch());
    const wall = walls.get(key);
    const floor = height(x, z),
      oval = name === "Olympic Oval";
    for (const [h, rings] of volumes) {
      const roof = floor + h - (oval ? 6 : 0);
      const contours = rings.map((line) => {
        const ring = [];
        for (let i = 0; i < line.length; i += 2) ring.push(new T.Vector2(line[i], line[i + 1]));
        return ring;
      });
      const triangles = T.ShapeUtils.triangulateShape(contours[0], contours.slice(1));
      const points = contours.flat();
      for (const tri of triangles) {
        for (const i of tri.toReversed())
          solid.vertex([points[i].x, roof, points[i].y], 0, 0, oval ? 0xcbd2d0 : 0x918f88);
        if (base) for (const i of tri) solid.vertex([points[i].x, floor + base, points[i].y], 0, 0, 0x797675);
      }
      for (const ring of contours) {
        for (let j = 0; j < ring.length; j++) {
          const a = ring[j],
            b = ring[(j + 1) % ring.length];
          const at = (v, y) => [v.x, y, v.y];
          const low = floor + base;
          const panel = (mesh, bottom, top, color, w, v) =>
            mesh.face(at(a, bottom), at(b, bottom), at(b, top), at(a, top), color, w, v);
          if (!base) panel(solid, floor - 10, floor + 0.55, 0x80776c);
          const span = a.distanceTo(b);
          const levels = Math.max(1, Math.round((roof - low) / (key === "glass" ? 4.9 : 4)));
          const bays = Math.max(1, Math.round(span / (key === "tower" ? 2.5 : 3.8)));
          if (oval || span < 1.35 || kind === "parking") {
            panel(solid, low + 0.54, roof - 0.45, oval ? 0xc3c6bf : 0xc6bba9);
            for (let y = low + 1.7; y < roof - 1.6; y += 3.8) {
              const dx = ((b.y - a.y) * 0.03) / span,
                dz = ((a.x - b.x) * 0.03) / span;
              const q = (p, t) => [p.x - dx, t, p.y - dz];
              solid.face(q(a, y), q(b, y), q(b, y + 1), q(a, y + 1), 0x445868);
            }
          } else panel(wall, low + (base ? 0 : 0.54), roof - 0.45, 0xffffff, bays, levels);
          panel(solid, roof - 0.45, roof + 0.15, 0xded9cc);
        }
      }
      if (oval) ovalRoof(solid, roof);
    }
  }
  const lights = [];
  wayfinding(group, solid, height, data);
  group.add(solid.finish(new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide })));
  for (const [style, mesh] of walls) {
    const material = new T.MeshStandardMaterial({
      map: facade(style),
      side: T.DoubleSide,
      roughness: style === "glass" ? 0.38 : 0.85,
    });
    lights.push(attachNightWindows(material, "bayglass"));
    group.add(mesh.finish(material));
  }
  return lights;
}

function trees(group, data, height) {
  const dummy = new T.Object3D();
  const trunk = new T.InstancedMesh(
    new T.CylinderGeometry(0.14, 0.23, 1, 6),
    new T.MeshStandardMaterial({ color: 0x645040 }),
    data.trees.length,
  );
  const crowns = new T.InstancedMesh(
    new T.SphereGeometry(1, 8, 6),
    new T.MeshStandardMaterial(),
    data.trees.length,
  );
  data.trees.forEach(([x, z], i) => {
    const y = height(x, z),
      h = 6 + ((i * 7) % 13) * 0.42;
    dummy.position.set(x, y + 0.24 * h, z);
    dummy.scale.set(1, h * 0.54, 1);
    dummy.updateMatrix();
    trunk.setMatrixAt(i, dummy.matrix);
    dummy.position.y = y + 0.68 * h;
    dummy.scale.set(0.33 * h, 0.4 * h, 0.31 * h);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);
    crowns.setColorAt(i, new T.Color([0x5a7943, 0x456a42, 0x7e9147, 0x44654c][i % 4]));
  });
  crowns.castShadow = trunk.castShadow = true;
  group.add(trunk, crowns);
}

export function campus({ scene, data: { campus: data }, height }) {
  const links = new Set(data.links);
  let group, lights;
  function dispose() {
    if (!group) return;
    group.removeFromParent();
    for (const mesh of group.children) {
      mesh.dispose?.();
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
    group = null;
  }
  return {
    drawMap: atlas(data),
    replaces: () => false,
    residential: (r) => links.has(r),
    trafficSpeed: (r) => (links.has(r) ? 7 : undefined),
    update(p, flight, hour) {
      const distance = Math.hypot(p.x + 3450, p.z - 4850);
      const range = flight ? 6200 : 2250;
      if (distance > range + 500) return dispose();
      if (distance > range && !group) return;
      if (!group) {
        group = new T.Group();
        group.add(ground(data, height));
        lights = buildings(group, data, height);
        trees(group, data, height);
        scene.add(group);
      }
      const night = sunlight(hour).lights;
      for (const uniform of lights) uniform.value = night;
    },
    dispose,
  };
}
