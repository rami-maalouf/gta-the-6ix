// local metres with the toes pointing down -z. each pair of limbs shares one draw.
import * as T from "./three.js";

const tau = Math.PI * 2;
const sides = [-1, 1];
const clay = 0xc6502a, shell = 0xf55a29, ember = 0x9f321f, seam = 0x75281e;
const trousers = 0x253144, cuff = 0x172334, ink = 0x172331;
const pack = 0x21535a, flap = 0x32707a, strap = 0x14333b, leather = 0xc1854a;
const ecru = 0xffefd5, skin = 0xc98559, hair = 0x291e1d, sole = 0xcbd4d5;

// shape each piece from horizontal elliptical sections, including taper, folds and seams.
function tailor() {
  const pieces = [];
  function add(color, shape, x = 0, y = 0, z = 0) {
    const rgb = new T.Color(color);
    const tint = new Float32Array(shape.attributes.position.count * 3);
    for (let i = 0; i < tint.length; i += 3) rgb.toArray(tint, i);
    shape.setAttribute("color", new T.Float32BufferAttribute(tint, 3));
    pieces.push(shape.translate(x, y, z));
  }
  function loft(color, rows, n = 14) {
    const points = [], indices = [];
    rows.forEach(([y, rx, rz, z = 0, x = 0], j) => {
      for (let i = 0; i < n; i++) {
        const a = tau * i / n;
        points.push(x + rx * Math.sin(a), y, z + rz * Math.cos(a));
        if (!j) continue;
        const u = (j - 1) * n + i, v = (j - 1) * n + (i + 1) % n;
        indices.push(u, v, u + n, v, v + n, u + n);
      }
    });
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    add(color, geo);
  }
  function oval(color, x, y, z, rx, ry, rz) {
    add(color, new T.SphereGeometry(1, 10, 7).scale(rx, ry, rz), x, y, z);
  }
  function box(color, x, y, z, w, h, d, angle = 0) {
    add(color, new T.BoxGeometry(w, h, d).rotateZ(angle), x, y, z);
  }
  function finish() {
    for (const geo of pieces) geo.deleteAttribute("uv");
    const result = T.mergeGeometries(pieces);
    for (const geo of pieces) geo.dispose();
    return result;
  }
  return { add, box, oval, loft, finish };
}

