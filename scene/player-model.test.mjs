import { expect, test } from "bun:test";
import { createPlayerModel } from "../deck/player-model.js";
import * as T from "../deck/three.js";

function bounds(player) {
  const point = new T.Vector3(), transform = new T.Matrix4();
  let top = -Infinity, bottom = Infinity;
  player.updateMatrixWorld();
  player.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material.transparent) return;
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < (mesh.count ?? 1); i++) {
      if (mesh.isInstancedMesh) mesh.getMatrixAt(i, transform);
      else transform.identity();
      transform.premultiply(mesh.matrixWorld);
      for (let j = 0; j < positions.count; j++) {
        point.fromBufferAttribute(positions, j).applyMatrix4(transform);
        bottom = Math.min(bottom, point.y);
        top = Math.max(top, point.y);
      }
    }
  });
  return { top, bottom };
}

test("the player stands on the ground and releases all meshes and instance buffers", () => {
  const player = createPlayerModel();
  const { top, bottom } = bounds(player);
  expect(bottom).toBeCloseTo(0, 6);
  expect(top).toBeGreaterThan(1.75);
  expect(top).toBeLessThan(1.8);
  const resources = new Set();
  let draws = 0, triangles = 0;
  player.traverse((mesh) => {
    if (!mesh.isMesh) return;
    draws++;
    triangles += mesh.geometry.index.count / 3 * (mesh.count ?? 1);
    resources.add(mesh.geometry);
    resources.add(mesh.material);
    if (mesh.isInstancedMesh) resources.add(mesh);
  });
  expect(draws).toBeLessThanOrEqual(10);
  expect(triangles).toBeLessThan(12000);
  for (const resource of resources) resource.addEventListener("dispose", () => resources.delete(resource));
  player.userData.dispose();
  expect(resources.size).toBe(0);
});

for (const speed of [1.8, -2, 5.6]) {
  test(`stance cancels travel and ankles follow the shins at ${speed} m/s`, () => {
    const player = createPlayerModel();
    const shoe = player.getObjectByName("shoes").instanceMatrix.array;
    const shin = player.getObjectByName("shin").instanceMatrix.array;
    const dt = 1 / 60;
    const { animate, dispose } = player.userData;
    for (let i = 0; i < 60; i++) animate(speed, 0, false, dt);
    let planted = 0, airborne = 0, error = 0;
    const previous = [null, null];
    for (let i = 0; i < 120; i++) {
      animate(speed, 0, false, dt);
      let grounded = false;
      for (let foot = 0; foot < 2; foot++) {
        const k = foot * 16;
        // the ankle is at the end of the lower leg's local downward axis.
        for (const axis of [0, 1, 2]) {
          const end = shin[k + 12 + axis] - 0.43 * shin[k + 4 + axis];
          error = Math.max(error, Math.abs(end - shoe[k + 12 + axis]));
        }
        const contact = shoe[k + 13] <= 0.085001;
        const worldZ = shoe[k + 14] - i * dt * speed;
        if (contact && previous[foot] !== null) {
          planted++;
          error = Math.max(error, Math.abs(worldZ - previous[foot]));
        }
        previous[foot] = contact ? worldZ : null;
        grounded ||= contact;
      }
      if (!grounded) airborne++;
    }
    expect(error).toBeLessThan(0.00001);
    expect(planted).toBeGreaterThan(25);
    if (speed > 5) expect(airborne).toBeGreaterThan(35);
    if (speed === 1.8) expect(airborne).toBe(0);
    dispose();
  });
}

test("a greeting raises the right hand, waves and settles independently of another player", () => {
  const player = createPlayerModel(), other = createPlayerModel();
  const hands = player.getObjectByName("hands").instanceMatrix.array;
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < 60; i++) {
    player.userData.animate(0, 0, true, 1 / 60);
    if (i < 24) continue;
    expect(hands[29]).toBeGreaterThan(1.45);
    expect(hands[13]).toBeLessThan(0.9);
    low = Math.min(low, hands[28]);
    high = Math.max(high, hands[28]);
  }
  expect(high - low).toBeGreaterThan(0.14);
  expect(other.getObjectByName("hands").instanceMatrix.array[29]).toBeLessThan(0.9);
  for (let i = 0; i < 30; i++) player.userData.animate(0, 0, false, 1 / 60);
  expect(hands[29]).toBeLessThan(0.9);
  player.userData.dispose();
  other.userData.dispose();
});
