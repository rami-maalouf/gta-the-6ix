import { test, expect } from "bun:test";
import { gamesRoom } from "../deck/georgian-kitchen.js";
import { upperWing } from "../deck/georgian-lounge.js";
import { pingTable, poolTable } from "../deck/georgian-layout.js";
import { walk } from "../deck/georgian.js";

test("an extended step stops before a glass wall, but crosses an entrance", () => {
  const panes = [
    [-10, -0.06, -1, 0.06],
    [1, -0.06, 10, 0.06],
  ];
  const visitor = { x: 2, z: 8 };
  walk(visitor, 0, -12, 0, panes);
  expect(visitor.z).toBeGreaterThan(0.23);
  walk(visitor, -2, 0, 0, panes);
  walk(visitor, 0, -8, 0, panes);
  expect(visitor.z).toBeCloseTo(-4.98);
});

test("a player can slide along the desk without cutting through it", () => {
  const visitor = { x: 2, z: 3 };
  walk(visitor, 2, -2, 1, [[1.69, 0.56, 5.01, 1.52]]);
  expect(visitor.z).toBeGreaterThanOrEqual(1.75);
  expect(visitor.x).toBeCloseTo(4);
});

test("the window walk turns past the café chairs to both games tables", () => {
  // Build the real partitions, table and booth blockers without a WebGL renderer.
  const obstacles = [];
  const skip = () => null;
  const kit = {
    box: skip,
    cyl: skip,
    put: skip,
    paint: skip,
    panel: skip,
    sign: skip,
    seat: skip,
    sofa: skip,
    planter: skip,
    shadow: skip,
    lamp: skip,
    random: () => 0.5,
    directory: null,
    stop(x, z, w, d) {
      obstacles.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
    },
  };
  gamesRoom(kit);
  upperWing(kit);
  for (const aisle of [-14.4, -14]) {
    const visitor = { x: -0.65, z: 3.62 };
    walk(visitor, aisle - visitor.x, 0, 2, obstacles);
    expect(visitor.x).toBeCloseTo(aisle);
    for (const table of [pingTable, poolTable]) {
      walk(visitor, 0, table.z - visitor.z, 2, obstacles);
      expect(visitor.z).toBeCloseTo(table.z);
      expect(Math.abs(visitor.x - table.x)).toBeLessThan(2.66);
    }
    walk(visitor, 0, 3.62 - visitor.z, 2, obstacles);
    expect(visitor.z).toBeCloseTo(3.62);
  }
});
