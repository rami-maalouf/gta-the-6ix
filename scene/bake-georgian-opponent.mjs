// Project a single locally supplied frontal reference onto the 3D rig.
// No image, paths, metadata or unreferenced pixels enter the runtime asset.
import { headGeometry, opponentNoseOffset } from "../deck/georgian-head.js";
import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
if (!process.argv[2])
  throw new Error("Provide the local 2400 × 3600 frontal portrait. See georgian-sources.md.");
const src = execFileSync(
  "ffmpeg",
  ["-loglevel", "error", "-i", process.argv[2], "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"],
  { maxBuffer: 48 * 1024 * 1024 },
);
if (src.length !== 2400 * 3600 * 3) throw Error("Expected one 2400 × 3600 RGB frame.");
const face = headGeometry(readFileSync(new URL("../deck/georgian-head.bin", import.meta.url)).buffer),
  pos = face.attributes.position,
  out = new Uint8Array(pos.count * 3);
const mix = (a, b, t) => a + (b - a) * t;
function ramp(a, b, x) {
  let u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
function sample(x, y, j) {
  const i = Math.floor(x),
    k = Math.floor(y);
  const at = (dx, dy) => src[3 * ((k + dy) * 2400 + i + dx) + j];
  return mix(mix(at(0, 0), at(1, 0), x - i), mix(at(0, 1), at(1, 1), x - i), y - k);
}
// Each landmark pairs the distance down the fitted head with a scanline
// and facial midline in the source. The nose is slightly off-centre.
const values = [
  [-0.12, 257, 1174],
  [0, 290, 1174],
  [0.16, 393, 1176],
  [0.4, 576, 1181],
  [0.48, 642, 1181],
  [0.615 + opponentNoseOffset, 776, 1190],
  [0.666 + opponentNoseOffset, 814, 1189],
  [0.779, 868, 1187],
  [0.86, 940, 1185],
  [1, 1023, 1185],
];
const norm = (u) => (u < 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
for (let n = 0; n < pos.count; n++) {
  const x = pos.getX(n) * 1000,
    y = (1.744 - pos.getY(n)) / 0.239,
    z = pos.getZ(n) * 1000;
  const u = Math.abs(x);
  const level = Math.min(1, Math.max(values[0][0], y));
  let i = 1;
  while (level > values[i][0]) i++;
  const a = values[i - 1],
    b = values[i],
    t = (level - a[0]) / (b[0] - a[0]);
  const mouth = ramp(0.704, 0.765, level) * ramp(0.85, 0.782, level);
  const v = mix(a[1], b[1], t) + x * 0.036 + mouth * (0.31 * (level - 0.773) * 360 + 4.5 * ramp(8, 29, u));
  const eyes = ramp(0.26, 0.42, y) * ramp(0.625, 0.51, y);
  const alae = ramp(0.53, 0.64, y) * ramp(0.755, 0.686, y) * ramp(35, 15, u);
  const px = mix(a[2], b[2], t) + x * (3.1 + 0.21 * eyes - 0.19 * alae);
  const brow = ramp(0.385, 0.325, y);
  const temple = ramp(44, 67, u) * ramp(-6, 19, z);
  const sideburn = ramp(4, 19, z) * ramp(37, 22, z) * ramp(55, 69, u);
  const ear =
    ramp(59, 69, u) * ramp(18, 5, z) * ramp(-45, -31, z) * ramp(0.394, 0.462, y) * ramp(0.72, 0.634, y);
  const beard = 0.1 * ramp(0.655, 0.805, y);
  const darken = 1 - 0.16 * ramp(0.72, 0.98, y);
  // Use small patches of skin and hair away from the frontal projection.
  // A soft edge avoids carrying the photographed background onto the ears.
  const root = 0.162 + 0.014 * Math.sin(x * 0.062) + 0.212 * ramp(43, 68, u);
  const hairline = mix(root, 0.746, ramp(42, -50, z)) + 0.211 * sideburn;
  const fade = Math.max(
    ramp(85 - 26 * brow, 36 - 19 * brow, z),
    ramp(39, 68, u),
    ramp(0.914, 0.994, y),
    ramp(0.04, -0.07, y),
  );
  const shade = 1 - 0.44 * ramp(0.66, 0.97, y) * ramp(64, 28, z);
  for (let j = 0; j < 3; j++) {
    const rgb = sample(px, v, j);
    // Follow the part into the temple. Keep the crown within a patch of
    // actual hair, away from the background and the forehead.
    const scalp = sample(
      1162 + 97 * Math.sin(0.019 * x + 0.013 * z),
      332 + 28 * Math.sin(0.025 * z + 0.015 * v + 0.009 * x),
      j,
    );
    const skin = mix(
      sample(1050 + 15 * Math.cos(x / 7), 721 + 14 * Math.sin(z / 7), j),
      [205, 146, 119][j],
      0.61,
    );
    const hair = mix(scalp, [117, 106, 99][j], ramp(51, 75, u) * 0.39);
    const side = mix(
      skin * (1 - beard) * darken,
      hair,
      ramp(hairline + 0.034, hairline - 0.044, y) * (1 - ear),
    );
    const balance = mix(1.015, 1.17, ramp(-46, 49, x));
    const fill = 1 - 0.11 * ramp(99, 121, z);
    const lip = ramp(39, 26, u) * ramp(0.709, 0.757, y) * ramp(0.846, 0.789, y);
    const smile = mix(rgb * balance, [200, 135, 110][j], 0.16 * lip);
    const earShade = 1 - ear * (0.06 + 0.35 * ramp(0.37, 0.065, face.attributes.color.getX(n)));
    const neck = ramp(0.685, 0.934, y) * ramp(70, 39, z);
    const templeHair = temple * ramp(hairline + 0.03, hairline - 0.02, y) * (1 - ear);
    const front = mix(smile, hair, templeHair);
    const val = mix(mix(front, side * 1.025, fade) * earShade, [196, 134, 104][j], neck);
    // The last few centimetres share the same linear skin shading as the torso.
    const projected = norm(Math.min(1, val / 255)) * shade * fill * mix(1.09, 0.98, neck);
    const join = ramp(0.81, 0.99, y) * ramp(75, 51, z);
    const tone = mix(projected, face.attributes.color.array[n * 3 + j], join);
    out[n * 3 + j] = Math.round(255 * Math.min(1, tone));
  }
}
writeFileSync(new URL("../deck/georgian-madalin.bin", import.meta.url), out);
console.log(pos.count, "vertices,", out.length, "bytes");
