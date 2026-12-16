import * as T from "../deck/three.js";
import { headGeometry } from "../deck/georgian-head.js";
import { createOpponent } from "../deck/georgian-opponent.js";
import { test, expect } from "bun:test";
import { pingPongMatch } from "../deck/georgian-pingpong.js";

test("a legal serve drops on each half, clears the net and reaches the opponent", () => {
  const game = pingPongMatch();
  const b = game.ball;
  game.action();
  const bounces = [];
  let netHeight;
  for (let i = 0; i < 240 && game.rally === 0; i++) {
    const { z, vy } = b;
    game.update(1 / 240);
    if (z > 0 && b.z <= 0) netHeight = b.y;
    if (vy < 0 && b.vy > 0) bounces.push(b.z);
  }
  expect(bounces).toHaveLength(2);
  expect(bounces[0]).toBeGreaterThan(0);
  expect(bounces[1]).toBeLessThan(0);
  expect(netHeight).toBeGreaterThan(0.179);
  expect(game.rally).toBe(1);
  expect(b.vz).toBeGreaterThan(0);
  expect(game.score).toEqual([0, 0]);
});

test("the same held input yields the same paddle, ball and return at 30 and 120 Hz", () => {
  function run(hz) {
    const game = pingPongMatch();
    game.action();
    for (let i = 0; i < hz * 1.6; i++) game.update(1 / hz, i >= hz && i < (4 * hz) / 3 ? 1 : 0);
    return [game.player, game.ball, game.rally];
  }
  const play = run(30);
  expect(play[2]).toBe(2);
  expect(play).toEqual(run(120));
});

test("net, wide serve and double bounce award one point to the appropriate side", () => {
  for (const [setup, reason] of [
    [{ z: 0.01, y: 0.06 }, "Net"],
    [{ x: 1 }, "Out"],
    [{ z: 0.75, vz: -1.96 }, "Double bounce"],
  ]) {
    const g = pingPongMatch();
    g.action();
    Object.assign(g.ball, setup);
    g.update(3);
    expect(g.message).toContain(reason);
    expect(g.score).toEqual(reason === "Double bounce" ? [1, 0] : [0, 1]);
    expect(g.phase).toBe("ready");
  }
});

test("two serves per side, losses while stationary, a fresh match and a win with timed smashes", () => {
  const g = pingPongMatch();
  for (const side of [1, 1, -1, -1, 1]) {
    expect(g.server).toBe(side);
    g.action();
    g.update(5);
  }
  expect(g.phase).toBe("over");
  expect(g.score).toEqual([0, 5]);
  g.action();
  expect(g.phase).toBe("ready");
  expect(g.score).toEqual([0, 0]);
  let smash = false;
  for (let i = 0; i < 60 * 60 && g.phase !== "over"; i++) {
    if (g.phase === "ready") g.action();
    let direction = 0;
    const b = g.ball;
    if (g.phase === "live" && b.vz > 0) {
      const error = b.x + ((1.49 - b.z) * b.vx) / b.vz - g.player;
      if (Math.abs(error) > 0.05) direction = Math.sign(error);
      if (b.z > 0.975) g.action();
    }
    g.update(1 / 60, direction);
    if (g.power && b.vz < -6) smash = true;
  }
  expect(smash).toBe(true);
  expect(g.phase).toBe("over");
  expect(g.score[0]).toBe(5);
  expect(g.best).toBeGreaterThan(2);
});

test("The opponent plants each step, holds the racket and reaches an off-axis serve at impact", async () => {
  const g = pingPongMatch(),
    blade = new T.Group(),
    rig = createOpponent(
      blade,
      await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer(),
    );
  expect(rig.head.geometry.attributes.color.array.length).toBe(
    Bun.file(new URL("../deck/georgian-madalin.bin", import.meta.url)).size,
  );
  // Both camera distances draw from the same color stream.
  const face = rig.head.geometry;
  const close = face.userData.closeCount;
  expect(face.drawRange.count).toBe(close);
  expect(close).toBeGreaterThan(face.index.count - close);
  expect(face.index.count - close).toBeGreaterThan(0);
  expect(face.index.array.every((i) => i < face.attributes.color.count)).toBe(true);
  const end = g.ball.z;
  g.target = 0.76;
  g.update(0.4);
  rig.pose(g, 0, end);
  g.action();
  let lifted = 0,
    slide = 0,
    stretch = 0,
    gripError = 0,
    jump = 0,
    minDepth = 0;
  const previous = rig.feet.map((f) => f.position.clone());
  const previousBlade = blade.position.clone();
  for (let i = 0; i < 240; i++) {
    g.update(1 / 240);
    rig.pose(g, 1 / 240, end);
    const hands = rig.grip.position.clone().add(rig.group.position);
    gripError = Math.max(
      gripError,
      hands.distanceTo(blade.position),
      rig.grip.quaternion.angleTo(blade.quaternion),
    );
    jump = Math.max(jump, previousBlade.distanceTo(blade.position));
    minDepth = Math.min(minDepth, blade.position.z);
    previousBlade.copy(blade.position);
    stretch = Math.max(stretch, ...rig.group.children.map((c) => c.scale.y));
    lifted = Math.max(lifted, rig.feet.filter((f) => f.position.y > 1e-6).length);
    rig.feet.forEach((shoe, index) => {
      const last = previous[index];
      if (last.y === 0 && shoe.position.y === 0) slide = Math.max(slide, last.distanceTo(shoe.position));
      last.copy(shoe.position);
    });
    if (g.contact?.age === 0) {
      expect(g.rally).toBe(1);
      expect(Math.abs(g.ball.x - blade.position.x)).toBeLessThan(0.092);
      expect(blade.position.y).toBeCloseTo(g.ball.y, 5);
      expect(g.ball.z - blade.position.z).toBeCloseTo(0.041, 4);
    }
  }
  expect(g.rally).toBe(1);
  expect(lifted).toBe(1);
  expect(slide).toBe(0);
  expect(stretch).toBeLessThan(1.001);
  expect(gripError).toBeLessThan(0.00001);
  expect(jump).toBeLessThan(0.02);
  expect(minDepth).toBeLessThan(-1.64);
  expect(blade.position.z).toBeGreaterThan(-1.49);
});

