// EXACT=/path/to/expo-exact CHROME=/path/to/chrome node scene/bench-distillery-browser.mjs [--write]
// Run --write to resample the love locks after a change to the SVG or seed.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, writeFile } from "node:fs/promises";
const root = fileURLToPath(new URL("../", import.meta.url));
const { chromium } = await import(resolve(
  process.env.EXACT ?? resolve(root, ".exact/checkout"), "node_modules/playwright-core/index.mjs",
));
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const page = await browser.newPage();
  await page.route("http://localhost/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({
      contentType: "text/html",
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      },
      body: "<!doctype html>",
    });
    if (!/^\/[\w-]+\.js$/.test(path)) return route.abort();
    return route.fulfill({ path: resolve(root, "deck", path.slice(1)) });
  });
  await page.goto("http://localhost/");
  const write = process.argv.includes("--write");
  const result = await page.evaluate(async write => {
    const { drawLocks } = await import("/distillery.js");
    const { randomStream } = await import("/surfaces.js");
    function context() {
      const canvas = document.createElement("canvas");
      canvas.width = 2048;
      canvas.height = 512;
      return canvas.getContext("2d");
    }
    const c = context();
    let gap = 0, gaps = "";
    drawLocks(c, randomStream, (path, x, y) => {
      gap++;
      if (!c.isPointInStroke(path, x, y)) return false;
      if (gap > 255) throw Error("Padlock gap no longer fits in one byte");
      gaps += String.fromCharCode(gap);
      gap = 0;
      return true;
    });
    if (write) return btoa(gaps);
    const current = context();
    drawLocks(current, randomStream);
    const pixels = ctx => ctx.getImageData(0, 0, 2048, 512).data;
    const expected = pixels(c), actual = pixels(current);
    if (!gaps.length || expected.some((byte, i) => byte !== actual[i])) {
      throw Error("Padlock artwork differs from the path test. Review and regenerate with --write.");
    }
    // Time only synchronous canvas commands, as used in the city's startup.
    // Read back outside the timer to force completion between iterations.
    const times = [[], []];
    for (let pair = 0; pair < 26; pair++) {
      for (const i of pair % 2 ? [1, 0] : [0, 1]) {
        const ctx = context();
        const test = i ? undefined : (path, x, y) => ctx.isPointInStroke(path, x, y);
        const start = performance.now();
        drawLocks(ctx, randomStream, test);
        const elapsed = performance.now() - start;
        pixels(ctx);
        if (pair >= 5) times[i].push(elapsed);
      }
    }
    const [beforeMs, afterMs] = times.map(t => t.sort((a, b) => a - b)[10]);
    return { locks: gaps.length, matchedBytes: actual.length, beforeMs, afterMs, speedup: beforeMs / afterMs };
  }, write);
  if (write) {
    const file = resolve(root, "deck/distillery.js");
    const src = await readFile(file, "utf8");
    const data = result.match(/.{1,100}/g).join("\n");
    await writeFile(file, src.replace(/const lockDeltas = `[^\`]*`;/, "const lockDeltas = `\n" + data + "\n`;"));
  } else {
    console.log("Distillery lock draw commands", browser.version(), result);
  }
} finally {
  await browser.close();
}
