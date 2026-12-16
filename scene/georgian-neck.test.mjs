import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { createPoolPlayer } from "../deck/georgian-pool-player.js";
import { contactTime } from "../deck/georgian-pool-match.js";
import { createOpponent } from "../deck/georgian-opponent.js";
import { pingPongMatch } from "../deck/georgian-pingpong.js";

const bytes = (name) => Bun.file(new URL(`../deck/georgian-${name}.bin`, import.meta.url)).arrayBuffer();
const point = (attr, i) => new T.Vector3().fromBufferAttribute(attr, i);

// A shared edge can be watertight and still look broken if the next ring
// folds over or the light changes abruptly across it.
function inspectNeck({ head, torso }) {
  const face = head.geometry,
    body = torso.geometry;
  const start = face.userData.neckStart,
    top = body.userData.neckStart;
  const { position, normal, color } = face.attributes;
  const rest = position.clone();
  const triangles = [];
  const count = face.userData.closeCount;
  for (let i = 0; i < count; i += 3) {
    const a = face.index.getX(i),
      b = face.index.getX(i + 1),
      c = face.index.getX(i + 2);
    const lower = (j) => j < start + 48 && rest.getY(j) < -0.02 && rest.getZ(j) < 0.042;
    if (lower(a) && lower(b) && lower(c)) triangles.push([a, b, c]);
  }
  expect(triangles.length).toBeGreaterThan(48);
  let gap = 0,
    shade = 0,
    tone = 0,
    alignment = 1,
    stretch = 1;
  return {
    sample() {
      for (let k = 0; k < 48; k++) {
        const i = start + k,
          j = top + ((72 - k) % 48);
        const h = point(position, i).applyQuaternion(head.quaternion).add(head.position);
        const b = point(body.attributes.position, j).applyQuaternion(torso.quaternion).add(torso.position);
        gap = Math.max(gap, h.distanceTo(b));
        const a = point(normal, i).applyQuaternion(head.quaternion);
        const n = point(body.attributes.normal, j).applyQuaternion(torso.quaternion);
        shade = Math.max(shade, a.distanceTo(n));
        tone = Math.max(tone, point(color, i).distanceTo(point(body.attributes.color, j)));
      }
      for (const [i, j, k] of triangles) {
        const a = point(position, i),
          b = point(position, j),
          c = point(position, k);
        const faceNormal = b.sub(a).cross(c.sub(a)).normalize();
        const shading = point(normal, i).add(point(normal, j)).add(point(normal, k)).normalize();
        alignment = Math.min(alignment, faceNormal.dot(shading));
        for (const [u, v] of [
          [i, j],
          [j, k],
          [k, i],
        ]) {
          if (u >= start === v >= start) continue;
          const length = point(position, u).distanceTo(point(position, v));
          stretch = Math.max(stretch, length / point(rest, u).distanceTo(point(rest, v)));
        }
      }
    },
    verify() {
      expect(gap).toBeLessThan(1e-6);
      expect(shade).toBeLessThan(1e-5);
      expect(tone).toBeLessThan(1e-6);
      expect(stretch).toBeLessThan(1.65);
      expect(alignment).toBeGreaterThan(0.65);
    },
  };
}

test("David’s throat stays smooth from the greeting through the deep lean and recovery", async () => {
  const rig = createPoolPlayer(await bytes("head"), await bytes("david"));
  const check = inspectNeck(rig);
  for (let frame = 0; frame <= 100; frame++) {
    rig.pose({ x: 0.2, z: 0.03, angle: 0.8, power: 0.5 }, -contactTime + frame / 30);
    check.sample();
  }
  check.verify();
});

test("Madalin’s neck follows late portrait loading and both extremes of a return", async () => {
  const rig = createOpponent(new T.Group(), await bytes("head"));
  const check = inspectNeck(rig);
  const game = pingPongMatch(),
    end = game.ball.z;
  rig.pose(game, 0, end);
  const color = rig.head.geometry.attributes.color;
  const rgb = new Uint8Array(await bytes("madalin"));
  for (let i = 0; i < rgb.length; i++) color.array[i] = rgb[i] / 255;
  color.needsUpdate = true;
  for (const side of [-1, 1]) {
    const match = pingPongMatch();
    match.target = side * 0.78;
    match.update(0.4);
    match.action();
    for (let frame = 0; frame < 100; frame++) {
      match.update(1 / 60);
      rig.pose(match, 1 / 60, end);
      check.sample();
    }
  }
  check.verify();
});