test("The moving neck stays joined through a wide return, including the baked skin tone", async () => {
  const game = pingPongMatch();
  const { head, torso, pose } = createOpponent(
    new T.Group(),
    await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer(),
  );
  const bytes = new Uint8Array(
    await Bun.file(new URL("../deck/georgian-madalin.bin", import.meta.url)).arrayBuffer(),
  );
  const end = game.ball.z;
  const point = (mesh, attr, i) =>
    new T.Vector3().fromBufferAttribute(mesh.geometry.attributes[attr], i).applyQuaternion(mesh.quaternion);
  const start = head.geometry.userData.neckStart;
  const top = torso.geometry.userData.neckStart;
  let gap = 0,
    normalError = 0,
    colorError = 0,
    turn = 0;
  game.target = -0.78;
  game.update(0.4);
  game.action();
  for (let frame = 0; frame < 90; frame++) {
    game.update(1 / 90);
    pose(game, 1 / 90, end);
    turn = Math.max(turn, head.quaternion.angleTo(torso.quaternion));
    for (let k = 0; k < 48; k++) {
      const i = start + k,
        j = top + ((72 - k) % 48);
      const a = point(head, "position", i).add(head.position);
      const b = point(torso, "position", j).add(torso.position);
      gap = Math.max(gap, a.distanceTo(b));
      normalError = Math.max(normalError, point(head, "normal", i).distanceTo(point(torso, "normal", j)));
      if (!frame)
        for (let c = 0; c < 3; c++) {
          colorError = Math.max(
            colorError,
            Math.abs(bytes[3 * i + c] / 255 - torso.geometry.attributes.color.array[3 * j + c]),
          );
        }
    }
  }
  expect(turn).toBeGreaterThan(0.2);
  expect(gap).toBeLessThan(1e-6);
  expect(normalError).toBeLessThan(1e-5);
  expect(colorError).toBeLessThan(0.5 / 255);
});

test("Madalin’s nose tip stays below the eyes in proportion to their spacing", async () => {
  const anatomy = await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer();
  const { position, eye } = headGeometry(anatomy).attributes;
  let left, right, tip;
  for (let j = 0; j < position.count; j++) {
    const x = position.getX(j),
      z = position.getZ(j);
    if (eye.getX(j)) {
      if (x < 0 && (left === undefined || z > position.getZ(left))) left = j;
      if (x > 0 && (right === undefined || z > position.getZ(right))) right = j;
    } else if (Math.abs(x) < 0.01 && (tip === undefined || z > position.getZ(tip))) tip = j;
  }
  const height = 0.5 * (position.getY(left) + position.getY(right)) - position.getY(tip);
  const spacing = position.getX(right) - position.getX(left);
  expect(height / spacing).toBeGreaterThan(0.59);
  expect(height / spacing).toBeLessThan(0.71);
});

test("Madalin’s lips keep a rounded silhouette in profile", async () => {
  const anatomy = await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer();
  const head = headGeometry(anatomy);
  // Trace the outer profile at 1 mm intervals regardless of triangle density.
  const { position } = head.attributes;
  const triangles = head.index.array;
  const profile = new Float64Array(33).fill(-Infinity);
  for (let j = 0; j < triangles.length; j++) {
    const a = triangles[j],
      b = triangles[j % 3 === 2 ? j - 2 : j + 1];
    const lo = 1000 * position.getY(a) - 1545,
      hi = 1000 * position.getY(b) - 1545;
    if (hi <= lo || lo > 32 || hi < 0) continue;
    for (let k = Math.max(0, Math.ceil(lo)); k <= Math.min(32, hi); k++) {
      const t = (k - lo) / (hi - lo);
      const depth = 1000 * ((1 - t) * position.getZ(a) + t * position.getZ(b));
      profile[k] = Math.max(profile[k], depth);
    }
  }
  // A pointed edge projects more than 1 mm beyond the chord joining
  // its neighbours 2 mm above and below.
  expect(profile.every(Number.isFinite)).toBe(true);
  for (let k = 2; k < profile.length - 2; k++) {
    const rise = profile[k] - (profile[k - 2] + profile[k + 2]) * 0.5;
    expect(rise).toBeLessThan(1);
  }
});

test("the opponent’s jaw rises from the chin into the throat", async () => {
  const anatomy = await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer();
  const { position } = headGeometry(anatomy).attributes;
  // Sample two bands down the middle of the jaw in head-local metres.
  function underside(from, to) {
    let height = Infinity;
    for (let j = 0; j < position.count; j++) {
      const z = position.getZ(j);
      if (Math.abs(position.getX(j)) < 0.023 && z > from && z < to)
        height = Math.min(height, position.getY(j));
    }
    expect(Number.isFinite(height)).toBe(true);
    return height;
  }
  const rise = underside(0.052, 0.059) - underside(0.072, 0.092);
  expect(rise).toBeGreaterThan(0.003);
  expect(rise).toBeLessThan(0.016);
});
