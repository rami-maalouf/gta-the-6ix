import { test, expect } from "bun:test";
import { createHash } from "node:crypto";
import { drawLocks } from "../deck/distillery.js";
import { randomStream } from "../deck/surfaces.js";

// Pin the actual paths, positions and rotations verified by the browser's
// isPointInStroke version. Re-run bench-distillery-browser.mjs before changing.
test("Distillery padlocks replay the verified drawing order without path queries", () => {
  const previous = globalThis.Path2D;
  const hash = createHash("sha256");
  let count = 0, width;
  const ctx = {
    stroke(path) {
      hash.update(JSON.stringify([path.svg, this.lineWidth, this.lineCap, this.lineJoin]));
    },
    translate(x, y) {
      hash.update(JSON.stringify([x, y, width]));
      count++;
    },
    rotate(angle) {
      hash.update(String(angle));
    },
    save() { width = this.lineWidth; },
    restore() { this.lineWidth = width; },
    strokeRect() {},
    fillRect() {},
  };
  try {
    globalThis.Path2D = class {
      constructor(svg) { this.svg = svg; }
    };
    drawLocks(ctx, randomStream);
  } finally {
    if (previous) globalThis.Path2D = previous;
    else delete globalThis.Path2D;
  }
  expect(count).toBe(4472);
  expect(hash.digest("hex")).toBe("0a354cc6c4e1b4e518b6cc5d0877257ef381980937d724b873d4636ff1527841");
});
