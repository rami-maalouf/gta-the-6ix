import * as T from "./three.js";

import { pingTable } from "./georgian-layout.js";

const pi = Math.PI;
const lit = (p) => new T.MeshStandardMaterial(p);

// A botanical study drawn once on canvas. Each brush follows the curvature
// of its leaf or petal, so the highlights fan out from each flower's throat.
function garden(paint, random) {
  return paint(1920, 800, (c, w, h) => {
    c.fillStyle = "#98c1cf";
    c.fillRect(0, 0, w, h);
    function blade(x, y, angle, length, width, colors, leaf) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.scale(width, length);
      const g = c.createLinearGradient(0, 0, 0.23, 1);
      colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 0);
      if (leaf) {
        c.bezierCurveTo(-0.86, 0.17, -0.52, 0.68, 0.13, 1);
        c.bezierCurveTo(0.42, 0.66, 0.93, 0.29, 0, 0);
      } else {
        c.bezierCurveTo(-0.2, 0.22, -0.85, 1.09, -0.07, 0.96);
        c.bezierCurveTo(0.76, 1.13, 0.48, 0.44, 0, 0);
      }
      c.fill();
      c.clip();
      for (let i = 0; i < 90; i++) {
        const u = random() - 0.5,
          offset = random() * 0.45;
        c.strokeStyle = ["#fffaab35", "#ffefec39", "#05173022", "#5913321b"][i % 4];
        c.lineWidth = 0.002 + random() * 0.031;
        c.beginPath();
        c.moveTo(0.15 * u, offset);
        c.bezierCurveTo(0.6 * u, 0.5, 1.4 * u, 0.68, u + 0.13, 1.08 - random() * 0.44);
        c.stroke();
      }
      if (leaf) {
        c.lineWidth = 0.019;
        c.strokeStyle = "#d9f4bc91";
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(-0.05, 0.58, 0.13, 1);
        c.stroke();
        for (let s of [-1, 1])
          for (let j = 0; j < 9; j++) {
            const v = 0.08 * j;
            c.lineWidth = 0.009;
            c.beginPath();
            c.moveTo(v * v * 0.11, v);
            c.quadraticCurveTo(0.4 * s, v + 0.09, 0.48 * s, v + 0.38);
            c.stroke();
          }
      }
      c.restore();
    }
    const greens = [
      ["#0c3836", "#11624a", "#4f9841", "#ccda86"],
      ["#0a1127", "#153942", "#168077", "#c4ddca"],
      ["#071e29", "#15532a", "#438146", "#92be5f"],
    ];
    for (let i = 0; i < 48; i++)
      blade(
        random() * w,
        320 + random() * 580,
        random() * 2 * pi,
        340 + random() * 412,
        200 + random() * 280,
        greens[i % 3],
        true,
      );

    function flower(x, y, r, petals, colors) {
      c.save();
      c.translate(x, y);
      c.rotate(random() * pi);
      c.scale(1, 0.86);
      for (let i = 0; i < petals; i++)
        blade(
          0,
          0,
          (i * 2 * pi) / petals + random() * 0.15,
          r * (0.8 + random() * 0.27),
          (r * 6.2) / petals,
          colors,
          false,
        );
      for (let j = 0; j < 170; j++) {
        const a = random() * pi * 2,
          d = random() ** 0.5;
        c.fillStyle = d > 0.76 ? "#f5d868" : j % 2 ? "#a57328" : "#623d21";
        c.beginPath();
        c.arc(
          r * 0.147 * d * Math.cos(a),
          r * 0.147 * d * Math.sin(a),
          r * (0.007 + random() * 0.016),
          0,
          2 * pi,
        );
        c.fill();
      }
      c.restore();
    }
    const hot = ["#521d2b", "#a02430", "#f33b27", "#fa8b5b"];
    const gold = ["#87521f", "#ffac0d", "#fed34b", "#fcf4da"];
    flower(112, 285, 330, 5, gold);
    flower(510, 510, 241, 6, ["#0d553e", "#acc6b8", "#fffdf3", "#b7ddea"]);
    flower(863, 191, 217, 7, hot);
    flower(807, 615, 333, 6, ["#5c1626", "#da381f", "#ff8935", "#fff2b5"]);
    flower(1250, 340, 215, 8, hot);
    flower(1645, 268, 365, 5, ["#672937", "#7c1851", "#a9416c", "#f9dbe3", "#ffffff"]);
    flower(1442, 720, 198, 6, gold);
    // Dry pigment and subtle wall grain.
    const pixels = c.getImageData(0, 0, w, h);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const n = random() * 24 - 12;
      for (let ch = 0; ch < 3; ch++) pixels.data[i + ch] += n;
    }
    c.putImageData(pixels, 0, 0);
  });
}

