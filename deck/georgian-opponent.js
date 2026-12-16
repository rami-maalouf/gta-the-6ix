import { headGeometry, neckSection, portraitMaterial } from "./georgian-head.js";
import * as T from "./three.js";

// This is a fictional match. Measurements are in metres, with
// the positive Z axis pointing towards the other end of the table.
const skin = 0xc48668,
  navy = 0x232a38;
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const sat = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => sat(x) ** 2 * (3 - 2 * sat(x));
const mix = (a, b, t) => a + (b - a) * t;

// Batch all details that move together. A profile describes ascending
// horizontal sections [height, x radius, z radius, z offset, x offset].
function part(parent, material, shape) {
  const points = [],
    colors = [],
    indices = [];
  function form(tint, rows, sides = 16, tilt = 0, contour, openTop = false) {
    const start = points.length / 3;
    const color = new T.Color(tint);
    rows.forEach(([h, w, d = w, z = 0, x = 0], r) => {
      for (let j = 0; j < sides; j++) {
        const a = (j * Math.PI * 2) / sides,
          dx = w * Math.sin(a);
        const dz = -d * Math.cos(a);
        points.push(x + dx, h + tilt * dx, z + dz + (contour?.(dx, h, dz) ?? 0));
        colors.push(color.r, color.g, color.b);
        if (r === 0) continue;
        const i = start + r * sides + j,
          k = start + r * sides + ((j + 1) % sides);
        indices.push(i - sides, i, k, i - sides, k, k - sides);
      }
    });
    const top = start + (rows.length - 1) * sides;
    for (let j = 1; j < sides - 1; j++) {
      indices.push(start, start + j, start + j + 1);
      if (!openTop) indices.push(top, top + j + 1, top + j);
    }
    return top;
  }
  function oval(tint, x, y, z, w, h, d, tilt = 0, sides = 12, contour) {
    const rows = [];
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8 - 0.5) * Math.PI;
      rows.push([y + h * Math.sin(a), w * Math.cos(a), d * Math.cos(a), z, x]);
    }
    form(tint, rows, sides, tilt, contour);
  }
  // Sew successive closed cross sections together. The end sections
  // taper into the placket, with the high edge turned over at the nape.
  function sweep(tint, sections) {
    const color = new T.Color(tint);
    sections.forEach((section, row) => {
      const start = points.length / 3,
        n = section.length;
      section.forEach(([x, y, z, light], j) => {
        points.push(x, y, z);
        colors.push(color.r * light, color.g * light, color.b * light);
        if (!row) return;
        const a = start + j,
          b = start + ((j + 1) % n);
        indices.push(a - n, a, b, a - n, b, b - n);
      });
    });
  }
  shape(form, oval, sweep);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, material);
  parent.add(mesh);
  return mesh;
}

const headPivot = 1.552;
const shoulderAnchor = vec(0, 0.601, 0.021);

// The stored RGB values are indexed by vertex, in linear color space.
function matchHead(parent, anatomy, profile) {
  const material = anatomy ? portraitMaterial() : new T.MeshStandardMaterial({ color: 0xc18668 });
  const geometry = headGeometry(anatomy, profile);
  geometry.translate(0, -headPivot, 0);
  const head = new T.Mesh(geometry, material);
  head.castShadow = head.receiveShadow = true;
  parent.add(head);
  return head;
}