function jacket() {
  const { loft, oval, box, finish } = tailor();
  loft(trousers, [[-0.102, 0, 0], [-0.07, 0.154, 0.108], [-0.01, 0.176, 0.127], [0.078, 0.15, 0.11]]);
  loft(ember, [[-0.025, 0.171, 0.122], [-0.019, 0.192, 0.143], [0.02, 0.197, 0.144]]);
  loft(shell, [[0, 0.19, 0.136], [0.02, 0.203, 0.147], [0.046, 0.19, 0.14],
    [0.07, 0.192, 0.141], [0.155, 0.168, 0.128], [0.247, 0.171, 0.136],
    [0.357, 0.197, 0.152, -0.008], [0.442, 0.215, 0.121, -0.003],
    [0.476, 0.204, 0.106], [0.515, 0.128, 0.088], [0.531, 0.078, 0.076]], 20);
  loft(ember, [[0.419, 0.146, 0.093, 0.06], [0.467, 0.175, 0.141, 0.052],
    [0.513, 0.16, 0.127, 0.058], [0.534, 0.109, 0.097, 0.055], [0.502, 0, 0, 0.07]]);
  loft(shell, [[0.471, 0.126, 0.12], [0.505, 0.14, 0.134], [0.562, 0.107, 0.111],
    [0.559, 0.09, 0.089], [0.52, 0.075, 0.063]]);
  loft(ink, [[0.539, 0.096, 0.097], [0.563, 0.092, 0.098], [0.564, 0.06, 0.066]]);
  loft(skin, [[0.51, 0.066, 0.068], [0.604, 0.065, 0.066], [0.63, 0.061, 0.066]]);
  loft(seam, [[-0.012, 0.006, 0.006, -0.143], [0.021, 0.006, 0.006, -0.15],
    [0.07, 0.006, 0.006, -0.143], [0.155, 0.006, 0.006, -0.13],
    [0.247, 0.006, 0.006, -0.138], [0.357, 0.006, 0.006, -0.161],
    [0.453, 0.006, 0.006, -0.124], [0.51, 0.006, 0.006, -0.138],
    [0.559, 0.006, 0.006, -0.114]], 6);
  box(ink, 0, 0.476, -0.136, 0.018, 0.041, 0.011);
  box(sole, 0, 0.474, -0.143, 0.009, 0.012, 0.003);
  for (const s of sides) {
    loft(ember, [[0.081, 0.008, 0.01, -0.085, 0.147 * s],
      [0.137, 0.009, 0.01, -0.094, 0.117 * s], [0.199, 0.009, 0.009, -0.111, 0.093 * s]], 7);
    loft(strap, [[0.133, 0.025, 0.011, -0.037, 0.163 * s], [0.19, 0.025, 0.013, -0.094, 0.131 * s],
      [0.34, 0.024, 0.016, -0.143, 0.101 * s], [0.449, 0.029, 0.016, -0.111, 0.129 * s],
      [0.491, 0.031, 0.031, -0.07, 0.146 * s], [0.517, 0.029, 0.052, -0.006, 0.14 * s],
      [0.496, 0.03, 0.061, 0.063, 0.136 * s], [0.363, 0.026, 0.03, 0.161, 0.119 * s]], 8);
    box(ink, 0.108 * s, 0.3, -0.147, 0.048, 0.032, 0.012, s * 0.14);
    box(sole, 0.108 * s, 0.301, -0.155, 0.034, 0.009, 0.004, s * 0.14);
  }
  // waxed canvas pack with a rolled flap, twin lash tabs and an outer pouch
  loft(pack, [[0.034, 0, 0, 0.178], [0.044, 0.13, 0.08, 0.181], [0.077, 0.168, 0.095, 0.184],
    [0.237, 0.167, 0.092, 0.178], [0.396, 0.152, 0.076, 0.17], [0.431, 0.128, 0.053, 0.166],
    [0.443, 0, 0, 0.16]]);
  loft(flap, [[0.254, 0.147, 0.066, 0.208], [0.267, 0.167, 0.079, 0.195],
    [0.399, 0.161, 0.082, 0.174], [0.449, 0.13, 0.054, 0.167], [0.457, 0, 0, 0.15]]);
  loft(strap, [[0.069, 0, 0, 0.247], [0.078, 0.121, 0.048, 0.253], [0.18, 0.124, 0.049, 0.253],
    [0.208, 0.103, 0.035, 0.251], [0.209, 0.01, 0.01, 0.246]]);
  for (const s of sides) {
    loft(leather, [[0.206, 0.011, 0.009, 0.253, s * 0.094], [0.27, 0.015, 0.009, 0.261, s * 0.094],
      [0.364, 0.015, 0.009, 0.251, s * 0.094], [0.417, 0.014, 0.009, 0.229, s * 0.094],
      [0.445, 0.014, 0.009, 0.199, s * 0.094]], 8);
    box(ink, s * 0.094, 0.26, 0.266, 0.039, 0.031, 0.011);
    box(sole, s * 0.094, 0.261, 0.274, 0.031, 0.008, 0.004);
  }
  box(ecru, 0, 0.334, 0.275, 0.051, 0.051, 0.007, Math.PI / 4);
  box(clay, 0, 0.334, 0.28, 0.024, 0.024, 0.004, Math.PI / 4);
  box(sole, 0, 0.159, 0.304, 0.115, 0.012, 0.006);
  oval(leather, 0.073, 0.146, 0.3, 0.01, 0.023, 0.007);
  return finish();
}

