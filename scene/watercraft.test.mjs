import { test, expect } from "bun:test";
import { departure, advance, distance, quay, island } from "../deck/seamanship.js";
import { createHarbour } from "../deck/harbour.js";
import district from "../deck/district.json";

const { contact } = createHarbour(district);
const open = () => null;
function run(p, seconds, x = 0, y = 0, brake = false, wall = open, fps = 60) {
  for (let i = 0; i < seconds * fps; i++) advance(p, { x, y, brake }, 1 / fps, wall);
}

for (const kind of ["ski", "ferry"]) {
  test(kind + " holds cruise through a manual turn and cuts power on reverse", () => {
    const p = departure(kind);
    p.cruise = true;
    const heading = p.heading;
    run(p, 2, 0.6, 1);
    expect(p.heading).toBeGreaterThan(heading);
    const speed = p.speed;
    run(p, 1);
    expect(p.cruise).toBe(true);
    expect(p.speed).toBeGreaterThan(speed);
    run(p, 1, 0, -1);
    expect(p.cruise).toBe(false);
  });

  test(kind + " can make both crossings under power, brake and tie up", () => {
    for (const from of [quay, island]) {
      const p = departure(kind, from);
      p.cruise = true;
      run(p, 10, 0, 0, false, contact);
      expect(p.speed).toBeGreaterThan(9);
      run(p, 8, 0, 0, true, contact);
      expect(p.speed).toBe(0);
      expect(p.cruise).toBe(false);
      run(p, 190, 0, 1, false, contact, 30);
      expect(p.docked).toBe(true);
      expect(p.speed).toBe(0);
      expect(distance(p, p.to)).toBeLessThanOrEqual(9);
      expect(p.contact).toBe(0);
    }
  });
  test(kind + " handles the same at 20 and 120 fps and carries momentum into a turn", () => {
    const a = departure(kind), b = departure(kind);
    for (const [p, fps] of [[a, 20], [b, 120]]) {
      const start = p.heading;
      run(p, 4, 0, 1, false, open, fps);
      run(p, 1, 1, 1, false, open, fps);
      expect(p.heading).toBeGreaterThan(start + 0.025);
      expect(p.sway).toBeLessThan(0);
      const before = p.speed;
      run(p, 0.5, 0, 0, false, open, fps);
      expect(p.speed).toBeGreaterThan(before / 2);
      expect(p.speed).toBeLessThan(before);
      run(p, 8, 0, -1, false, open, fps);
      expect(p.speed).toBeLessThan(0);
    }
    expect(distance(a, b)).toBeLessThan(0.001);
  });
  test(kind + " cannot tunnel through shore at speed and can back out", () => {
    const p = departure(kind, quay);
    p.heading = 0;
    run(p, 180, 0, 1, false, contact, 20);
    expect(p.contact).toBeGreaterThan(0);
    expect(p.z).toBeGreaterThan(-2980);
    const start = p.z;
    run(p, 4, 0, -1, false, contact);
    expect(p.z).toBeGreaterThan(start + 2);
  });
}

test("the ferry accelerates and turns more slowly than the ski", () => {
  const ski = departure("ski", quay), ferry = departure("ferry", quay);
  for (const p of [ski, ferry]) run(p, 2, 1, 1);
  expect(ski.yaw).toBeGreaterThan(ferry.yaw * 4);
  expect(ski.speed).toBeGreaterThan(ferry.speed * 3);
});