// Both meshes terminate on the same 48-point ring, in opposite winding.
// Blend the rotations over the throat, leaving the chin and lips rigid.
// Linear blending lets the inside of the bend compress naturally.
function bindNeck(head, torso, top) {
  const start = head.geometry.userData.neckStart;
  if (start == null) return () => {};
  const { position, normal, color } = head.geometry.attributes;
  const body = torso.geometry.attributes;
  const count = 48;
  const rim = (k) => top + ((count * 1.5 - k) % count);
  torso.geometry.userData.neckStart = top;
  const joints = [],
    byIndex = [];
  for (let i = 0; i < start + count; i++) {
    const y = position.getY(i),
      z = position.getZ(i);
    const weight =
      i >= start ? 1 : ease((0.014 - y) / (0.014 + headPivot - neckSection.y)) * ease((0.062 - z) / 0.03);
    if (!weight) continue;
    const p = vec().fromBufferAttribute(position, i);
    const original = vec().fromBufferAttribute(normal, i);
    const smooth = i >= start ? 0 : ease((0.004 - y) / 0.024) * ease((0.058 - z) / 0.018);
    const joint = {
      i,
      weight,
      smooth,
      original,
      fixed: p.clone().multiplyScalar(1 - weight),
      moving: p.multiplyScalar(weight),
      sum: vec(),
      neighbors: new Set(),
    };
    joints.push(joint);
    byIndex[i] = joint;
  }
  // Use only the close-up mesh, so triangles shared with the distant
  // draw range don't bias the surface normals below the jaw.
  const faces = [];
  const indices = head.geometry.index.array;
  const end = head.geometry.userData.closeCount ?? indices.length;
  for (let i = 0; i < end; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2];
    if (!byIndex[a] && !byIndex[b] && !byIndex[c]) continue;
    faces.push(a, b, c);
    byIndex[a]?.neighbors.add(b).add(c);
    byIndex[b]?.neighbors.add(c).add(a);
    byIndex[c]?.neighbors.add(a).add(b);
  }
  // Relax irregular scan edges near the bend. Smoothing is linear, so
  // we can do it once on each contribution before applying the rotation.
  const v = vec(),
    origin = vec(),
    edge = vec();
  for (const key of ["fixed", "moving"]) {
    for (let pass = 0; pass < 4; pass++) {
      for (const joint of joints) {
        const { neighbors, smooth, sum } = joint;
        if (!smooth) continue;
        sum.set(0, 0, 0);
        for (const j of neighbors) {
          if (byIndex[j]) sum.add(byIndex[j][key]);
          else if (key === "fixed") sum.add(v.fromBufferAttribute(position, j));
        }
        sum.multiplyScalar(1 / neighbors.size).lerp(joint[key], 1 - 0.56 * smooth);
      }
      for (const joint of joints) if (joint.smooth) joint[key].copy(joint.sum);
    }
  }
  for (const joint of joints) joint.neighbors = null;
  const relative = new T.Quaternion(),
    inverse = new T.Quaternion(),
    turn = new T.Quaternion(),
    previous = new T.Quaternion(0, 0, 0, 0);
  const blendRows = 5;
  const first = top - (blendRows - 1) * count;
  const neckColor = body.color.array.slice(3 * first, 3 * (top + count));
  let version = -1;
  return () => {
    // Both portrait streams arrive after construction. Fade their baked
    // tones into the shirt's exposed skin over the next five rows.
    if (version !== color.version) {
      version = color.version;
      for (let k = 0; k < count; k++) {
        const j = rim(k);
        origin.fromBufferAttribute(color, start + k);
        for (let row = 0; row < blendRows; row++) {
          const index = j - row * count;
          v.fromArray(neckColor, 3 * (index - first)).lerp(origin, 1 - ease(row / blendRows));
          body.color.setXYZ(index, v.x, v.y, v.z);
        }
      }
      body.color.needsUpdate = true;
    }
    relative.copy(head.quaternion).invert().multiply(torso.quaternion);
    if (relative.equals(previous)) return;
    previous.copy(relative);
    inverse.copy(relative).invert();
    for (const { i, fixed, moving, sum } of joints) {
      v.copy(moving).applyQuaternion(relative).add(fixed);
      position.setXYZ(i, v.x, v.y, v.z);
      sum.set(0, 0, 0);
    }
    // Normals from the bent surface include the changing tangent between
    // the two bones. Blend back to the sculpted normals near the face.
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i],
        b = faces[i + 1],
        c = faces[i + 2];
      origin.fromBufferAttribute(position, a);
      v.fromBufferAttribute(position, b).sub(origin);
      edge.fromBufferAttribute(position, c).sub(origin);
      v.cross(edge);
      byIndex[a]?.sum.add(v);
      byIndex[b]?.sum.add(v);
      byIndex[c]?.sum.add(v);
    }
    for (const { i, original, weight, sum, smooth } of joints) {
      turn.identity().slerp(relative, weight);
      v.copy(original)
        .applyQuaternion(turn)
        .lerp(sum.normalize(), i >= start ? 0.45 : smooth * 0.76)
        .normalize();
      normal.setXYZ(i, v.x, v.y, v.z);
      if (i >= start) {
        v.applyQuaternion(inverse);
        body.normal.setXYZ(rim(i - start), v.x, v.y, v.z);
      }
    }
    body.normal.clearUpdateRanges();
    body.normal.addUpdateRange(3 * top, 3 * count);
    body.normal.needsUpdate = true;
    for (const attr of [position, normal]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(3 * joints[0].i, 3 * (joints.at(-1).i - joints[0].i + 1));
      attr.needsUpdate = true;
    }
  };
}