function head() {
  const { add, loft, oval, box, finish } = tailor();
  loft(skin, [[0.005, 0, 0, -0.056], [0.013, 0.04, 0.045, -0.057],
    [0.045, 0.073, 0.077, -0.029], [0.091, 0.088, 0.098, -0.014],
    [0.125, 0.088, 0.103, -0.005], [0.175, 0.091, 0.098], [0.212, 0.076, 0.072],
    [0.239, 0, 0]], 18);
  oval(hair, 0, 0.135, 0.054, 0.096, 0.112, 0.067);
  loft(0x754132, [[0.001, 0.023, 0.036, -0.059], [0.015, 0.049, 0.056, -0.05],
    [0.039, 0.074, 0.085, -0.024], [0.051, 0.077, 0.083, -0.02],
    [0.088, 0.085, 0.071, 0.004]], 18);
  for (const s of sides) {
    oval(skin, s * 0.088, 0.098, 0.001, 0.017, 0.03, 0.018);
    oval(0x9b573d, s * 0.098, 0.098, -0.006, 0.008, 0.015, 0.01);
    loft(hair, [[0.063, 0.005, 0.009, -0.019, s * 0.078], [0.114, 0.012, 0.036, -0.005, s * 0.084],
      [0.151, 0.015, 0.055, -0.007, s * 0.083], [0.179, 0.011, 0.036, -0.004, s * 0.081]], 8);
    add(0xf2d9bd, new T.SphereGeometry(1, 10, 7).scale(0.015, 0.0065, 0.006).rotateY(-0.39 * s),
      s * 0.033, 0.115, -0.101);
    oval(hair, s * 0.032, 0.115, -0.107, 0.0063, 0.0063, 0.003);
    oval(ecru, s * 0.032 - 0.001, 0.117, -0.11, 0.0014, 0.0014, 0.001);
    oval(hair, s * 0.035, 0.133, -0.096, 0.021, 0.005, 0.005);
    box(0x843a32, 0.013 * s, 0.055, -0.108, 0.027, 0.004, 0.005, s * 0.18);
  }
  loft(0xbf7a50, [[0.076, 0, 0, -0.111], [0.079, 0.014, 0.006, -0.114],
    [0.086, 0.012, 0.012, -0.114], [0.096, 0.009, 0.009, -0.11], [0.128, 0.006, 0.003, -0.105]], 10);
  loft(ink, [[0.151, 0.098, 0.115], [0.169, 0.104, 0.122], [0.209, 0.101, 0.115],
    [0.235, 0.078, 0.093], [0.251, 0.042, 0.049], [0.255, 0, 0]], 18);
  oval(ink, 0, 0.158, -0.119, 0.101, 0.009, 0.081);
  oval(clay, 0, 0.254, 0, 0.013, 0.007, 0.013);
  box(ecru, 0, 0.204, -0.118, 0.041, 0.008, 0.007);
  box(ecru, 0, 0.191, -0.121, 0.009, 0.026, 0.007);
  box(leather, 0, 0.162, 0.122, 0.065, 0.016, 0.006);
  return finish();
}

function leg() {
  const thigh = tailor(), calf = tailor(), foot = tailor();
  thigh.loft(trousers, [[-0.482, 0, 0], [-0.455, 0.058, 0.063], [-0.389, 0.072, 0.078],
    [-0.354, 0.075, 0.08], [-0.324, 0.071, 0.081], [-0.27, 0.078, 0.09],
    [-0.085, 0.094, 0.108], [0, 0.089, 0.106], [0.048, 0.055, 0.054], [0.06, 0, 0]]);
  calf.loft(trousers, [[-0.399, 0.051, 0.057], [-0.353, 0.057, 0.059], [-0.338, 0.051, 0.058],
    [-0.299, 0.058, 0.063], [-0.138, 0.071, 0.083, 0.009], [-0.053, 0.064, 0.073],
    [0.015, 0.071, 0.075], [0.063, 0, 0]]);
  calf.loft(cuff, [[-0.404, 0.051, 0.054], [-0.393, 0.057, 0.061], [-0.357, 0.057, 0.061]]);
  foot.loft(sole, [[-0.085, 0, 0, -0.049], [-0.085, 0.052, 0.139, -0.049], [-0.078, 0.065, 0.145, -0.05],
    [-0.056, 0.067, 0.147, -0.05], [-0.051, 0.063, 0.143, -0.05]]);
  foot.loft(ecru, [[-0.055, 0.065, 0.144, -0.05], [-0.029, 0.061, 0.137, -0.05],
    [0.001, 0.059, 0.099, -0.016], [0.045, 0.055, 0.069], [0.046, 0.032, 0.045]]);
  foot.box(shell, 0, -0.005, 0.08, 0.047, 0.053, 0.022);
  for (const s of sides) foot.box(ink, s * 0.06, -0.023, -0.044, 0.008, 0.019, 0.087);
  for (let i = 0; i < 3; i++) foot.box(ink, 0, 0.002 + i * 0.009, -0.114 + i * 0.015, 0.063, 0.007, 0.007);
  return [thigh.finish(), calf.finish(), foot.finish()];
}

