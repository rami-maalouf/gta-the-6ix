// Offline projection. Only linear RGB in shared mesh order ships to the game.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { davidFit, headGeometry } from "../deck/georgian-head.js";

const views = process.argv[2];
if (!views) throw Error("Supply the registered view directory. See georgian-sources.md.");
const mix = (a, b, f) => a + (b - a) * f;
const linear = (v) => (v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function ramp(a, b, v) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function projection(path, width = 1254, height = 1254) {
  const pixels = execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-i", path, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  if (pixels.length !== width * height * 3) throw Error(`Expected a ${width} × ${height} view at ${path}`);
  return (x, y, channel) => {
    const col = Math.floor(x),
      row = Math.floor(y);
    if (col < 0 || col >= width - 1 || row < 0 || row >= height - 1) throw Error("Projection out of bounds");
    const i = 3 * (row * width + col) + channel;
    const pair = (j) => mix(pixels[j], pixels[j + 3], x - col);
    return mix(pair(i), pair(i + width * 3), y - row);
  };
}
const smile = projection(join(views, "smile.png"));
const front = projection(join(views, "front.png"));
const oblique = projection(join(views, "oblique.png"));
const side = projection(join(views, "profile.png"));
const portrait = projection(join(views, "original.jpg"), 853, 1280);
// The back of the head is coarser than the face. Average a footprint of
// stubble at that spacing, without copying the photographed ear onto the skull.
function scalpTone(px, py, j) {
  let sum = 0;
  for (let dy = -12; dy <= 12; dy += 4) {
    for (let dx = -12; dx <= 12; dx += 4) sum += side(px + dx, py + dy, j);
  }
  return sum / 49;
}
const mesh = headGeometry(
  readFileSync(new URL("../deck/georgian-head.bin", import.meta.url)).buffer,
  davidFit,
);
const { position, color, focusPose } = mesh.attributes;
const out = new Uint8Array(position.count * 3);

// Distances below the eye line in mm and corresponding frontal rows in px.
// The tip, nostrils and lip join are registered separately from the brow.
const rows = [
  [-116, 75],
  [-70, 228],
  [-15, 441],
  [0, 498],
  [17, 563],
  [35, 638],
  [43, 660],
  [48, 680],
  [62, 741],
  [69, 770],
  [78, 805],
  [102, 886],
  [121, 952],
];
function level(y) {
  let k = 1;
  while (k < rows.length - 1 && y > rows[k][0]) k++;
  const [a, lo] = rows[k - 1],
    [b, hi] = rows[k];
  return mix(lo, hi, (y - a) / (b - a));
}

const eyeLine = 1505 + davidFit.height * 0.52;
for (let i = 0; i < position.count; i++) {
  // Each view is projected into its own expression, so the seam and
  // creases stay attached to the same tissue when he smiles.
  const sx = position.getX(i) * 1000;
  const sy = eyeLine - position.getY(i) * 1000;
  if (i >= mesh.userData.dentalStart) {
    // The teeth and mouth lining have their own sculpted colours.
    for (let j = 0; j < 3; j++) out[3 * i + j] = Math.round(255 * color.array[3 * i + j]);
    continue;
  }
  const x = sx + 1000 * focusPose.getX(i),
    u = Math.abs(x);
  const y = sy - 1000 * focusPose.getY(i);
  const z = (position.getZ(i) + focusPose.getZ(i)) * 1000;
  // The base head already rolls in behind the lips. Give the cheek
  // lining the same pigment as the vault where they meet beside the
  // molars. At oblique angles this surface is visible between the rows.
  const { normal } = mesh.attributes;
  const facing = normal.getZ(i) + 0.65 * Math.sign(sx) * normal.getX(i);
  const lining =
    ramp(0.25, -0.24, facing) *
    ramp(38, 32, u) *
    ramp(48, 59, sy) *
    ramp(92, 82, sy) *
    ramp(10, 35, position.getZ(i) * 1000) *
    ramp(82, 74, position.getZ(i) * 1000);
  const lips = ramp(48, 60, y) * ramp(91, 77, y) * ramp(42, 30, u) * ramp(65, 82, z);
  const cheekSmile = ramp(4, 14, y) * ramp(78, 56, y) * ramp(16, 31, u) * ramp(59, 43, u) * ramp(56, 75, z);
  // Sample the closed smile on its own landmarks. This keeps the lip
  // pigment attached while the lips part around the upper teeth.
  const turn = ramp(0, 28, u) * lips;
  const smileX = 623 + 3.76 * (x + Math.sign(x) * 3.85 * turn);
  const smileY = 498 + 3.93 * (y - 3.15 * lips - 3.72 * turn) + x * 0.02;
  // Keep the photographic iris off the eyelids. The rig supplies the eye
  // surface, reflections and lash line as the gaze moves during a shot.
  const lid = ramp(10, 2, Math.abs(y)) * ramp(12, 22, u) * ramp(56, 44, u);
  const fx = 623 + x * (3.79 - 0.25 * ramp(49, 75, u));
  const fy = level(y) + x * 0.024 + lid * (y < 0 ? -18 : 18);
  // Near cheek of the oblique view and the left-facing profile. Sample
  // the visible side for both temples, avoiding the occluded far cheek.
  const qx = 606 + 2.28 * z - 3.28 * u;
  const qy = 505 + 3.97 * y + lid * (y < 0 ? -18 : 18);
  const px = Math.min(1045, 701 - 4 * z),
    py = 495 + 4.04 * y;
  const scalpY = Math.min(454, Math.max(157, py));
  const hair = ramp(49, -1, z) * ramp(-9, 25, 10 - y - 0.55 * z);
  const temple = Math.max(ramp(40, 65, u), ramp(58, 14, z)) * (1 - 0.74 * lid);
  const profile = ramp(66, 16, z);
  const crown = ramp(-53, -94, y);
  const ear = ramp(64, 75, u) * ramp(15, 2, z) * ramp(-42, -24, z) * ramp(-12, -1, y) * ramp(59, 44, y);
  const pinnaX = Math.min(876, Math.max(745, 761 - 3.8 * z + 1.3 * (u - 74)));
  const pinnaY = Math.min(730, Math.max(507, 506 + 3.94 * y));
  const hollow = ramp(0.55, 0.27, color.getX(i));
  const nostril = ramp(0.644, 0.555, color.getX(i)) * ramp(14, 10, u) * ramp(34, 40, y) * ramp(49, 44, y);
  // The frontal view cannot see the curve underneath the nasal wings.
  // Register it from the side view along the rim, using depth as its U axis.
  const ala = ramp(3, 9, u) * ramp(23, 17, u) * ramp(28, 38, y) * ramp(50, 45, y) * ramp(89, 98, z);
  const cavity = ramp(3, 8, u) * ramp(16, 11, u) * ramp(39, 43, y) * ramp(47, 44, y) * ramp(91, 98, z);
  const beard = ramp(44, 54, y) * ramp(65, 60, y) * ramp(40, 24, u);
  // The upload also supplies the smile lines and the warm cheeks.
  // Register the near side of the face in the original camera's frame.
  // Keep the orbit, nostrils and lip margins on their own projections.
  const near = ramp(7, 43, x);
  const photoX = 400 + 1.62 * sx - 0.53 * (z - 84) - 0.06 * sy + near * ramp(17, 43, y) * 10;
  const photoY = 302 + 1.73 * sy + 0.075 * sx;
  const crow = ramp(34, 49, u) * ramp(18, 8, Math.abs(y - 5));
  const apple =
    ramp(9, 18, y) *
    ramp(80, 51, y) *
    ramp(14, 30, u) *
    ramp(29, 36, u - 0.14 * (y - 58) + 12 * ramp(60, 37, y));
  const visible = ramp(315, 340, photoX) * ramp(533, 503, photoX) * ramp(46, 73, z);
  const portraitWeight = visible * Math.max(0.79 * crow, 0.72 * apple);
  const neck = ramp(47, 111, y) * ramp(82, 42, z);
  const seam = ramp(92, 132, y) * ramp(71, 45, z);
  // Fade the photographed crease into the cheek at the end of the
  // actual lip. Beyond that point the rig makes its own dimple.
  const corner = ramp(18, 26, u) * ramp(39, 31, u) * ramp(9, 2, Math.abs(y - 66));
  const shadow = 1 - 0.24 * ramp(60, 101, y) * ramp(74, 39, z) * (1 - seam);
  for (let j = 0; j < 3; j++) {
    const warm = mix(smile(smileX, smileY, j), smile(smileX, smileY - 23, j), 0.52 * corner);
    const rest = mix(front(fx, fy, j), warm, Math.max(0.75 * lips, 0.39 * cheekSmile));
    const center = mix(rest, front(470, 632, j), 0.14 * beard);
    const cheek = oblique(qx, qy, j);
    const skinTone = side(507 + 0.19 * (px - 525), Math.min(779, Math.max(245, py)), j);
    const fuzz = profile > 0 ? scalpTone(px, scalpY, j) : 0;
    const scalp = mix(skinTone, mix(fuzz, [138, 100, 81][j], 0.51), hair);
    const pinna = side(pinnaX, pinnaY, j) * (1 - 0.32 * hollow);
    const templeSkin = mix(mix(center, cheek, temple), mix(scalp, pinna, ear), profile);
    const cap = side(493 + 0.9 * (55 - z), 241 + 0.8 * u, j);
    const skin = mix(templeSkin, mix(cap, [164, 113, 81][j], 0.63), crown);
    const rim = ala > 0 ? side(251 - 5.6 * (z - 103), 665 + 3.55 * (y - 43), j) : skin;
    const value = mix(mix(skin, rim, 0.66 * ala), portrait(photoX, photoY, j), portraitWeight);
    const val = mix(value, [211, 150, 121][j], neck);
    const tone = linear(Math.min(1, val / 255)) * shadow * (1 - 0.19 * nostril - 0.24 * cavity);
    out[3 * i + j] = Math.round(
      255 * mix(mix(tone, [0.026, 0.005, 0.004][j], lining), color.array[3 * i + j], seam),
    );
  }
}
writeFileSync(new URL("../deck/georgian-david.bin", import.meta.url), out);
console.log(position.count, "vertices,", out.length, "bytes");
