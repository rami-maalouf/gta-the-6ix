import * as T from "./three.js";

// Metres in each floor’s local X/Z plane. Camera, proximity tests, furniture
// and collision geometry must use the same centres.
export const pingTable = { x: -16.5, z: -0.5 };
export const poolTable = { x: -16.5, z: -6 };
export const officeBounds = [
  [-9, -4.98, 9, 9.67],
  [-16.25, -6.09, 9.6, 6.09],
  [-19.11, -10.9, 9.6, 6.09],
];

// Shared 11 × 8 portfolio canvas. Inset two pixels so linear filtering does
// not pull in parts of another company's mark at the edge of a plaque.
export function logoTile(index) {
  const tile = new T.PlaneGeometry();
  const uv = tile.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      ((index % 11) * 256 + 2 + 252 * uv.getX(i)) / 2816,
      ((7 - Math.floor(index / 11)) * 116 + 2 + 112 * uv.getY(i)) / 928,
    );
  }
  return tile;
}
