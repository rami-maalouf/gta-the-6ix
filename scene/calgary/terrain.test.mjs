import { expect, test } from "bun:test";
import { join } from "node:path";

const bytes = (file) => Bun.file(join(import.meta.dir, file)).bytes();
const world = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await bytes("region/world.json.gz"))));
const grid = new Int16Array((await bytes("region/world.bin")).buffer);
const relief = new Uint16Array((await bytes("deck/rockies.bin")).buffer);

test("the high westbound starts look across the foothills toward the front ranges", () => {
  const [n, e, s, w] = world.bounds;
  expect(grid.length).toBe(1025 * 1025);
  expect(s - n).toBe(49152);
  expect(w - e).toBe(49152);
  const height = (x, z) => grid[Math.round((x - n) / 48) * 1025 + Math.round((w - z) / 48)];
  expect(Math.abs(height(0, 0))).toBeLessThan(45);
  const drives = Object.entries(world.driveStarts).filter(([name]) => /^(Rockies|Foothills) · /.test(name));
  expect(drives).toHaveLength(2);
  for (const [name, [x, z, heading]] of drives) {
    expect(height(x, z)).toBeGreaterThan(140);
    expect(Math.cos(heading)).toBeLessThan(-0.9);
    expect(Math.cos(world.flyoverHeadings[name])).toBeLessThan(-0.99);
    // sample the actual unexaggerated skyline in a narrow westward cone.
    let horizon = 0;
    for (let i = 0; i < 617; i++) {
      const range = 180000 - i * 250 - z;
      for (let j = 0; j < 1041; j++) {
        if (Math.abs(-104000 + j * 200 - x) > 0.25 * range) continue;
        horizon = Math.max(horizon, (relief[i * 1041 + j] - 1040 - height(x, z)) / range);
      }
    }
    expect(horizon).toBeGreaterThan(0.019);
  }
});

test("the distant terrain includes distinct foothills, ridges and summits", () => {
  expect(relief.length).toBe(993 * 1041);
  let summit = 0,
    foothill = 0;
  for (let i = 0; i < relief.length; i++) {
    summit = Math.max(summit, relief[i]);
    if (i >= 600 * 1041 && i < 617 * 1041 && Math.abs((i % 1041) - 520) < 100)
      foothill = Math.max(foothill, relief[i]);
  }
  expect(summit).toBeGreaterThan(3400);
  expect(foothill).toBeLessThan(1900);
});

if (process.env.CALGARY_OUTPUT) {
  const { relief: build } = await import(join(process.env.CALGARY_OUTPUT, "deck/rockies.js"));
  for (const compact of [false, true]) {
    test("mountain triangles face upward on " + (compact ? "mobile" : "desktop"), () => {
      const geometry = build(relief, compact);
      const points = geometry.getAttribute("position");
      const normals = geometry.getAttribute("normal");
      let minUp = 1;
      for (let i = 0; i < points.count; i++) minUp = Math.min(minUp, normals.getY(i));
      expect(minUp).toBeGreaterThan(0);
      expect(geometry.index.count / 3).toBe(compact ? 128960 : 515840);
      expect(points.getZ(0)).toBeGreaterThan(178000);
      expect(points.getZ(points.count - 1)).toBe(-68000);
      geometry.dispose();
    });
  }
}
