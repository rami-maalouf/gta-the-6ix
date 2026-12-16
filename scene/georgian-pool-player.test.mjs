import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { createPoolPlayer, poolCamera } from "../deck/georgian-pool-player.js";
import { createPool, poolDimensions } from "../deck/georgian-pool.js";
import { contactTime, createPoolMatch } from "../deck/georgian-pool-match.js";

test("the animated tip strikes the cue ball at the instant physics takes over", async () => {
  const p = createPool();
  const match = createPoolMatch(p);
  const rig = createPoolPlayer(
    await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer(),
    await Bun.file(new URL("../deck/georgian-david.bin", import.meta.url)).arrayBuffer(),
  );
  p.group.add(rig.group);
  match.shoot(0, 0.9);
  for (let i = 0; i < 480 && !match.shot; i++) match.update(1 / 60);
  expect(match.phase).toBe("lineup");
  const shot = match.shot;
  const { R, bed } = poolDimensions;
  const centre = new T.Vector3(shot.x, bed + R, shot.z);
  const tip = () => rig.cue.getWorldPosition(new T.Vector3());
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.035, 360);
  let stretch = 0,
    error = 0;
  const feet = [];
  for (let i = 0; i < 138; i++) {
    rig.pose(shot, match.strokeTime);
    expect(tip().distanceTo(centre)).toBeGreaterThan(R);
    rig.limbs.forEach(({ shoe, arm, forearm, thigh, calf }, side) => {
      if (!i) feet[side] = shoe.position.clone();
      error = Math.max(error, feet[side].distanceTo(shoe.position));
      stretch = Math.max(stretch, arm.scale.y, forearm.scale.y, thigh.scale.y, calf.scale.y);
    });
    match.update(contactTime / 138);
  }
  expect(stretch).toBeLessThan(1.001);
  expect(error).toBe(0);
  expect(match.phase).toBe("follow");
  expect(match.strokeTime).toBeCloseTo(0, 8);
  rig.pose(shot, match.strokeTime);
  expect(tip().distanceTo(centre)).toBeCloseTo(R, 6);
  const velocity = new T.Vector3(p.cue.vx, 0, p.cue.vz).normalize();
  const axis = centre.clone().sub(tip());
  axis.y = 0;
  expect(axis.normalize().dot(velocity)).toBeCloseTo(1, 6);
  expect(poolCamera(camera, p, match, false)).toBe(true);
  camera.updateMatrixWorld();
  for (const v of [
    centre,
    rig.head.getWorldPosition(new T.Vector3()),
    rig.grip.getWorldPosition(new T.Vector3()),
  ]) {
    const projected = v.project(camera);
    expect(Math.max(Math.abs(projected.x), Math.abs(projected.y))).toBeLessThan(0.9);
  }
  expect(poolCamera(camera, p, match, true)).toBe(false);
  expect(camera.position.y).toBeGreaterThan(3);
});

test("the portrait matches the mesh, tracks the shot and keeps the hips outside the rails", async () => {
  const anatomy = await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer();
  const colors = await Bun.file(new URL("../deck/georgian-david.bin", import.meta.url)).arrayBuffer();
  expect(createPoolPlayer(anatomy, colors.slice(3))).toBeNull();
  const rig = createPoolPlayer(anatomy, colors);
  expect(rig.head.name).toBe("David Tingle");
  expect(rig.head.geometry.attributes.color.count * 3).toBe(colors.byteLength);
  const { X, Z, R, bed } = poolDimensions;
  for (let n = 0; n < 24; n++) {
    const angle = (n * Math.PI) / 12;
    const shot = { x: 0.58, z: 0.31, angle, power: 0.37 };
    rig.pose(shot, -0.75);
    const fixation = rig.head.localToWorld(rig.head.material.gaze.clone().multiplyScalar(0.001));
    expect(fixation.distanceTo(new T.Vector3(shot.x, bed + R, shot.z))).toBeLessThan(0.0001);
    const hip = rig.torso.getWorldPosition(new T.Vector3());
    expect(Math.max(Math.abs(hip.x) - X, Math.abs(hip.z) - Z)).toBeGreaterThan(0.319);
    rig.pose(shot, 0);
    const line = rig.head.localToWorld(rig.head.material.gaze.clone().multiplyScalar(0.001)).sub(fixation);
    expect(line.normalize().dot(new T.Vector3(Math.cos(angle), 0, Math.sin(angle)))).toBeCloseTo(1, 6);
  }
});