// Geometric two-link solve. Project the bend direction onto the plane
// perpendicular to the chord to keep elbows and knees on the same side.
export function hinge(a, b, pole, upper, lower) {
  const axis = b.clone().sub(a);
  const distance = axis.length();
  axis.normalize();
  const along = (distance * distance + upper * upper - lower * lower) / (2 * distance);
  const lift = Math.sqrt(Math.max(0, upper * upper - along * along));
  const bend = pole.addScaledVector(axis, -pole.dot(axis)).normalize();
  return a.clone().addScaledVector(axis, along).addScaledVector(bend, lift);
}
const up = vec(0, 1, 0);
export function place(mesh, a, b, length) {
  const axis = b.clone().sub(a);
  mesh.position.copy(a);
  mesh.scale.y = axis.length() / length;
  mesh.quaternion.setFromUnitVectors(up, axis.normalize());
}

export function createPlayerRig(anatomy, profile) {
  const group = new T.Group();
  const [cotton, seam, white, pocketColor] = profile?.shirt ?? [0xd1d0d3, 0xb7b4bb, 0xe5e3e4, 0xdad9dd];
  const polo = !!profile?.shirt;
  const complexion = polo ? 0xd39679 : skin;
  const skinRed = new T.Color(complexion).r;
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 });
  const piece = (shape) => part(group, material, shape);
  // One repeating swatch for the polo and both sleeves. Mipmaps resolve
  // the small knit into an even tone at normal playing distance.
  let knit;
  if (polo && typeof document !== "undefined") {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 128;
    const ctx = tile.getContext("2d");
    const pixels = ctx.createImageData(128, 128);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const loop = Math.cos((Math.PI * (x + (y % 4 < 2 ? 0 : 1))) / 2);
        const thread = 204 + 24 * loop + 10 * Math.sin((y * Math.PI) / 2) + 15 * Math.sin(x * 77 + y * 39);
        pixels.data.set([thread, thread, thread, 255], (128 * y + x) * 4);
      }
    }
    pixels.data.fill(255, 0, 4);
    ctx.putImageData(pixels, 0, 0);
    const map = new T.CanvasTexture(tile);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.flipY = false;
    knit = new T.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.95 });
  }
  // Bake soft occlusion into the cloth and below the chin.
  // The shoulder and cuff move with the same bones throughout the swing.
  function shadeShirt(mesh, sleeve = false) {
    const { position, color } = mesh.geometry.attributes;
    const uv = knit && new Float32Array(2 * position.count);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i);
      if (polo) {
        // Sample the white texel on skin, leaving the shared throat rim
        // an exact colour match to the moving head.
        const exposed = Math.abs(color.getX(i) - skinRed) < 1e-6;
        let light;
        if (exposed) {
          if (uv) uv[2 * i] = uv[2 * i + 1] = 0.5 / 128;
          light = sleeve
            ? 0.89 - 0.32 * ease((y - 0.042) / 0.047)
            : 0.69 + 0.2 * ease(Math.abs(x) / 0.055) - 0.1 * ease((y - 0.49) / 0.052);
        } else {
          if (uv) {
            const z = position.getZ(i);
            uv[2 * i] = (sleeve ? 0.55 : 1.4) * Math.atan2(Math.abs(x), -z);
            uv[2 * i + 1] = y * 8;
          }
          const edge = Math.abs(x) / (sleeve ? 0.085 : 0.214);
          const fold = Math.sin(x * 83 + y * 17) * Math.cos(x * 22 - y * 14);
          const occlusion = sleeve
            ? 0.1 * edge ** 2
            : 0.26 * edge ** 3 + 0.22 * ease((y - 0.38) / 0.1) * (1 - ease(edge * 1.65));
          light = (knit ? 1.25 : 1) * (1 + 0.105 * fold - occlusion);
        }
        color.setXYZ(i, color.getX(i) * light, color.getY(i) * light, color.getZ(i) * light);
        continue;
      }
      const crease = sleeve
        ? 0.12 * Math.cos(x * 118 + y * 17) * Math.sin(y * 8)
        : 0.064 * Math.sin(x * 75 + y * 14) * Math.cos(x * 19 - y * 9);
      const edge = Math.abs(x) / (sleeve ? 0.087 : 0.217);
      const neck = !sleeve && color.getX(i) > 2 * color.getZ(i) && y > 0.47;
      const shade = neck
        ? 0.72 -
          0.18 * ease((y - 0.48) / 0.064) +
          0.18 * ease(Math.abs(x) / 0.055) -
          0.032 * Math.cos(151 * x + (0.544 - y) * 68 * Math.sign(x))
        : 0.96 + crease - 0.29 * edge ** 3 * (sleeve ? 1 : 1 - 0.67 * ease((y - 0.335) / 0.145));
      color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade);
    }
    if (uv) {
      mesh.geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      mesh.material = knit;
    }
  }
  let neckTop;
  const torso = piece((form, oval, sweep) => {
    // Subtle blue-grey shadows keep the cotton visible against the windows.
    const chest = [
      [0.009, 0.169, 0.119],
      [0.038, 0.168, 0.119],
      [0.046, 0.176, 0.125],
      [0.065, 0.179, 0.127],
      [0.088, 0.173, 0.123],
      [0.136, 0.155, 0.113],
      [0.224, 0.16, 0.112],
      [0.3, 0.172, 0.116],
      [0.355, 0.189, 0.118],
      [0.425, 0.205, 0.113],
      [0.469, 0.207, 0.104],
      [0.491, 0.201, 0.099],
      [0.502, 0.18, 0.094],
      [0.512, 0.142, 0.08],
      [0.531, 0.084, 0.052],
    ];
    const folds = (x, h) => 0.002 * Math.sin(93 * x + 12 * h) + 0.002 * Math.sin(52 * x - 18 * h);
    form(cotton, chest, 44, 0, folds);
    // Follow the front surface so the pocket and the placket stay flush
    // with the same curved panel even at the edges of the chest.
    function front(x, h) {
      const i = chest.findIndex(([y]) => y > h);
      const [a, w, d] = chest[i - 1],
        [b, u, v] = chest[i];
      const t = (h - a) / (b - a);
      return mix(d, v, t) * Math.sqrt(1 - (x / mix(w, u, t)) ** 2) + folds(x, h);
    }
    const button = (x, y, z) => {
      oval(0x9597a3, x, y, z, 0.006, 0.006, 0.002);
      oval(white, x, y, z + 0.0014, 0.0048, 0.0048, 0.002);
    };
    if (polo) {
      const placket = [0.357, 0.36, 0.38, 0.425, 0.47, 0.487];
      form(
        pocketColor,
        placket.map((h) => [h, 0.015, 0.0016, 0.002]),
        12,
        0,
        front,
      );
      form(
        white,
        placket.map((h) => [h, 0.012, 0.0015, 0.003]),
        12,
        0,
        front,
      );
      for (const y of [0.386, 0.44]) {
        oval(seam, 0, y, front(0, y) + 0.005, 0.0055, 0.0055, 0.002);
        oval(cotton, 0, y, front(0, y) + 0.006, 0.004, 0.004, 0.0017);
      }
    } else {
      form(
        white,
        [0.036, 0.055, 0.075, 0.135, 0.224, 0.3, 0.355, 0.425, 0.473, 0.487].map((h) => [
          h,
          0.014,
          0.002,
          0.002,
        ]),
        12,
        0,
        front,
      );
      for (const y of [0.119, 0.204, 0.289, 0.374, 0.459]) button(0, y, front(0, y) + 0.005);
      const pocket = (x, y) => front(x + 0.094, y);
      form(
        pocketColor,
        [
          [0.229, 0.022, 0.002, 0.003, 0.094],
          [0.239, 0.049, 0.003, 0.004, 0.094],
          [0.315, 0.051, 0.003, 0.004, 0.094],
          [0.344, 0.051, 0.003, 0.005, 0.094],
        ],
        24,
        -0.12,
        pocket,
      );
      form(
        white,
        [
          [0.332, 0.052, 0.003, 0.006, 0.094],
          [0.346, 0.052, 0.003, 0.006, 0.094],
        ],
        24,
        -0.12,
        pocket,
      );
    }
    // Follow the slope of the trapezius up to the jaw. The narrow front
    // extends down the small V, clear of the first fastened button.
    const rim = neckSection,
      width = rim.radius;
    neckTop = form(
      complexion,
      [
        [0.489, 0.002, 0.002, 0.114],
        [0.499, 0.012, 0.012, 0.099],
        [0.51, 0.031, 0.032, 0.069],
        [0.522, 0.046, 0.043, 0.039],
        [0.53, 0.054, 0.048, 0.021],
        [0.536, width, 0.049, 0.014],
        [0.54, width + 0.0004, 0.0494, 0.0118],
        [shoulderAnchor.y + rim.y - headPivot, width, rim.depth, shoulderAnchor.z + rim.z],
      ],
      48,
      0,
      null,
      true,
    );
    // Each row pairs a point on the collar roll with the corresponding
    // point on the free edge. Traverse both leaves in one continuous loop.
    const half = [];
    for (let i = 0; i <= 15; i++) {
      const a = (i * Math.PI) / 30;
      const u = Math.sin(a),
        v = Math.cos(a);
      half.push([
        0.059 * u,
        0.574 - 0.01 * u * u,
        0.008 - 0.054 * v,
        0.086 * u,
        0.526 - 0.004 * u * u,
        0.008 - 0.091 * v,
      ]);
    }
    half.push(
      [0.06, 0.562, 0.022, 0.088, 0.518, 0.032],
      [0.054, 0.556, 0.034, 0.088, 0.511, 0.055],
      [0.046, 0.546, 0.052, 0.084, 0.503, 0.078],
      [0.039, 0.532, 0.069, 0.074, 0.494, 0.094],
      [0.031, 0.514, 0.093, 0.056, 0.483, 0.108],
      [0.021, 0.503, 0.109, 0.036, 0.474, 0.116],
      [0.011, 0.488, 0.115, 0.022, 0.471, 0.117],
      [0.006, 0.48, 0.113, 0.008, 0.47, 0.116],
      [0.004, 0.477, 0.101, 0.005, 0.47, 0.102],
    );
    if (polo) {
      half.splice(
        -5,
        5,
        [0.031, 0.515, 0.091, 0.068, 0.479, 0.108],
        [0.022, 0.502, 0.106, 0.058, 0.455, 0.117],
        [0.015, 0.491, 0.112, 0.052, 0.444, 0.12],
        [0.009, 0.479, 0.115, 0.012, 0.478, 0.117],
        [0.007, 0.477, 0.101, 0.009, 0.475, 0.102],
      );
    }
    const back = half
      .slice(1)
      .reverse()
      .map(([x, y, z, a, b, c]) => [-x, y, z, -a, b, c]);
    sweep(
      white,
      [...back, ...half].map(([x, y, z, a, b, c]) => {
        const u = x / 0.059,
          v = (z - 0.008) / 0.054;
        return [
          [0.91 * x, 0.487, 0.75 * z, 0.6],
          [x - 0.004 * u, y - 0.006, z - 0.004 * v, 0.72],
          [x - 0.002 * u, y - 0.001, z - 0.002 * v, 0.93],
          [x, y, z, 1.01],
          [x + 0.002 * u, y - 0.001, z + 0.002 * v, 0.98],
          [mix(x, a, 0.55) + 0.003 * u, mix(y, b, 0.55), mix(z, c, 0.55) + 0.003 * v, 0.93],
          [a, b + 0.003, c, 0.93],
          [a, b, c, 0.82],
          [a - 0.003 * u, b - 0.001, c - 0.003 * v, 0.57],
          [x, y - 0.011, z, 0.65],
        ];
      }),
    );
    if (!polo) for (const side of [-1, 1]) button(0.035 * side, 0.488, 0.116);
    form(
      0x3a302e,
      [
        [-0.011, 0.175, 0.126],
        [0.021, 0.176, 0.125],
      ],
      28,
    );
    form(0x676976, [
      [-0.011, 0.034, 0.006, 0.125],
      [0.021, 0.034, 0.006, 0.125],
    ]);
  });
  shadeShirt(torso);
  const head = matchHead(group, anatomy, profile);
  const bendNeck = bindNeck(head, torso, neckTop);
  const shorts = piece((form) =>
    form(navy, [
      [-0.115, 0.124, 0.079],
      [-0.059, 0.175, 0.115],
      [0.039, 0.168, 0.104],
    ]),
  );
  const limbs = [-1, 1].map((s) => {
    // Overlap the two trouser panels at the moving knee.
    const thigh = piece((form) => {
      form(navy, [
        [-0.051, 0.041, 0.044],
        [-0.018, 0.065, 0.07],
        [0.016, 0.072, 0.075],
        [0.04, 0.069, 0.077],
        [0.091, 0.075, 0.083],
        [0.25, 0.089, 0.102],
        [0.355, 0.088, 0.103],
        [0.398, 0.082, 0.094],
      ]);
    });
    const calf = piece((form) => {
      form(navy, [
        [-0.007, 0.059, 0.064],
        [0.016, 0.06, 0.066],
        [0.024, 0.056, 0.06],
        [0.047, 0.063, 0.064],
        [0.099, 0.056, 0.064],
        [0.235, 0.068, 0.073, -0.005],
        [0.316, 0.063, 0.07],
        [0.382, 0.062, 0.071],
        [0.411, 0.064, 0.067],
        [0.444, 0.047, 0.049],
      ]);
    });
    const shoe = piece((form, oval) => {
      form(0xe5e3e4, [
        [0, 0.052, 0.137, 0.057],
        [0.022, 0.058, 0.142, 0.057],
        [0.044, 0.055, 0.14, 0.057],
        [0.067, 0.054, 0.125, 0.05],
        [0.113, 0.048, 0.072, 0.006],
      ]);
      form(0x646978, [
        [0.019, 0.059, 0.143, 0.057],
        [0.027, 0.059, 0.143, 0.057],
      ]);
      for (let k = 0; k < 4; k++) oval(navy, 0, 0.087 - k * 0.005, 0.07 + k * 0.016, 0.04, 0.003, 0.003);
    });
    shoe.rotation.y = s * 0.27;
    const arm = piece((form) => {
      form(
        complexion,
        polo
          ? [
              [-0.045, 0.005],
              [-0.042, 0.017],
              [-0.032, 0.032],
              [-0.018, 0.042],
              [0, 0.046],
              [0.024, 0.0465, 0.048],
              [0.053, 0.048, 0.052],
              [0.088, 0.052, 0.056],
              [0.12, 0.056, 0.06],
            ]
          : [
              [-0.04, 0.028],
              [-0.015, 0.046],
              [0.023, 0.05],
              [0.115, 0.059, 0.064],
            ],
        polo ? 32 : 16,
      );
      const pleat = (x, y) =>
        (1 - 0.85 * ease((y - 0.22) / 0.08)) *
        (0.003 * Math.sin(118 * x + s * y * 18) + 0.002 * Math.sin(55 * x - y * 14));
      form(
        cotton,
        [
          [polo ? 0.093 : 0.055, 0.065, 0.069],
          [polo ? 0.1 : 0.092, 0.069, 0.072],
          [0.107, 0.072, 0.075],
          [0.121, 0.069, 0.071],
          [0.145, 0.073, 0.078],
          [0.199, 0.072, 0.08],
          [0.263, 0.077, 0.084],
          [0.306, 0.071, 0.078],
          [0.324, 0.064, 0.072],
          [0.342, 0.053, 0.061],
          [0.355, 0.039, 0.045],
          [0.364, 0.024, 0.029],
          [0.368, 0.009],
        ],
        32,
        0,
        pleat,
      );
      if (polo) {
        // The ribbed hem turns back inside the sleeve above the elbow.
        form(
          white,
          [
            [0.078, 0.052, 0.055],
            [0.078, 0.059, 0.063],
            [0.08, 0.063, 0.066],
            [0.089, 0.065, 0.069],
            [0.097, 0.066, 0.071],
            [0.099, 0.065, 0.069],
          ],
          32,
          0.025 * s,
        );
        return;
      }
      // Both rolls stay just above the elbow, clear of the moving forearm.
      form(
        seam,
        [
          [0.035, 0.064, 0.067],
          [0.046, 0.067, 0.07],
        ],
        20,
        0.053 * s,
      );
      form(
        white,
        [
          [0.04, 0.064, 0.068],
          [0.045, 0.071, 0.074],
          [0.078, 0.074, 0.078],
          [0.081, 0.072, 0.076],
          [0.09, 0.069, 0.071],
        ],
        24,
        0.053 * s,
      );
      form(
        seam,
        [
          [0.082, 0.072, 0.076],
          [0.087, 0.072, 0.076],
        ],
        24,
        0.053 * s,
      );
    });
    shadeShirt(arm, true);
    const forearm = piece((form) => {
      form(
        complexion,
        polo
          ? [
              [-0.024, 0.025, 0.022],
              [-0.006, 0.029, 0.024],
              [0.009, 0.031, 0.03],
              [0.026, 0.032, 0.032],
              [0.045, 0.032, 0.032],
              [0.077, 0.034, 0.032],
              [0.126, 0.04, 0.039, 0.002],
              [0.173, 0.047, 0.045, 0.003],
              [0.205, 0.049, 0.048, 0.003],
              [0.231, 0.048, 0.047, 0.002],
              [0.258, 0.045, 0.044],
              [0.281, 0.044],
              [0.3, 0.04],
              [0.314, 0.029],
              [0.322, 0.016],
              [0.325, 0.004],
            ]
          : [
              [-0.022, 0.027],
              [0, 0.029],
              [0.077, 0.033],
              [0.182, 0.046],
              [0.22, 0.048],
              [0.281, 0.044],
              [0.313, 0.024],
            ],
        polo ? 32 : 16,
      );
    });
    if (polo) {
      const { position, color } = forearm.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i),
          y = position.getY(i);
        const joint = ease((y - 0.182) / 0.069);
        const tendon = Math.cos(163 * x + s * y * 16) * (1 - ease(y / 0.168));
        const watch = s > 0 ? 0.24 * (1 - ease(Math.abs(y - 0.036) / 0.032)) : 0;
        const light = 1 - 0.11 * joint + 0.052 * tendon - watch;
        color.setXYZ(
          i,
          color.getX(i) * light,
          color.getY(i) * (light - 0.018 * joint),
          color.getZ(i) * light,
        );
      }
    }
    const footShadow = piece((form, oval) => oval(0x343527, 0, 0.001, 0.056, 0.066, 0.002, 0.152));
    return { s, thigh, calf, shoe, arm, forearm, footShadow };
  });
  return { group, piece, head, torso, bendNeck, shorts, limbs, shoulderAnchor };
}

