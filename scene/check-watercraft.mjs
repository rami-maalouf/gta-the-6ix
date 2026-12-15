// exercise the packaged game through the menu, real keys and the mobile stick.
// set crossing=1 for a complete real-time ferry trip to the promenade.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const browser = await chromium.launch({ channel: "chromium" });
const url = process.argv[2] || "http://127.0.0.1:8765/";
const errors = [];

async function performanceSample(page, name) {
  const sample = await page.evaluate(async () => {
    const gl = document.querySelector(".road-view > canvas").getContext("webgl2");
    const clear = gl.clear;
    let draws = 0, frames = 0;
    gl.clear = function (mask) {
      if (gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) === null) draws++;
      return clear.call(this, mask);
    };
    const start = performance.now();
    while (performance.now() - start < 4000) {
      await new Promise(requestAnimationFrame);
      frames++;
    }
    gl.clear = clear;
    const seconds = (performance.now() - start) / 1000;
    return { fps: Math.round(draws / seconds), refresh: Math.round(frames / seconds) };
  });
  console.log(name, sample);
  assert(sample.fps >= Math.min(60, sample.refresh) * 0.75, name + " rendering");
}

async function check(touch) {
  const page = await browser.newPage(touch
    ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }
    : { viewport: { width: 1440, height: 900 } });
  const name = touch ? "touch" : "desktop";
  const harbourRequests = new Set();
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (/\/deck\/(watercraft|harbour|wake\.|seamanship\.|island-landing)/.test(path)) {
      harbourRequests.add(path.split("/").pop());
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", line => { if (line.text().includes("Shader Error")) errors.push(line.text()); });
  const el = selector => page.locator(selector);
  const click = selector => touch ? el(selector).tap() : el(selector).click();
  const press = key => page.keyboard.press(key);
  const road = () => page.getByTestId("city-pose").textContent();
  const key = page.keyboard;
  const shot = async label => {
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(250);
    await page.screenshot({
      path: join(process.env.SHOTS, name + "-" + label + ".jpg"), quality: 94, scale: "css",
    });
  };
  const mode = async kind => {
    await el('[data-watercraft="' + kind + '"] .ashore').waitFor();
    await el(".helm .pilotage strong").filter({ hasText: /Jack Layton|Centre Island/ }).waitFor();
    assert(await el(".quick-menu").isHidden());
    assert(await page.getByTestId("plane").isHidden());
    assert(await page.getByTestId("dashboard").isHidden());
  };
  const speed = async (minimum) => page.waitForFunction(min =>
    Number(document.querySelector(".boat-pace b").textContent) >= min, minimum, { timeout: 8000 });
  const stop = async () => page.waitForFunction(() =>
    document.querySelector(".boat-pace b").textContent === "0", null, { timeout: 8000 });
  const camera = name => el('.road-view[data-camera="' + name + '"]').waitFor();
  const open = async kind => {
    await click(".quick-menu");
    await click('[data-item="' + kind + '"]');
    await mode(kind);
  };
  page.setDefaultTimeout(10000);
  await page.goto(url, { timeout: 60000 });
  await el(".quick-menu").waitFor({ timeout: 90000 });
  await el(".loading").waitFor({ state: "detached" });
  const canvas = await el(".road-view > canvas").elementHandle();
  const start = await road();
  assert.deepEqual([...harbourRequests], []);
  await click('[data-testid="plane"]');
  await el('[data-flight="true"]').waitFor();
  await press("u");
  assert.deepEqual([...harbourRequests], []);
  await click('[data-testid="plane"]');
  await el(".quick-menu").waitFor();
  const session = touch && await page.context().newCDPSession(page);
  await open("ski");
  assert(harbourRequests.has("watercraft.js") && harbourRequests.has("watercraft.css"));
  await shot("ski");
  await press("f");
  assert.equal(await page.getByTestId("flight").textContent(), "");
  if (touch) {
    const stick = await el(".boat-stick").boundingBox();
    const dispatch = (type, x = 0) => session.send("Input.dispatchTouchEvent", {
      type, touchPoints: type === "touchEnd" ? [] : [{
        x: stick.x + stick.width * (0.5 + x), y: stick.y + 4, id: 1,
      }],
    });
    await dispatch("touchStart");
    await speed(25);
    await dispatch("touchMove", 0.38);
    await page.waitForTimeout(500);
    await dispatch("touchEnd");
  } else {
    await key.down("w");
    await speed(25);
    await key.down("d");
    await page.waitForTimeout(500);
    await key.up("d");
    await key.up("w");
  }
  assert(await el(".pilotage svg").evaluate(svg => Math.abs(parseFloat(svg.style.transform.slice(7))) > 0.04));
  assert.equal(await road(), start);
  await shot("turn");
  await click(".camera");
  await camera("helm");
  await shot("helm");
  await click(".camera");
  await camera("side");
  await click(".pause-game");
  await el(".game-pause[open]").waitFor();
  assert(await el(".pause-restart").isHidden());
  const paused = await el(".boat-pace").textContent();
  await page.waitForTimeout(240);
  assert.equal(await el(".boat-pace").textContent(), paused);
  await click(".pause-resume");
  await click(".relaunch-boat");
  await stop();
  await camera("chase");
  await click(".helm .cruise");
  await speed(62);
  await performanceSample(page, name + " ski");
  if (touch) {
    const button = await el(".boat-stop").boundingBox();
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart", touchPoints: [{ x: button.x + 24, y: button.y + 24, id: 1 }],
    });
  } else await key.down("Space");
  await stop();
  if (touch) await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  else await key.up("Space");
  assert.equal(await el(".helm .cruise").getAttribute("aria-pressed"), "false");
  await key.down("s");
  await el(".boat-pace b").filter({ hasText: /^R / }).waitFor();
  await key.up("s");
  await click(".ashore");
  await el(".quick-menu").waitFor();
  assert.equal(await road(), start);
  assert.equal(await el(".helm").count(), 0);
  assert.equal(await el('link[href*="watercraft.css"]').count(), 0);
  await press("e");
  await el('[data-walking="true"]').waitFor();
  const walking = await road();
  await open("ferry");
  await click(".camera");
  await camera("helm");
  await click(".ashore");
  await el(".quick-menu").waitFor();
  assert.equal(await road(), walking);
  await press("e");
  await el('[data-walking="false"]').waitFor();
  if (touch) {
    await page.setViewportSize({ width: 844, height: 390 });
    await open("ferry");
  } else {
    await press("Shift+u");
    await mode("ferry");
    await key.down("w");
    await key.down("a");
    await speed(10);
    await key.up("a");
    await key.up("w");
    assert(await el(".pilotage svg").evaluate(svg => parseFloat(svg.style.transform.slice(7)) > 0.1));
    await press("x");
    await stop();
  }
  await click(".helm .cruise");
  await speed(10);
  await shot("ferry");
  await performanceSample(page, name + " ferry");
  if (process.env.CROSSING && !touch) {
    await el(".disembark").waitFor({ timeout: 215000 });
    await shot("docked");
    await click(".disembark");
    await el('[data-room="island"]').waitFor();
    await key.down("w");
    await page.waitForFunction(() => +document.querySelector("[data-testid=city-pose]").textContent.split(",")[1] < -33);
    await key.up("w");
    await shot("promenade");
    await click(".place-back");
  } else await click(".ashore");
  await el(".quick-menu").waitFor();
  assert.deepEqual((await road()).split(",").slice(0, 7), start.split(",").slice(0, 7));
  assert(await canvas.evaluate(canvas => canvas.isConnected));
  await click('[data-testid="plane"]');
  await el('[data-flight="true"]').waitFor();
  await camera("chase");
  await key.down("w");
  await page.waitForTimeout(1200);
  await performanceSample(page, name + " flight after harbour");
  await key.up("w");
  await click('[data-testid="plane"]');
  await el(".quick-menu").waitFor();
  await key.down("w");
  await page.waitForFunction(() => +document.querySelector("[data-testid=speed]").textContent > 10);
  await performanceSample(page, name + " drive after harbour");
  await key.up("w");
  await page.close();
}

try {
  await check(true);
  await check(false);
  assert.deepEqual(errors, []);
  console.log("Harbour controls, cameras, pause, street and flight transitions passed.");
} finally {
  await browser.close();
}