test("David’s nasal bridge, tip and wings keep their profile as the smile relaxes", async () => {
  const rig = createPoolPlayer(
    await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer(),
    await Bun.file(new URL("../deck/georgian-david.bin", import.meta.url)).arrayBuffer(),
  );
  const { position, focusPose } = rig.head.geometry.attributes;
  // Sample the actual rendered surfaces in head-local millimetres. The
  // fitted nose has a rounded tip with the alae set back on both sides.
  function depthAt(x, down, focus) {
    let depth = -Infinity;
    for (let i = 0; i < position.count; i++) {
      const lateral = 1000 * (position.getX(i) + focus * focusPose.getX(i));
      const y = 78.32 - 1000 * (position.getY(i) + focus * focusPose.getY(i));
      if (Math.abs(lateral - x) < 1.25 && Math.abs(y - down) < 1.25) {
        depth = Math.max(depth, 1000 * (position.getZ(i) + focus * focusPose.getZ(i)));
      }
    }
    expect(Number.isFinite(depth)).toBe(true);
    return depth;
  }
  const tip = depthAt(0, 36, 0);
  expect(tip - depthAt(0, 16, 0)).toBeGreaterThan(7);
  expect(tip - depthAt(0, 46, 0)).toBeGreaterThan(5);
  for (const x of [-16, 16]) {
    const wing = depthAt(x, 40, 0);
    expect(tip - wing).toBeGreaterThan(11);
    expect(tip - wing).toBeLessThan(18);
    expect(depthAt(x, 40, 1)).toBeCloseTo(wing, 2);
  }
  expect(depthAt(0, 36, 1)).toBeCloseTo(tip, 2);
});

test("David’s teeth join their gums in two closed arches and only the lower row follows the jaw", async () => {
  const rig = createPoolPlayer(
    await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer(),
    await Bun.file(new URL("../deck/georgian-david.bin", import.meta.url)).arrayBuffer(),
  );
  const head = rig.head.geometry;
  const { position, focusPose } = head.attributes;
  const { toothStart, lowerStart, closeCount } = head.userData;
  // Count connected surfaces in the actual draw range. Every directed
  // edge must have an opposite edge on the adjoining triangle.
  const links = new Map();
  const edges = new Set();
  const stride = position.count;
  const delta = new T.Vector3();
  const edge = new T.Vector3();
  const point = new T.Vector3();
  let stretch = 0;
  for (let t = 0; t < closeCount; t += 3) {
    if (head.index.array[t] < toothStart) continue;
    for (let j = 0; j < 3; j++) {
      const a = head.index.array[t + j];
      const b = head.index.array[t + ((j + 1) % 3)];
      edge.fromBufferAttribute(position, a).sub(point.fromBufferAttribute(position, b));
      delta.fromBufferAttribute(focusPose, a).sub(point.fromBufferAttribute(focusPose, b));
      const rest = edge.length();
      stretch = Math.max(stretch, Math.abs(edge.add(delta).length() - rest));
      if (!links.has(a)) links.set(a, []);
      links.get(a).push(b);
      if (!edges.delete(b * stride + a)) edges.add(a * stride + b);
    }
  }
  expect(edges.size).toBe(0);
  expect(stretch).toBeLessThan(1e-7);
  expect(links.size).toBe(position.count - toothStart);
  // Ignore gum links to count the distinct enamel surfaces. Then
  // restore them and require a single closed component per moving jaw.
  const enamel = new Set([...links.keys()].filter((i) => focusPose.getW(i) === -3));
  const crowns = [0, 0];
  for (const first of enamel) {
    const stack = [first];
    while (stack.length) {
      const i = stack.pop();
      if (enamel.delete(i)) stack.push(...links.get(i));
    }
    crowns[Number(first >= lowerStart)]++;
  }
  expect(crowns).toEqual([10, 10]);
  const counts = [0, 0];
  for (const first of links.keys()) {
    const lower = first >= lowerStart;
    const pending = [first];
    const depths = [];
    const lifts = [];
    while (pending.length) {
      const i = pending.pop();
      if (!links.has(i)) continue;
      pending.push(...links.get(i));
      links.delete(i);
      depths.push(position.getZ(i));
      lifts.push(focusPose.getY(i));
    }
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(0.003);
    if (lower) {
      expect(Math.min(...lifts)).toBeGreaterThan(0.001);
      expect(Math.max(...lifts)).toBeGreaterThan(0.002);
    } else expect(new Set(lifts)).toEqual(new Set([0]));
    counts[Number(lower)]++;
  }
  expect(counts).toEqual([1, 1]);
});

