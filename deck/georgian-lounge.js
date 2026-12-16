import { logoTile } from "./georgian-layout.js";
import * as T from "./three.js";
import { portfolio } from "./georgian-portfolio.js";

const pi = Math.PI;
// Upstairs follows the window line past the landing. Beyond the café,
// the path turns a quarter turn alongside the mural, ending at the sofas.
export function upperWing({
  box,
  cyl,
  put,
  wall,
  ink,
  oak,
  black,
  silver,
  glass,
  timber,
  globe,
  paint,
  sign,
  seat,
  sofa,
  planter,
  shadow,
  stop,
  random,
  directory,
  lamp,
}) {
  const soft = new T.RoundedBoxGeometry(1, 1, 1, 2, 0.095);
  function pad(color, x, y, z, w, h, d, ry = 0, rx = 0) {
    put(soft, color, x, y, z, w, h, d, ry, rx);
  }
  function partition(x, z, w, d, material = wall, height = 3.35) {
    box(material, x, height / 2, z, w, height, d);
    stop(x, z, w, d);
  }
  // Both low dividers stop short of the mural to leave a continuous aisle.
  function booth(z, rear) {
    partition(-17.22, z, 3.77, 0.32, 0x454442, 1.19);
    box(black, -17.22, 0.19, z, 3.65, 0.99, 0.48);
    for (const side of rear ? [1] : [-1, 1]) {
      const at = z + side * 0.42;
      box(ink, -17.22, 0.194, at, 3.71, 0.382, 0.52);
      pad(0xc4b8a8, -17.22, 0.454, at, 3.71, 0.154, 0.542);
      pad(0xc6bbae, -17.22, 0.879, z + side * 0.207, 3.67, 0.35, 0.132, 0, -side * 0.08);
      stop(-17.22, at, 3.74, 0.55);
      for (let i = 0; i < 3; i++) {
        const x = -18.37 + i * 1.12;
        cyl(black, x, 0.33, z + side * 1.016, 0.019, 0.66);
        cyl(black, x, 0.032, z + side * 1.016, 0.205, 0.032);
        pad(ink, x, 0.686, z + side * 1.016, 0.586, 0.049, 0.44);
        stop(x, z + side * 1.016, 0.55, 0.46);
      }
    }
    if (rear) {
      for (let i = 0; i < 3; i++) {
        box(oak, -17.22, 0.18 + i * 0.328, z - 0.31, 3.63, 0.045, 0.3);
        for (let j = 0; j < 30; j++) {
          const height = 0.15 + 0.12 * random();
          box(
            [0xa7acbd, 0xd4aa62, 0x8c4039, 0x263450, 0xe1d9bd, 0x444c49][(i + j) % 6],
            -18.91 + j * 0.107,
            0.203 + i * 0.328 + height / 2,
            z - 0.34,
            0.061 + random() * 0.041,
            height,
            0.21,
          );
        }
      }
      stop(-17.22, z - 0.35, 3.74, 0.34);
    }
  }
  booth(-3.17, false);
  booth(-8.39, true);
  sofa(-17.1, -10.63, 0, 0x30363f);
  seat(-14.56, -9.83, -1.42, 0x394354, 0.79);
  stop(-14.56, -9.83, 0.76, 0.8);
  pad(0xf2ebdc, -17.12, 0.381, -9.61, 1.21, 0.063, 0.54);
  for (const i of [-1, 1]) box(black, -17.12 + i * 0.41, 0.182, -9.61, 0.038, 0.36, 0.38);
  stop(-17.12, -9.61, 1.21, 0.54);
  planter(-15.02, -3.24, 1.84);
  planter(-14.52, -8.5, 1.57);
  // A rolling display and a small, low stand at the end of the windows.
  function screen(x, z, lit) {
    for (const side of [-1, 1]) {
      box(black, x, 0.723, z + side * 0.405, 0.035, 1.4, 0.034);
      box(black, x, 0.074, z + side * 0.405, 0.56, 0.05, 0.048);
      for (const foot of [-1, 1]) cyl(black, x + foot * 0.24, 0.03, z + side * 0.405, 0.037, 0.064);
    }
    box(black, x, 0.51, z, 0.44, 0.041, 1.09);
    box(black, x, 1.523, z, 0.085, 1.01, 1.764);
    if (lit) sign("Georgian", x + 0.045, 1.523, z, 1.722, 0.97, "#243cc9", "#fff", pi / 2);
    else box(0x191d25, x + 0.046, 1.523, z, 0.01, 0.96, 1.725);
    stop(x, z, 0.49, 1.75);
  }
  screen(-18.83, -4.92, false);
  screen(-19, 3.58, true);
  planter(-18.97, -1.67, 2);
  planter(-18.82, 5.95, 2.46);

  // In the footage the window café turns into an open meeting area. Keep
  // the gap between the two runs of tables aligned with the window walk.
  function desk(x, z, w, d, chairs, color) {
    box(0x333338, x, 0.733, z, w, 0.048, d);
    for (const dir of [-1, 1]) {
      for (const side of [-1, 1])
        box(black, x + dir * (w / 2 - 0.113), 0.362, z + side * (d / 2 - 0.085), 0.039, 0.724, 0.04);
      for (let j = 0; j < chairs; j++)
        seat(x + w * ((j + 0.5) / chairs - 0.5), z + dir * (d / 2 + 0.235), dir < 0 ? 0 : pi, color, 0.49);
    }
    shadow(x, z, w * 1.31, d + 1.74);
    stop(x, z, w, d + 1.05);
  }
  desk(-16.36, 2.14, 3.01, 0.89, 4, 0xf5ca49);
  desk(-16.36, 5.06, 3.01, 0.89, 4, 0xf2bf48);
  const ring = new T.TorusGeometry(0.57, 0.026, 8, 56);
  for (const x of [-15.22, -17.3]) {
    put(ring, globe, x, 2.61, 3.59, 1, 1, 1, 0, pi / 2);
    for (const side of [-1, 1]) cyl(black, x + side * 0.52, 2.98, 3.59, 0.004, 0.74);
  }
  // Wood-framed blue refreshment niche at the end of the café.
  partition(-10.61, 1.5, 4.66, 0.16);
  box(0x304c7d, -10.61, 1.389, 1.604, 3.92, 0.98, 0.03);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = -12.32 + i * 0.978;
      box(0x292930, x, side < 0 ? 0.446 : 2.38, 1.81, 0.973, side < 0 ? 0.89 : 1.29, side < 0 ? 0.598 : 0.46);
      box(0x676669, x, side < 0 ? 0.794 : 1.79, side < 0 ? 2.116 : 2.047, 0.44, 0.014, 0.028);
    }
  }
  box(globe, -10.85, 1.724, 2.012, 3.92, 0.014, 0.021);
  box(wall, -10.85, 0.919, 1.873, 3.98, 0.055, 0.666);
  stop(-10.62, 1.88, 4.42, 0.66);
  for (let j = 0; j < 7; j++) {
    const x = -10.64 + j * 0.19;
    cyl(wall, x, 1.009, 1.903, 0.046, 0.12);
    cyl(0x756454, x, 1.07, 1.903, 0.039, 0.003);
  }
  box(silver, -11.91, 1.158, 1.826, 0.377, 0.427, 0.42);
  box(black, -11.91, 1.34, 2.037, 0.382, 0.093, 0.12);
  box(silver, -11.91, 1.27, 2.081, 0.108, 0.04, 0.055);
  // Translucent glazing facing the windows, with doors on the inner side.
  partition(-5.78, 1.49, 4.86, 0.035, glass);
  for (const x of [-8.24, -6.52, -4.95, -3.35]) box(silver, x, 1.665, 1.51, 0.04, 3.33, 0.09);
  for (const y of [0.041, 3.29]) box(silver, -5.78, y, 1.51, 4.92, 0.073, 0.09);
  partition(-3.17, 1.46, 0.4, 0.14);
  partition(-3.03, 0.92, 0.14, 1.11);
  partition(-8.24, -0.65, 0.11, 4.31);
  desk(-5.92, -0.57, 2.73, 0.91, 3, 0x39404d);
  // A shared work area and an internal aisle connect the meeting rooms
  // to the directory. A return wall bounds the playable interior.
  partition(-1.49, -6.31, 22.76, 0.17);
  partition(9.16, -6.31, 1.67, 0.17);
  for (const x of [-10.55, -5.95]) {
    desk(x, -4.42, 3.51, 1.31, 3, 0x32343d);
    for (let j = -1; j <= 1; j++) {
      box(silver, x + 1.08 * j, 0.898, -4.42, 0.036, 0.35, 0.054);
      box(ink, x + 1.08 * j, 1.156, -4.42, 0.71, 0.401, 0.046);
      box(0x2c3954, x + 1.08 * j, 1.156, -4.393, 0.691, 0.382, 0.009);
    }
  }
  planter(-3.27, -5.64, 1.91);
  planter(-12.37, 1, 2.37);
  planter(-2.58, 5.83, 2.12);
  planter(-0.91, 5.53, 2.42);
  // Moss and charcoal runner, terracotta chairs and café pairs.
  const runner = paint(1024, 192, (c, w, h) => {
    c.fillStyle = "#393939";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      const x = random() * w,
        y = random() * h;
      c.fillStyle = i % 6 === 0 ? "#c0ad6330" : "#d4d4b314";
      if (i % 3) c.fillRect(x, y, random() * 17, 0.8);
      else c.fillRect(x, y, 0.7, random() * 13);
    }
  });
  put(
    new T.PlaneGeometry(),
    new T.MeshStandardMaterial({ map: runner, roughness: 1 }),
    -7.95,
    0.005,
    5.429,
    10.26,
    1.87,
    1,
    0,
    -pi / 2,
  );
  // Nested wire hoops and ribs give a woven shade without a solid cone.
  const shade = new T.TorusGeometry(0.32, 0.004, 4, 28);
  const rib = new T.CylinderGeometry(0.5, 0.5, 1, 5);
  const reed = 0xb58044;
  function wicker(x, z) {
    lamp(x, z, 2.33, 0.102);
    for (let n = 0; n < 9; n++) {
      const r = 0.99 - 0.54 * (n / 8) ** 1.66;
      put(shade, reed, x, 2.135 + n * 0.051, z, r, r, r, 0, pi / 2, 0, false);
    }
    for (let n = 0; n < 42; n++) {
      const a = n * 2.4;
      put(
        rib,
        reed,
        x + 0.236 * Math.sin(a),
        2.34,
        z + 0.236 * Math.cos(a),
        0.006,
        0.444,
        0.006,
        a,
        -0.39,
        0.09,
        false,
      );
    }
  }
  box(wall, -8.33, 3.027, 2.714, 10.2, 0.179, 2.35);
  for (let j = 0; j < 4; j++) {
    const x = -3.8 - j * 2.55;
    wicker(x, 5.35);
    const high = j === 3;
    const h = high ? 1.047 : 0.715;
    box(0x34383c, x, h, 5.41, 0.752, 0.041, 0.731);
    cyl(black, x, h / 2, 5.41, 0.032, h);
    for (const side of [-1, 1]) {
      box(black, x, 0.033, 5.41, 0.72, 0.044, 0.042, (side * pi) / 4);
      if (high) {
        const u = x + side * 0.619;
        cyl(ink, u, 0.735, 5.41, 0.217, 0.052);
        for (const a of [-1, 1])
          for (const b of [-1, 1]) box(black, u + a * 0.131, 0.353, 5.41 + b * 0.134, 0.021, 0.707, 0.021);
        box(ink, u + side * 0.196, 0.881, 5.41, 0.052, 0.309, 0.376);
      } else seat(x + side * 0.663, 5.406, (-side * pi) / 2, 0xad5f46, 0.536);
    }
    stop(x, 5.41, 1.93, 0.758);
    if (j !== 3) planter(x - 1.27, 5.03, 1.08);
  }
  // Company plaques on the window piers. The directory uses the same art.
  const brand = new T.MeshBasicMaterial({ map: directory, toneMapped: false });
  const companies = [
    ["You.com", "Coder", "Supabase"],
    ["True Fit", "Tenstorrent", "Replit"],
    ["IEX", "ClickUp", "FreshBooks"],
    ["Shopify", "eSentire", "Render"],
    ["Fiix", "Welltok", "Expo"],
  ];
  for (const [i, names] of companies.entries()) {
    const x = i === 0 ? 7.16 : -2.54 - (i - 1) * 2.55;
    partition(x, 6.281, 0.662, 0.33);
    names.forEach((name, row) => {
      const y = 2.011 - row * 0.337;
      box(silver, x, y, 6.099, 0.591, 0.278, 0.042);
      put(logoTile(portfolio.findIndex((p) => p.name === name)), brand, x, y, 6.075, 0.584, 0.268, 1, pi);
    });
  }
  // A pair of yellow wing chairs and footstools beside the stair landing.
  for (const x of [1.79, 3.94]) {
    const mustard = 0xd49d17;
    seat(x, 1.141, 0, mustard, 0.826);
    pad(mustard, x, 0.923, 0.855, 0.753, 0.804, 0.17, 0, -0.099);
    for (const side of [-1, 1])
      pad(mustard, x + 0.342 * side, 1.053, 0.966, 0.104, 0.416, 0.36, -side * 0.21);
    pad(mustard, x, 0.34, 2.07, 0.609, 0.159, 0.475);
    for (const side of [-1, 1]) box(black, x + 0.209 * side, 0.132, 2.07, 0.031, 0.274, 0.329);
    shadow(x, 1.58, 1.49, 2.15);
    stop(x, 1.48, 0.91, 1.818);
  }
  pad(black, 2.848, 0.546, 1.57, 0.56, 0.038, 0.403);
  cyl(black, 2.848, 0.28, 1.57, 0.018, 0.551);
  cyl(black, 2.848, 0.023, 1.57, 0.176, 0.034);
  stop(2.848, 1.57, 0.57, 0.442);
  partition(3.51, 0.381, 5.27, 0.093, oak);
  for (let i = 0; i < 12; i++) box(timber, 0.962 + i * 0.45, 1.67, 0.435, 0.008, 3.34, 0.02);
  planter(0.526, 2.11, 2.11);
  // The open counter, yellow chairs and sign are visible from the landing.
  box(ink, 5.13, 2.072, 0.449, 1.48, 0.852, 0.011);
  sign("Georgian", 5.13, 2.07, 0.459, 1.44, 0.812, "#273dcc");
}
