// local metres from the waterline, bow along -z. batch by moving part.
import * as T from "./three.js";
import { hull, skin } from "./airliner-mesh.js";
import { canvasMap } from "./surfaces.js";

const sides = [-1, 1];
const black = 0x111922, navy = 0x133453, glass = 0x28485b, steel = 0x97a6ae;
const ivory = 0xfff9e8, yellow = 0xffbe05, orange = 0xff520c, red = 0xce2430;

function parts() {
  const geometries = [];
  const up = new T.Vector3(0, 1, 0);
  function add(paint, geometry, x = 0, y = 0, z = 0) {
    const rgb = new T.Color(paint);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geometries.push(geometry.translate(x, y, z));
  }
  function box(paint, x, y, z, w, h, d) {
    add(paint, new T.BoxGeometry(w, h, d), x, y, z);
  }
  function oval(paint, x, y, z, w, h, d) {
    add(paint, new T.SphereGeometry(1, 14, 10).scale(w, h, d), x, y, z);
  }
  function tube(paint, a, b, radius, end = radius, segments = 10) {
    const start = new T.Vector3(...a);
    const axis = new T.Vector3(...b).sub(start);
    const shape = new T.CylinderGeometry(end, radius, axis.length(), segments);
    const center = start.addScaledVector(axis, 0.5);
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, axis.normalize()));
    add(paint, shape, center.x, center.y, center.z);
  }
  function finish(parent, x = 0, y = 0, z = 0) {
    const geometry = T.mergeGeometries(geometries).translate(-x, -y, -z);
    for (const piece of geometries) piece.dispose();
    const material = new T.MeshStandardMaterial({
      vertexColors: true, metalness: 0.09, roughness: 0.41,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  return { add, box, oval, tube, finish };
}

// build up the keel, strakes, rub rail and deck along the same set of stations.
// each layer gives its width relative to the beam and height relative to the gunwale.
function shell(parts, stations, layers) {
  for (let i = 1; i < layers.length; i++) {
    for (const side of sides) {
      parts.add(layers[i][2], skin(stations.length - 1, 1, (u, v) => {
        const [z, radius, top] = stations[Math.round(u * (stations.length - 1))];
        const [width, height] = layers[i + v - 1];
        return [side * radius * width, top + height, z, u, v];
      }, side > 0));
    }
  }
}

function rider(group) {
  const person = new T.Group();
  group.add(person);
  group.userData.rider = person;
  const legs = parts();
  const suit = 0x243044;
  for (const side of sides) {
    const knee = [0.27 * side, 0.695, -0.145];
    legs.tube(suit, [0.115 * side, 0.86, 0.165], knee, 0.128, 0.093);
    legs.oval(black, ...knee, 0.095, 0.092, 0.098);
    legs.tube(suit, knee, [0.36 * side, 0.414, 0.066], 0.089, 0.064);
    legs.oval(black, side * 0.36, 0.398, 0, 0.079, 0.063, 0.152);
  }
  legs.oval(suit, 0, 0.88, 0.145, 0.197, 0.118, 0.156);
  legs.finish(person);

  const torso = parts();
  const { tube, oval } = torso;
  tube(suit, [0, 0.91, 0.12], [0, 1.48, -0.119], 0.144, 0.087);
  // sculpted buoyancy vest, webbing, reflective panel and shoulder straps
  const vest = [
    [0.95, 0.163, -0.1, 0.061, -0.263], [1.025, 0.179, -0.071, 0.099, -0.235],
    [1.069, 0.182, -0.055, 0.112, -0.221], [1.151, 0.197, -0.025, 0.137, -0.2],
    [1.186, 0.201, -0.011, 0.153, -0.189], [1.324, 0.2, 0.059, 0.215, -0.109],
    [1.384, 0.126, 0.077, 0.183, -0.057], [1.4, 0.081, 0.088, 0.162, -0.041],
  ];
  for (let i = 1; i < vest.length; i++) {
    const band = hull(vest.slice(i - 1, i + 1), 18).rotateX(-Math.PI / 2);
    torso.add(i === 2 || i === 4 ? black : orange, band);
  }
  for (const side of sides) {
    const shoulder = [0.197 * side, 1.315, -0.065];
    const elbow = [0.307 * side, 1.09, -0.184];
    const wrist = [0.32 * side, 1.08, -0.449];
    oval(suit, ...shoulder, 0.086, 0.095, 0.1);
    tube(suit, shoulder, elbow, 0.086, 0.061);
    oval(suit, ...elbow, 0.065, 0.066, 0.066);
    tube(suit, elbow, wrist, 0.066, 0.045);
    oval(black, ...wrist, 0.064, 0.052, 0.069);
    tube(orange, [side * 0.115, 1.34, -0.131], [side * 0.146, 1.251, 0.068], 0.078);
  }
  torso.add(ivory, skin(8, 1, (u, v) => {
    const a = (u - 0.5) * 1.1;
    return [0.2 * Math.sin(a), 1.228 + v * 0.056, 0.18 * Math.cos(a) - 0.012 - 0.032 * v, u, v];
  }));
  // full-face shell with dark wraparound visor, cheek vents and chin guard
  oval(black, 0, 1.516, -0.154, 0.137, 0.114, 0.172);
  oval(ivory, 0, 1.59, -0.141, 0.148, 0.16, 0.166);
  oval(glass, 0, 1.58, -0.214, 0.153, 0.088, 0.148);
  oval(ivory, 0, 1.478, -0.239, 0.128, 0.049, 0.126);
  oval(orange, 0, 1.602, -0.147, 0.041, 0.152, 0.183);
  for (const side of sides) {
    tube(black, [0.125 * side, 1.58, -0.187], [0.157 * side, 1.58, -0.187], 0.035);
  }
  // the hips stay planted while the shoulders lean and each arm follows its grip.
  const upper = torso.finish(person);
  const base = upper.geometry.attributes.position;
  upper.geometry.morphAttributes.position = sides.map((side) => {
    const leaned = base.clone();
    for (let i = 0; i < base.count; i++) {
      const x = base.getX(i), y = base.getY(i), z = base.getZ(i);
      const high = Math.max(0, y - 1.143);
      const hand = y < 1.2 ? Math.min(1, Math.max(0, (-z - 0.24) / 0.15)) : 0;
      leaned.setXYZ(i, x + side * (0.35 * high - 0.02 * hand), y - 0.04 * high,
        z - 0.1 * high + side * x * 0.28 * hand);
    }
    return leaned;
  });
  upper.updateMorphTargets();
  return (lean) => {
    upper.morphTargetInfluences[0] = Math.max(0, -lean);
    upper.morphTargetInfluences[1] = Math.max(0, lean);
  };
}

function jetSki(group) {
  group.userData.helm = [0, 1.51, 0.171];
  const body = parts();
  const { add, box, oval, tube } = body;
  shell(body, [
    [-1.64, 0, 0.622], [-1.59, 0.18, 0.61], [-1.4, 0.374, 0.572],
    [-1.13, 0.51, 0.52], [-0.77, 0.583, 0.468], [-0.29, 0.61, 0.392],
    [0.28, 0.593, 0.356], [1.28, 0.532, 0.318], [1.55, 0.475, 0.3],
    [1.64, 0.335, 0.298], [1.64, 0, 0.298],
  ], [
    [0, -0.68], [0.79, -0.414, black], [0.915, -0.212, navy],
    [0.975, -0.132, yellow], [1, -0.061, black], [0.99, -0.016, yellow],
    [0.898, 0, yellow], [0.86, -0.039, black], [0, -0.039, 0x30383e],
  ]);
  // curved forward fairing, instrument nacelle and stepped saddle
  add(yellow, hull([
    [-1.62, 0.059, 0.56, 0.624, 0.5], [-1.38, 0.352, 0.524, 0.688, 0.451],
    [-1.01, 0.507, 0.48, 0.77, 0.401], [-0.75, 0.519, 0.442, 0.787, 0.364],
    [-0.46, 0.404, 0.415, 0.724, 0.319], [-0.28, 0.242, 0.401, 0.64, 0.32],
    [0.97, 0.257, 0.322, 0.586, 0.249], [1.18, 0.19, 0.301, 0.484, 0.229],
    [1.24, 0.126, 0.288, 0.397, 0.238], [1.25, 0.001, 0.288, 0.291, 0.238],
  ], 24));
  add(black, hull([
    [-1.438, 0.032, 0.619, 0.66, 0.525], [-0.964, 0.24, 0.721, 0.81, 0.578],
    [-0.716, 0.283, 0.804, 0.967, 0.59], [-0.59, 0.236, 0.847, 1.029, 0.57],
    [-0.439, 0.144, 0.782, 0.962, 0.579], [-0.325, 0.026, 0.7, 0.792, 0.611],
  ], 20));
  add(0x263342, hull([
    [-0.365, 0.013, 0.69, 0.796, 0.48], [-0.265, 0.143, 0.675, 0.803, 0.45],
    [0.136, 0.191, 0.649, 0.761, 0.466], [0.422, 0.203, 0.674, 0.812, 0.451],
    [0.54, 0.223, 0.739, 0.902, 0.444], [0.79, 0.245, 0.717, 0.888, 0.44],
    [0.975, 0.219, 0.695, 0.84, 0.439], [1.062, 0.184, 0.622, 0.755, 0.43],
    [1.093, 0.072, 0.592, 0.699, 0.392], [1.095, 0.001, 0.588, 0.593, 0.563],
  ], 20));
  tube(steel, [0, 0.82, -0.565], [0, 1.039, -0.514], 0.072);
  const bars = parts();
  bars.oval(black, 0, 1.017, -0.513, 0.167, 0.102, 0.085);
  bars.add(black, new T.BoxGeometry(0.204, 0.112, 0.056).rotateX(-0.72), 0, 1.044, -0.438);
  bars.add(glass, new T.BoxGeometry(0.187, 0.091, 0.009).rotateX(-0.72), 0, 1.065, -0.413);
  for (let i = 0; i < 9; i++) {
    bars.box(i < 7 ? ivory : orange, i * 0.019 - 0.076, 1.09, -0.427, 0.005, 0.008, 0.005);
  }
  for (const s of sides) {
    bars.tube(steel, [0, 1.03, -0.525], [s * 0.27, 1.082, -0.469], 0.028);
    bars.tube(black, [s * 0.233, 1.082, -0.469], [s * 0.424, 1.082, -0.448], 0.032);
    bars.tube(yellow, [s * 0.403, 1.082, -0.449], [s * 0.424, 1.082, -0.448], 0.034);
    bars.tube(black, [s * 0.218, 1.082, -0.469], [s * 0.253, 1.082, -0.467], 0.044);
    bars.oval(s > 0 ? yellow : red, s * 0.237, 1.116, -0.441, 0.011, 0.007, 0.012);
    oval(black, s * 0.366, 0.717, -0.747, 0.128, 0.062, 0.095);
    oval(steel, s * 0.366, 0.721, -0.677, 0.092, 0.045, 0.029);
    tube(black, [s * 0.241, 0.546, 0.813], [s * 0.226, 0.612, 1.144], 0.034);
    for (let k = 0; k < 8; k++) box(black, s * 0.297, 0.287, 0.75 + 0.077 * k, 0.27, 0.019, 0.041);
  }
  tube(black, [-0.23, 0.612, 1.144], [0.23, 0.612, 1.144], 0.034);
  tube(steel, [0, 0.039, 1.52], [0, 0.039, 1.66], 0.124, 0.114, 20);
  tube(black, [0, 0.039, 1.65], [0, 0.039, 1.67], 0.092, 0.092, 20);
  body.finish(group);
  const controls = bars.finish(group, 0, 1.03, -0.525);
  const gauge = new T.Mesh(
    new T.BoxGeometry(0.16, 0.012, 0.003).translate(0.08, 0, 0).rotateX(-0.72),
    new T.MeshBasicMaterial({ color: yellow }),
  );
  gauge.position.set(-0.08, 0.044, 0.121);
  gauge.visible = false;
  controls.add(gauge);
  const lean = rider(group);
  group.userData.animate = (steer, speed) => {
    const effort = steer * (0.45 + 0.55 * speed);
    lean(effort);
    controls.rotation.y = -effort * 0.28;
    gauge.visible = !group.userData.rider.visible && speed > 0;
    gauge.scale.x = speed;
  };
}

function nameboards(group) {
  const map = canvasMap(512, 64, (ctx, w, h) => {
    ctx.fillStyle = "#fff9e8";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#112d47";
    ctx.font = "bold 52px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("WILLIAM  INGLIS", w / 2, 51);
  });
  map.flipY = true;
  const signs = [];
  for (const s of sides) {
    signs.push(new T.PlaneGeometry(5.6, 0.7).rotateY(s * Math.PI / 2).translate(s * 5.19, 4.27, 0));
    signs.push(new T.PlaneGeometry(4.2, 0.525).rotateY(s > 0 ? 0 : Math.PI).translate(0, 7.58, s * 14.66));
  }
  const material = new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0x726849 });
  group.add(new T.Mesh(T.mergeGeometries(signs), material));
  for (const sign of signs) sign.dispose();
}

