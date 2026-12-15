import { expect, test } from "bun:test";
import { cloudBudget, cloudSize } from "../deck/flight-clouds.js";
import { cloudVolume } from "./flight-clouds.mjs";

test("the packaged cloud field matches its bake and fits in half a mib", async () => {
  const file = Bun.file(new URL("../deck/materials/flight-clouds.bin.gz", import.meta.url));
  const data = Bun.gunzipSync(await file.bytes());
  expect(file.size).toBeLessThan(256 * 1024);
  expect(data.length).toBe(512 * 1024);
  expect(Buffer.compare(data, cloudVolume())).toBe(0);
});

test("cloud buffers follow orientation without exceeding the phone or desktop budget", () => {
  for (const [width, height] of [[390, 844], [844, 390], [1920, 1080], [3840, 2160], [244, 200]]) {
    for (const tier of [1, 2]) {
      const [w, h] = cloudSize(width, height, tier);
      expect(w * h).toBeLessThanOrEqual(tier === 1 ? 57600 : 230400);
      expect(w).toBeLessThanOrEqual(width / 2);
      expect(h).toBeLessThanOrEqual(height / 2);
      expect(w / h).toBeCloseTo(width / height, 1);
    }
  }
});

test("stable flight is required before loading and pressure steps down without oscillation", () => {
  const run = (frame, dt, count = 45) => {
    let level;
    for (let i = 0; i < count; i++) level = frame(dt);
    return level;
  };
  const slow = cloudBudget(true);
  expect(run(slow, 1 / 30, 44)).toBeNull();
  expect(slow(1 / 30)).toBe(0);
  expect(run(slow, 1 / 60)).toBe(0);
  const phone = cloudBudget(true);
  expect(run(phone, 1 / 60)).toBe(1);
  expect(run(phone, 1 / 30)).toBe(0);
  const fast = cloudBudget(true);
  expect(run(fast, 1 / 120)).toBe(1);
  expect(run(fast, 1 / 60)).toBe(0);
  const desktop = cloudBudget(false);
  desktop(0.05);
  expect(run(desktop, 1 / 60, 44)).toBe(2);
  expect(run(desktop, 1 / 30)).toBe(1);
  expect(run(desktop, 1 / 60)).toBe(1);
  expect(run(desktop, 1 / 30)).toBe(0);
});
