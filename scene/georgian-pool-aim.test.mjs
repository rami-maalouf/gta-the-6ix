import { expect, test } from "bun:test";
import { createPool } from "../deck/georgian-pool.js";
import { planPoolShot } from "../deck/georgian-pool-aim.js";

function place(...centres) {
  const p = createPool();
  p.balls.forEach((b, i) => {
    b.sunk = i >= centres.length;
    if (!b.sunk) [b.x, b.z] = centres[i];
  });
  return p;
}

function play(p, { angle, power } = planPoolShot(p.balls)) {
  expect(p.shoot(angle, power)).toBe(true);
  for (let i = 0; p.moving && i < 480; i++) p.update(1 / 60);
  expect(p.moving).toBe(false);
  expect(p.scratch).toBe(false);
}

test("a straight side-pocket shot clears the table and ends planning", () => {
  const p = place([0, 0], [0, 0.3]);
  play(p);
  expect(p.remaining).toBe(0);
  expect(planPoolShot(p.balls)).toBeNull();
});

test("the reply to a normal break is repeatable and pockets a ball through the live simulation", () => {
  const p = createPool();
  play(p, { angle: 0, power: 0.9 });
  const snapshot = () => p.balls.map(({ x, z, sunk }) => ({ x, z, sunk }));
  const before = snapshot();
  const shot = planPoolShot(p.balls);
  expect(shot).toEqual(planPoolShot(before));
  expect(snapshot()).toEqual(before);
  play(p, shot);
  expect(p.remaining).toBe(before.slice(1).filter((b) => !b.sunk).length - 1);
});

test("a blocked side pocket sends the shooter to the open corner instead", () => {
  const p = place([0, -0.33], [0, 0.19], [0.012, 0.38], [0.9, 0.37]);
  play(p);
  expect(p.balls[1].sunk).toBe(false);
  expect(p.balls[2].sunk).toBe(false);
  expect(p.balls[3].sunk).toBe(true);
});

test("a reachable cut beats a shorter pot that requires a mechanical rest", () => {
  const p = place([0.55, 0.21], [1.012, 0.47], [-0.4, 0.46]);
  play(p);
  expect(p.balls[2].sunk).toBe(true);
});

test("the shooter avoids a cut that would scratch in the side pocket", () => {
  const p = place([-0.7, -0.5], [0.1, 0.4]);
  play(p);
  expect(p.remaining).toBe(0);
});

test("without a clear pocket, a full-ball hit still moves the object ball", () => {
  const p = place([0, 0], [0.06, 0]);
  play(p);
  expect(p.balls[1].x).not.toBeCloseTo(0.06);
});

test("rounding a long thin cut preserves contact", () => {
  const p = place([-0.6, 0.43], [1.06, 0.401]);
  play(p);
  expect(p.balls[1].x).not.toBeCloseTo(1.06);
});
