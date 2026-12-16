import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { davidFit, headGeometry } from "../deck/georgian-head.js";

const anatomy = await Bun.file(new URL("../deck/georgian-head.bin", import.meta.url)).arrayBuffer();

// Count each undirected edge and join the vertices that share it. Teeth and
// gums use separate geometry, and the fallback indices repeat the base face.
function checkTopology(mesh, indices, count) {
  const { position, eye } = mesh.attributes;
  const parent = Uint32Array.from({ length: count }, (_, i) => i);
  function root(i) {
    while (i !== parent[i]) i = parent[i] = parent[parent[i]];
    return i;
  }
  const edges = new Map();
  function edge(a, b) {
    const key = Math.min(a, b) * count + Math.max(a, b);
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  for (let k = 0; k < indices.length; k += 3) {
    const a = indices[k],
      b = indices[k + 1],
      c = indices[k + 2];
    if (a >= count && b >= count && c >= count) continue;
    if (Math.max(a, b, c) >= count) throw Error("Triangle straddles the dental mesh");
    parent[root(b)] = parent[root(c)] = root(a);
    edge(a, b);
    edge(b, c);
    edge(c, a);
  }
  // Pair the only permitted boundary with the 48 edges of the shirt collar.
  const rim = mesh.userData.neckStart;
  for (let j = 0; j < 48; j++) edge(rim + j, rim + ((j + 1) % 48));
  for (const [key, faces] of edges) {
    if (faces !== 2) throw Error(`Edge ${Math.floor(key / count)}–${key % count} has ${faces} faces`);
  }
  const skin = new Set(),
    left = new Set(),
    right = new Set();
  for (let i = 0; i < count; i++) {
    const group = !eye.getX(i) ? skin : position.getX(i) < 0 ? left : right;
    group.add(root(i));
  }
  expect([skin.size, left.size, right.size]).toEqual([1, 1, 1]);
  expect(new Set([...skin, ...left, ...right]).size).toBe(3);
}

for (const [name, fit] of [
  ["Madalin", undefined],
  ["David", davidFit],
]) {
  test(`${name} has continuous skin, two distinct sclerae and shaped ears, lids and nose`, () => {
    const mesh = headGeometry(anatomy, fit);
    const { position, normal, eye } = mesh.attributes;
    const count = mesh.userData.dentalStart ?? position.count;
    const indices = mesh.index.array.subarray(0, mesh.userData.closeCount);
    checkTopology(mesh, indices, count);

    // Compare unposed normals to the actual close-up triangles, outside
    // the custom shading at the lips and the moving collar.
    const close = new T.BufferGeometry();
    close.setAttribute("position", position);
    close.setIndex(Array.from(indices));
    close.computeVertexNormals();
    const a = new T.Vector3(),
      b = new T.Vector3();
    for (const side of [-1, 1]) {
      let error = 0,
        helix = 0,
        temple = 0,
        lid = 0,
        cornea = 0,
        tip = 0,
        wing = 0,
        cheek = 0;
      for (let i = 0; i < count; i++) {
        const x = side * position.getX(i) * 1000,
          y = position.getY(i) * 1000,
          z = position.getZ(i) * 1000;
        if (x < 0) continue;
        if (eye.getX(i)) {
          cornea = Math.max(cornea, z);
          continue;
        }
        const ear = x > 65 && z > -30 && z < 0 && y > 1590 && y < 1630;
        const upperLid = Math.abs(x - 31) < 4 && y > 1633 && y < 1639 && z > 70;
        if (ear || upperLid) {
          a.fromBufferAttribute(normal, i);
          b.fromBufferAttribute(close.attributes.normal, i);
          error = Math.max(error, a.distanceTo(b));
        }
        if (ear) helix = Math.max(helix, x);
        if (Math.abs(z - 13) < 4 && y > 1590 && y < 1630) temple = Math.max(temple, x);
        if (upperLid) lid = Math.max(lid, z);
        if (y > 1577 && y < 1598) {
          if (x < 5) tip = Math.max(tip, z);
          if (x > 11 && x < 18) wing = Math.max(wing, z);
          if (x > 23 && x < 31) cheek = Math.max(cheek, z);
        }
      }
      expect(error).toBeLessThan(0.0001);
      expect(Math.min(temple, cornea, cheek)).toBeGreaterThan(60);
      expect(helix - temple).toBeGreaterThan(8);
      expect(lid - cornea).toBeGreaterThan(0.5);
      expect(tip - wing).toBeGreaterThan(2);
      expect(wing - cheek).toBeGreaterThan(3);
    }
  });
}
