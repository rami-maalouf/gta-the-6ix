import { spatialGrid } from "./spatial.js";

// inner edge of the islands in both resolutions of the regional land mask.
// leave the shallow channels outside the course and a straight face at centre island.
export const islands = [
  [1370, -400], [1610, -560], [1610, -800], [1790, -960], [1850, -1100],
  [1900, -1140], [1900, -1240],
  [1870, -1320], [1860, -1500], [1770, -1680], [1770, -2000], [1720, -2150],
  [1680, -2240], [1430, -2360], [1160, -2560], [930, -2700], [745, -2800], [730, -2980],
];
const west = [400, -400], east = [150, -2980];
export const limits = [
  [...west, ...islands[0]],
  [...east, ...islands.at(-1)],
];

function mainland({ water, bounds }) {
  // only the open harbour touches the south-east corner of the street survey.
  // keep its quay, dropping the artificial clipping edge at x = 380.
  const shore = water.find((ring) => ring.some(([x, z]) => x === bounds[2] && z === bounds[1]));
  const quay = (from, to) => shore.filter(([, z]) => -z >= from && -z <= to);
  return [
    west,
    // round marina four and the tips of the finger piers.
    [371, -400], [349, -572], [341, -632], [386, -704], [386, -715], [362, -890], [362, -903],
    ...quay(960, 1158),
    // outside the two tied-up ferries and the jack layton slips.
    [119, -1301], [102, -1342], [82, -1386],
    ...quay(1446, 2590),
    // close the narrow inlet at the eastern end of the harbour.
    [-450, -2665], [-350, -2687],
    ...quay(2740, 2900),
    east,
  ];
}

export function createHarbour(district) {
  const outline = [...islands, ...mainland(district).reverse()];
  const edges = [];
  const grid = spatialGrid(64);
  const pad = 6; // widest hull probe in metres
  let [x, z] = outline.at(-1);
  for (const [u, v] of outline) {
    edges.push([x, z, u, v]);
    const length = Math.hypot(u - x, v - z);
    grid.add(
      Math.min(x, u) - pad, Math.min(z, v) - pad,
      Math.max(x, u) + pad, Math.max(z, v) + pad,
      { x, z, length, tx: (u - x) / length, tz: (v - z) / length },
    );
    x = u;
    z = v;
  }

  // each step moves less than the smallest probe radius. the centre stays
  // on the water side, so the closest point also gives the direction out.
  function contact(x, z, radius) {
    let hit = null;
    let nearest = radius * radius;
    for (const wall of grid.at(x, z)) {
      const dx = x - wall.x, dz = z - wall.z;
      const along = Math.max(0, Math.min(wall.length, dx * wall.tx + dz * wall.tz));
      const a = dx - along * wall.tx, b = dz - along * wall.tz;
      const squared = a * a + b * b;
      if (squared >= nearest) continue;
      nearest = squared;
      const d = Math.sqrt(squared);
      hit = {
        nx: d ? a / d : wall.tz,
        nz: d ? b / d : -wall.tx,
        depth: radius - d,
      };
    }
    return hit;
  }
  return { edges, contact };
}
