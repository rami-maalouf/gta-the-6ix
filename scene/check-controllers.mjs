// exercise the packaged web game, a standard pad and a second touchscreen browser over the real relay.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const game = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const phone = await browser.newPage({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
});
const errors = [];
for (const page of [game, phone]) {
  page.on("pageerror", (error) => {
    if (errors.includes(error.message)) return;
    console.error(error.stack);
    errors.push(error.message);
  });
  page.setDefaultTimeout(10000);
}
const shot = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".png") });
};
const press = async (index, value) => {
  await game.evaluate(
    ([i, v]) => {
      testPad.buttons[i] = { pressed: v > 0.5, value: v };
    },
    [index, value],
  );
  await game.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
};
async function tap(i) {
  await press(i, 1);
  await press(i, 0);
}
async function hold(selector, at = 0.5) {
  const rect = await phone.locator(selector).boundingBox();
  assert(rect, selector + " missing from phone");
  await phone.mouse.move(rect.x + rect.width / 2, rect.y + rect.height * at);
  await phone.mouse.down();
}
async function mode(name) {
  await phone.locator('body[data-mode="' + name + '"] #panel').waitFor();
}
try {
  await game.addInitScript(() => {
    globalThis.testPad = {
      id: "Standard test gamepad",
      index: 0,
      mapping: "standard",
      connected: true,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      axes: [0, 0, 0, 0],
    };
    Object.defineProperty(navigator, "getGamepads", { value: () => (testPad.connected ? [testPad] : []) });
    globalThis.pose = () =>
      document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number);
    globalThis.flight = () =>
      document.querySelector("[data-testid=flight]").textContent.split(",").map(Number);
  });
  await game.goto("http://127.0.0.1:8765/");
  await game.locator(".connect-pad[data-active]").waitFor({ timeout: 60000 });
  await game.locator(".loading").waitFor({ state: "detached" });
  await game.getByTestId("world").focus();
  await shot(game, "connected-pad");
  await game.locator(".connect-pad").click();
  await game.locator(".pad-guide").waitFor();
  await shot(game, "pad-help");
  await game.keyboard.press("Escape");
  await game.locator(".controller-panel").waitFor({ state: "hidden" });
  await tap(3);
  await game.waitForFunction(() => pose()[6] === 1);
  await tap(3);
  await game.waitForFunction(() => pose()[6] === 0);
  await press(7, 0.7);
  await game.evaluate(() => {
    testPad.axes[0] = 0.6;
  });
  await game.waitForFunction(() => pose()[7] > 1 && pose()[8] > 0.1);
  await game.evaluate(() => {
    testPad.axes = [0, 0, 0.75, -0.35];
  });
  await game.locator('[data-camera="free"]').waitFor();
  await game.evaluate(() => {
    testPad.axes.fill(0);
  });
  await press(7, 0);
  await tap(13);
  await game.waitForFunction(() => pose()[7] === 0);
  await tap(9);
  await game.locator(".open-series[data-pad-focus]").waitFor();
  await tap(0);
  await game.locator("[data-event][data-pad-focus]").waitFor();
  await tap(13);
  await tap(0);
  await game.locator(".series-detail:not([hidden])").waitFor();
  await tap(1);
  await tap(1);
  await game.locator(".series-panel").waitFor({ state: "hidden" });
  await tap(15);
  // the simulation selects pearson before the runway is ready for input.
  await game.locator('[data-flight="true"][data-airport="YYZ"]:not([data-paused])').waitFor();
  assert.equal(await game.evaluate(() => flight()[11]), 1);
  await press(7, 1);
  await game.waitForFunction(() => flight()[7] >= 0.2);
  await press(7, 0);
  await tap(12);
  await game.waitForFunction(() => flight()[1] > 60 && flight()[9] === 2);
  await tap(9);
  await game.waitForFunction(() => flight()[14] === 2);
  await tap(10);
  await game.waitForFunction(() => flight()[14] === 1);
  await tap(0);
  await game.waitForFunction(() => flight()[13] === 1);
  await game.evaluate(() => {
    testPad.axes = [0.7, 0.8, 0, 0];
  });
  await game.waitForFunction(() => flight()[5] > 0.05 && flight()[4] > 0.04);
  assert.equal(await game.evaluate(() => flight()[7]), 0.29);
  await game.evaluate(() => {
    testPad.axes.fill(0);
  });
  await tap(3);
  await game.waitForFunction(() => flight().length === 1);
  await press(7, 1);
  await game.waitForFunction(() => pose()[13] > 0.3);
  await game.evaluate(() => {
    testPad.connected = false;
  });
  await game.waitForFunction(() => pose()[13] < 0.05);
  await game.getByTestId("restart").click();
  console.log("Pad steering, walking, camera, events, flight, gear and disconnect passed.");
  // mimic a stalled wi-fi link without closing either end of the socket.
  await phone.addInitScript(() => {
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (message) {
      if (!window.stalled) send.call(this, message);
    };
  });
  await game.locator(".connect-pad").click();
  await game.locator(".pair-info img").waitFor();
  const url = await game.locator(".pair-address").textContent();
  const code = await game.locator(".pair-code").textContent();
  assert.match(code, /^\d{3} \d{3}$/);
  await game.locator(".phone-tab").click();
  assert.equal(await game.locator(".pair-code").textContent(), code);
  await shot(game, "pair");
  await phone.goto(url);
  await phone.locator("#code").fill(code);
  assert(await phone.locator("#code").evaluate((input) => input.validity.valid));
  await phone.locator("#manual button").tap();
  await mode("drive");
  await game.locator(".controller-panel").waitFor({ state: "hidden" });
  await shot(phone, "drive");
  await phone.locator("#toggle-map").tap();
  await phone.locator("#chart img:not([hidden])").waitFor();
  await shot(phone, "map");
  await phone.locator("#toggle-map").tap();
  await phone.locator("#interact").tap();
  await mode("walk");
  await shot(phone, "walk");
  await phone.locator("#interact").tap();
  await mode("drive");
  await hold("#gas");
  await game.waitForFunction(() => pose()[7] > 1);
  await phone.evaluate(() => {
    window.stalled = true;
  });
  await game.waitForFunction(() => pose()[13] < 0.05);
  assert.equal(await game.getByTestId("controller-input").inputValue(), "");
  await phone.mouse.up();
  await phone.evaluate(() => {
    window.stalled = false;
  });
  await phone.locator(".street.plane-switch").tap();
  await mode("fly");
  await hold("#lever .track", 0.2);
  await game.waitForFunction(() => flight()[7] > 0.72 && flight()[7] < 0.88);
  await phone.mouse.up();
  await phone.locator("[data-action=approach]").tap();
  await game.waitForFunction(() => flight()[9] === 2);
  for (const [action, rate] of [["faster", 2], ["faster", 4], ["slower", 2], ["normal", 1]]) {
    await phone.locator('[data-action="' + action + '"]').tap();
    await game.waitForFunction((r) => flight()[14] === r, rate);
    await phone.locator("#rate").filter({ hasText: rate + "×" }).waitFor();
  }
  await phone.locator("#gear").filter({ hasText: "Gear up" }).waitFor();
  await phone.locator("[data-action=gear]").tap();
  await game.waitForFunction(() => flight()[13] === 1);
  await phone.locator("#gear").filter({ hasText: "Gear down" }).waitFor();
  await shot(phone, "fly");
  await phone.locator("#options").tap();
  await phone.locator("#hud").tap();
  await game.locator("[data-clean]").waitFor();
  await shot(game, "clean");
  await phone.locator(".fly.plane-switch").tap();
  await mode("drive");
  await phone.setViewportSize({ width: 390, height: 844 });
  await shot(phone, "portrait");
  await hold("#gas");
  await game.waitForFunction(() => pose()[13] > 0.5);
  await phone.close();
  await game.waitForFunction(() => pose()[13] < 0.05);
  await game.locator("[data-clean]").waitFor({ state: "detached" });
  await game.keyboard.down("w");
  await game.waitForFunction(() => pose()[13] > 0.5);
  await game.keyboard.up("w");
  assert.deepEqual(errors, []);
  console.log(
    "Phone pairing, map, touch, flight, HUD, stalled link, disconnect and keyboard recovery passed.",
  );
} catch (error) {
  await shot(game, "failure");
  if (!phone.isClosed()) await shot(phone, "phone-failure");
  console.log(
    await game.evaluate(() => ({
      pose: pose(),
      flight: flight(),
      focused: document.hasFocus(),
      input: document.querySelector("[data-testid=controller-input]")?.value,
      status: document.querySelector(".pair-status")?.textContent,
      menu: document.querySelector("[data-pad-focus]")?.className,
    })),
  );
  throw error;
} finally {
  await browser.close();
}
