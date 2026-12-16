import { test, expect } from "bun:test";
import { createPool } from "../deck/georgian-pool.js";

function run(pool, hz = 60) {
  for (let i = 0; i < hz * 8; i++) pool.update(1 / hz);
}

test("the break drives a full rack at the same fixed step across frame rates", () => {
  const pool = createPool();
  const layout = () => pool.balls.map((b) => [b.x, b.z, b.sunk]);
  const initial = layout();
  expect(pool.remaining).toBe(15);
  expect(pool.balls.find((b) => b.n === 8).z).toBe(0);
  pool.aim(0);
  expect(pool.shoot(0, 0)).toBe(false);
  expect(pool.shoot(0, 1)).toBe(true);
  expect(pool.shoot(1, 1)).toBe(false);
  run(pool, 30);
  expect(pool.ready).toBe(true);
  expect(pool.shots).toBe(1);
  expect(pool.remaining).toBeLessThan(15);
  const after = layout();
  pool.reset();
  expect(layout()).toEqual(initial);
  expect(pool.shots).toBe(0);
  pool.shoot(0, 1);
  run(pool, 120);
  expect(layout()).toEqual(after);
});

test("the cue rebounds at a cushion and returns to a vacant spot after a scratch", () => {
  const pool = createPool();
  pool.shoot(Math.PI / 2, 0.8);
  pool.update(0.24);
  expect(pool.cue.vz).toBeLessThan(0);
  pool.reset();
  pool.shoot(Math.PI / 4, 0.8);
  run(pool);
  expect(pool.cue.x).toBe(-0.635);
  expect(pool.cue.z).toBe(0);
  expect(pool.cue.mesh.visible).toBe(true);
  expect(pool.remaining).toBe(15);
  expect(pool.ready).toBe(true);
});

test("a straight pot clears the last object ball and locks shooting until reset", () => {
  const p = createPool();
  for (const ball of p.balls.slice(2)) ball.sunk = true;
  p.cue.x = 0;
  p.balls[1].x = 0;
  p.balls[1].z = 0.3;
  p.shoot(Math.PI / 2, 0.5);
  run(p);
  expect(p.remaining).toBe(0);
  expect(p.balls[1].mesh.visible).toBe(false);
  expect(p.shoot(0)).toBe(false);
  p.reset();
  expect(p.ready).toBe(true);
});
