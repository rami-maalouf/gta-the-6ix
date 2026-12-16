import * as T from "./three.js";
import { logoTile } from "./georgian-layout.js";
import { portfolio } from "./georgian-portfolio.js";

// The window walk on 14. Keep the sills and planter feet behind z = -6.08
// so the narrowest part of the walk still clears the curved meeting room.
export function lowerWing({
  box,
  cyl,
  put,
  wall,
  ink,
  black,
  brass,
  silver,
  timber,
  globe,
  seat,
  shadow,
  stop,
  random,
  directory,
}) {
  const pi = Math.PI;
  const brand = new T.MeshBasicMaterial({ map: directory, toneMapped: false });
  const steel = 0x44484a;
  const green = 0x56703a;
  const porcelain = 0xedece4;
  const warm = new T.MeshBasicMaterial({ color: 0xffe599, toneMapped: false });

  // Each plaque shows one cell from the same live atlas used upstairs.
  function pier(x, companies) {
    box(wall, x, 1.675, -6.285, 0.65, 3.35, 0.3);
    box(porcelain, x, 0.052, -6.27, 0.68, 0.104, 0.32);
    stop(x, -6.27, 0.68, 0.32);
    companies.forEach((name, row) => {
      const y = 1.93 - row * 0.374;
      box(silver, x, y, -6.12, 0.55, 0.254, 0.032);
      const tile = logoTile(portfolio.findIndex((p) => p.name === name));
      put(tile, brand, x, y, -6.102, 0.54, 0.24, 1);
    });
  }
  pier(-2.55, ["eSentire", "Render", "Expo"]);
  pier(-5.7, ["Fiix", "Welltok", "Ambience Healthcare"]);
  pier(-9, ["Clerk", "EON", "Supabase"]);
  box(ink, -8.65, 0.048, -6.346, 15.6, 0.096, 0.027);

  // Ridged, tapering sansevieria leaves on raised steel stands.
  const leaf = new T.BufferGeometry();
  leaf.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [-0.18, 0, 0, 0.18, 0, 0, -0.5, 0.48, 0.04, 0, 0.48, 0.22, 0.5, 0.48, 0.04, 0.08, 1, 0.7],
      3,
    ),
  );
  leaf.setIndex([0, 1, 3, 0, 3, 2, 1, 4, 3, 2, 3, 5, 3, 4, 5]);
  leaf.computeVertexNormals();
  const foliage = [0x394e26, green, 0x90a348].map(
    (color) => new T.MeshStandardMaterial({ color, side: T.DoubleSide }),
  );
  for (const x of [-1.48, -4.06, -7.33, -10.6, -15.37]) {
    box(steel, x, 0.325, -6.226, 1.04, 0.274, 0.264);
    box(ink, x, 0.465, -6.226, 0.994, 0.018, 0.24);
    for (const s of [-1, 1]) {
      box(black, x + s * 0.47, 0.015, -6.226, 0.017, 0.03, 0.26);
      for (const t of [-1, 1]) box(black, x + s * 0.47, 0.11, -6.226 + t * 0.12, 0.017, 0.2, 0.017);
    }
    for (let i = 0; i < 52; i++) {
      const tilt = random() - 0.5;
      put(
        leaf,
        foliage[i % 3],
        x + random() * 0.89 - 0.445,
        0.45,
        -6.22 + random() * 0.14 - 0.07,
        0.06 + random() * 0.036,
        0.53 + random() * 0.46 - Math.abs(tilt) * 0.45,
        0.11,
        random() * pi,
        tilt * 0.47,
        tilt * 0.68,
      );
    }
    shadow(x, -6.19, 1.8, 0.62);
    stop(x, -6.226, 1.04, 0.264);
  }

  const ring = new T.TorusGeometry(0.148, 0.004, 5, 24);
  function pendant(x, z, y) {
    cyl(ink, x, (y + 3.35) / 2, z, 0.0045, 3.35 - y);
    cyl(brass, x, y + 0.105, z, 0.04, 0.09);
    cyl(globe, x, y, z, 0.04, 0.13);
    for (let i = 0; i < 8; i++) put(ring, black, x, y, z, 1, 1.16, 1, (i * pi) / 8);
    put(ring, brass, x, y, z, 1, 1, 1, 0, pi / 2);
  }
  box(silver, -8.7, 3.037, -5.56, 14.8, 0.042, 0.043);
  for (let i = 0; i < 10; i++) {
    const x = -1.97 - i * 1.51;
    cyl(silver, x, 3.2, -5.56, 0.005, 0.3);
    cyl(wall, x, 2.955, -5.56, 0.057, 0.148);
    cyl(globe, x, 2.878, -5.56, 0.052, 0.01);
  }
  for (const x of [-2.55, -5.7, -9]) pendant(x, -5.91, 2.43);

  function succulent(x, y, z) {
    cyl(porcelain, x, y + 0.065, z, 0.095, 0.13);
    cyl(ink, x, y + 0.13, z, 0.086, 0.01);
    for (let i = 0; i < 23; i++)
      put(leaf, foliage[i % 3], x, y + 0.128, z, 0.064, 0.146, 0.057, i * 2.4, i / 21);
  }

  // Two joined cafe tables, with clear aisles on both ends.
  for (const x of [-14.34, -12.76]) {
    pendant(x, -4.1, 2.15);
    box(black, x, 0.741, -4.1, 1.575, 0.054, 1.07);
    shadow(x, -4.1, 2.34, 2.05);
    for (const s of [-1, 1]) {
      box(ink, x, 0.685, -4.1 + s * 0.396, 1.41, 0.065, 0.038);
      for (const t of [-1, 1]) {
        box(black, x + t * 0.695, 0.357, -4.1 + s * 0.396, 0.049, 0.714, 0.049);
        seat(x + t * 0.37, -4.1 + s * 0.758, s > 0 ? pi : 0, 0x282928, 0.5);
      }
    }
    succulent(x, 0.768, -4.1);
    stop(x, -4.1, 1.58, 2.09);
  }

  // Pantry divider. Its east end leaves the passage to the island open.
  const stone = 0xc9c6bc;
  const blue = new T.MeshStandardMaterial({ color: 0x486798, roughness: 0.115, metalness: 0.34 });
  box(wall, -13.35, 1.675, 0.35, 4.16, 3.35, 0.19);
  box(blue, -13.35, 1.428, 0.234, 4.155, 1.074, 0.041);
  box(ink, -13.35, 0.446, -0.07, 4.12, 0.89, 0.616);
  box(stone, -13.35, 0.919, -0.088, 4.22, 0.058, 0.682);
  shadow(-13.35, -0.23, 5.24, 0.93);
  stop(-13.35, 0, 4.22, 0.9);
  for (let i = 0; i < 8; i++) {
    const x = -15.17 + 0.52 * i;
    box(black, x, 2.449, 0.055, 0.514, 1.146, 0.4);
    box(steel, x, 2.45, -0.156, 0.513, 1.136, 0.02);
    cyl(ink, x + (i % 2 ? -0.194 : 0.194), 1.932, -0.18, 0.018, 0.035);
    const appliance = i < 2 || i === 7;
    box(appliance ? silver : steel, x, 0.48, -0.39, 0.51, 0.797, 0.037);
    if (appliance) {
      box(black, x, 0.793, -0.411, 0.49, 0.085, 0.013);
      box(silver, x, 0.729, -0.438, 0.42, 0.024, 0.053);
      box(globe, x + 0.167, 0.797, -0.422, 0.054, 0.017, 0.011);
    }
  }
  box(globe, -13.35, 1.862, -0.117, 4.08, 0.028, 0.042);
  for (const x of [-13.69, -13.09]) {
    box(silver, x, 0.951, -0.115, 0.553, 0.009, 0.421);
    box(steel, x, 0.957, -0.115, 0.509, 0.006, 0.381);
    cyl(silver, x, 0.961, -0.056, 0.044, 0.004);
    cyl(ink, x, 0.964, -0.056, 0.027, 0.003);
    cyl(silver, x, 1.122, 0.135, 0.017, 0.345);
    box(silver, x, 1.287, 0.015, 0.034, 0.034, 0.265);
    cyl(silver, x, 1.24, -0.108, 0.021, 0.106);
  }
  box(black, -15.01, 1.215, 0.019, 0.498, 0.535, 0.329);
  box(ink, -15.01, 1.406, -0.2, 0.503, 0.15, 0.15);
  box(blue, -15.01, 1.405, -0.277, 0.189, 0.091, 0.012);
  box(silver, -15.01, 0.969, -0.22, 0.495, 0.04, 0.215);
  for (let i = 0; i < 11; i++) box(ink, -15.21 + i * 0.04, 0.99, -0.23, 0.012, 0.003, 0.16);
  for (const side of [-1, 1]) cyl(silver, -15.01 + 0.158 * side, 1.241, -0.181, 0.022, 0.244);
  cyl(silver, -15.01, 1.302, -0.225, 0.036, 0.087);
  for (let i = 0; i < 5; i++) {
    const x = -14.58 + i * 0.112;
    cyl(porcelain, x, 1.013, -0.134, 0.048, 0.13);
    cyl(steel, x, 1.079, -0.134, 0.041, 0.004);
  }
  for (const x of [-12.58, -12.38]) {
    cyl(porcelain, x, 1.115, 0.037, 0.082, 0.334);
    cyl(timber, x, 1.298, 0.037, 0.084, 0.035);
  }
  succulent(-11.63, 0.949, -0.05);
  // Brushed kettle with a loop handle and a tapered spout.
  cyl(black, -12.03, 0.964, -0.146, 0.121, 0.031);
  put(new T.SphereGeometry(1, 16, 10), silver, -12.03, 1.076, -0.146, 0.145, 0.124, 0.145);
  put(new T.CylinderGeometry(0.027, 0.052, 0.164, 12), silver, -12.186, 1.126, -0.146, 1, 1, 1, 0, 0, 0.85);
  cyl(ink, -12.03, 1.191, -0.146, 0.06, 0.021);
  put(new T.TorusGeometry(0.118, 0.014, 8, 18, pi), black, -12.03, 1.138, -0.146, 1, 1.5, 1);

  // A shared project bench with open notebooks and a recycling station.
  box(ink, -13.49, 0.47, 2.47, 2.44, 0.94, 0.88);
  box(stone, -13.49, 0.96, 2.47, 2.56, 0.055, 0.997);
  stop(-13.49, 2.47, 2.56, 1);
  shadow(-13.49, 2.47, 3.78, 1.95);
  for (let i = 0; i < 5; i++) {
    const x = -14.45 + i * 0.48;
    box(timber, x, 0.506, 2.015, 0.472, 0.846, 0.032);
    box(brass, x, 0.841, 1.976, 0.148, 0.02, 0.047);
  }
  for (const x of [-14.14, -12.84]) {
    box(black, x, 1.006, 2.64, 0.366, 0.036, 0.233, 0.11);
    box(wall, x, 1.028, 2.64, 0.359, 0.009, 0.222, 0.11);
    box(brass, x, 1.039, 2.64, 0.008, 0.01, 0.18, -0.14);
    pendant(x, 2.47, 2.22);
  }
  succulent(-13.49, 0.99, 2.47);
  for (const s of [-1, 1]) {
    const z = 2.47 + s * 0.216;
    box(wall, -11.99, 0.31, z, 0.345, 0.62, 0.382);
    box(s > 0 ? 0x417350 : 0x37577b, -11.99, 0.649, z, 0.36, 0.082, 0.393);
    box(ink, -11.99, 0.695, z, 0.194, 0.012, 0.26);
  }
  stop(-11.99, 2.47, 0.36, 0.85);

  // Black portal to a recessed, amber-lit alcove. The recessed floor and
  // warm panels use unlit finishes to avoid another dynamic light pass.
  box(wall, -14.12, 1.675, 4.66, 4.76, 3.35, 0.158);
  stop(-14.12, 4.66, 4.76, 0.16);
  box(wall, -10.18, 1.675, 4.66, 0.36, 3.35, 0.158);
  stop(-10.18, 4.66, 0.36, 0.16);
  box(wall, -11.05, 2.958, 4.66, 1.38, 0.784, 0.16);
  for (const s of [-1, 1]) {
    const x = -11.05 + s * 0.701;
    box(black, x, 1.282, 4.57, 0.126, 2.564, 0.242);
    box(0xe2b761, x, 1.268, 5.484, 0.124, 2.536, 1.58);
    stop(x, 5.36, 0.134, 1.82);
  }
  box(black, -11.05, 2.546, 4.57, 1.534, 0.142, 0.242);
  box(ink, -11.05, 2.519, 5.467, 1.41, 0.09, 1.578);
  box(warm, -11.05, 2.46, 5.47, 0.156, 0.035, 1.446);
  box(0xe9c784, -11.05, 0.01, 5.46, 1.276, 0.018, 1.576);
  box(0xcc9235, -11.05, 1.252, 6.255, 1.31, 2.504, 0.09);
  box(warm, -11.05, 1.414, 6.195, 0.68, 1.524, 0.036);
  box(black, -11.05, 1.414, 6.214, 0.733, 1.579, 0.035);
  box(brass, -10.55, 1.026, 6.154, 0.152, 0.026, 0.119);
  box(ink, -11.05, 0.049, 6.19, 1.276, 0.098, 0.043);
  for (let i = 0; i < 4; i++) {
    const x = -15.61 + i * 1.045;
    box(ink, x, 2.314, 4.383, 1.034, 0.783, 0.399);
    box(silver, x, 2.076, 4.17, 0.608, 0.019, 0.037);
    cyl(globe, x, 1.912, 4.299, 0.053, 0.03);
    box(steel, x, 0.485, 4.296, 1.03, 0.916, 0.553);
  }
  box(stone, -14.04, 0.971, 4.269, 4.23, 0.06, 0.638);
  stop(-14.04, 4.269, 4.23, 0.638);
  for (const x of [-15.42, -15.02, -14.62]) {
    for (let i = 0; i < 6; i++) cyl(porcelain, x, 1.012 + 0.024 * i, 4.242, 0.132, 0.019);
  }
  for (let i = 0; i < 3; i++) {
    const x = -13.024 + i * 0.179;
    cyl(timber, x, 1.133, 4.298, 0.08, 0.262);
    cyl(ink, x, 1.285, 4.298, 0.082, 0.043);
  }
  succulent(-12.21, 1.002, 4.232);
}
