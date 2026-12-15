import { expect, test } from "bun:test";
import { join } from "node:path";

const bytes = await Bun.file(join(import.meta.dir, "region/world.json.gz")).bytes();
const world = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(bytes)));
const { campus } = world;

test("the main campus spans the station, academic core, athletics and residences", () => {
  const buildings = new Map(campus.buildings.map((row) => [row[0], row]));
  for (const [name, x, z] of [
    ["University Station", -3670, 4127],
    ["Engineering Block G", -3702, 4760],
    ["Earth Sciences", -3691, 4558],
    ["MacEwan Hall", -3514, 4650],
    ["Taylor Family Digital Library", -3386, 4615],
    ["Hunter Student Commons", -3445, 4552],
    ["Mathison Hall", -3310, 4250],
    ["Olympic Oval", -3340, 5019],
    ["Crowsnest Hall", -3579, 4967],
    ["Cascade Hall", -3226, 5142],
    ["Rundle Hall", -3117, 4817],
    ["Child Development Centre", -3088, 5596],
  ]) {
    const [, a, b] = buildings.get(name);
    expect(Math.hypot(a - x, b - z), name).toBeLessThan(30);
  }
  expect(buildings.get("University Station")[4]).toBeGreaterThan(4);
  expect(buildings.get("Taylor Family Digital Library")[5].length).toBeGreaterThan(2);
  expect(buildings.get("MacKimmie Tower")[5][0][0]).toBeGreaterThan(60);
  expect(campus.land.filter(([type]) => type === "tennis")).toHaveLength(4);
  expect(campus.land.filter(([, name]) => /^Field [1-7]$/.test(name))).toHaveLength(7);
  for (const place of ["Taylor Quad", "Swann Mall"]) {
    expect(campus.land.some(([, name]) => name === place)).toBe(true);
  }
});

test("the university view covers all stops and paths, with room to approach from the air", () => {
  const [north, east, south, west] = world.placeViews["University of Calgary"];
  const inside = (x, z) => x >= north && x <= south && z >= east && z <= west;
  expect(campus.stops).toHaveLength(6);
  for (const name of campus.stops) {
    const [, x, z] = world.places.find(([key]) => key === name);
    expect(inside(x, z)).toBe(true);
    expect(inside(...world.driveStarts[name])).toBe(true);
    expect(z - world.flyoverLead[name]).toBeLessThan(east);
    expect(Math.cos(world.flyoverHeadings[name])).toBeCloseTo(-1);
  }
  let distance = 0;
  for (const [width, line] of campus.paths) {
    expect(width).toBeGreaterThan(0);
    for (let i = 0; i < line.length; i += 2) {
      expect(inside(line[i], line[i + 1])).toBe(true);
      if (i) distance += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
    }
  }
  expect(distance).toBeGreaterThan(15000);
});