test("David’s lips reveal a stationary upper arch during the greeting and cover it when he aims", async () => {
  const rig = createPoolPlayer(
    await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer(),
    await Bun.file(new URL("../deck/georgian-david.bin", import.meta.url)).arrayBuffer(),
  );
  const head = rig.head.geometry;
  const { position, color, focusPose } = head.attributes;
  const { dentalStart, toothStart, lowerStart, closeCount } = head.userData;
  expect(dentalStart).toBeGreaterThan(0);
  // Reproduce the vertex shader's expression on the CPU and raycast
  // against the same triangles used for the in-game close-up.
  const geometry = new T.BufferGeometry();
  const surface = position.clone();
  geometry.setIndex(head.index);
  geometry.setDrawRange(0, closeCount);
  geometry.setAttribute("position", surface);
  const mesh = new T.Mesh(geometry);
  const point = new T.Vector3();
  const delta = new T.Vector3();
  const ray = new T.Raycaster();
  function visibleAt(t, height = 0.0095) {
    rig.pose({ x: 0.2, z: 0.03, angle: 0.8, power: 0.5 }, t);
    const focus = rig.head.material.expression.y;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).addScaledVector(delta.fromBufferAttribute(focusPose, i), focus);
      surface.setXYZ(i, point.x, point.y, point.z);
    }
    // Centre and two points just to either side, at incisor height.
    return [-0.01, 0.0024, 0.01].map((x) => {
      ray.set(new T.Vector3(x, height, 0.135), new T.Vector3(0, 0, -1));
      const [hit] = ray.intersectObject(mesh, false);
      expect(hit).toBeDefined();
      return hit.face.a;
    });
  }
  for (const i of visibleAt(-contactTime)) {
    expect(i).toBeGreaterThanOrEqual(toothStart);
    expect(i).toBeLessThan(lowerStart);
    expect(color.getY(i)).toBeGreaterThan(0.45);
    expect(focusPose.getX(i)).toBe(0);
    expect(focusPose.getY(i)).toBe(0);
    expect(focusPose.getZ(i)).toBe(0);
  }
  // Trace through the gap below the upper incisors. The first surface
  // there must sit inside the cavity, behind the front of the teeth.
  const { tongueStart } = head.userData;
  const inside = visibleAt(-contactTime, 0.0034)[1];
  expect(inside).toBeGreaterThanOrEqual(dentalStart);
  expect(inside).toBeLessThan(toothStart);
  function depths(start, end) {
    const zs = Array.from({ length: end - start }, (_, i) => position.getZ(start + i));
    return { front: Math.max(...zs), back: Math.min(...zs) };
  }
  const vault = depths(dentalStart, tongueStart);
  const tongue = depths(tongueStart, toothStart);
  const incisors = depths(toothStart, lowerStart);
  expect(vault.front - vault.back).toBeGreaterThan(0.045);
  expect(tongue.front - tongue.back).toBeGreaterThan(0.052);
  expect(incisors.front - tongue.front).toBeGreaterThan(0.006);
  expect(incisors.front - position.getZ(inside)).toBeGreaterThan(0.006);
  // The tongue follows the hinged lower jaw only at the tip.
  for (let i = tongueStart; i < toothStart; i++) {
    if (position.getZ(i) > 0.079) expect(focusPose.getY(i)).toBeGreaterThan(0.001);
    if (position.getZ(i) < 0.025) expect(focusPose.getY(i)).toBe(0);
  }
  // Seen obliquely, the inner cheek continues the vault on each side.
  // Keep the photo projection off that lining and on the outer cheek.
  for (const side of [-1, 1]) {
    const view = new T.Vector3(side * 0.045, 0.004, 0.128);
    ray.set(view, new T.Vector3(-side * 0.045, 0, -0.038).normalize());
    const [lining] = ray.intersectObject(mesh, false);
    expect(lining.point.z).toBeLessThan(0.076);
    expect(color.getX(lining.face.a)).toBeLessThan(0.06);
    ray.set(new T.Vector3(side * 0.034, -0.001, 0.135), new T.Vector3(0, 0, -1));
    const [skin] = ray.intersectObject(mesh, false);
    expect(color.getX(skin.face.a)).toBeGreaterThan(0.15);
  }
  // The inward-facing surface mask must stop inside the mouth. At the
  // same height, the back of the neck also faces away from the camera.
  ray.set(new T.Vector3(0, 0.004, -0.16), new T.Vector3(0, 0, 1));
  const [nape] = ray.intersectObject(mesh, false);
  expect(nape.point.z).toBeLessThan(0);
  expect(color.getX(nape.face.a)).toBeGreaterThan(0.15);
  // A sliver of the lower incisors catches the light below the gap.
  expect(visibleAt(-contactTime, 0.0008)[1]).toBeGreaterThanOrEqual(lowerStart);
  for (const time of [0, 0.95]) {
    for (const i of visibleAt(time)) {
      expect(i).toBeLessThan(dentalStart);
      expect(color.getY(i)).toBeLessThan(0.45);
    }
  }
});

