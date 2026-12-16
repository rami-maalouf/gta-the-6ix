import * as T from "./three.js";

const pi = Math.PI;

// A continuous bent shell. Sweep a rounded, upholstered cross section
// around the seat and lower it towards the tips of the armrests.
function chairBack() {
  const shell = new T.BufferGeometry();
  const points = [],
    uv = [],
    indices = [];
  const rows = 20,
    cols = 36;
  for (let i = 0; i <= cols; i++) {
    const u = i / cols,
      theta = (u - 0.5) * 3.68;
    const arch = Math.cos(theta * 0.85);
    const rise = 0.106 + 0.238 * arch;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows,
        t = v * 2 * pi;
      const rounded = (n) => Math.sign(n) * Math.abs(n) ** 0.48;
      const f = (rounded(Math.sin(t)) + 1) / 2;
      const radius = 0.47 + 0.057 * rounded(Math.cos(t)) + 0.05 * f;
      points.push(Math.sin(theta) * radius, 0.017 + f * rise, -0.035 - Math.cos(theta) * radius - 0.05 * f);
      uv.push(u * 1.7, v);
      const a = i * (rows + 1) + j,
        b = a + rows + 1;
      if (i < cols && j < rows) indices.push(a, a + 1, b, b, a + 1, b + 1);
      if ((i === 0 || i === cols) && j > 0 && j < rows - 1) {
        const edge = i * (rows + 1);
        if (i) indices.push(edge, a, a + 1);
        else indices.push(edge, a + 1, a);
      }
    }
  }
  shell.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  shell.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  shell.setIndex(indices);
  shell.computeVertexNormals();
  return shell;
}

// Puff the centre and bring the edge to a gathered seam. Planar UVs keep
// the weave aligned across both sides of a throw pillow.
function throwPillow() {
  const pillow = new T.SphereGeometry(0.5, 36, 24);
  const { position, uv } = pillow.attributes;
  const power = (x, k) => Math.sign(x) * Math.abs(x) ** k;
  for (let i = 0; i < position.count; i++) {
    const x = power(position.getX(i) * 2, 0.48);
    const y = power(position.getY(i) * 2, 0.48);
    const z = power(position.getZ(i) * 2, 0.87);
    const crease = (0.034 * Math.sin(17 * x + y) + 0.027 * Math.cos(23 * y - x)) * (x * x + y * y);
    position.setXYZ(i, 0.5 * x * (0.91 + y * y * 0.21), 0.5 * y * (0.91 + x * x * 0.21), z * (0.52 + crease));
    uv.setXY(i, x * 0.5 + 0.5, y * 0.5 + 0.5);
  }
  pillow.computeVertexNormals();
  return pillow;
}

