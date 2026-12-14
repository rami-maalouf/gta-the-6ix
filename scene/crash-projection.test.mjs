import { test } from "bun:test";
import assert from "node:assert/strict";
import { flightPose } from "../deck/flight-deck.js";
import { crashCamera, projectSkid } from "../deck/crash-projection.js";

const fields = [0, 0, 0, 0, 0, 0, 30, 0, 0, 5, 0, 1, 2, 1, 1, 1];
const crash = (...args) => flightPose([...fields, ...args].join(","));

test("only crashed poses carry forecast displacement and impact data", () => {
  assert.equal(crash(3, 4), null);
  assert.equal(crash(3, Infinity, 1, 12), null);
  const impact = crash(3, 4, 1, 12);
  assert.equal(impact.water, true);
  assert.equal(impact.impactSpeed, 12);
  assert.deepEqual(projectSkid(impact), { distance: 5, dx: 3, dz: 4 });
  const flying = flightPose(fields.with(9, 2).join(","), undefined, impact);
  assert.equal(flying.state, 2);
  assert.equal(flying.skidX, undefined);
});

test("camera follows the simulated slide vector, even across the nose, and never overshoots", () => {
  const short = crash(-3, 4, 0, 8);
  const { leadX, leadZ } = crashCamera(short, 1);
  assert.deepEqual([leadX, leadZ], [-3, 4]);
  const long = crash(-30, 40, 0, 8);
  assert.ok(Math.abs(Math.hypot(crashCamera(long, 1).leadX, crashCamera(long, 1).leadZ) - 7.2) < 1e-6);
});

test("chase view leads moving wreckage, settles at rest and resets on impact", () => {
  const pose = crash(0, -30, 0, 15);
  const initial = crashCamera(pose, 0);
  assert.equal(Math.abs(initial.yaw) + Math.abs(initial.leadZ), 0);
  const slide = crashCamera(pose, 1);
  assert.ok(slide.leadZ < 0 && slide.leadZ > -8);
  const stopped = { ...pose, speed: 0, skidZ: 0 };
  const end = crashCamera(stopped, 3);
  assert.deepEqual(end, crashCamera(stopped, 60));
  assert.ok(initial.elevation > 1 && initial.elevation > slide.elevation && slide.elevation > end.elevation);
  assert.ok(end.yaw < slide.yaw && slide.yaw < 0);
  assert.equal(Math.hypot(end.leadX, end.leadZ), 0);
});
