import { test, expect } from "bun:test";
import { Scene, Matrix4 } from "../deck/three.js";
import { crashEffects } from "../deck/crash-effects.js";

test("runway sparks remain at impact, trail the skid, fade and reset", () => {
  const scene = new Scene();
  const effect = crashEffects(scene);
  const cloud = scene.getObjectByName("aircraft scrape");
  const shards = scene.getObjectByName("aircraft fragments");
  const pose = { x: 10, y: 0, z: -100, heading: 0, speed: 42, impactSpeed: 12, skidX: 0, skidZ: -50 };
  expect(cloud.visible).toBe(false);
  expect(effect.update(pose, 1 / 60)).toBe(true);
  const start = shards.instanceMatrix.array.slice();
  pose.z -= 4;
  effect.update(pose, .05);
  const locations = new Set(), m = new Matrix4();
  for (let i = 0; i < cloud.count; i++) {
    cloud.getMatrixAt(i, m);
    locations.add(m.elements[14]);
  }
  expect(locations).toEqual(new Set([-100, -104]));
  expect(shards.instanceMatrix.array).not.toEqual(start);
  let active;
  for (let i = 0; i < 160; i++) {
    pose.speed = Math.max(0, pose.speed - .75);
    active = effect.update(pose, .05);
    if (cloud.count > cloud.instanceMatrix.count) throw new Error("instance overflow");
  }
  expect(active).toBe(false);
  expect(cloud.visible).toBe(false);
  expect(shards.visible).toBe(true);
  effect.reset();
  expect(shards.visible).toBe(false);
  expect(effect.elapsed).toBe(0);
  expect(effect.update(pose, .01)).toBe(true);
  expect(scene.children).toHaveLength(2);
});

test("an elevated impact can kick up a second plume on reaching the ground", () => {
  const scene = new Scene();
  const effect = crashEffects(scene);
  const cloud = scene.getObjectByName("aircraft scrape");
  const pose = { x: 11, y: 120, z: -12, heading: .2, speed: 0, impactSpeed: 30, skidX: 0, skidZ: 0 };
  for (let i = 0; i < 85; i++) effect.update(pose, .05);
  expect(cloud.visible).toBe(false);
  effect.update({ ...pose, y: 0 }, .05);
  expect(cloud.visible).toBe(true);
});

test("incident velocity drives debris and a water strike throws spray instead of fragments", () => {
  const scene = new Scene();
  const effect = crashEffects(scene);
  const cloud = scene.getObjectByName("aircraft scrape");
  const shards = scene.getObjectByName("aircraft fragments");
  const pose = { x: 0, y: -1.42, z: 0, heading: 0, speed: 12, skidX: 10, skidZ: 0 };
  effect.update({ ...pose, impactSpeed: 3 }, .01);
  const soft = cloud.count;
  effect.reset();
  effect.update({ ...pose, impactSpeed: 15 }, .01);
  expect(cloud.count).toBeGreaterThan(soft);
  expect(shards.count).toBeGreaterThan(0);
  effect.reset();
  const splash = { ...pose, impactSpeed: 15, water: true };
  effect.update(splash, .01);
  expect(shards.visible).toBe(false);
  const count = cloud.count;
  const m = new Matrix4();
  for (let i = 0; i < count; i++) {
    cloud.getMatrixAt(i, m);
    expect(m.elements[6]).toBe(-1);
    expect(m.elements[13]).toBeGreaterThan(0);
  }
  effect.update(splash, .01);
  expect(cloud.count).toBe(count);
});
