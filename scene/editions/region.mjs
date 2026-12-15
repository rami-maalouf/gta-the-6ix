// stage each city's geography separately. the web renderer and exact collision
// simulation consume the same elevation raster, airport order and footprints.
import { readFile, writeFile, copyFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
import { airlineFor } from "../../deck/airlines.js";
import { aircraftShape } from "../../deck/airliner-shapes.js";

const fixed = (n) => n.toFixed(5);
const floats = (row) => "[" + row.map(fixed).join(",") + "]";
function distance(x, z, [, , a, b, c, d]) {
  const dx = c - a,
    dz = d - b;
  const t = Math.max(-0.25, Math.min(1.25, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a - t * dx, z - b - t * dz);
}

export async function geography(city, root, source, place) {
  const file = (name) => source("region/" + name);
  const write = (path, bytes) => writeFile(join(root, path), bytes);
  const { bounds: core } = await Bun.file(join(root, "deck/district.json")).json();
  const { bounds, airports, buildings, hills, eastBay, campus } = JSON.parse(
    new TextDecoder().decode(Bun.gunzipSync(await Bun.file(file("world.json.gz")).bytes())),
  );
  const lebanon = city === "beirut";
  const imageBounds = lebanon ? [-184320, -230400, 184320, 138240] : bounds;
  const cells = lebanon ? 2048 : city === "sf" || city === "calgary" ? 1024 : 512;
  const [north, east, south, west] = imageBounds;
  const dx = (south - north) / cells,
    dz = (west - east) / cells;
  const local = (name) => join(import.meta.dir, "../lebanon", name);
  const heights = new Int16Array(
    await Bun.file(lebanon ? local("lebanon-height.bin") : file("world.bin")).arrayBuffer(),
  );
  assert.equal(heights.length, (cells + 1) ** 2);
  await copyFile(file("world.json.gz"), join(root, "deck/world.json.gz"));
  await copyFile(lebanon ? local("lebanon-color.webp") : file("world.webp"), join(root, "deck/world.webp"));
  if (lebanon) await copyFile(local("beirut-color.webp"), join(root, "deck/beirut-color.webp"));
  const runwayPairs = {};
  const scenicApproaches = [];
  // use the same wing and body dimensions for roof collisions as for the rendered jet.
  const jetDimensions = airports.map(({ id }) => {
    const { span, length, center, wing } = aircraftShape(airlineFor(id, true).type);
    return [span / 2, wing[1], wing[6], length / 2, center];
  });
  const strips = [],
    gates = [],
    access = [];
  for (const [i, site] of airports.entries()) {
    // keep the gate and takeoff on 03. resolve the southbound approach by its runway marking.
    if (site.id === "BEY") {
      const arrival = site.runways.findIndex(([name]) => name === "17");
      assert.equal(site.runways[0][0], "03");
      assert.ok(arrival >= 0, "missing BEY runway 17");
      runwayPairs[site.id] = [strips.length, strips.length + arrival];
      // fly in over the mediterranean, about 2.4 km offshore from the corniche.
      scenicApproaches.push([strips.length + arrival, 9500]);
    }
    const [, , a, b, c, d] = site.runways[0];
    const h = Math.atan2(c - a, b - d);
    gates.push([a + 100 * Math.sin(h) + 60 * Math.cos(h), b - 100 * Math.cos(h) + 60 * Math.sin(h)]);
    access.push([...site.access.slice(0, 2), h]);
    for (const [, , x, z, u, v, width] of site.runways) strips.push([x, z, u, v, width, i]);
  }
  assert.ok(strips.length && strips.length < 256);
  const lines = airports.flatMap((site) => site.runways);
  const outside = (x, z) => Math.max(core[0] - x, core[1] - z, x - core[2], z - core[3]);
  const fade = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  // keep the detailed street mesh coplanar. blend the airfield datum into
  // surrounding terrain far enough from each approach to clear the glide path.
  for (let r = 0; r <= cells; r++)
    for (let c = 0; c <= cells; c++) {
      const k = r * (cells + 1) + c,
        x = north + r * dx,
        z = west - c * dz;
      if (!heights[k]) continue;
      let scale =
        city === "sf"
          ? fade((outside(x, z) - 48) / 320)
          : fade((outside(x, z) - 260) / (lebanon ? 2500 : 640));
      if (Math.abs(x) < 50000 && Math.abs(z) < 50000)
        for (const line of lines) scale = Math.min(scale, fade((distance(x, z, line) - 390) / 700));
      // calgary uses the downtown elevation as zero. the lower bow valley lies below it.
      const h = city === "calgary" ? heights[k] : Math.max(0, heights[k]);
      heights[k] = Math.round(h * scale);
    }
  await write("deck/world.bin", heights);
  await write("logic/src/terrain.bin", heights);
  await write("deck/region-profile.json", JSON.stringify({ imageBounds, cells, gates, core, runwayPairs }));
  await write(
    "logic/src/location.rs",
    `use exact_game::Vec2;
pub const START: Vec2 = Vec2::new(${place.start.map(fixed).join(", ")});
pub const HEADING: f32 = ${place.heading.toFixed(8)};
pub use super::airports::{nearby,terrain};
pub const REGIONAL: bool = true;
pub const FLIGHT: bool = true;
pub const RUNWAY_PAIRS: &[[u8;2]] = &${JSON.stringify(Object.values(runwayPairs))};
pub const SCENIC_APPROACHES: &[(u8,f32)] = &[${scenicApproaches.map(([strip, lead]) => `(${strip}, ${fixed(lead)})`).join(", ")}];
pub const JET_DIMENSIONS: &[[f32;5]] = &[${jetDimensions.map(floats)}];
pub const GATES: &[[f32;2]] = &[${gates.map(floats)}];
pub const ACCESS: &[[f32;3]] = &[${access.map(floats)}];
`,
  );
  const size = 192;
  const cols = Math.ceil((bounds[3] - bounds[1]) / size),
    rows = Math.ceil((bounds[2] - bounds[0]) / size);
  const groups = new Map();
  for (const lots of [hills?.homes, eastBay?.lots, campus?.lots])
    for (const lot of lots ?? []) buildings.push(lot.slice(0, 6));
  for (const b of buildings) {
    const [x, z, w, d] = b;
    if (outside(x, z) < 5 || lines.some((line) => distance(x, z, line) < 122)) continue;
    const radius = Math.hypot(w, d) / 2 + 3;
    const col = (v) => Math.floor((v - bounds[1]) / size);
    const row = (v) => Math.floor((v - bounds[0]) / size);
    for (let r = Math.max(0, row(x - radius)); r <= Math.min(rows - 1, row(x + radius)); r++)
      for (let c = Math.max(0, col(z - radius)); c <= Math.min(cols - 1, col(z + radius)); c++) {
        const key = r * cols + c;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(b);
      }
  }
  const offsets = new Uint32Array(rows * cols + 1);
  for (let i = 0; i < offsets.length - 1; i++) offsets[i + 1] = offsets[i] + (groups.get(i)?.length || 0);
  const blocks = new Float32Array(offsets.at(-1) * 6);
  for (const [key, list] of groups)
    for (const [i, b] of list.entries()) blocks.set(b, 6 * (offsets[key] + i));
  await write("logic/src/blocks.bin", blocks);
  await write("logic/src/cells.bin", offsets);
  await write(
    "logic/src/airports.rs",
    `// generated from the regional survey. see map-sources.txt for attribution.
pub const BOUNDS: [f32;4] = ${floats(bounds)};
pub const RUNWAYS: &[[f32;6]] = &[${strips.map(floats)}];
const RASTER: [f32;4] = ${floats([north, west, dx, dz])};
const CELLS: usize = ${cells};
const TILE: f32 = ${fixed(size)};
const COLS: usize = ${cols};
` + (await readFile(join(import.meta.dir, "regional.rs"), "utf8")),
  );
}