function ensign(group) {
  const flag = parts();
  for (const [x, w, paint] of [[0.25, 0.5, red], [1, 1, ivory], [1.75, 0.5, red]]) {
    flag.box(paint, x, -0.5, 0, w, 1, 0.01);
  }
  const half = [[0, 0.43], [0.11, 0.25], [0.17, 0.3], [0.14, 0.02], [0.29, 0.19],
    [0.33, 0.11], [0.45, 0.14], [0.39, 0], [0.44, -0.03], [0.21, -0.19],
    [0.24, -0.26], [0.026, -0.22], [0.032, -0.4]];
  for (const side of sides) {
    const outline = [...half, ...half.slice(1).reverse().map(([x, y]) => [-x, y]), half[0]];
    flag.add(red, skin(outline.length - 1, 1, (u, v) => {
      const [x, y] = outline[Math.round(u * (outline.length - 1))];
      return [1 + v * x, v * y - 0.5, 0.01 * side, u, v];
    }, side < 0));
  }
  const cloth = flag.finish(group);
  cloth.position.set(0, 13.5, 10);
  return (speed, time) => {
    cloth.rotation.y = -0.45 - speed * 0.47 + 0.09 * Math.cos(time * 4.3);
    cloth.rotation.z = -0.23 + speed * 0.18 + 0.04 * Math.sin(time * 5);
  };
}

