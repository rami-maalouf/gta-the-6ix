import { test } from "bun:test";
import assert from "node:assert/strict";
import { createHarbour, limits } from "../deck/harbour.js";
import { quay, island } from "../deck/seamanship.js";

const district = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
const { edges, contact } = createHarbour(district);

test("a full ferry clears both berths and the street survey seam on the direct crossing", () => {
  const dx = island.x - quay.x, dz = island.z - quay.z;
  const length = Math.hypot(dx, dz);
  // sweep the entire keel, including the end caps, with the widest probe.
  for (let s = -14.6; s <= length + 14.6; s += 0.3) {
    assert.equal(contact(quay.x + s * dx / length, quay.z + s * dz / length, 6), null);
  }
});

test("the course is closed and leaves the static ferries and finger piers outside", async () => {
  for (const [i, [x, z, u, v]] of edges.entries()) {
    assert.deepEqual([u, v], edges[(i + 1) % edges.length].slice(0, 2));
    assert.ok(Math.hypot(u - x, v - z) > 0);
  }
  function navigable(x, z) {
    let inside = false;
    for (const [a, b, c, d] of edges) {
      if ((b > z) !== (d > z) && x < a + (c - a) * (z - b) / (d - b)) inside = !inside;
    }
    return inside;
  }
  assert.ok(navigable(quay.x, quay.z));
  assert.ok(navigable(island.x, island.z));
  const { piers } = await Bun.file(new URL("./toronto.json", import.meta.url)).json();
  for (const pier of piers) {
    for (const [x, east] of pier) assert.ok(!navigable(x, -east));
  }
  for (const [x, z] of [[80.4, -1327.4], [61.4, -1366.6]]) {
    for (const a of [-19.5, 19.5]) {
      for (const b of [-5.3, 5.3]) {
        assert.ok(!navigable(x + 0.899 * a + 0.438 * b, z - 0.438 * a + 0.899 * b));
      }
    }
  }
});

test("the buoy lines, pier and arrival wall push back into open water", () => {
  for (const [i, [x, z, u]] of limits.entries()) {
    const nz = i === 0 ? -1 : 1;
    assert.deepEqual(contact((x + u) / 2, z + 0.5 * nz, 0.85), { nx: 0, nz, depth: 0.35 });
  }
  assert.deepEqual(contact(386.5, -710, 0.85), { nx: 1, nz: 0, depth: 0.35 });
  assert.deepEqual(contact(1897, -1190, 6), { nx: -1, nz: 0, depth: 3 });
  assert.equal(contact(1894, -1190, 6), null);
});

test("overlapping probes resolve against the deepest face at a bend", () => {
  const { nx, nz, depth } = contact(1898, -1242, 6);
  const length = Math.hypot(30, 80);
  assert.ok(Math.abs(nx + 80 / length) < 1e-9);
  assert.ok(Math.abs(nz - 30 / length) < 1e-9);
  assert.ok(Math.abs(depth - (6 - 100 / length)) < 1e-9);
});
