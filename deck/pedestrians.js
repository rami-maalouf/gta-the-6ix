import * as T from "./three.js";
import { canvasMap, randomStream } from "./surfaces.js";
import { footTraffic } from "./foot-traffic.js";
import { surfaceHeight } from "./spatial.js";

const tau = 2 * Math.PI;
const capacity = 128;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const fade = (x) => clamp(x, 0, 1);
const palette = (list) => list.split(" ").map((s) => new T.Color("#" + s));
const skin = palette("613a2b 81523e aa7049 c28967 e2a781 d49c73 f0c5a0 ebc09b b37858");
const hair = palette("241914 291e16 151317 392720 774634 99745a c7a46b b0a695");
const pants = palette("243049 2d3943 1e2429 313236 3f6082 556676 6e644d 513d38 967f63");
const coats = palette(
  "245864 d5ac71 59839e 264268 243143 4c4b52 253d37 343038 8a3944 f0e9df a55c43 45645a 6d7488 9a835b cc8934 23272d 9f3022 8a799f 777467",
);
const shoes = palette("1e232b 29292a 45312a d6d1bf 36373b eceae2 a5a098");
const bags = palette("33353d 4c3027 975827 1f2834 485942 284963 8e4138");

// loft elliptical sections for the actual silhouette of each garment and limb.
// x is across the body, y up, z forward. the last field shades seams and folds.
function model(...parts) {
  const verts = [],
    indices = [],
    colors = [];
  for (const [sides, rows] of parts) {
    const start = verts.length / 3;
    rows.forEach(([y, rx, rz, z = 0, x = 0, tone = 1], j) => {
      for (let i = 0; i < sides; i++) {
        const angle = (tau * i) / sides;
        verts.push(x + rx * Math.sin(angle), y, z + rz * Math.cos(angle));
        colors.push(tone, tone, tone);
        if (!j) continue;
        const a = start + (j - 1) * sides + i,
          b = start + (j - 1) * sides + ((i + 1) % sides);
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    });
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
function round(x, y, z, a, b, c, tone = 1) {
  return [
    7,
    [-1, -0.63, 0, 0.63, 1].map((t) => [
      y + t * b,
      a * Math.sqrt(1 - t * t),
      c * Math.sqrt(1 - t * t),
      z,
      x,
      tone,
    ]),
  ];
}

function wardrobe() {
  // accessories, eyes and shoes share their parent part's animation.
  const eyes = [-1, 1].flatMap((side) => [
    round(0.037 * side, 0.124, 0.111, 0.013, 0.005, 0.006, 0.045),
    round(0.04 * side, 0.138, 0.108, 0.022, 0.004, 0.006, 0.14),
    round(0.086 * side, 0.099, 0.008, 0.012, 0.027, 0.016, 0.8),
  ]);
  const torso = [
    10,
    [
      [-0.063, 0.18, 0.146, 0, 0, 0.57],
      [-0.041, 0.192, 0.151],
      [0.02, 0.186, 0.141, 0, 0, 0.93],
      [0.13, 0.148, 0.119],
      [0.26, 0.16, 0.122, 0.006],
      [0.37, 0.184, 0.139, 0.009],
      [0.467, 0.199, 0.112, -0.006],
      [0.505, 0.135, 0.088, -0.008],
      [0.52, 0.067, 0.07],
    ],
  ];
  return {
    face: model(
      [
        12,
        [
          [-0.082, 0.061, 0.057, -0.013],
          [-0.008, 0.06, 0.067, -0.008],
          [0.005, 0.051, 0.067, 0.038, 0, 0.76],
          [0.048, 0.074, 0.088, 0.031],
          [0.09, 0.086, 0.102, 0.018],
          [0.125, 0.086, 0.105, 0.012],
          [0.18, 0.088, 0.096, 0.006],
          [0.21, 0.066, 0.072, 0.002],
          [0.232, 0, 0],
        ],
      ],
      ...eyes,
      round(0, 0.09, 0.122, 0.014, 0.021, 0.018),
      round(0, 0.052, 0.119, 0.022, 0.004, 0.003, 0.4),
    ),
    crop: model(
      [
        12,
        [
          [0.15, 0.086, 0.105, 0.005],
          [0.18, 0.098, 0.112, 0.01],
          [0.205, 0.087, 0.102, 0.005],
          [0.237, 0.06, 0.075, -0.004],
          [0.25, 0, 0],
        ],
      ],
      round(0, 0.117, -0.054, 0.089, 0.105, 0.064),
    ),
    long: model(
      [
        12,
        [
          [0.154, 0.089, 0.11, 0.003],
          [0.198, 0.1, 0.109, 0.002],
          [0.227, 0.085, 0.105],
          [0.25, 0, 0],
        ],
      ],
      [
        10,
        [
          [-0.154, 0.091, 0.05, -0.112],
          [-0.095, 0.116, 0.056, -0.105],
          [0.03, 0.105, 0.064, -0.08],
          [0.158, 0.098, 0.089, -0.056],
          [0.231, 0.071, 0.073, -0.032],
        ],
      ],
    ),
    cap: model(
      [
        12,
        [
          [0.158, 0.099, 0.121],
          [0.177, 0.103, 0.124],
          [0.219, 0.096, 0.113],
          [0.249, 0.068, 0.078],
          [0.26, 0, 0],
        ],
      ],
      round(0, 0.165, 0.112, 0.101, 0.012, 0.088, 0.74),
    ),
    coat: model(
      torso,
      [
        8,
        [
          [0.475, 0.131, 0.104, 0, 0, 0.65],
          [0.543, 0.099, 0.095, -0.019],
          [0.55, 0.066, 0.068, -0.02, 0, 0.5],
        ],
      ],
      [
        5,
        [
          [0.0, 0.005, 0.015, 0.123, 0, 0.36],
          [0.123, 0.005, 0.012, 0.116, 0, 0.36],
          [0.25, 0.005, 0.012, 0.126, 0, 0.36],
          [0.372, 0.005, 0.012, 0.142, 0, 0.36],
          [0.47, 0.005, 0.012, 0.106, 0, 0.36],
        ],
      ],
    ),
    pack: model(
      [
        9,
        [
          [0.04, 0.091, 0.049, -0.154],
          [0.06, 0.149, 0.079, -0.155],
          [0.144, 0.158, 0.093, -0.161],
          [0.175, 0.156, 0.09, -0.151, 0, 0.72],
          [0.33, 0.146, 0.071, -0.15],
          [0.426, 0.115, 0.065, -0.135],
          [0.452, 0, 0, -0.14],
        ],
      ],
      ...[-1, 1].map((s) => [
        6,
        [
          [0.17, 0.015, 0.011, 0.082, 0.128 * s],
          [0.341, 0.022, 0.014, 0.114, 0.116 * s],
          [0.45, 0.026, 0.015, 0.092, 0.123 * s],
          [0.503, 0.022, 0.042, 0.018, 0.129 * s],
          [0.511, 0.023, 0.048, -0.04, 0.126 * s],
          [0.424, 0.024, 0.044, -0.105, 0.12 * s],
        ],
      ]),
    ),
    hips: model([
      10,
      [
        [-0.095, 0.081, 0.08],
        [-0.056, 0.177, 0.125, -0.008],
        [0.01, 0.175, 0.125],
        [0.068, 0.148, 0.108],
      ],
    ]),
    thigh: model([
      8,
      [
        [-0.48, 0, 0],
        [-0.468, 0.047, 0.057],
        [-0.426, 0.066, 0.075],
        [-0.315, 0.069, 0.081],
        [-0.183, 0.082, 0.101],
        [-0.061, 0.091, 0.113, -0.003],
        [0.016, 0.078, 0.088],
        [0.043, 0, 0],
      ],
    ]),
    calf: model([
      8,
      [
        [-0.425, 0.054, 0.063, 0, 0, 0.6],
        [-0.391, 0.056, 0.067],
        [-0.367, 0.053, 0.061, 0, 0, 0.82],
        [-0.252, 0.055, 0.069, -0.008],
        [-0.157, 0.069, 0.086, -0.011],
        [-0.082, 0.063, 0.068],
        [0.002, 0.067, 0.072],
        [0.042, 0.048, 0.055],
        [0.06, 0, 0],
      ],
    ]),
    shoe: model([
      10,
      [
        [-0.086, 0.055, 0.138, 0.05, 0, 1.55],
        [-0.064, 0.06, 0.144, 0.052, 0, 1.45],
        [-0.06, 0.058, 0.143, 0.052, 0, 0.45],
        [-0.026, 0.058, 0.137, 0.048],
        [0.013, 0.055, 0.088, 0.011],
        [0.045, 0.048, 0.06, 0, 0, 0.74],
      ],
    ]),
    sleeve: model([
      8,
      [
        [-0.325, 0.049, 0.057],
        [-0.29, 0.051, 0.059],
        [-0.136, 0.063, 0.072],
        [-0.044, 0.08, 0.088],
        [0.019, 0.071, 0.071],
        [0.06, 0, 0],
      ],
    ]),
    forearm: model([
      8,
      [
        [-0.256, 0.041, 0.047, 0, 0, 0.68],
        [-0.228, 0.041, 0.045, 0, 0, 0.7],
        [-0.206, 0.047, 0.056],
        [-0.102, 0.054, 0.062],
        [-0.022, 0.055, 0.06],
        [0.023, 0.039, 0.044],
      ],
    ]),
    hand: model(
      round(0, -0.045, 0, 0.035, 0.079, 0.043),
      round(0.021, -0.038, 0.028, 0.013, 0.036, 0.021, 0.89),
    ),
  };
}

function style(seed) {
  const random = randomStream(seed);
  const pick = (a) => a[Math.floor(random() * a.length)];
  const head = random();
  return {
    skin: pick(skin),
    hair: pick(hair),
    coat: pick(coats),
    pants: pick(pants),
    shoes: pick(shoes),
    pack: random() < 0.37 ? pick(bags) : null,
    long: head < 0.34,
    cap: head > 0.84 ? pick(bags) : null,
    width: 0.86 + 0.31 * random(),
    look: random() * tau,
  };
}

// left and right feet each spend half a cycle planted on the ground.
// solving the two links backwards keeps knees bending toward the toes.
export function legPose(phase, motion) {
  const p = (phase / tau) % 1;
  const swing = clamp((p - 0.5) * 2, 0, 1);
  const z = motion * 0.655 * (p <= 0.5 ? 0.5 - 2 * p : swing * swing * (3 - 2 * swing) - 0.5);
  const lift = 0.157 * Math.sin(Math.PI * swing) * motion;
  const hips = 0.924 - 0.062 * Math.abs(Math.cos(phase)) ** 2 * motion;
  const down = hips - 0.087 - lift;
  const distance = Math.hypot(z, down);
  const arc = Math.acos(clamp(distance / 0.848, 0, 1));
  const tilt = Math.atan2(z, down);
  return {
    hip: hips,
    z,
    lift,
    upper: -(tilt + arc),
    lower: -(tilt - arc),
    foot: motion * (0.62 * Math.sin(tau * swing) + 0.15 * Math.sin(Math.PI * swing)),
  };
}

export function createPedestrians(scene, district, renderer, activity, footways, clearance) {
  if (!footways || footways.bounds.some((v, i) => v !== district.bounds[i])) {
    return {
      count: 0, people: [], greeting: null,
      update: () => false, canGreet: () => false, greet: () => false, dispose() {},
    };
  }
  return createPeople(scene, renderer, footTraffic(footways, activity, surfaceHeight(scene), clearance));
}

export function createPeople(scene, renderer, simulate) {
  const group = new T.Object3D();
  group.name = "pedestrians";
  const fabric = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, envMapIntensity: 0.38 });
  const batches = {};
  function batch(name, shape, material, n) {
    const mesh = new T.InstancedMesh(shape, material, n);
    mesh.name = "foot-" + name;
    mesh.frustumCulled = false;
    mesh.receiveShadow = material === fabric;
    mesh.count = 0;
    group.add(mesh);
    batches[name] = mesh;
  }
  for (const [name, shape] of Object.entries(wardrobe())) batch(name, shape, fabric, capacity * 2);
  const map = canvasMap(64, 64, (ctx) => {
    const falloff = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    falloff.addColorStop(0, "#000b");
    falloff.addColorStop(0.45, "#0006");
    falloff.addColorStop(1, "#0000");
    ctx.fillStyle = falloff;
    ctx.fillRect(0, 0, 64, 64);
  });
  const shade = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  batch("shadow", new T.PlaneGeometry(1.05, 1.14).rotateX(-Math.PI / 2), shade, capacity);
  scene.add(group);
  const root = new T.Object3D(),
    joint = new T.Object3D();
  const matrix = new T.Matrix4();
  function part(name, tint, x, y, z, pitch = 0, yaw = 0, bank = 0) {
    const mesh = batches[name];
    joint.position.set(x, y, z);
    joint.rotation.set(pitch, yaw, bank, "YXZ");
    joint.updateMatrix();
    matrix.multiplyMatrices(root.matrix, joint.matrix);
    mesh.setMatrixAt(mesh.count, matrix);
    if (tint) mesh.setColorAt(mesh.count, tint);
    mesh.count++;
  }
  let seconds = 0,
    count = 0;
  function torso(c, x, y, pitch, twist, glance) {
    part("coat", c.coat, x, y, 0, pitch, twist);
    if (c.pack) part("pack", c.pack, x, y, 0, pitch, twist);
    const head = [x, y + 0.568, pitch * 0.65, -0.022, glance];
    part("face", c.skin, ...head);
    part(c.long ? "long" : "crop", c.hair, ...head);
    if (c.cap) part("cap", c.cap, ...head);
  }

  // follow the previous link's local down axis so elbows and knees stay
  // connected through any combination of bend, splay and whole-body spin.
  function link(name, tint, length, pitch, bank = 0) {
    const m = joint.matrix.elements;
    part(name, tint, m[12] - length * m[4], m[13] - length * m[5], m[14] - length * m[6], pitch, 0, bank);
  }

  const first = [];
  function drawFall(p, c) {
    const { height, pitch, roll, yaw, age, force, rise } = p.fall;
    const h = height / p.scale;
    const airborne = rise === 0 ? fade((h - 0.24) / 0.65) * fade(age * 10) : 0;
    const loose = airborne * (0.6 + 0.4 * force);
    const laidOut = fade(age * 10) * (1 - fade(rise / 0.78));
    const brace = Math.sin(Math.PI * rise);
    const tilt = pitch + 0.48 * brace;
    const reach = Math.sin(tilt) * Math.cos(roll);
    const spread = Math.hypot(Math.sin(roll), reach);
    const size = p.scale / (1 + 0.28 * Math.max(0, h - 0.92));
    root.position.set(p.x, p.y + 0.01, p.z);
    root.rotation.set(0, yaw + Math.atan2(-Math.sin(roll), reach), 0);
    root.scale.set(size * c.width, 1, size * (1 + 1.3 * spread));
    root.updateMatrix();
    part("shadow", null, 0, 0, 0);

    for (let i = 0; i < meshes.length; i++) first[i] = meshes[i].count;
    root.position.y = p.y + height;
    root.rotation.set(tilt, yaw, roll, "YXZ");
    root.scale.set(p.scale * c.width, p.scale, p.scale);
    root.updateMatrix();
    part("hips", c.pants, 0, 0, 0);
    torso(c, 0, 0, 0.039, 0, 0.28 * Math.sin(c.look) * (1 - rise));
    for (const side of [-1, 1]) {
      // in the air, limbs lag the torso. on the ground, pull the feet in
      // under the knees before transferring weight from palms to soles.
      const wave = side * Math.sin(c.look + age * 6.3);
      const bank = side * (0.15 * laidOut + 0.28 * loose);
      const z = (0.785 + 0.033 * side) * laidOut;
      const down = (rise ? h : 0.9 - 0.73 * laidOut) - 0.087;
      const bend = Math.acos(fade(Math.hypot(z, down) / (0.848 * Math.cos(bank))));
      const angle = (rise ? -tilt : Math.PI * 0.5 * laidOut) - Math.atan2(z, down);
      const upper = (angle - bend) * (1 - airborne) + airborne * (-0.66 + 0.4 * wave);
      const lower = (angle + bend) * (1 - airborne) + airborne * (0.6 + 0.49 * wave);
      const foot = rise ? -tilt - Math.PI * 0.5 * (1 - fade(rise * 2.7)) : lower * airborne * 0.55;
      part("thigh", c.pants, side * 0.091, 0, 0, upper, 0, bank);
      link("calf", c.pants, 0.424, lower, bank);
      link("shoe", c.shoes, 0.424, foot);

      const arm = 0.11 + loose * (0.86 * wave - 0.7) + 0.76 * brace;
      const elbow = arm - 0.31 - loose * (0.6 - 0.25 * wave);
      const splay = side * (0.092 + 0.45 * (1 - rise) * (1 + brace) + loose * (0.62 + 0.2 * wave));
      part("sleeve", c.coat, side * 0.196, 0.441, 0.017, arm, 0, splay);
      link("forearm", c.coat, 0.29, elbow, splay * 0.56);
      link("hand", c.skin, 0.258, elbow);
    }
    if (h < 1.15) liftAboveGround(p.y);
  }

  // only inspect the few instances tumbling near the pavement. resolve
  // contact as one body, even when a backpack or a shoe touches first.
  function liftAboveGround(floor) {
    let low = floor;
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i];
      const v = mesh.geometry.attributes.position.array;
      const m = mesh.instanceMatrix.array;
      for (let j = first[i] * 16; j < mesh.count * 16; j += 16)
        for (let k = 0; k < v.length; k += 3)
          low = Math.min(low, m[j + 1] * v[k] + m[j + 5] * v[k + 1] + m[j + 9] * v[k + 2] + m[j + 13]);
    }
    if (low >= floor) return;
    for (let i = 0; i < meshes.length; i++)
      for (let j = first[i]; j < meshes[i].count; j++)
        meshes[i].instanceMatrix.array[j * 16 + 13] += floor - low;
  }

  function draw(p) {
    const c = (p.clothes ??= style(p.style));
    if (p.fall) return drawFall(p, c);
    const a = p.gait,
      motion = fade(p.walking),
      swing = Math.cos(a) * motion;
    const breath = 0.006 * Math.sin(seconds * 2.6 + c.look);
    const stride = legPose(a, motion),
      hips = stride.hip;
    const sway = 0.014 * Math.sin(a) * motion;
    root.position.set(p.x, p.y, p.z);
    root.rotation.set(0, p.yaw, 0);
    root.scale.set(p.scale * c.width, p.scale, p.scale);
    root.updateMatrix();
    part("shadow", null, 0, 0.01, 0);
    part("hips", c.pants, sway, hips, 0, 0, swing * 0.065);
    const reply = p.reply;
    const attention = reply?.weight ?? 0;
    const nod = reply ? 0.055 * attention * Math.sin(6.5 * reply.age) : 0;
    const pitch = 0.039 + 0.08 * Math.max(0, p.walking - 1) + nod;
    const twist = -0.095 * swing;
    const glance = p.look + (p.moving ? 0.14 : 0.46 - 0.42 * attention) * Math.sin(c.look + seconds * 1.31);
    torso(c, sway, hips + breath, pitch, twist, glance);
    for (const side of [-1, 1]) {
      const leg = side === 1 ? stride : legPose(a + Math.PI, motion);
      const x = side * 0.091 + sway;
      part("thigh", c.pants, x, hips, 0, leg.upper);
      part("calf", c.pants, x, hips - 0.424 * Math.cos(leg.upper), -0.424 * Math.sin(leg.upper), leg.lower);
      part("shoe", c.shoes, x, 0.087 + leg.lift, leg.z, leg.foot);
      const shoulderX = sway + 0.196 * side,
        shoulderY = hips + 0.441 + breath;
      const shoulderZ = pitch * 0.43 - 0.19 * side * twist;
      const arm = 0.11 + 0.39 * side * swing;
      const elbow = arm - 0.31 - 0.14 * motion;
      if (reply && side === 1 && reply.age > 0.18 && reply.age < 1.94) {
        // lift from the shoulder, wave at the elbow and let the hand follow.
        const t = reply.age - 0.18;
        const u = Math.min(1, t / 0.42, (1.76 - t) / 0.48);
        const lift = u * u * (3 - 2 * u) * attention;
        const upper = arm + (-1.73 - arm) * lift;
        const lower = elbow + (-2.94 - elbow) * lift;
        const wave = lift * (0.08 + 0.39 * Math.sin(10.7 * t));
        part("sleeve", c.coat, shoulderX, shoulderY, shoulderZ, upper, 0, 0.092 + 0.63 * lift);
        link("forearm", c.coat, 0.29, lower, wave);
        link("hand", c.skin, 0.258, lower, wave + 0.19 * lift * Math.sin(10.7 * t - 0.64));
        continue;
      }
      const ey = shoulderY - 0.29 * Math.cos(arm),
        ez = shoulderZ - 0.29 * Math.sin(arm);
      part("sleeve", c.coat, shoulderX, shoulderY, shoulderZ, arm, 0, 0.092 * side);
      part("forearm", c.coat, shoulderX + 0.027 * side, ey, ez, elbow);
      part(
        "hand",
        c.skin,
        shoulderX + 0.027 * side,
        ey - 0.258 * Math.cos(elbow),
        ez - 0.258 * Math.sin(elbow),
        elbow,
      );
    }
  }
  const meshes = Object.values(batches);
  const limit = renderer.domElement.clientWidth < 650 ? 64 : capacity;
  const recovering = (p) => (p.fall || p.returnTo ? 1 : 0);
  let people = [];
  function update(pose, dt, flight, hour, closedRoad) {
    seconds += dt;
    if (closedRoad && count) simulate.reset?.();
    people = closedRoad ? [] : simulate(pose, dt, flight, hour);
    for (const mesh of meshes) mesh.count = 0;
    // keep each impact and recovery on screen as a dense crowd moves closer.
    if (people.length > limit)
      people.sort((a, b) => recovering(b) - recovering(a) || a.distance2 - b.distance2);
    count = Math.min(people.length, limit);
    for (let i = 0; i < count; i++) draw(people[i]);
    for (const mesh of meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return count > 0;
  }
  function dispose() {
    simulate.greet?.(null);
    scene.remove(group);
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    fabric.dispose();
    shade.dispose();
    map.dispose();
  }
  function canGreet(person) {
    if (!simulate.canGreet?.(person)) return false;
    const i = people.indexOf(person);
    return i >= 0 && i < count;
  }
  return {
    update,
    reset: simulate.reset,
    dispose,
    canGreet,
    greet(person) {
      if (person && !canGreet(person)) return false;
      return simulate.greet?.(person) ?? false;
    },
    get greeting() {
      return simulate.greeting ?? null;
    },
    get count() {
      return count;
    },
    get people() {
      return people;
    },
  };
}