function arm() {
  const upper = tailor(), lower = tailor(), hand = tailor();
  upper.loft(shell, [[-0.327, 0, 0], [-0.314, 0.053, 0.058], [-0.27, 0.064, 0.065],
    [-0.227, 0.066, 0.072], [-0.115, 0.077, 0.08], [-0.025, 0.083, 0.088],
    [0.048, 0.063, 0.073], [0.073, 0, 0]]);
  upper.loft(clay, [[-0.18, 0.071, 0.079], [-0.149, 0.076, 0.082]]);
  lower.loft(shell, [[-0.24, 0.042, 0.044], [-0.226, 0.059, 0.058], [-0.211, 0.053, 0.057],
    [-0.19, 0.056, 0.057], [-0.085, 0.064, 0.069], [0.007, 0.065, 0.073],
    [0.039, 0.049, 0.051], [0.062, 0, 0]]);
  lower.loft(seam, [[-0.257, 0.044, 0.045], [-0.227, 0.046, 0.046]]);
  hand.oval(skin, 0, -0.049, 0, 0.041, 0.066, 0.027);
  for (let i = 0; i < 4; i++) hand.oval(skin, (i - 1.5) * 0.018, -0.109, 0, 0.01, i === 3 ? 0.03 : 0.04, 0.012);
  hand.oval(skin, 0.035, -0.055, -0.011, 0.017, 0.043, 0.019);
  return [upper.finish(), lower.finish(), hand.finish()];
}

function contact() {
  const shadow = new T.PlaneGeometry(2, 2, 12, 12).rotateX(-Math.PI / 2);
  const rgba = [];
  const p = shadow.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = p.getX(i) ** 2 + p.getZ(i) ** 2;
    rgba.push(0.02, 0.022, 0.029, 0.54 * Math.max(0, 1 - r) ** 2);
  }
  shadow.setAttribute("color", new T.Float32BufferAttribute(rgba, 4));
  return new T.InstancedMesh(shadow, new T.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
  }), 3);
}

