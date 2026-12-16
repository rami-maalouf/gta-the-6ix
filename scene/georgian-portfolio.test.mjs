import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "bun:test";
import { portfolio, drawPortfolio } from "../deck/georgian-portfolio.js";
import { marks } from "../deck/georgian-marks.js";

const credits = readFileSync(new URL("georgian-portfolio.md", import.meta.url), "utf8")
  .split("\n")
  .filter((line) => line.startsWith("| "))
  .slice(2)
  .map((line) => line.slice(2, -2).split(" | "));

test("the company and artwork credits follow the exact directory order and filters", () => {
  assert.equal(new Set(portfolio.map((p) => p.name)).size, 88);
  assert.equal(portfolio.length, 88);
  assert.equal(portfolio.filter((p) => p.exited).length, 34);
  const recent = portfolio.filter((p) => p.recent);
  assert.equal(recent.length, 23);
  assert.deepEqual(
    recent.filter((p) => p.exited).map((p) => p.name),
    ["Dagster Labs"],
  );
  assert.equal(credits.length, portfolio.length);
  for (const [i, [name, status, flag, type, source]] of credits.entries()) {
    assert.deepEqual(portfolio[i], { name, exited: status === "Exits", recent: flag === "Yes" });
    assert.match(source, /^\[.+\]\(https:\/\/.+\)$/);
    assert.equal(type.startsWith("Vector"), Object.hasOwn(marks, name), name);
    if (portfolio[i].recent) assert.match(type, /wordmark/i, name);
  }
});

test("the lossless WebP matches the directory canvas dimensions", () => {
  const bytes = readFileSync(new URL("../deck/georgian-portfolio.webp", import.meta.url));
  assert.equal(bytes.toString("ascii", 8, 16), "WEBPVP8L");
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  const dimensions = bytes.readUInt32LE(21);
  assert.equal((dimensions & 0x3fff) + 1, 2816);
  assert.equal(((dimensions >>> 14) & 0x3fff) + 1, 928);
});

function render(atlas) {
  const tiles = [];
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    scale() {},
    transform() {},
    drawImage(image, x, y, w, h) {
      assert.equal(image, atlas);
      tiles.at(-1).source = [x, y, w, h];
    },
    fillRect(...rect) {
      tiles.push({ rect, lines: [], paths: 0 });
    },
    fillText(text) {
      tiles.at(-1).lines.push(text);
    },
    measureText(text) {
      return { width: text.length * 16 };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fill() {
      tiles.at(-1).paths++;
    },
  };
  const original = globalThis.Path2D;
  globalThis.Path2D = class {
    constructor(d) {
      assert.match(d, /^[Mm]/);
    }
  };
  try {
    drawPortfolio(ctx, 0, 0, 2816, 928, atlas);
  } finally {
    if (original) globalThis.Path2D = original;
    else delete globalThis.Path2D;
  }
  assert.deepEqual(tiles.shift().rect, [0, 0, 2816, 928]);
  assert.equal(tiles.length, portfolio.length);
  return tiles;
}

test("each tile samples its own artwork cell or draws its vector", () => {
  const tiles = render({});
  for (const [i, { rect, source, lines, paths }] of tiles.entries()) {
    const x = (i % 11) * 256,
      y = Math.floor(i / 11) * 116;
    const [name, , , type] = credits[i];
    assert.deepEqual(rect, [x + 1, y + 1, 254, 114], name);
    if (type.startsWith("Vector")) {
      assert.equal(source, undefined);
      assert.equal(paths, marks[name][2].length);
    } else if (type === "Icon") {
      assert.deepEqual(source, [x + 96, y + 26, 64, 64], name);
    } else {
      assert.deepEqual(source, [x, y, 256, 116], name);
    }
    if (/icon/i.test(type)) assert.equal(lines.join(" "), name);
  }
});

test("all 88 names or vector wordmarks remain readable if the WebP fails", () => {
  for (const [i, { lines, paths, source }] of render(null).entries()) {
    const [name, , , type] = credits[i];
    assert.equal(source, undefined);
    if (type === "Vector wordmark") assert.ok(paths > 0, name);
    else assert.equal(lines.join(" "), name);
  }
});