export function createFurniture({ put, stop, brass, black, timber, silver }) {
  const box = new T.BoxGeometry(),
    round = new T.CylinderGeometry(0.5, 0.5, 1, 32);
  const cushion = new T.RoundedBoxGeometry(1, 1, 1, 3, 0.17);
  const globe = new T.SphereGeometry(0.5, 32, 20);
  const shell = chairBack(),
    plane = new T.PlaneGeometry(),
    pillow = throwPillow();
  let seed = 3457;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function texture(size, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    draw(canvas.getContext("2d"), size);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  function weave(c, n, strength) {
    const image = c.getImageData(0, 0, n, n),
      a = image.data;
    for (let i = 0; i < a.length; i += 4) {
      const x = i / 4,
        y = Math.floor(x / n);
      const grain = (random() - 0.5) * strength + ((y % 3) - 1) * 8 + (((x + y) % 4) - 1.5) * 5;
      for (let j = 0; j < 3; j++) a[i + j] += grain;
    }
    c.putImageData(image, 0, 0);
  }
  const fabric = texture(256, (c, n) => {
    c.fillStyle = "#ebebe9";
    c.fillRect(0, 0, n, n);
    weave(c, n, 52);
  });
  fabric.wrapS = fabric.wrapT = T.RepeatWrapping;
  fabric.repeat.set(2, 2);
  const cloths = new Map();
  const stripe = texture(256, (c, n) => {
    c.fillStyle = "#e4ded2";
    c.fillRect(0, 0, n, n);
    for (let band = 0; band < 11; band++) {
      c.lineWidth = band % 4 === 0 ? 12 : 4;
      c.strokeStyle = band % 4 === 0 ? "#2f3d50" : "#91643d";
      c.beginPath();
      for (let j = -1; j <= 8; j++) c.lineTo(32 * j, band * 25 + (j % 2 ? 15 : -9));
      c.stroke();
    }
    weave(c, n, 56);
  });
  const chevron = new T.MeshStandardMaterial({
    map: stripe,
    roughness: 0.94,
    bumpMap: stripe,
    bumpScale: 0.002,
  });
  function cloth(color) {
    if (typeof color !== "number") return color;
    if (!cloths.has(color))
      cloths.set(
        color,
        new T.MeshStandardMaterial({
          color,
          map: fabric,
          bumpMap: fabric,
          bumpScale: 0.0013,
          roughness: 0.92,
          side: T.DoubleSide,
        }),
      );
    return cloths.get(color);
  }
  const glow = new T.MeshBasicMaterial({ color: 0xfff7e5, toneMapped: false });
  function gradient(inner, middle) {
    return new T.MeshBasicMaterial({
      map: texture(128, (c) => {
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, inner);
        g.addColorStop(0.56, middle);
        g.addColorStop(1, "transparent");
        c.fillStyle = g;
        c.fillRect(0, 0, 128, 128);
      }),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
  }
  const shade = gradient("#140c07c8", "#140c0760");
  const spill = gradient("#ffda92a0", "#ffda922b");
  const shadow = (x, z, w, d, a = 0, y = 0.023) => put(plane, shade, x, y, z, w, d, 1, a, -pi / 2);
  const cylinder = (m, x, y, z, r, h) => put(round, m, x, y, z, r * 2, h, r * 2);
  function local(x, z, angle) {
    const s = Math.sin(angle),
      c = Math.cos(angle);
    return (geo, m, u, y, v, w, h, d, yaw = 0, pitch = 0, roll = 0) =>
      put(geo, m, x + c * u + s * v, y, z - s * u + c * v, w, h, d, angle + yaw, pitch, roll);
  }
  function seat(x, z, angle = 0, m = 0x303a4c, w = 0.59) {
    const at = local(x, z, angle),
      soft = cloth(m);
    const lounge = w > 0.65,
      depth = lounge ? 0.64 : 0.48;
    const height = lounge ? 0.405 : 0.456;
    at(cushion, soft, 0, height, 0.018, w * 0.94, lounge ? 0.145 : 0.088, depth, 0, -0.045);
    at(shell, soft, 0, height, 0, w, lounge ? 1.19 : 1.04, depth);
    at(cushion, timber, 0, height - 0.065, 0.013, w * 0.92, 0.04, depth * 0.94);
    for (const side of [-1, 1]) {
      const reach = w * 0.446;
      at(box, black, side * reach, height - 0.072, 0, 0.034, 0.041, depth * 0.85);
      for (const end of [-1, 1]) {
        at(
          box,
          black,
          side * reach,
          height * 0.516,
          end * depth * 0.285,
          0.034,
          height * 1.04,
          0.032,
          0,
          -end * 0.22,
        );
        at(round, brass, side * reach, 0.036, end * (depth * 0.285 + 0.039), 0.039, 0.013, 0.039);
      }
    }
    at(box, black, 0, height - 0.104, -0.1, w * 0.89, 0.035, 0.036);
    shadow(x, z, w * 1.62, depth * 1.71, angle);
  }

  function sofa(x, z, angle, m = 0xded9d1) {
    const at = local(x, z, angle),
      soft = cloth(m);
    const reception = m === 0x817f79;
    at(cushion, soft, 0, 0.244, 0, 2.36, 0.18, 0.907);
    at(box, timber, 0, 0.15, 0, 2.29, 0.041, 0.82);
    at(cushion, soft, 0, 0.565, -0.374, 2.35, 0.62, 0.156);
    for (let i = -1; i <= 1; i++) {
      at(cushion, soft, i * 0.699, 0.4, 0.067, 0.695, 0.174, 0.784);
      at(cushion, soft, i * 0.697, 0.693, -0.204, 0.694, 0.513, 0.214, 0, -0.18 + i * 0.024);
      for (let j of [-1, 1]) at(globe, soft, i * 0.697 + j * 0.134, 0.71, -0.099, 0.027, 0.027, 0.018);
    }
    for (const end of [-1, 1]) {
      at(cushion, soft, end * 1.121, 0.453, 0, 0.163, 0.473, 0.91);
      for (let side of [-1, 1]) {
        at(round, black, end * 1.06, 0.075, side * 0.328, 0.041, 0.15, 0.041);
        at(round, brass, end * 1.06, 0.039, side * 0.328, 0.044, 0.034, 0.044);
      }
      const cover = reception || end > 0 ? chevron : cloth(0xb4906c);
      at(pillow, cover, end * 0.829, 0.657, 0.077, 0.443, 0.419, 0.244, -end * 0.38, -0.31, -end * 0.22);
      at(plane, shade, end * 0.84, 0.49, 0.093, 0.555, 0.378, 1, 0, -pi / 2);
    }
    shadow(x, z, 3.05, 1.45, angle);
    for (const u of [-0.84, 0, 0.84]) at(plane, shade, u, 0.024, 0, 1.61, 1.28, 1, 0, -pi / 2);
    const straight = Math.abs(Math.cos(angle)) > 0.5;
    stop(x, z, straight ? 2.45 : 0.93, straight ? 0.93 : 2.45);
  }
  function rug(x, z, w, d, rust) {
    const map = texture(768, (c, n) => {
      c.fillStyle = rust ? "#b85131" : "#c5ad89";
      c.fillRect(0, 0, n, n);
      const colors = rust ? ["#3e3433", "#8c301b", "#d48155", "#fee2b2"] : ["#a58a60", "#dec697"];
      for (let i = 0; i < 6; i++) {
        const f = i * 5 + 6;
        c.lineWidth = i % 2 ? 2 : 5;
        c.strokeStyle = colors[i % colors.length];
        c.strokeRect(f, f, n - 2 * f, n - 2 * f);
      }
      if (rust) {
        for (let i = -4; i <= 4; i++)
          for (let j = -4; j <= 4; j++) {
            c.save();
            c.translate(384 + i * 76, 384 + j * 76);
            c.rotate(pi / 4);
            for (let k = 0; k < 4; k++) {
              const size = 46 - k * 11;
              c.fillStyle = colors[(i + j + k + 8) % 4];
              c.fillRect(-size / 2, -size / 2, size, size);
            }
            c.restore();
          }
      }
      for (let i = 0; i < n; i++) {
        c.fillStyle = random() < 0.5 ? "#65341d23" : "#edd5ab35";
        c.fillRect(0, i, n, 1);
      }
      weave(c, n, 76);
    });
    put(box, rust ? 0x863720 : 0xad8d6a, x, 0.008, z, w, 0.016, d);
    put(plane, new T.MeshStandardMaterial({ map, roughness: 0.96 }), x, 0.017, z, w, d, 1, 0, -pi / 2);
    if (rust)
      for (const side of [-1, 1])
        for (let i = 0; i < 128; i++) {
          put(
            box,
            0xd4b494,
            x - w / 2 + ((i + 0.5) * w) / 128,
            0.008,
            z + side * (d / 2 + 0.018),
            0.012,
            0.008,
            0.053 + random() * 0.03,
            (random() - 0.5) * 0.34,
          );
        }
  }
  function lampTable(x, z) {
    const at = local(x, z, 0);
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) at(box, black, a * 0.269, 0.27, b * 0.249, 0.017, 0.512, 0.017);
      for (const y of [0.028, 0.432, 0.545]) {
        at(box, black, a * 0.269, y, 0, 0.017, 0.017, 0.516);
        at(box, black, 0, y, a * 0.249, 0.533, 0.017, 0.017);
      }
    }
    at(box, timber, 0, 0.493, 0, 0.529, 0.104, 0.479);
    at(box, 0xdcb78e, 0, 0.549, 0, 0.526, 0.008, 0.479);
    cylinder(brass, x + 0.074, 0.61, z, 0.092, 0.112);
    at(globe, glow, 0.074, 0.791, 0, 0.317, 0.317, 0.317);
    put(plane, spill, 7.634, 0.8, z, 1.62, 1.62, 1, -pi / 2);
    put(plane, spill, x, 0.555, z, 0.51, 0.51, 1, 0, -pi / 2);
    for (let j = 0; j < 2; j++) {
      at(box, 0xfee9c2, -0.139, 0.567 + 0.025 * j, 0.007, 0.164, 0.022, 0.223, 0.1 + j * 0.056);
      at(box, j ? 0x384f84 : 0x99472c, -0.139, 0.58 + 0.025 * j, 0.007, 0.168, 0.004, 0.227, 0.1 + j * 0.056);
    }
    shadow(x, z, 0.91, 0.87);
    stop(x, z, 0.56, 0.52);
  }
  function canvasArt() {
    const map = texture(768, (c, n) => {
      c.fillStyle = "#566678";
      c.fillRect(0, 0, n, n);
      const colors = ["#11233d", "#449195", "#539fa3", "#e6b745", "#efe5d6", "#c05040", "#657aa5", "#161b22"];
      c.lineCap = "round";
      for (let i = 0; i < 3800; i++) {
        const x = random() * n,
          y = random() * n;
        const a = 2 * Math.sin(x / 86) + Math.cos(y / 53) + random() * 0.56;
        const r = 30 + random() * 142;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(
          x + Math.cos(a) * r,
          y + Math.sin(a) * r,
          x + Math.cos(a + 0.55) * r,
          y + Math.sin(a + 0.55) * r,
        );
        c.lineWidth = (i < 1000 ? 22 : 5) * random() + 0.5;
        c.strokeStyle = colors[Math.floor(random() * colors.length)];
        c.stroke();
      }
      weave(c, n, 30);
    });
    put(box, black, 7.59, 1.891, 2.88, 0.082, 1.552, 1.805);
    put(plane, new T.MeshStandardMaterial({ map }), 7.547, 1.891, 2.88, 1.77, 1.52, 1, -pi / 2);
  }
  function teaTable(x, z, height) {
    cylinder(brass, x, height, z, 0.239, 0.026);
    cylinder(black, x, height - 0.022, z, 0.204, 0.019);
    cylinder(black, x, height / 2, z, 0.015, height - 0.04);
    for (let i = 0; i < 3; i++) {
      const at = local(x, z, (i * pi * 2) / 3);
      at(round, black, 0, 0.061, 0.103, 0.015, 0.219, 0.015, 0, -1.25);
    }
    shadow(x, z, 0.65, 0.65);
    stop(x, z, 0.49, 0.49);
  }
  function espresso(x, y, z) {
    cylinder(0xebe7dc, x, y + 0.008, z, 0.076, 0.015);
    cylinder(0xebe7dc, x, y + 0.053, z, 0.039, 0.074);
    cylinder(0x582c13, x, y + 0.09, z, 0.035, 0.002);
    put(new T.TorusGeometry(0.025, 0.006, 8, 16), 0xebe7dc, x, y + 0.055, z - 0.039, 1, 1, 1, pi / 2);
    shadow(x, z, 0.206, 0.206, 0, y + 0.002);
  }
  function receptionLounge() {
    put(box, 0xf6f4ef, 7.72, 1.67, 3.07, 0.16, 3.34, 5.35);
    put(box, 0xdcdad4, 7.628, 0.052, 3.07, 0.024, 0.104, 5.34);
    stop(7.72, 3.07, 0.16, 5.35);
    canvasArt();
    rug(6.13, 2.93, 2.77, 3.32, false);
    sofa(7.1, 2.88, -pi / 2, 0x817f79);
    for (const side of [-1, 1]) {
      lampTable(7.17, 2.88 + side * 1.541);
      const z = 2.88 + side * 0.964;
      seat(5.46, z, side < 0 ? 0.48 : pi - 0.48, 0x202131, 0.754);
      stop(5.46, z, 0.773, 0.704);
      teaTable(6.082, 2.88 + side * 0.329, 0.458 + side * 0.043);
    }
    espresso(6.074, 0.514, 3.24);
  }
  function upstairsLounge(x, z) {
    rug(x + 0.37, z - 0.04, 2.88, 3.04, true);
    sofa(x + 1.3, z - 0.07, -pi / 2);
    cylinder(timber, x, 0.45, z, 0.468, 0.042);
    cylinder(black, x, 0.423, z, 0.435, 0.018);
    for (let i = 0; i < 4; i++) {
      const at = local(x, z, (pi / 2) * i + 0.53);
      at(round, black, 0, 0.215, 0.276, 0.025, 0.421, 0.025, 0, -0.235);
    }
    shadow(x, z, 1.34, 1.34);
    stop(x, z, 0.95, 0.95);
    // Low ceramic vase and a pair of clothbound books.
    put(globe, 0xe3d7c4, x + 0.11, 0.555, z + 0.13, 0.194, 0.177, 0.194);
    cylinder(0xe3d7c4, x + 0.11, 0.642, z + 0.13, 0.044, 0.079);
    cylinder(0x3f3528, x + 0.11, 0.682, z + 0.13, 0.037, 0.003);
    for (let i = 0; i < 14; i++) {
      const at = local(x + 0.11, z + 0.13, i * 2.4);
      const h = 0.164 + random() * 0.156;
      at(
        round,
        0x46512e,
        0,
        0.66 + h / 2,
        0.059,
        0.004,
        Math.hypot(h, 0.118),
        0.004,
        0,
        Math.atan2(0.118, h),
      );
      at(globe, i % 2 ? 0x789659 : 0x4e6334, 0, 0.664 + h, 0.126, 0.049, 0.014, 0.115, 0, -0.48);
    }
    for (let i = 0; i < 2; i++) {
      put(box, 0xdaceb8, x - 0.09, 0.488 + i * 0.037, z - 0.156, 0.232, 0.034, 0.275, -0.29 + i * 0.32);
      put(
        box,
        i ? 0x262f42 : 0xb75124,
        x - 0.09,
        0.506 + i * 0.037,
        z - 0.156,
        0.235,
        0.004,
        0.278,
        -0.29 + i * 0.32,
      );
    }
    for (const side of [-1, 1]) {
      const end = z + side * 1.093;
      cylinder(cloth(0xdbc3a6), x - 0.39, 0.235, end, 0.263, 0.424);
      cylinder(cloth(0xf0d8b8), x - 0.39, 0.457, end, 0.265, 0.054);
      cylinder(brass, x - 0.39, 0.049, end, 0.262, 0.036);
      shadow(x - 0.39, end, 0.837, 0.837);
      stop(x - 0.39, end, 0.537, 0.537);
    }
  }
  return { seat, sofa, receptionLounge, upstairsLounge };
}
