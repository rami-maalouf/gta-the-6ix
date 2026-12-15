// run against a packaged city with its actual flight simulation and hud.
import { strict as assert } from "node:assert";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({ channel: "chromium" });
const touch = process.env.TOUCH === "1";
const page = await browser.newPage({
  viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  hasTouch: touch,
  isMobile: touch,
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const key = page.keyboard;
const toggle = page.locator(".flight-speed");
const panel = page.locator(".flight-speed-panel");
const press = (button) => (touch ? button.tap() : button.click());
async function shot(name) {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".png") });
}
async function rate(expected) {
  await page.waitForFunction((r) => plane()[14] === r, expected, { timeout: 4000 });
  assert.equal((await toggle.textContent()).trim(), expected + "×");
}
try {
  await page.addInitScript(() => {
    window.plane = () => document.querySelector("[data-testid=flight]").textContent.split(",").map(Number);
  });
  await page.goto(url);
  await page.locator(".flight-deck").waitFor({ state: "attached", timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "detached", timeout: 90000 });
  await page.getByTestId("world").focus();
  assert.equal(await toggle.isVisible(), false);
  await key.press("f");
  await toggle.waitFor();
  await key.press("6");
  await press(toggle);
  await rate(1);
  assert.deepEqual(await panel.locator("button:enabled").allTextContents(), ["1×", "2×", "4×"]);
  assert.deepEqual(await panel.locator("button:disabled").allTextContents(), ["8×", "10×", "20×"]);
  await shot("ground");
  await press(panel.locator('[data-rate="2"]'));
  await rate(2);
  await key.press("]");
  await rate(4);
  await key.press("]");
  await key.press("6");
  await rate(4);
  await key.press("0");
  await rate(1);
  await key.down("w");
  await page.waitForFunction(() => plane()[9] === 1);
  await press(toggle);
  // a second down without a release produces the browser's auto-repeat event.
  await key.down("w");
  assert.equal(await panel.isVisible(), true);
  await press(panel.locator('[data-rate="4"]'));
  await rate(4);
  assert.equal(await panel.isVisible(), false);
  await page.waitForFunction(() => plane()[7] > 0.99 && plane()[6] > 2, null, { timeout: 3000 });
  await shot("rolling");
  await page.waitForFunction(() => plane()[1] > 100 && plane()[15] === 20, null, { timeout: 15000 });
  await key.up("w");
  await rate(4);
  await key.press("0");
  await rate(1);
  await key.press("]");
  await rate(2);
  await key.press("[");
  await rate(1);
  await press(toggle);
  assert.deepEqual(
    await panel.locator("button:enabled").allTextContents(),
    ["1×", "2×", "4×", "8×", "10×", "20×"],
  );
  await shot("options");
  await key.down("a");
  await key.down("a");
  assert.equal(await panel.isVisible(), true);
  await press(panel.locator('[data-rate="4"]'));
  await rate(4);
  await page.waitForFunction(() => plane()[5] < -0.15, null, { timeout: 2000 });
  await key.up("a");
  await key.press("0");
  await rate(1);
  await press(toggle);
  await key.press("Escape");
  assert.equal(await panel.isVisible(), false);
  await press(toggle);
  await page.mouse.click(20, 220);
  assert.equal(await panel.isVisible(), false);
  if (touch) await page.setViewportSize({ width: 844, height: 390 });
  await key.press("c");
  await page.locator('.road-view[data-camera="driver"]').waitFor();
  await press(toggle);
  await shot("cockpit-menu");
  await press(panel.locator('[data-rate="20"]'));
  await rate(20);
  const start = await page.evaluate(() => plane());
  await page.waitForFunction(
    ([x, z]) => Math.hypot(plane()[0] - x, plane()[2] - z) > 800,
    [start[0], start[2]],
    { timeout: 4000 },
  );
  const end = await page.evaluate(() => plane());
  assert.equal(end[14], 20);
  assert.equal(await page.locator(".road-view").getAttribute("data-camera"), "driver");
  await shot("cockpit-fast");
  await key.down("Space");
  await rate(1);
  await key.up("Space");
  await key.press("f");
  await toggle.waitFor({ state: "hidden" });
  assert.equal(await page.getByTestId("flight").textContent(), "");
  assert.deepEqual(errors, []);
  console.log(url, "Passed runway limit, accelerated takeoff, cruise, cockpit, braking and return to street.");
} catch (error) {
  await shot("failure");
  console.error(errors, await page.getByTestId("flight").textContent({ timeout: 1000 }).catch(() => null));
  throw error;
} finally {
  await browser.close();
}