function ferry(group) {
  group.userData.helm = [0, 8.7, -14.8];
  const body = parts();
  const { box, tube, add } = body;
  // each vertical strip shades a pane from the sill up to the overhead lights.
  // keep these on the actual surfaces so the bridge, rails and frames occlude them.
  const glow = parts();
  const strips = [
    ["#483221", "#ecba7e"], ["#392a22", "#c99564"], ["#654736", "#f8d69e"],
    ["#231d19", "#69482d"], ["#ff0a04"], ["#02ff84"], ["#fffadf"], ["#ffc983"],
  ];
  function lit(strip, paint, x, y, z, w, h, d) {
    const shape = new T.BoxGeometry(w, h, d);
    const uv = shape.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (strip + 0.5) / strips.length, 0.08 + uv.getY(i) * 0.84);
    glow.add(paint, shape, x, y, z);
  }
  const wood = 0x995532;
  // a rounded deck at both ends allows the same landing manoeuvre in reverse.
  const half = [[0, 5.3, 1.57], [14, 5.3, 1.57], [16.4, 5.1, 1.57], [17.75, 4.59, 1.57],
    [18.9, 3.75, 1.57], [19.5, 2.92, 1.57], [19.5, 0, 1.57]];
  const stations = [...half.slice(1).reverse().map(([z, w, y]) => [-z, w, y]), ...half];
  shell(body, stations, [
    [0, -3.2], [0.85, -2.46, black], [0.952, -1.33, red], [0.99, -0.38, black],
    [1, -0.275, steel], [1, -0.11, black], [0.99, 0, ivory], [0, 0, 0x83837b],
  ]);
  // lower saloon, open promenade with bench seating, and the upper boat deck
  box(ivory, 0, 2.79, 0, 9.79, 2.46, 33.9);
  box(navy, 0, 1.83, 0, 9.95, 0.31, 34.03);
  box(navy, 0, 4.27, 0, 10.32, 0.74, 34.55);
  box(0x888178, 0, 4.67, 0, 10.34, 0.105, 34.61);
  box(0xd0c5ae, 0, 5.75, 0, 5.62, 2.16, 8.24);
  box(ivory, 0, 6.93, 0, 10.34, 0.26, 32.86);
  box(navy, 0, 7.081, 0, 10.38, 0.088, 32.91);
  box(0x989b93, 0, 7.132, 0, 10.07, 0.02, 32.6);
  for (const s of sides) {
    for (let i = -10; i <= 10; i++) {
      const z = i * 1.54;
      lit(Math.abs(i) % 3, glass, s * 4.92, 3, z, 0.064, 1.21, 1.24);
      box(steel, s * 4.966, 3.31, z, 0.045, 0.065, 1.24);
      box(ivory, s * 5, 7.653, z, 0.064, 1.07, 0.064);
      box(ivory, s * 5, 5.77, z, 0.112, 2.16, 0.112);
    }
    for (let i = -3; i <= 3; i++) {
      for (const end of sides) box(steel, s * 4.28, 4.906, i * 4.11 + end * 1.29, 0.475, 0.38, 0.11);
      box(wood, s * 4.28, 5.11, i * 4.11, 0.52, 0.1, 3.38);
      box(wood, s * 4.49, 5.4, i * 4.11, 0.097, 0.48, 3.38);
      lit(Math.abs(i) % 3, glass, i * 1.28, 3, s * 16.98, 1.014, 1.19, 0.074);
      lit(7, ivory, s * 4.78, 6.738, i * 4.62 + 0.77, 0.224, 0.13, 0.84);
    }
    for (const h of [5.18, 5.75, 7.648, 8.161]) {
      const rail = h === 8.161 ? wood : ivory;
      box(rail, s * 5, h, 0, 0.067, 0.07, 32.34);
      box(rail, 0, h, s * 16.17, 10.055, 0.069, 0.068);
    }
    for (let i = -4; i <= 4; i++) {
      box(ivory, i * 1.23, 7.652, s * 16.17, 0.056, 1.068, 0.056);
      box(ivory, i * 1.23, 5.77, s * 16.17, 0.091, 2.16, 0.091);
    }

    // twin wheelhouses with wraparound glazing, roof trim and a signal mast
    box(ivory, 0, 8.29, s * 12.63, 5.62, 2.39, 4.02);
    lit(3, glass, 0, 8.686, s * 12.63, 5.7, 1.262, 4.095);
    box(navy, 0, 9.443, s * 12.63, 6.22, 0.28, 4.62);
    box(ivory, 0, 9.62, s * 12.63, 6.25, 0.092, 4.65);
    for (let k = -2; k <= 2; k++) {
      box(ivory, k * 1.391, 8.696, s * 14.694, 0.119, 1.31, 0.123);
    }
    tube(ivory, [0, 7.1, s * 10], [0, 13.68, s * 10], 0.121, 0.066);
    box(steel, 0, 11.8, s * 10, 3.34, 0.105, 0.13);
    // masthead lights and screened port and starboard lights above the helm
    lit(6, ivory, 0, 13.8, s * 10, 0.255, 0.26, 0.255);
    lit(s < 0 ? 4 : 5, s < 0 ? red : 0x11965e, s * 2.96, 9.806, -14.23, 0.31, 0.298, 0.33);
    box(navy, s * 2.96, 9.85, -14.042, 0.38, 0.416, 0.05);
    box(navy, s * 2.776, 9.85, -14.23, 0.056, 0.416, 0.42);
    // outboard life raft cradles and skylights on the promenade roof
    box(steel, 0, 7.34, s * 5.7, 2.4, 0.39, 3.1);
    for (const x of sides) box(glass, x * 0.575, 7.55, s * 5.7, 1.085, 0.038, 2.8);
    for (const side of sides) {
      for (const z of [3.5, 6.7]) {
        const end = (offset) => [side * 3.8, 7.72, s * (z + offset)];
        box(navy, side * 3.8, 7.27, s * z, 1, 0.27, 2.22);
        tube(ivory, end(-1.14), end(1.14), 0.49, 0.49, 14);
        for (const d of sides) tube(steel, end(d * 0.61), end(d * 0.72), 0.506, 0.506, 14);
      }
      for (let k = -1; k <= 1; k++) {
        box(ivory, side * 2.85, 8.69, s * 12.63 + 1.88 * k, 0.092, 1.3, 0.096);
      }
      const x = side * 3.84;
      tube(black, [x, 1.55, s * 17.76], [x, 2.271, s * 17.76], 0.204);
      tube(steel, [x, 2.254, s * 17.76], [x, 2.365, s * 17.76], 0.26);
      add(orange, new T.TorusGeometry(0.45, 0.116, 6, 20), side * 3.662, 5.276, s * 16.259);
      box(ivory, side * 3.662, 5.725, s * 16.259, 0.169, 0.252, 0.25);
      box(ivory, side * 3.662, 4.826, s * 16.259, 0.169, 0.252, 0.25);
      add(orange, new T.TorusGeometry(0.458, 0.118, 6, 20).rotateY(Math.PI / 2),
        side * 5.068, 7.686, s * 13.21);
      for (const dir of sides) {
        box(ivory, side * 5.068, 7.686 + dir * 0.458, s * 13.21, 0.25, 0.254, 0.159);
      }
    }
    for (const d of sides) {
      tube(ivory, [d * 2.5, 2.67, s * 18.92], [d * 4.5, 2.67, s * 16.99], 0.06);
      tube(ivory, [d * 2.5, 2.15, s * 18.92], [d * 4.5, 2.15, s * 16.99], 0.04);
    }
    for (let k = -6; k <= 6; k++) box(ivory, k * 0.415, 2.149, s * 18.92, 0.066, 1.16, 0.066);
    for (const h of [1.66, 2.67]) box(yellow, 0, h, s * 18.92, 5.114, 0.112, 0.131);
  }
  tube(ivory, [0, 7.1, 0], [0, 9.84, 0], 1.33, 1.21, 24);
  tube(navy, [0, 9.84, 0], [0, 10.67, 0], 1.21, 1.15, 24);
  for (const s of sides) tube(black, [0.5 * s, 10.57, 0], [0.5 * s, 11.25, 0], 0.3);
  body.finish(group);
  const lights = glow.finish(group).material;
  if (typeof document !== "undefined") {
    nameboards(group);
    lights.emissiveMap = canvasMap(128, 16, (ctx, width, height) => {
      const span = width / strips.length;
      strips.forEach(([bottom, top = bottom], i) => {
        const shade = ctx.createLinearGradient(0, 0, 0, height);
        shade.addColorStop(0, bottom);
        shade.addColorStop(1, top);
        ctx.fillStyle = shade;
        ctx.fillRect(i * span, 0, span, height);
      });
    });
    lights.emissive.setHex(0xffffff);
    lights.emissiveIntensity = 0;
  }
  const flutter = ensign(group);
  group.userData.animate = (_, speed, time, darkness = 0) => {
    flutter(speed, time);
    lights.emissiveIntensity = 1.65 * darkness;
  };
}

export function createWatercraftModel(kind) {
  const group = new T.Group();
  group.name = kind === "ski" ? "Jet ski" : "William Inglis";
  if (kind === "ski") jetSki(group);
  else ferry(group);
  group.userData.dispose = () => {
    group.traverse((node) => {
      if (!node.isMesh) return;
      node.geometry.dispose();
      node.material.map?.dispose();
      if (node.material.emissiveMap !== node.material.map) node.material.emissiveMap?.dispose();
      node.material.dispose();
    });
  };
  return group;
}