test("David’s smile lifts his cheeks and eyelids and opens his jaw, then relaxes as he aims", async () => {
  const rig = createPoolPlayer(
    await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer(),
    await Bun.file(new URL("../deck/georgian-david.bin", import.meta.url)).arrayBuffer(),
  );
  const { position, focusPose } = rig.head.geometry.attributes;
  const expression = rig.head.material.expression;
  const shot = { x: 0.2, z: 0.03, angle: 0.8, power: 0.5 };
  const samples = [];
  for (let i = 0; i < rig.head.geometry.userData.dentalStart; i++) {
    const x = (position.getX(i) + focusPose.getX(i)) * 1000;
    const y = 78.32 - (position.getY(i) + focusPose.getY(i)) * 1000;
    const z = (position.getZ(i) + focusPose.getZ(i)) * 1000;
    if (z >= 73) samples.push({ x, y, lift: -1000 * focusPose.getY(i) });
  }
  function lift(x, y) {
    const patch = samples.filter((p) => Math.abs(p.x - x) < 1.6 && Math.abs(p.y - y) < 1.6);
    expect(patch.length).toBeGreaterThan(0);
    return (patch.reduce((sum, p) => sum + p.lift, 0) * (1 - expression.y)) / patch.length;
  }
  rig.pose(shot, -contactTime);
  const aperture = () => lift(0, 66) - lift(0, 74);
  const smile = aperture();
  expect(smile).toBeGreaterThan(8);
  expect(smile).toBeLessThan(15);
  expect(lift(0, 94)).toBeLessThan(-1);
  for (const direction of [-1, 1]) {
    const corner = lift(27 * direction, 67);
    expect(corner).toBeGreaterThan(3);
    expect(corner).toBeLessThan(7);
    expect(lift(38 * direction, 31)).toBeGreaterThan(1);
    expect(lift(35 * direction, 5)).toBeGreaterThan(0.3);
  }
  rig.pose(shot, -contactTime + 0.4);
  expect(expression.x).toBeCloseTo(1);
  expect(aperture()).toBeLessThan(smile);
  expect(aperture()).toBeGreaterThan(0);
  for (const time of [-1, -0.5, 0]) {
    rig.pose(shot, time);
    expect(aperture()).toBeCloseTo(0);
    expect(expression.x).toBe(0);
  }
  rig.pose(shot, 0.95);
  expect(aperture()).toBeLessThan(smile);
});

test("the collar stays attached through the shot", async () => {
  const rig = createPoolPlayer(
    await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer(),
    await Bun.file(new URL("../deck/georgian-david.bin", import.meta.url)).arrayBuffer(),
  );
  const { head, torso } = rig;
  const shot = { x: 0.2, z: 0.03, angle: 0.8, power: 0.5 };
  const point = (mesh, i) =>
    mesh.localToWorld(new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i));
  let gap = 0;
  for (const time of [-contactTime, -contactTime + 0.4, -0.75, 0, 0.5]) {
    rig.pose(shot, time);
    for (let k = 0; k < 48; k++) {
      const a = head.geometry.userData.neckStart + k;
      const b = torso.geometry.userData.neckStart + ((72 - k) % 48);
      gap = Math.max(gap, point(head, a).distanceTo(point(torso, b)));
    }
  }
  expect(gap).toBeLessThan(0.00001);
});
