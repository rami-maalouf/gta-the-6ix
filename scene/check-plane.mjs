// drive the packaged exact game through real keyboard, pointer and touch input.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { join } from "node:path";
import assert from "node:assert/strict";
const url = process.argv[2] || "http://127.0.0.1:8765/";
const out = process.env.SHOTS;
const browser = await chromium.launch({
  channel: "chromium",
  headless: process.env.HEADED !== "1",
});
const errors = [];
async function openGame(options) {
  const page = await browser.newPage(options);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 170));
  });
  await page.goto(url);
  await page.locator(".events").waitFor();
  await page.locator(".loading").waitFor({ state: "detached" });
  await page.getByTestId("plane").waitFor({ timeout: 5000 });
  await page.getByTestId("world").focus();
  await page.waitForTimeout(450);
  return page;
}
async function shot(page, name) {
  if (out) await page.screenshot({ path: join(out, name + ".jpg"), quality: 94 });
}
async function pose(page) {
  const text = await page.getByTestId("flight").textContent();
  return text ? text.split(",").map(Number) : [];
}
async function phase(page, stage, timeout = 4500) {
  await page.waitForFunction(
    (s) => {
      const raw = document.querySelector("[data-testid=flight]")?.textContent;
      const flying = document.querySelector("[data-testid=world]")?.dataset.flight === "true";
      return s === -1 ? !flying && raw === "" : flying && Number(raw?.split(",")[9]) === s;
    },
    stage,
    { timeout },
  );
  await page.waitForTimeout(220);
}
async function camera(page, mode) {
  await page.locator('.road-view[data-camera="' + mode + '"]').waitFor({ timeout: 3000 });
  await page.waitForTimeout(650);
}
async function passenger(page, name) {
  await camera(page, "window");
  const trim = page.locator(".passenger-window");
  assert.ok(await trim.isVisible());
  await shot(page, name);
  await page.keyboard.down("q");
  await trim.waitFor({ state: "hidden", timeout: 2000 });
  await page.keyboard.up("q");
  await trim.waitFor({ state: "visible", timeout: 2000 });
  await page.mouse.move(670, 300);
  await page.mouse.down();
  await page.mouse.move(810, 380, { steps: 5 });
  await page.mouse.up();
  await camera(page, "free");
  assert.ok(await trim.isVisible());
  await page.keyboard.press("Escape");
  await camera(page, "window");
  await page.keyboard.press("c");
  await camera(page, "chase");
  assert.ok(await trim.isHidden());
}
async function perf(page) {
  return await page.evaluate(async () => {
    const gl = document.querySelector(".road-view > canvas").getContext("webgl2");
    let frames = 0,
      renders = 0;
    const clear = gl.clear;
    gl.clear = function (mask) {
      if (this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null) renders++;
      return clear.call(this, mask);
    };
    const start = performance.now();
    while (performance.now() - start < 5000) {
      await new Promise(requestAnimationFrame);
      frames++;
    }
    gl.clear = clear;
    const duration = (performance.now() - start) / 1000;
    return { fps: Math.round(renders / duration), refresh: Math.round(frames / duration) };
  });
}
// a fast frame can still show lake ontario through the ground. sample the
// rendered scene without the hud, including both sides of the aircraft.
async function waterCoverage(page, frames) {
  return page.evaluate(async (count) => {
    const view = document.querySelector(".road-view > canvas");
    const sample = document.createElement("canvas");
    sample.width = 160;
    sample.height = 100;
    const ctx = sample.getContext("2d", { willReadFrequently: true });
    let peak = 0;
    for (let i = 0; i < count; i++) {
      await new Promise(requestAnimationFrame);
      ctx.drawImage(view, 0, 0, sample.width, sample.height);
      const { data } = ctx.getImageData(0, 38, sample.width, 60);
      let water = 0;
      for (let j = 0; j < data.length; j += 4) {
        if (data[j + 2] - data[j] > 46 && data[j + 1] - data[j] > 32) water++;
      }
      peak = Math.max(peak, water / (data.length / 4));
    }
    return peak;
  }, frames);
}
async function pearson() {
  const page = await openGame({ viewport: { width: 1440, height: 900 } });
  const key = page.keyboard;
  await key.press("p");
  await phase(page, 0);
  await camera(page, "chase");
  const start = await pose(page);
  assert.deepEqual(start.slice(11, 13), [1, 2]);
  assert.ok(start[0] < -3700 && start[2] > 21700);
  assert.match(await page.locator(".service").innerText(), /AC 402/);
  await shot(page, "pearson");
  await page.getByRole("button", { name: "Terminal", exact: true }).click();
  await camera(page, "tower");
  await shot(page, "terminal-yyz");
  await key.down("w");
  await phase(page, 1);
  await camera(page, "chase");
  await phase(page, 2, 40000);
  await key.up("w");
  await page.waitForTimeout(4000);
  const climbing = await pose(page);
  assert.ok(climbing[1] > 10 && climbing[6] > 71);
  await shot(page, "jet-takeoff");
  await key.press("c");
  await camera(page, "driver");
  await shot(page, "jet-pilot");
  await key.press("c");
  await camera(page, "cinematic");
  await shot(page, "jet-cinema");
  await key.press("c");
  await passenger(page, "jet-window");
  console.log("Five seconds over Pearson", await perf(page));
  await page.waitForFunction(
    () => Number(document.querySelector("[data-testid=flight]").textContent.split(",")[1]) > 420,
    null,
    { timeout: 35000 },
  );
  await page.mouse.move(850, 250);
  await page.mouse.down();
  await page.mouse.move(850, 510, { steps: 10 });
  await page.mouse.up();
  await camera(page, "free");
  await shot(page, "jet-overhead");
  const overhead = await waterCoverage(page, 60);
  await key.press("Escape");
  await camera(page, "chase");
  const chase = await waterCoverage(page, 120);
  await shot(page, "jet-inland");
  console.log("Peak inland water coverage", { overhead, chase });
  assert.ok(Math.max(overhead, chase) < 0.05, "water flashed through the ground north of Pearson");
  await key.press("l");
  await phase(page, 2);
  await key.down("Space");
  await shot(page, "jet-arrival");
  assert.match(await page.locator(".service").innerText(), /AC 403/);
  await phase(page, 4, 46000);
  await page.waitForFunction(
    () => Number(document.querySelector("[data-testid=flight]").textContent.split(",")[6]) === 0,
    null,
    { timeout: 26000 },
  );
  await key.up("Space");
  await shot(page, "jet-parked");
  console.log("A220 landed", await pose(page));
  await key.press("y");
  await phase(page, 0);
  assert.deepEqual((await pose(page)).slice(11, 13), [0, 0]);
  await page.close();
}
try {
  if (process.env.AIRPORT !== "YTZ") await pearson();
  if (process.env.AIRPORT !== "YYZ") {
    const page = await openGame({ viewport: { width: 1440, height: 900 } });
    const key = page.keyboard;
    const ground = await page.getByTestId("city-pose").textContent();
    const canvas = await page.locator(".road-view > canvas").elementHandle();
    await shot(page, "street");
    await key.press("f");
    await phase(page, 0);
    await camera(page, "chase");
    console.log("Runway", await pose(page));
    await shot(page, "runway");
    await key.press("t");
    await camera(page, "tower");
    await shot(page, "terminal-ytz");
    await key.press("t");
    await camera(page, "chase");
    assert.deepEqual((await pose(page)).slice(11, 13), [0, 0]);
    assert.match(await page.locator(".service").innerText(), /PD 2457/);
    await key.press("m");
    await page.locator(".atlas[aria-expanded=true]").waitFor();
    await shot(page, "chart");
    await key.press("Escape");
    await key.down("w");
    await phase(page, 1);
    await phase(page, 2, 35000);
    await key.up("w");
    await page.waitForTimeout(2300);
    await shot(page, "liftoff");
    const climbing = await pose(page);
    assert.ok(climbing[1] > 5 && climbing[8] > 4 && climbing[7] > 0.99);
    console.log("Takeoff", climbing);
    await key.press("c");
    await camera(page, "driver");
    await shot(page, "cockpit");
    await key.press("c");
    await camera(page, "cinematic");
    await shot(page, "cinema");
    await key.press("c");
    await passenger(page, "window");
    await page.waitForFunction(
      () => Number(document.querySelector("[data-testid=flight]").textContent.split(",")[2]) < -450,
      null,
      { timeout: 35000 },
    );
    await shot(page, "harbour");
    assert.ok((await waterCoverage(page, 5)) > 0.2, "the harbour should still show open water");
    const sample = await perf(page);
    console.log("Five seconds over the waterfront", sample);
    assert.ok(sample.fps >= Math.min(60, sample.refresh) * 0.75);
    await key.press("t");
    await camera(page, "tower");
    await shot(page, "tower");
    await key.press("Escape");
    await camera(page, "chase");
    await page.waitForFunction(
      () => Number(document.querySelector("[data-testid=flight]").textContent.split(",")[2]) < -1700,
      null,
      { timeout: 15000 },
    );
    await shot(page, "islands");
    const straight = await pose(page);
    assert.ok(straight[2] < -1700 && straight[1] > 250 && straight[9] === 2);
    await key.down("a");
    await key.down("ArrowUp");
    await page.waitForTimeout(2000);
    await key.up("a");
    await key.up("ArrowUp");
    const turning = await pose(page);
    assert.ok(
      turning[4] > 0.2 && turning[5] < -0.32 && turning[3] < straight[3] - 0.08 && turning[1] > straight[1],
      JSON.stringify(turning),
    );
    console.log("Bank and climb", turning);
    await shot(page, "bank");
    await page.mouse.move(670, 300);
    await page.mouse.down();
    await page.mouse.move(930, 470, { steps: 10 });
    await page.mouse.up();
    await camera(page, "free");
    await shot(page, "orbit");
    await page.getByTestId("relaunch").click();
    await phase(page, 0);
    await camera(page, "chase");
    // bank off the centreline, then restart the approach for a normal landing.
    await key.press("l");
    await phase(page, 2);
    await key.down("Space");
    await key.down("d");
    await page.waitForFunction(
      () => Number(document.querySelector("[data-testid=flight]").textContent.split(",")[5]) > 0.2,
      null,
      { timeout: 2500 },
    );
    await key.up("d");
    const message = page.locator(".flight-message");
    await message.getByText("Tap A to bank left").waitFor({ timeout: 2500 });
    await shot(page, "approach-drift");
    await key.up("Space");
    await key.press("x");
    await phase(page, 0);
    await key.press("l");
    await phase(page, 2);
    await key.down("Space");
    await message.getByText("Hold Space through touchdown").waitFor({ timeout: 2500 });
    await shot(page, "approach");
    assert.match(await page.locator(".service").innerText(), /PD 2458/);
    await phase(page, 4, 46500);
    await page.waitForFunction(
      () => Number(document.querySelector("[data-testid=flight]").textContent.split(",")[6]) === 0,
      null,
      { timeout: 26000 },
    );
    await key.up("Space");
    await shot(page, "landed");
    console.log("Landed", await pose(page));
    await key.press("x");
    await phase(page, 0);
    await page.getByTestId("approach").click();
    await phase(page, 2);
    await key.down("w");
    await key.down("ArrowUp");
    await page.waitForTimeout(1050);
    const power = await pose(page);
    await key.up("ArrowUp");
    await key.up("w");
    assert.ok(power[4] > 0.2 && power[7] > 0.6, JSON.stringify(power));
    await key.press("l");
    await phase(page, 2);
    await key.down("ArrowDown");
    await phase(page, 5, 16000);
    await key.up("ArrowDown");
    await shot(page, "recover");
    await key.press("x");
    await phase(page, 0);
    await page.getByTestId("plane").click();
    await phase(page, -1);
    assert.ok(await canvas.evaluate((el) => el.isConnected));
    assert.equal(await page.getByTestId("city-pose").textContent(), ground);
    await key.press("e");
    await page.locator("[data-walking=true]").waitFor();
    await key.press("f");
    await phase(page, 0);
    await key.press("f");
    await phase(page, -1);
    assert.equal((await page.getByTestId("city-pose").textContent()).split(",")[6], "1");
    await key.press("e");
    await page.locator("[data-walking=false]").waitFor();
    await key.press("m");
    await page.locator('.series-panel [data-event="queen"]').click();
    await page.locator(".series-panel .play-event").click();
    await page.locator('.timing[data-phase="ready"]').waitFor();
    await key.down("w");
    await page.locator('.timing[data-phase="racing"]').waitFor();
    await key.up("w");
    await key.press("f");
    await phase(page, 0);
    await key.press("f");
    await phase(page, -1);
    await page.locator(".timing").waitFor({ state: "hidden", timeout: 2000 });
    assert.ok(await page.locator(".events").isVisible());
    await page.close();
    const phone = await openGame({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await shot(phone, "mobile-street");
    await phone.getByTestId("plane").tap();
    await phase(phone, 0);
    await shot(phone, "mobile-runway");
    await phone.getByTestId("pearson").tap();
    await phase(phone, 0);
    assert.equal((await pose(phone))[11], 1);
    await shot(phone, "mobile-pearson");
    await phone.getByTestId("bishop").tap();
    await phase(phone, 0);
    assert.equal((await pose(phone))[11], 0);
    const stick = await phone.getByTestId("drive").boundingBox();
    const session = await phone.context().newCDPSession(phone);
    const touch = (type, y) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: stick.x + stick.width / 2, y, id: 1 }],
      });
    await touch("touchStart", stick.y + stick.height / 2);
    await touch("touchMove", stick.y + 4);
    await phase(phone, 2, 35000);
    await touch("touchEnd");
    await phone.waitForTimeout(950);
    await shot(phone, "mobile-takeoff");
    await phone.locator(".camera").tap();
    await camera(phone, "driver");
    await shot(phone, "mobile-cockpit");
    await phone.locator(".camera").tap();
    await camera(phone, "cinematic");
    await phone.locator(".camera").tap();
    await camera(phone, "window");
    assert.ok(await phone.locator(".passenger-window").isVisible());
    await shot(phone, "mobile-window");
    await phone.getByTestId("approach").tap();
    await camera(phone, "chase");
    assert.ok(await phone.locator(".passenger-window").isHidden());
    await phone.setViewportSize({ width: 844, height: 390 });
    await phone.waitForTimeout(600);
    await shot(phone, "landscape");
    await phone.getByTestId("relaunch").tap();
    await phase(phone, 0);
    await phone.getByTestId("plane").tap();
    await phase(phone, -1);
  }
  assert.deepEqual(errors, []);
  console.log("Commercial flight checks passed.");
} finally {
  await browser.close();
}