export function createOpponent(paddle, anatomy) {
  const { group, piece, head, torso, bendNeck, shorts, limbs } = createPlayerRig(anatomy);
  group.position.y = -0.754;
  head.name = "Madalin Mihailescu";
  const fixation = vec(0, 77, 2000);
  head.material.gaze = fixation;
  const inverseHead = new T.Quaternion();
  const grip = piece((form, oval) => {
    oval(skin, 0.028, -0.158, -0.008, 0.042, 0.055, 0.035);
    for (let i = 0; i < 4; i++) oval(skin, -0.002, -0.124 - i * 0.021, 0.014, 0.029, 0.011, 0.016, -0.15);
    oval(0xc68a6a, 0.018, -0.128, 0.023, 0.014, 0.032, 0.012, 0.61);
  });
  const free = piece((form, oval) => {
    oval(skin, 0, 0.005, 0.026, 0.035, 0.025, 0.049);
    oval(skin, 0.027, 0.012, 0.048, 0.016, 0.018, 0.036);
    for (let i = 0; i < 4; i++)
      oval(skin, i * 0.018 - 0.027, -0.009, 0.085, 0.009, 0.012, 0.038 - Math.abs(i - 1) * 0.004);
  });
  let center = 0,
    reach = 0,
    footstep = null,
    gaze = 0,
    nod = 0.22;
  const stance = 0.269;
  function reset() {
    center = reach = gaze = 0;
    nod = 0.22;
    footstep = null;
    for (const { shoe, s } of limbs) shoe.position.set(s * stance, 0, -2.108 - s * 0.067);
  }
  reset();
  function feet(dt, target) {
    // Move one shoe at a time, with a fixed destination from toe-off
    // through heel strike. The support shoe stays planted in world space.
    if (!footstep) {
      const delta = limbs.map(({ shoe, s }) => target + s * stance - shoe.position.x);
      const largest = Math.abs(delta[1]) - Math.abs(delta[0]);
      const i = Math.abs(largest) < 0.01 ? (target > 0 ? 1 : 0) : largest > 0 ? 1 : 0;
      if (Math.abs(delta[i]) > 0.105) {
        const foot = limbs[i].shoe.position;
        footstep = { foot, from: foot.x, to: foot.x + delta[i], time: 0 };
      }
    }
    if (footstep) {
      const { foot, from, to } = footstep;
      footstep.time += dt;
      const t = sat(footstep.time / 0.167);
      foot.x = mix(from, to, ease(t));
      foot.y = 0.056 * Math.sin(t * Math.PI) ** 2;
      if (t === 1) footstep = null;
    }
  }

  function pose(game, dt, end) {
    const b = game.ball;
    const incoming = game.phase === "live" && b.vz < 0;
    const eta = incoming ? (-end - b.z) / b.vz : Infinity;
    const wind = ease((0.34 - eta) / 0.205) * ease(eta / 0.135);
    const attack = ease((0.18 - eta) / 0.18);
    const stroke = game.contact;
    const t = stroke?.age ?? 1;
    const follow = ease(t / 0.135) * (1 - ease((t - 0.135) / 0.3));
    const recover = 1 - ease(t / 0.42);
    const load = wind + attack * 0.45 + 0.45 * recover * (1 - follow);
    const k = 1 - Math.exp(-dt * 16);
    const target = game.cpu;
    reach = mix(reach, target, k);
    const side = Math.tanh(target * 8 + 0.4);
    const across = stroke?.side ?? side;
    // The racket loads behind the impact plane, travels through it,
    // then returns to guard. Preserve the actual contact through the
    // follow-through instead of chasing a ball already over the net.
    // The last few centimetres of the legal reach come from the wrist.
    const offset = incoming ? b.x + b.vx * eta - target : 0;
    const x =
      mix(reach, target, attack) +
      0.085 * wind * side +
      attack * Math.max(-0.034, Math.min(0.034, 0.3 * offset));
    const contactHeight = 0.3;
    const predicted = game.interceptHeight ?? b.y;
    const y = mix(contactHeight, predicted, attack) - 0.06 * wind;
    const resting = game.phase === "ready" && game.server < 0;
    paddle.position.set(
      mix(x, stroke?.x ?? x, recover) - follow * 0.14 * across,
      mix(y, stroke?.y ?? y, recover) + 0.147 * follow,
      -end - 0.041 - (resting ? 0 : 0.049) * (1 - attack) * (1 - recover) - 0.106 * wind + 0.114 * follow,
    );
    paddle.rotation.set(
      (resting ? 0 : 0.19) * (1 - attack) * (1 - recover) - 0.26 * follow,
      -0.34 * wind * side + 0.33 * follow * across,
      1.22 + 0.35 * wind - 0.24 * follow,
    );
    grip.position.copy(paddle.position);
    grip.position.y -= group.position.y;
    grip.quaternion.copy(paddle.quaternion);
    const wrist = vec(0.055, -0.176, -0.021).applyQuaternion(grip.quaternion).add(grip.position);

    const desired = 0.65 * target - 0.027;
    feet(dt, desired);
    const mid = (limbs[0].shoe.position.x + limbs[1].shoe.position.x) / 2;
    center = mix(center, 0.72 * desired + 0.28 * mid, k);
    const hips = vec(center, 0.791 - 0.036 * load + 0.03 * follow, -2.114 + 0.033 * follow);

    torso.rotation.set(
      0.32 + 0.067 * load + 0.058 * follow,
      0.15 + 0.24 * wind * side - 0.32 * follow * across - 0.1 * follow,
      -0.17 * (target - center) - 0.049 * follow,
      "YXZ",
    );
    const body = (x, y, z) => vec(x, y, z).applyQuaternion(torso.quaternion).add(hips);
    // Lunge from the pelvis if the grip leaves the arm's comfortable
    // envelope. Preserve a slight bend rather than stretching the arm.
    const extension = wrist.clone().sub(body(0.186, 0.437, 0));
    const distance = extension.length();
    if (distance > 0.573) hips.addScaledVector(extension, 1 - 0.573 / distance);
    shorts.position.copy(hips);
    torso.position.copy(hips);
    head.position.copy(shoulderAnchor).applyQuaternion(torso.quaternion).add(hips);
    const toBall = vec(b.x, b.y - group.position.y, b.z).sub(head.position);
    gaze = mix(gaze, Math.atan2(toBall.x, Math.max(0.67, toBall.z)) * 0.78, k);
    nod = mix(nod, Math.min(0.56, Math.atan2(-toBall.y, toBall.z) * 0.69), k);
    head.rotation.set(nod, gaze, -0.08 * center, "YXZ");
    // Keep the eyes on the ball within the range left by the head turn.
    fixation.copy(toBall).applyQuaternion(inverseHead.copy(head.quaternion).invert()).multiplyScalar(1000);
    fixation.z = Math.max(350, fixation.z);
    const limit = 0.21 * fixation.z;
    fixation.x = Math.max(-limit, Math.min(limit, fixation.x));
    fixation.y = 77 + Math.max(-limit * 0.78, Math.min(limit * 0.56, fixation.y - 77));
    bendNeck();

    for (const { s, thigh, calf, shoe, footShadow, arm, forearm } of limbs) {
      const hip = hips.clone().add(vec(0.09 * s, 0, 0));
      const ankle = shoe.position.clone().add(vec(0, 0.085, 0));
      const knee = hinge(hip, ankle, vec(0.34 * s, 0, 1), 0.402, 0.409);
      place(thigh, knee, hip, 0.402);
      place(calf, ankle, knee, 0.409);
      footShadow.position.x = shoe.position.x;
      footShadow.position.z = shoe.position.z;
      footShadow.rotation.y = shoe.rotation.y;
      const shoulder = body(0.186 * s, 0.437, 0);
      const hand =
        s > 0 ? wrist : body(-0.362 - 0.058 * wind, 0.227 + 0.077 * follow, 0.312 - 0.086 * follow);
      if (s < 0) {
        free.position.copy(hand);
        free.rotation.set(-0.185 + wind * 0.35, 0.57 + 0.33 * follow, 0.37);
      }
      const elbow = hinge(shoulder, hand, vec(0.74 * s, -1, -0.42), 0.307, 0.281);
      place(arm, elbow, shoulder, 0.307);
      place(forearm, hand, elbow, 0.281);
    }
  }
  return { group, pose, reset, grip, head, torso, feet: limbs.map((l) => l.shoe) };
}