export function createPlayerModel() {
  const group = new T.Group();
  group.name = "pedestrian-player";
  const fabric = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const body = new T.Mesh(jacket(), fabric);
  const face = new T.Mesh(head(), fabric);
  face.position.set(0, 0.574, -0.014);
  body.add(face);
  const shadow = contact();
  const legs = leg(), arms = arm();
  const [thigh, shin, shoes, sleeve, forearm, hands] = [...legs, ...arms].map((geometry, i) => {
    const mesh = new T.InstancedMesh(geometry, fabric, 2);
    mesh.name = ["thigh", "shin", "shoes", "sleeve", "forearm", "hands"][i];
    group.add(mesh);
    return mesh;
  });
  group.add(body, shadow);
  group.traverse((mesh) => {
    if (mesh.isMesh) mesh.receiveShadow = mesh !== shadow;
    if (mesh.isInstancedMesh) mesh.frustumCulled = false;
  });
  const part = new T.Object3D();
  const armRoot = new T.Object3D(), elbow = new T.Object3D(), palm = new T.Object3D();
  armRoot.add(elbow);
  elbow.add(palm);
  elbow.position.y = -0.292;
  palm.position.y = -0.256;
  const temp = new T.Matrix4();
  function place(mesh, i, x, y, z, pitch = 0, yaw = 0, width = 1, depth = 1) {
    part.position.set(x, y, z);
    part.rotation.set(pitch, yaw, 0, "YXZ");
    part.scale.set(width, 1, depth);
    part.updateMatrix();
    mesh.setMatrixAt(i, part.matrix);
  }

  const step = [{}, {}];
  let clock = 0, phase = 0, motion = 0, wave = 0, bend = 0;
  function animate(speed, turn, hello, dt) {
    clock += dt;
    const pace = Math.abs(speed);
    const pivot = Math.min(1, Math.abs(turn) / 2.4);
    const run = Math.max(0, Math.min(1, (pace - 2) / 1.5));
    const amount = Math.min(1, pace / 0.65 + pivot);
    motion += (amount - motion) * (1 - Math.exp(-dt * 18));
    wave += (Number(hello) - wave) * (1 - Math.exp(-dt * 12));
    bend += (Math.max(-1, Math.min(1, turn / 2.4)) - bend) * (1 - Math.exp(-dt * 9));
    const stride = Math.min(3.25, 0.4 + pace * 0.54);
    const cadence = speed / stride + pivot * Math.max(0, 1 - pace / 0.5);
    phase = (1 + phase + cadence * dt) % 1;
    const stance = Math.min(0.53 - 0.275 * run, (0.729 - 0.057 * run) / stride);
    const swing = Math.cos(tau * (phase - stance * 0.5 + 0.25)) * motion;
    const breath = Math.sin(clock * 2.2);
    let hip = 0.937 - motion * (0.049 + 0.028 * run + 0.07 * run * (1 - run))
      + motion * (0.031 - 0.079 * run) * Math.cos(2 * tau * (phase - stance / 2));
    for (let i = 0; i < 2; i++) {
      const foot = step[i];
      const p = (phase + i / 2) % 1;
      const t = Math.max(0, (p - stance) / (1 - stance));
      // ground strokes match signed travel. the swing starts and ends at the same
      // velocity so the trailing toe rolls through instead of snapping forward.
      const roll = t * (1 - t);
      const z = p <= stance ? p - stance / 2 :
        stance * (0.5 - t * t * (3 - 2 * t)) + (1 - stance) * roll * (1 - 2 * t) / (1 + 14 * roll);
      const up = Math.sin(Math.PI * t) * motion;
      const back = Math.cos(Math.PI * t);
      foot.z = z * stride * motion;
      foot.pitch = -up * (0.16 + 0.36 * run + (0.47 + 0.35 * run) * back);
      foot.lift = up * (0.063 + run * 0.19) * (1 + back * 0.32);
      foot.y = 0.085 + foot.lift + Math.abs(Math.sin(foot.pitch)) * (foot.pitch < 0 ? 0.19 : 0.1);
      hip = Math.min(hip, foot.y + Math.sqrt(0.855 ** 2 - foot.z ** 2));
    }
    body.position.set(0, hip + 0.004 * breath, 0);
    body.rotation.set(-0.021 - 0.15 * run - 0.025 * motion, 0.134 * swing,
      -0.016 * motion * Math.sin(phase * tau) - bend * (0.047 + 0.124 * run));
    face.rotation.set(0.024 + 0.11 * run + 0.019 * breath - wave * 0.059,
      0.089 * Math.sin(clock * 1.3) - bend * 0.31 - 0.109 * swing, 0.032 * wave);
    body.updateMatrix();
    place(shadow, 0, 0, 0.01, 0, 0, 0, 0.49, 0.48);
    for (let i = 0; i < 2; i++) {
      const side = sides[i], x = side * 0.093, foot = step[i];
      const down = hip - foot.y;
      const bendKnee = Math.acos(Math.min(1, Math.hypot(down, foot.z) / 0.86));
      const angle = Math.atan2(-foot.z, down);
      const front = angle + bendKnee;
      place(thigh, i, x, hip, 0, front);
      place(shin, i, x, hip - 0.43 * Math.cos(front), -0.43 * Math.sin(front), angle - bendKnee);
      place(shoes, i, x, foot.y, foot.z, foot.pitch, -side * 0.085);
      const shade = Math.max(0.001, 1 - foot.lift * 6);
      place(shadow, i + 1, x, 0.012, foot.z - 0.04, 0, -side * 0.085, 0.13 * shade, 0.259 * shade);
      const greet = i === 1 ? wave : 0;
      const swingArm = side * swing * (0.48 + 0.262 * run);
      armRoot.position.set(side * 0.205, 0.428, 0);
      armRoot.rotation.set((-0.107 - 0.39 * run + swingArm) * (1 - greet),
        -side * 0.064, side * 0.121 + 1.19 * greet, "ZXY");
      elbow.rotation.set((0.266 + motion * 0.15 + 1.027 * run) * (1 - greet), 0,
        greet * (1.81 + 0.35 * Math.sin(clock * 12)));
      palm.rotation.set(0, side * (1 - greet) * 1.27, 0.26 * greet * Math.sin(clock * 12 - 0.5));
      armRoot.updateMatrixWorld();
      sleeve.setMatrixAt(i, temp.multiplyMatrices(body.matrix, armRoot.matrixWorld));
      forearm.setMatrixAt(i, temp.multiplyMatrices(body.matrix, elbow.matrixWorld));
      hands.setMatrixAt(i, temp.multiplyMatrices(body.matrix, palm.matrixWorld));
    }
    for (const mesh of group.children) if (mesh.isInstancedMesh) mesh.instanceMatrix.needsUpdate = true;
  }
  group.userData.animate = animate;
  group.userData.dispose = () => {
    group.traverse((node) => {
      if (node.isMesh) node.geometry.dispose();
      if (node.isInstancedMesh) node.dispose();
    });
    fabric.dispose();
    shadow.material.dispose();
  };
  animate(0, 0, false, 0);
  return group;
}