export function kitchen({
  box,
  cyl,
  put,
  wall,
  oak,
  ink,
  silver,
  black,
  globe,
  lamp,
  planter,
  paint,
  seat,
  shadow,
  stop,
  random,
}) {
  const orb = new T.SphereGeometry(0.5, 16, 10);
  const plane = new T.PlaneGeometry();
  // Local texture noise must not advance the shared mural and planting seed.
  let grain = 31;
  const noise = () => (grain = (Math.imul(grain, 1664525) + 1013904223) >>> 0) / 4294967296;
  const ash = lit({
    map: paint(1024, 256, (c, w, h) => {
      c.fillStyle = "#c3966c";
      c.fillRect(0, 0, w, h);
      for (let j = 0; j < 1700; j++) {
        const y = random() * h;
        c.strokeStyle = j % 2 ? "#5f2c0c19" : "#ffeeaf2a";
        c.beginPath();
        c.moveTo(0, y);
        c.bezierCurveTo(470, y + 18 * random(), 675, y - random() * 12, w, y);
        c.stroke();
      }
    }),
  });
  // Warm oak fins and a shadowed backing above the strip lights.
  const fin = lit({ map: ash.map, color: 0xc68b49, roughness: 0.7 });
  box(0x513220, -6.425, 3.14, -4.09, 6.77, 0.05, 4.46);
  for (let i = 0; i < 26; i++) {
    const x = -9.7 + i * 0.262;
    box(fin, x, 3, -4.1, 4.51, 0.256, 0.046, pi / 2);
    if (i % 9 === 1) box(globe, x, 2.87, -4.1, 0.021, 0.008, 4.23);
  }

  // The blue glass catches a soft row of window reflections and the
  // under-cabinet light. Keep the warm wash local to the coffee alcove.
  const lacquer = lit({ color: 0x202127, roughness: 0.6, metalness: 0.1 });
  const splash = lit({
    roughness: 0.11,
    metalness: 0.18,
    map: paint(1536, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#17456b");
      g.addColorStop(0.12, "#3172a4");
      g.addColorStop(0.48, "#16568d");
      g.addColorStop(0.94, "#194a74");
      g.addColorStop(1, "#46789b");
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      for (let j = 0; j < 11; j++) {
        const x = j * 143;
        c.fillStyle = "#d6f3ff13";
        c.fillRect(x, 31, 136, 94);
        c.fillRect(x, 129, 136, 20);
        c.fillStyle = "#00305b20";
        for (let i = 0; i < 7; i++) c.fillRect(x + i * 19, 61 + (j % 4) * 12, 16, 67);
      }
      const pool = c.createRadialGradient(w - 60, 8, 1, w - 60, 8, 220);
      pool.addColorStop(0, "#ffdfac78");
      pool.addColorStop(1, "#ffdfac00");
      c.fillStyle = pool;
      c.fillRect(w - 290, 0, 290, h);
    }),
  });
  const quartz = lit({
    roughness: 0.32,
    map: paint(512, 512, (c, w, h) => {
      c.fillStyle = "#c5b498";
      c.fillRect(0, 0, w, h);
      for (let j = 0; j < 15000; j++) {
        c.fillStyle = ["#463a2825", "#fff9db3c", "#5845341b"][j % 3];
        c.fillRect(noise() * w, noise() * h, 0.5 + noise() * 2, noise() * 3);
      }
    }),
  });
  box(ink, -6.3, 1.39, -6.22, 6.52, 2.76, 0.1);
  put(plane, splash, -6.7, 1.338, -6.105, 5.6, 0.82, 1);
  box(wall, -6.3, 2.81, -5.86, 6.6, 0.14, 0.8);
  for (const x of [-9.55, -3.05]) box(wall, x, 1.4, -5.86, 0.1, 2.8, 0.8);
  box(black, -6.3, 0.423, -5.86, 6.38, 0.7, 0.53);
  box(ink, -6.3, 0.044, -5.915, 6.36, 0.088, 0.48);
  box(black, -3.5, 1.8, -5.86, 0.797, 1.87, 0.604);
  box(globe, -6.7, 1.732, -5.754, 5.54, 0.008, 0.028);
  stop(-6.3, -5.82, 6.6, 0.8);
  function door(m, x, y, h, z = -5.52) {
    box(m, x, y, z, 0.793, h, 0.075);
    const handle = y + (y > 1.6 ? -1 : 1) * (h / 2 - 0.047);
    box(black, x, handle, z + 0.075, 0.411, 0.014, 0.017);
    for (const s of [-1, 1]) box(black, x + s * 0.182, handle, z + 0.057, 0.014, 0.014, 0.04);
  }
  function brushed(color, roughness, reflections) {
    return lit({
      color,
      roughness,
      metalness: 0.76,
      map: paint(256, 128, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, w, 0);
        for (const [offset, tint] of reflections) g.addColorStop(offset, tint);
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < h; i++) {
          c.fillStyle = noise() > 0.5 ? "#2323280c" : "#fff8f00d";
          c.fillRect(0, i, w, 1);
        }
      }),
    });
  }
  const steel = brushed(0xaaa8a4, 0.32, [
    [0, "#aaa9ae"],
    [0.25, "#efebe3"],
    [0.73, "#afadb0"],
    [1, "#e0deda"],
  ]);
  for (let i = 0; i < 8; i++) {
    const x = -9.1 + i * 0.8;
    if (i === 7) door(lacquer, x, 1.804, 1.85);
    else {
      box(black, x, 2.24, -5.97, 0.799, 1, 0.401);
      door(lacquer, x, 2.24, 0.992, -5.734);
    }
    if (i === 1) {
      box(black, x, 0.478, -5.54, 0.788, 0.789, 0.093);
      for (let j = 0; j < 3; j++) {
        const y = 0.178 + j * 0.208;
        box(steel, x, y, -5.477, 0.693, 0.018, 0.062);
        for (let k = 0; k < 7; k++) {
          const u = x - 0.276 + k * 0.092;
          cyl(0x255a90, u, y + 0.08, -5.471, 0.034, 0.142);
          cyl(silver, u, y + 0.151, -5.471, 0.031, 0.007);
          cyl(wall, u, y + 0.084, -5.471, 0.035, 0.054);
        }
      }
      box(steel, x, 0.812, -5.43, 0.66, 0.025, 0.021);
    } else if (i === 6) {
      for (let j = 0; j < 3; j++) door(lacquer, x, 0.214 + 0.264 * j, 0.256);
    } else if (i === 2) {
      box(steel, x, 0.478, -5.52, 0.793, 0.79, 0.075);
      box(black, x, 0.792, -5.479, 0.509, 0.042, 0.011);
      box(silver, x, 0.824, -5.464, 0.536, 0.018, 0.045);
    } else door(lacquer, x, 0.478, 0.787);
  }

  // Cut the stone into strips around two separate undermount steel bowls.
  const counter = (left, right, back = -6.16, front = -5.445) =>
    box(quartz, (left + right) / 2, 0.908, (back + front) / 2, right - left, 0.058, front - back);
  counter(-9.5, -6.9);
  counter(-5.54, -3.9);
  counter(-6.9, -5.54, -6.16, -6.0);
  counter(-6.9, -5.54, -5.56, -5.445);
  counter(-6.25, -6.19, -6.0, -5.56);
  for (const x of [-6.575, -5.865]) {
    for (const side of [-1, 1]) {
      box(steel, x + side * 0.32, 0.849, -5.78, 0.01, 0.175, 0.44);
      box(steel, x, 0.849, -5.78 + side * 0.215, 0.638, 0.175, 0.01);
    }
    box(steel, x, 0.783, -5.78, 0.64, 0.016, 0.431);
    cyl(silver, x, 0.793, -5.82, 0.043, 0.005);
    cyl(black, x, 0.796, -5.82, 0.03, 0.002);
    cyl(steel, x, 0.798, -5.82, 0.021, 0.002);
  }
  const brass = brushed(0xfad597, 0.2, [
    [0, "#999"],
    [0.13, "#fff"],
    [0.19, "#aaa"],
    [0.28, "#777"],
    [0.33, "#fff"],
    [0.51, "#888"],
    [0.64, "#fff"],
    [0.82, "#aaa"],
    [1, "#999"],
  ]);
  const bend = new T.TorusGeometry(0.11, 0.012, 10, 28, pi);
  for (const x of [-6.48, -5.872]) {
    const mixer = x < -6;
    const r = mixer ? 0.022 : 0.013;
    cyl(brass, x, 0.946, -6.054, r + 0.016, 0.018);
    cyl(brass, x, 1.07, -6.054, r, 0.236);
    if (mixer) {
      cyl(brass, x, 1.202, -6.054, 0.026, 0.039);
      box(brass, x, 1.182, -5.982, 0.026, 0.024, 0.158);
      cyl(brass, x, 1.161, -5.911, 0.015, 0.038);
      box(brass, x + 0.053, 1.206, -6.054, 0.087, 0.011, 0.019, 0, 0, 0.27);
    } else {
      put(bend, brass, x, 1.188, -5.944, 1, 1, 1, pi / 2);
      cyl(brass, x, 1.16, -5.834, 0.015, 0.058);
      cyl(brass, x - 0.13, 0.991, -6.054, 0.019, 0.108);
      box(brass, x - 0.13, 1.049, -6.027, 0.014, 0.018, 0.081, 0, 0.35);
    }
  }

  // Twin-hopper bean-to-cup machine, milk cooler, spouts and a slotted drip tray.
  const body = -4.667;
  box(black, body, 1.184, -5.86, 0.632, 0.49, 0.455);
  box(steel, body - 0.174, 1.212, -5.789, 0.29, 0.431, 0.538);
  box(black, body - 0.174, 1.385, -5.516, 0.214, 0.012, 0.012);
  for (let i = 0; i < 8; i++) box(ink, body - 0.32, 1.033 + i * 0.011, -5.846, 0.005, 0.005, 0.271);
  box(steel, body + 0.149, 1.328, -5.613, 0.345, 0.195, 0.191);
  box(black, body + 0.149, 1.316, -5.503, 0.321, 0.202, 0.052);
  box(0x38566c, body + 0.149, 1.337, -5.475, 0.217, 0.109, 0.007);
  for (let j = 0; j < 4; j++) {
    const u = body + 0.076 + j * 0.049;
    put(orb, globe, u, 1.349, -5.47, 0.029, 0.029, 0.004);
    box(globe, u, 1.317, -5.469, 0.024, 0.004, 0.002);
  }
  const beans = lit({
    roughness: 0.12,
    map: paint(384, 72, (c, w, h) => {
      c.fillStyle = "#4e3124";
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 620; i++) {
        c.beginPath();
        c.fillStyle = ["#89573c", "#552f22", "#764532"][i % 3];
        c.ellipse(noise() * w, noise() * h, 5, 3, noise() * pi, 0, 2 * pi);
        c.fill();
      }
      c.fillStyle = "#fff4e853";
      for (const u of [47, 110, 242, 301]) c.fillRect(u, 0, 9, h);
    }),
  });
  for (const side of [-1, 1]) {
    const u = body + 0.136 * side;
    box(steel, u, 1.44, -5.821, 0.236, 0.021, 0.237);
    cyl(beans, u, 1.505, -5.821, 0.106, 0.115);
    cyl(steel, u, 1.569, -5.821, 0.113, 0.014);
    cyl(silver, body + 0.149 + side * 0.024, 1.178, -5.531, 0.011, 0.06);
  }
  box(black, body + 0.149, 1.21, -5.547, 0.125, 0.048, 0.103);
  box(steel, body, 0.97, -5.758, 0.64, 0.061, 0.626);
  for (let i = 0; i < 15; i++) box(black, body + 0.019 + i * 0.02, 1.001, -5.54, 0.009, 0.004, 0.132);
  const handle = new T.TorusGeometry(0.03, 0.007, 8, 16);
  for (const x of [body + 0.149, -4.192]) {
    const y = x === -4.192 ? 0.992 : 1.055;
    cyl(wall, x, y, -5.555, 0.049, 0.109);
    cyl(ink, x, y + 0.055, -5.555, 0.041, 0.002);
    put(handle, wall, x + 0.053, y, -5.555, 1, 1, 1);
  }
  cyl(wall, -8.893, 1.039, -5.796, 0.12, 0.2);
  for (let j = 0; j < 17; j++) {
    const a = j * 2.4;
    put(
      orb,
      0x799038,
      -8.893 + 0.096 * Math.sin(a),
      1.19 + random() * 0.084,
      -5.796 + 0.096 * Math.cos(a),
      0.094,
      0.301,
      0.044,
      a,
      0.39 + random(),
    );
  }

  for (let i = 0; i < 6; i++) box(ash, -5.74, 0.767, -3.89 + i * 0.188, 4.68, 0.081, 0.187);
  for (const a of [-1, 1]) {
    const x = -5.74 + a * 1.69;
    for (const b of [-1, 1]) box(black, x, 0.37, -3.42 + b * 0.363, 0.068, 0.751, 0.048, 0, -b * 0.127);
    box(black, x, 0.032, -3.42, 0.071, 0.058, 0.861);
    for (let i = 0; i < 5; i++) seat(-7.47 + i * 0.86, -3.42 + a * 0.88, a > 0 ? pi : 0, 0x30343a);
  }
  shadow(-5.74, -3.42, 6.42, 2.6);
  stop(-5.74, -3.42, 4.68, 2.3);
  for (let i = 0; i < 4; i++) lamp(-7.37 + i * 1.12, -3.42, 2.27, 0.176);

  // Globe pendants and the trailing plants over the shared table.
  for (const cx of [-6.73, -4.55]) {
    cyl(wall, cx, 2.56, -3.42, 0.215, 0.25);
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.4,
        reach = 0.2 + random() * 0.18;
      for (let k = 0; k < 6; k++) {
        const r = 0.12 + reach * (1 - Math.exp(-k));
        put(
          orb,
          k % 2 ? 0x385636 : 0x526e3b,
          cx + Math.cos(angle) * r,
          2.72 - 0.024 * k * k * (0.52 + 0.48 * random()),
          -3.42 + Math.sin(angle) * r,
          0.086,
          0.13,
          0.056,
          angle,
          0.66,
          random(),
        );
      }
    }
  }
}

