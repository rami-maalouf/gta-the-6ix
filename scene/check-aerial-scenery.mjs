// run against the packaged game. set webkit_root to exercise the touch layout in webkit.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const root = process.env.WEBKIT_ROOT;
const browser = root
  ? await webkit.launch({ executablePath: join(root, "pw_run.sh") })
  : await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage(root
    ? { isMobile: true, hasTouch: true, viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 }
    : { viewport: { width: 1366, height: 768 } });
  const errors = [];
  const assets = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (/\/(region[.-]|airports\.json|aircraft\.js|airfield\.js|air-traffic\.js|live-air\.js|flight-clouds[.])/.test(path))
      assets.push(path);
  });
  const world = page.getByTestId("world");
  const loading = page.locator("dialog.aerial-loading");
  const retry = loading.getByRole("button", { name: "Try again" });
  const tile = "/deck/region-0" + (root ? "-mobile" : "") + ".webp";
  const enter = () => root ? page.getByTestId("plane").tap() : page.keyboard.press("f");
  const shot = async name => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), scale: "css" });
  };

  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await page.locator(".events").waitFor();
  await page.locator(".loading").waitFor({ state: "detached", timeout: 90000 });
  await world.focus();
  await page.keyboard.down("w");
  await page.waitForFunction(() => +document.querySelector("[data-testid=speed]").textContent > 8);
  await page.keyboard.up("w");
  assert.deepEqual(assets, []);

  // hold a download until the player has cancelled, then let the late response through.
  const held = Promise.withResolvers();
  await page.route("**" + tile, route => held.resolve(route), { times: 1 });
  await enter();
  await loading.getByRole("progressbar").waitFor();
  assert(await world.evaluate(el => el.hasAttribute("data-paused")));
  assert(!await retry.isVisible());
  const frozen = await page.getByTestId("flight").textContent();
  await page.keyboard.press("w");
  await shot("loading");
  assert.equal(await page.getByTestId("flight").textContent(), frozen);
  if (root) await loading.locator(".aerial-back").tap();
  else await page.keyboard.press("Escape");
  await (await held.promise).continue();
  await page.waitForFunction(() => !document.querySelector("[data-testid=flight]").textContent);
  assert(!await world.evaluate(el => el.hasAttribute("data-paused")));

  await page.route("**" + tile, route => route.fulfill({ status: 503 }), { times: 1 });
  await enter();
  await retry.waitFor();
  assert(!await loading.getByRole("progressbar").isVisible());
  await shot("failed");
  if (root) await retry.tap();
  else await retry.click();
  const flying = page.locator('[data-testid="world"][data-flight="true"]');
  await flying.waitFor();
  await page.locator(".service").waitFor();
  const count = assets.length;
  for (const idle of [false, true]) {
    await enter();
    await flying.waitFor({ state: "hidden" });
    if (idle) await page.waitForTimeout(15500);
    await enter();
    await flying.waitFor();
    await page.locator(".service").waitFor();
    if (idle) assert.deepEqual(assets.slice(count).sort(), [tile, tile.replace("-0", "-1")]);
    else assert.equal(assets.length, count);
  }
  await shot("restored");
  assert.deepEqual(errors, []);
  console.log("Drive without flight assets, cancel, retry, quick return and terrain reload passed");
} finally {
  await browser.close();
}
