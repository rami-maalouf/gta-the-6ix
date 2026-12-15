import * as T from "./three.js";
import { equipment } from "./airport-geometry.js";
import { canvasMap, randomStream } from "./surfaces.js";
import { islands, limits } from "./harbour.js";

const sides = [-1, 1];

// the regional map is a few metres per pixel. carry the park down to the
// collision line so that even a low camera sees a bank rather than a cutout.
function shoreline(group, random) {
  const points = [], colours = [], indices = [];
  const trees = [], tints = [], coords = [], faces = [], offsets = [];
  const rocks = [];
  const colour = new T.Color();
  function tree(x, y, z, h, w = h * (0.32 + 0.19 * random())) {
    const variant = Math.floor(random() * 4);
    const i = trees.length / 3;
    const r = 0.71 + random() * 0.53, g = 0.77 + random() * 0.33;
    for (const side of sides) {
      const u = (variant + (side < 0 ? 0.005 : 0.995)) / 4;
      trees.push(x, y, z, x, y + h, z);
      offsets.push(w * side, w * side);
      coords.push(u, 0.984, u, 0.016);
      tints.push(r * 0.6, g * 0.62, 0.62, r, g, 0.93);
    }
    faces.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  }
  for (let i = 1; i < islands.length; i++) {
    const [x0, z0] = islands[i - 1], [x1, z1] = islands[i];
    const dx = x1 - x0, dz = z1 - z0;
    const length = Math.hypot(dx, dz);
    const steps = Math.ceil(length / 4.8);
    for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
      const x = x0 + dx * j / steps, z = z0 + dz * j / steps;
      const strip = [
        [0, -1.5, 0x514b3e],
        [1.25 + random(), -0.5, 0x8b8575],
        [3 + random(), 0.07, 0x768244],
        [12 + 5 * random(), 0.2, 0x4e682d],
        [115, 0.02, 0x405526],
      ];
      for (const [k, [depth, y, code]] of strip.entries()) {
        const n = points.length / 3, p = n - strip.length;
        points.push(x + depth, y, z);
        colour.setHex(code).multiplyScalar(0.68 + random() * 0.57);
        colours.push(colour.r, colour.g, colour.b);
        if (k && p > 0) indices.push(p - 1, p, n, p - 1, n, n - 1);
      }
      if (Math.abs(z + 1190) <= 50) continue;
      const along = Math.atan2(dx, dz);
      const stones = random() < 0.42 ? 1 + Math.floor(random() * 4) : 0;
      for (let k = 0; k < stones; k++) {
        const offset = (random() - 0.5) * 5 / length;
        const size = 0.53 + 1.38 * random();
        const tint = [0x6c6352, 0x817c75, 0x51493e, 0x73665a][k];
        rocks.push([x + 1.4 + dx * offset, -0.8 + random() * 0.32, z + dz * offset,
          -dz / length, size * 0.66, size, tint, along, random() - 0.5]);
      }
      const clump = Math.sin(z * 0.061) * Math.cos(z * 0.013);
      const height = 10 + random() * 11 + 6 * clump;
      const depth = 12 + random() * 10;
      if (random() < 0.63) tree(x + depth, 0.04, z, height, Math.min(height * 0.42, -depth * dz / length));
      if (random() < 0.53 + clump) {
        tree(x + 9, -1.12, z, 2.2 + random() * 4, 3.5);
      }
      tree(x + 22, -1.7, z, 5 + random() * 7, 8.4);
      tree(x + 32 + random() * 35, 0.06, z, 12 + random() * 13 + 7 * clump);
    }
  }
  for (const s of sides) {
    for (let j = 0; j < 18; j++) {
      tree(1919 + random() * 28, 0.24, -1190 + s * (8 + 2.5 * j), 13 + random() * 11);
    }
  }
  for (let j = -8; j <= 8; j++) {
    tree(1966 + random() * 12, -2, -1190 + 7 * j, 18 + random() * 13);
    tree(1958, -1.5, -1190 + 7 * j, 8, 9.6);
  }
  const bank = new T.BufferGeometry();
  bank.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  bank.setAttribute("color", new T.Float32BufferAttribute(colours, 3));
  bank.setIndex(indices);
  bank.computeVertexNormals();
  group.add(new T.Mesh(bank, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
  instances(group, new T.SphereGeometry(1, 5, 3), rocks);

  // one vertical billboard per tree keeps the canopy full even at a grazing
  // angle, with no per-frame cpu work or extra draw calls on phones.
  const crowns = new T.BufferGeometry();
  crowns.setAttribute("position", new T.Float32BufferAttribute(trees, 3));
  crowns.setAttribute("lateral", new T.Float32BufferAttribute(offsets, 1));
  crowns.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
  crowns.setAttribute("uv", new T.Float32BufferAttribute(coords, 2));
  crowns.setIndex(faces);
  const map = canvasMap(1024, 320, ctx => {
    for (let n = 0; n < 4; n++) {
      const x = 128 + n * 256;
      ctx.strokeStyle = "#493e31";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(x, 320);
      ctx.lineTo(x + 2, 191);
      ctx.stroke();
      ctx.lineWidth = 5;
      for (let k = 0; k < 13; k++) {
        ctx.beginPath();
        ctx.moveTo(x, 196 + random() * 69);
        ctx.lineTo(x + (random() - 0.5) * 148, 104 + random() * 76);
        ctx.stroke();
      }
      for (let k = 0; k < 34; k++) {
        const a = k * 2.4 + n, r = (1 - (k / 34) ** 1.6) * (0.72 + random() * 0.31);
        const u = x + Math.cos(a) * r * 80, v = 142 + Math.sin(a) * r * (82 + n * 5);
        const spread = 22 + random() * 17;
        const shade = v > 166 ? ["#202e24", "#354530", "#425b32"] : ["#2b422f", "#4c6136", "#7a8d4c"];
        for (const [level, paint] of shade.entries()) {
          ctx.fillStyle = paint;
          ctx.beginPath();
          for (let m = 0; m < 54; m++) {
            const dir = random() * 6.28, d = Math.sqrt(random()) * (spread - level * 6);
            const cx = u + Math.cos(dir) * d, cy = v + Math.sin(dir) * d - level * 8;
            const size = (1 + random() * 1.4) * (3.8 - level * 1.45);
            ctx.moveTo(cx + size, cy);
            ctx.arc(cx, cy, size, 0, Math.PI * 2);
          }
          ctx.fill();
        }
      }
    }
  });
  map.anisotropy = 1;
  const leaves = new T.MeshBasicMaterial({ map, alphaTest: 0.4, vertexColors: true, side: T.DoubleSide });
  leaves.onBeforeCompile = shader => {
    shader.vertexShader = "attribute float lateral;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec2 direction = cameraPosition.xz - position.xz;
      transformed.xz += lateral * vec2(direction.y, -direction.x) / max(0.1, length(direction));
    `);
  };
  group.add(new T.Mesh(crowns, leaves));
  return leaves;
}

function instances(group, geometry, items) {
  const mesh = new T.InstancedMesh(geometry, new T.MeshStandardMaterial({ roughness: 0.74 }), items.length);
  const part = new T.Object3D(), colour = new T.Color();
  items.forEach(([x, y, z, w, h, d, paint, yaw = 0, slope = 0], i) => {
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.rotation.set(0, yaw, slope);
    part.updateMatrix();
    mesh.setMatrixAt(i, part.matrix);
    mesh.setColorAt(i, colour.setHex(paint));
  });
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function wharf(group, { box, light }) {
  const pier = new T.Group();
  pier.position.set(1900, 0, -1190);
  group.add(pier);
  const beams = [], cylinders = [], rings = [], passengers = [];
  const green = 0x15483e, white = 0xfff0cd, steel = 0x283a3c, gold = 0xe8b334;
  const plank = (x, y, z, w, h, d, paint) => box([1900 + x, -1190 + z], y, w, h, d, paint);
  const lamp = (x, y, z, size) => light([1900 + x, -1190 + z], y, 0xffe1a6, size);
  plank(25, 0.24, 0, 50, 0.2, 100, 0x74824a);
  plank(6.8, 0.32, 0, 12.9, 0.37, 100, 0xab8865);
  plank(0.65, -0.75, 0, 0.52, 2.2, 100, 0x4c433a);
  plank(0.42, 0.32, 0, 0.16, 0.26, 100, 0xd0ad75);
  plank(31.4, 0.37, 0, 37.2, 0.09, 7.3, 0xc7b494);
  for (let j = 0; j < 46; j++) plank(0.42 + j * 0.28, 0.506, 0, 0.023, 0.012, 100, 0x705844);
  for (const s of sides) {
    for (let j = 0; j <= 11; j++) {
      const z = s * (5.5 + 4 * j);
      cylinders.push([0.26, -0.26, z, 0.26, 2.56, 0.26, 0x2a2a29], [0.26, 0.89, z, 0.268, 0.21, 0.268, gold]);
      plank(0.96, 1.06, z, 0.12, 1.16, 0.12, steel);
      if (j % 3 !== 2) continue;
      cylinders.push([1.22, 2.6, z, 0.076, 4.3, 0.076, steel], [1.22, 4.83, z, 0.22, 0.46, 0.22, white]);
      plank(1.22, 5.12, z, 0.65, 0.13, 0.65, green);
      lamp(1.22, 4.85, z, 0.58);
    }
    for (let j = 0; j < 4; j++) plank(0.96, 0.78 + j * 0.28, s * 27.5, 0.06, 0.058, 44, steel);
    for (const z of [9.5 * s, 33.5 * s]) {
      rings.push([0.77, 1.13, z, 1, 1, 1, 0xff4e13, -Math.PI / 2]);
      for (const end of sides) {
        plank(0.75, 1.13, z + end * 0.41, 0.19, 0.16, 0.18, white);
        plank(0.75, 1.13 + end * 0.41, z, 0.19, 0.18, 0.16, white);
      }
    }
    // gate and lanterns frame the open gangway.
    plank(4.6, 3.82, 9.35 * s, 0.54, 6.68, 0.55, green);
    plank(4.6, 1.42, 9.35 * s, 0.72, 1.9, 0.75, 0x9c8a6e);
    plank(4.6, 7.29, 9.35 * s, 0.82, 0.28, 0.86, white);
    lamp(4.56, 7.65, 9.35 * s, 0.54);
    plank(6.45, 0.54, 4.9 * s, 12, 0.05, 0.2, gold);
    // open waiting pavilions with pitched roofs, fascia and timber benches.
    const z = 25.5 * s;
    for (let k = -2; k <= 2; k++) {
      for (const edge of sides) {
        plank(8 + 3.42 * edge, 2.26, z + 4.7 * k, 0.23, 3.6, 0.23, green);
        beams.push([8 + edge * 2.85, 3.56, z + 4.7 * k, 1.62, 0.18, 0.19, white, 0, -edge * 0.73]);
      }
      if (k === 2) continue;
      plank(10.55, 0.96, z + 4.7 * k + 2.35, 0.58, 0.22, 3.5, 0xa14a29);
      plank(10.8, 1.26, z + 4.7 * k + 2.35, 0.13, 0.62, 3.5, 0xa14a29);
      for (const end of sides) plank(10.55, 0.72, z + 4.7 * k + 2.35 + end * 1.4, 0.5, 0.43, 0.18, steel);
    }
    for (const edge of sides) {
      beams.push([8 + edge * 2.2, 4.99, z, 4.88, 0.22, 21, 0x276256, 0, -edge * 0.42]);
      for (let j = -10; j <= 10; j++)
        beams.push([8 + edge * 2.2, 5.12, z + j, 4.88, 0.069, 0.048, green, 0, -edge * 0.42]);
      plank(8 + edge * 4.38, 3.92, z, 0.2, 0.34, 21.1, white);
    }
    plank(8, 6.02, z, 0.48, 0.24, 21.2, green);
    for (let k = -2; k <= 2; k++) lamp(5, 3.81, z + 4.5 * k, 0.42);
  }
  // small groups wait under the canopies, leaving the central ramp clear.
  const coats = [0xd04b31, 0x244462, 0xf6e4c9, 0x348496, 0xde892b];
  for (const [i, z] of [-32, -31.1, -20, -19.2, -18.4, -11.7, 15.2, 16, 25, 26.3, 27, 32].entries()) {
    const x = 4.8 + Math.sin(z) * 2;
    const skin = [0x9c6643, 0xd8986d, 0xecbe9b][i % 3];
    const coat = coats[i % coats.length];
    const h = 1.71 + 0.13 * Math.sin(i * 3.7);
    const hip = h - 0.36;
    passengers.push([x, hip + 0.29, z, 0.18, 0.35, 0.24, coat],
      [x, hip + 0.7, z, 0.12, 0.16, 0.106, skin],
      [x + 0.025, hip + 0.79, z, 0.13, 0.104, 0.117, 0x38261d]);
    for (const end of sides) {
      passengers.push([x, (hip + 0.52) / 2, z + end * 0.107, 0.11, (hip - 0.43) / 2, 0.092, 0x273446],
        [x - 0.042, hip + 0.23, z + end * 0.23, 0.08, 0.32, 0.077, coat, 0, -0.22]);
    }
  }
  plank(4.6, 5.83, 0, 0.42, 2.58, 18.65, green);
  for (const y of [4.53, 7.12]) plank(4.6, y, 0, 0.73, 0.14, 18.95, white);
  instances(pier, new T.BoxGeometry(), beams).castShadow = true;
  instances(pier, new T.CylinderGeometry(1, 1, 1, 10), cylinders).castShadow = true;
  instances(pier, new T.TorusGeometry(0.41, 0.086, 5, 20), rings);
  instances(pier, new T.SphereGeometry(1, 7, 5), passengers).castShadow = true;
  const map = canvasMap(1024, 144, ctx => {
    ctx.fillStyle = "#07483d";
    ctx.fillRect(0, 0, 1024, 144);
    ctx.strokeStyle = "#d7ab59";
    ctx.lineWidth = 3;
    ctx.strokeRect(11, 9, 1002, 126);
    ctx.fillStyle = "#fff8de";
    ctx.font = "bold 105px Helvetica Neue, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CENTRE  ISLAND", 512, 78, 918);
  });
  map.flipY = true;
  const sign = new T.Mesh(new T.PlaneGeometry(18.06, 2.41), new T.MeshBasicMaterial({ map, toneMapped: false }));
  sign.rotation.y = -Math.PI / 2;
  sign.position.set(4.36, 5.83, 0);
  pier.add(sign);
  plank(4.7, 5.83, -11.4, 0.15, 10.8, 0.15, 0xe8e4d8);
  const flag = canvasMap(256, 128, ctx => {
    ctx.fillStyle = "#fffdf9";
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = "#e22122";
    ctx.fillRect(0, 0, 64, 128);
    ctx.fillRect(192, 0, 64, 128);
    const half = [[0, 9], [11, 29], [20, 24], [16, 56], [30, 40], [34, 48],
      [53, 44], [47, 63], [54, 66], [26, 88], [31, 96], [2, 91], [2, 117]];
    for (const s of sides) {
      for (const [x, y] of half) ctx.lineTo(128 + s * x, y);
      half.reverse();
    }
    ctx.fill();
  });
  flag.flipY = true;
  const cloth = new T.Mesh(new T.PlaneGeometry(4.6, 2.3, 12, 1),
    new T.MeshStandardMaterial({ map: flag, side: T.DoubleSide }));
  cloth.position.set(4.7, 9.84, -13.7);
  cloth.rotation.y = -Math.PI / 2;
  pier.add(cloth);
  const { position, normal } = cloth.geometry.attributes;
  return (seconds) => {
    for (let i = 0; i < position.count; i++) {
      const d = 2.3 - position.getX(i);
      const phase = 2.75 * d - seconds * 4.7;
      position.setZ(i, d * 0.087 * Math.sin(phase));
      normal.setXYZ(i, 0.087 * (Math.sin(phase) + 2.75 * d * Math.cos(phase)), 0, 1);
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}

// stagger the lateral marks along the crossing. yellow marks run across the
// two outer limits of the playable harbour.
function buoys(group, { light }) {
  const marks = [];
  for (const [x, z, half] of [[480, -1320, 70], [1360, -1237, 62], [1740, -1202, 42]])
    for (const s of sides) marks.push([x, z + s * half, s > 0 ? 0xe62819 : 0x00b86e]);
  for (const [x, z, x1, z1] of limits) {
    const count = Math.ceil(Math.hypot(x1 - x, z1 - z) / 85);
    for (let i = 1; i < count; i++)
      marks.push([x + (x1 - x) * i / count, z + (z1 - z) * i / count, 0xffb90f]);
  }
  const body = new T.CylinderGeometry(0.82, 1.08, 0.94, 10).translate(0, 0.12, 0);
  const stem = new T.CylinderGeometry(0.19, 0.4, 1.58, 8).translate(0, 1.36, 0);
  const cap = new T.CylinderGeometry(0.29, 0.29, 0.28, 8).translate(0, 2.27, 0);
  const mesh = instances(group, T.mergeGeometries([body, stem, cap]),
    marks.map(([x, z, code]) => [x, -1.22, z, 1, 1, 1, code]));
  for (const [x, z, code] of marks) light([x, z], 1.2, code, 0.96);
  const part = new T.Object3D();
  return seconds => {
    for (let i = 0; i < marks.length; i++) {
      const [x, z] = marks[i];
      part.position.set(x, -1.22 + 0.065 * Math.sin(seconds * 1.9 + i), z);
      part.rotation.z = 0.054 * Math.sin(seconds * 1.67 + i * 2.5);
      part.updateMatrix();
      mesh.setMatrixAt(i, part.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}

export function createLanding() {
  const group = new T.Group();
  group.name = "centre-island-landing";
  const parts = equipment(group);
  const leaves = shoreline(group, randomStream(16631));
  const flutter = wharf(group, parts);
  const move = buoys(group, parts);
  const light = parts.finish();
  group.userData.animate = (seconds, darkness = 0) => {
    light(darkness);
    move(seconds);
    flutter(seconds);
    leaves.color.setScalar(1 - 0.91 * darkness);
  };
  group.userData.dispose = () => {
    group.traverse(node => {
      if (!node.isMesh) return;
      node.geometry.dispose();
      node.material.map?.dispose();
      node.material.dispose();
      if (node.isInstancedMesh) node.dispose();
    });
    group.removeFromParent();
  };
  return group;
}