export function gamesRoom({ box, put, wall, ink, black, paint, panel, shadow, stop, random }) {
  const plane = new T.PlaneGeometry();
  const round = new T.CylinderGeometry(0.5, 0.5, 1, 16);
  box(ink, -12.98, 1.67, -4.4, 0.16, 3.34, 11.2);
  panel(garden(paint, random), -13.07, 1.67, -4.4, 11.18, 3.28, -pi / 2);
  stop(-12.98, -4.4, 0.16, 11.2);
  // Heathered green carpet, just below the furniture contact shadows.
  const carpet = paint(512, 768, (c, w, h) => {
    c.fillStyle = "#566344";
    c.fillRect(0, 0, w, h);
    for (let k = 0; k < 4200; k++) {
      const u = random() * (w + 90) - 45,
        v = random() * (h + 90) - 45;
      c.strokeStyle = ["#23301d33", "#bacc8424", "#82979619", "#c2ba9512"][k % 4];
      c.lineWidth = .5 + random() * 1.3;
      for (let i = 0; i < 5; i++) {
        const x = u + random() * 9,
          y = v + random() * 9;
        c.beginPath();
        c.moveTo(x - 16, y + 14);
        c.bezierCurveTo(x - 9, y + 7, x - 2, y - random()*18, x + 11, y - 8);
        c.stroke();
      }
    }
  });
  put(plane, lit({ map: carpet, roughness: 0.98 }), -16.27, 0.006, -4.91, 6.46, 12.7, 1, 0, -pi / 2);
  // Regulation 2.74 × 1.525 m folding table with a fine mesh net.
  const { x, z } = pingTable;
  box(0x303136, x, 0.735, z, 2.74, 0.05, 1.525);
  box(wall, x, 0.761, z, 2.74, 0.002, 0.005);
  for (const a of [-1, 1]) {
    box(wall, x, 0.761, z + a * 0.752, 2.74, 0.002, 0.02);
    box(wall, x + a * 1.36, 0.761, z, 0.02, 0.002, 1.525);
    box(black, x, 0.695, z + a * 0.712, 2.674, 0.062, 0.033);
    box(0xac252e, x, 0.79, z + a * 0.864, 0.026, 0.25, 0.026);
    box(0xac252e, x, 0.714, z + a * 0.793, 0.045, 0.028, 0.163);
    box(black, x + a * 1.16, 0.204, z, 0.033, 0.037, 1.22);
    for (const b of [-1, 1]) {
      const end = z + b * 0.599;
      box(black, x + a * 1.16, 0.37, end, 0.041, 0.74, 0.041);
      box(black, x + a * 0.738, 0.439, end, 0.026, 1.001, 0.024, 0, 0, -a * 1.062);
      box(black, x + a * 0.239, 0.376, end, 0.049, 0.645, 0.049);
      box(black, x + a * 0.239, 0.097, end, 0.054, 0.053, 0.267);
      for (const s of [-1, 1])
        put(round, black, x + a * 0.239, 0.052, end + s * 0.106, 0.104, 0.036, 0.104, 0, 0, pi / 2);
    }
  }
  const net = lit({
    map: paint(1024, 96, (c, w, h) => {
      c.fillStyle = "#17171b";
      for (let j = 0; j < w; j += 6) c.fillRect(j, 0, 2, h);
      for (let j = 0; j < h; j += 6) c.fillRect(0, j, w, 2);
    }),
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
  });
  put(plane, net, x, 0.838, z, 1.725, 0.15, 1, pi / 2);
  box(wall, x, 0.913, z, 0.01, 0.012, 1.725);
  stop(x, z, 2.74, 1.525);
  shadow(x, z, 4.66, 2.6);
}
