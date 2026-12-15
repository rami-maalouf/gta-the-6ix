// exercise the real exact web game on a running local development endpoint
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const out = process.env.SHOTS;
const browser = await chromium.launch({ headless: false });
const errors = [];
async function load(page) {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (request) => {
    if (/cesium|googleapis|gstatic/i.test(request.url())) errors.push("Unexpected remote tile request");
  });
  await page.goto(url);
  const close = page.getByLabel("Hide the Open in native link");
  await page.locator(".road-view > canvas").waitFor({ timeout: 30000 });
  if (await close.isVisible()) await close.click();
  await page.locator(".road-view .loading").waitFor({ state: "detached", timeout: 30000 });
  await page.waitForFunction(
    () => document.querySelector("[data-testid=city-pose]")?.textContent?.split(",").length === 15,
  );
  await page.waitForTimeout(550);
  await page.getByTestId("world").focus();
}
async function shot(page, name) {
  if (out) await page.screenshot({ path: join(out, name + ".jpg"), quality: 93 });
}
// follow local waypoints with actual browser keys. the car has no route assistance.
async function waterfront(page) {
  const path = [
    [21.7, -268.6],
    [15, -280],
    [5, -295],
    [-5, -304],
    [-11, -310],
    [-12, -314],
    [-8, -319],
    [3, -329],
    [14, -336],
    [24, -341],
    // keep to the southbound side of the yellow line through the underpass.
    [34, -344],
    [47, -347.5],
    [75, -356.5],
    [85, -360],
    [101, -366],
    [128, -374],
    [140, -377],
    [166, -384],
    [186, -389.5],
    [194, -393],
    [199, -392],
    [202, -383],
    [208, -354],
    [215, -332],
    [223, -312],
    [228, -298],
  ];
  let index = 1,
    pose,
    worstImpact = 0,
    trafficImpact = 0,
    previousImpact = 0,
    previousContact = "",
    contactTick = -Infinity;
  const held = new Set();
  async function hold(key, on) {
    if (held.has(key) === on) return;
    if (on) {
      await page.keyboard.down(key);
      held.add(key);
    } else {
      await page.keyboard.up(key);
      held.delete(key);
    }
  }
  const started = Date.now();
  let last = 0;
  while (Date.now() - started < 48000) {
    const { position, contact, ticks } = await page.evaluate(() => ({
      position: document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number),
      contact: document.querySelector("[data-testid=traffic-input]").value,
      ticks: Number(document.querySelector("[data-testid=ticks]").textContent),
    }));
    pose = position;
    const [x, z, heading, , , , , speed, steer, , impact] = pose;
    // measure street clearance separately from cars crossing the route. a
    // traffic impulse is published on the next tick, then decays over time.
    if (contact && contact !== previousContact) {
      previousContact = contact;
      contactTick = ticks;
    }
    if (impact > previousImpact) {
      const [, cx, cz] = contact.split(",").map(Number);
      if (ticks - contactTick <= 6 && Math.hypot(x - cx, z - cz) < 7) {
        trafficImpact = Math.max(trafficImpact, impact);
      } else {
        worstImpact = Math.max(worstImpact, impact);
        if (impact >= 0.25) console.log("Street collision", index, pose);
      }
    }
    previousImpact = impact;
    const distance = (i) => Math.hypot(path[i][0] - x, path[i][1] - z);
    const ahead = speed > 11 ? 11 : 7;
    while (index < path.length - 1 && distance(index) < ahead) index++;
    if (index === path.length - 1 && distance(index) < 16) break;
    const bend = (index >= 3 && index <= 7) || (index >= 18 && index <= 21);
    const target = bend ? 8 : 15;
    const direction = Math.atan2(path[index][0] - x, z - path[index][1]);
    const turn = direction - heading - steer * (0.07 + Math.abs(steer) * 0.08);
    const error = Math.atan2(Math.sin(turn), Math.cos(turn));
    await hold("w", speed < target - 0.3);
    await hold("Space", speed > target + 1);
    await hold("a", error < -0.042);
    await hold("d", error > 0.042);
    if (last !== index) {
      if ([10, 15, 23].includes(index)) await shot(page, "route" + index);
      last = index;
    }
    await page.waitForTimeout(45);
  }
  for (const key of held) await page.keyboard.up(key);
  await page.keyboard.down("Space");
  await page.waitForFunction(
    () => Number(document.querySelector("[data-testid=speed]").textContent) === 0,
    null,
    { timeout: 4000 },
  );
  await page.keyboard.up("Space");
  const street = await page.locator(".street").textContent();
  console.log("Rees to Queens Quay", street, pose, { worstImpact, trafficImpact });
  await shot(page, "waterfront");
  assert.equal(street, "Queens Quay W");
  assert.equal(await page.getByTestId("broken").textContent(), "");
  assert.equal(await page.getByTestId("parked").textContent(), "");
  assert.ok(pose[0] > 210 && pose[1] > -333 && worstImpact < 0.25);
}

async function waitPose(page, index, expected) {
  await page.waitForFunction(
    ([i, v]) => Number(document.querySelector("[data-testid=city-pose]")?.textContent.split(",")[i]) === v,
    [index, expected],
    { timeout: 5000 },
  );
}
async function camera(page, mode) {
  await page.locator('.road-view[data-camera="' + mode + '"]').waitFor({ timeout: 4000 });
  await page.waitForTimeout(700);
}
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const audio = await page.context().newCDPSession(page);
  let activeAudio = false;
  for (const event of ["WebAudio.contextCreated", "WebAudio.contextChanged"]) {
    audio.on(event, ({ context }) => {
      if (context.contextState === "running") activeAudio = true;
    });
  }
  await audio.send("WebAudio.enable");
  await load(page);
  const pose = page.getByTestId("city-pose");
  const start = await pose.textContent();
  const reset = async () => {
    await page.getByTestId("restart").click();
    await page.waitForFunction(
      (s) => document.querySelector("[data-testid=city-pose]").textContent === s,
      start,
      { timeout: 4000 },
    );
    assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), "world");
  };
  console.log("Start", start);
  assert.equal(await page.locator(".street").textContent(), "Bremner Blvd");
  await shot(page, "arrival");
  await page.keyboard.press("m");
  await page.locator(".atlas[aria-expanded=true]").waitFor();
  await shot(page, "map");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".atlas").getAttribute("aria-expanded"), "false");
  await page.keyboard.down("w");
  await camera(page, "chase");
  await shot(page, "chase");
  await page.keyboard.press("e");
  assert.equal((await pose.textContent()).split(",")[6], "0");
  const sample = await page.evaluate(async () => {
    const gl = document.querySelector(".road-view > canvas").getContext("webgl2");
    const clear = gl.clear;
    let impact = 0;
    let rendered = false,
      renders = 0,
      frames = 0;
    gl.clear = function (mask) {
      if (this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null) rendered = true;
      return clear.call(this, mask);
    };
    const start = performance.now();
    while (performance.now() - start < 5000) {
      await new Promise(requestAnimationFrame);
      // the sky and road may both clear the screen in one displayed frame.
      if (rendered) renders++;
      rendered = false;
      frames++;
      impact = Math.max(
        impact,
        Number(document.querySelector("[data-testid=city-pose]").textContent.split(",")[10]),
      );
    }
    gl.clear = clear;
    const duration = (performance.now() - start) / 1000;
    return {
      impact,
      fps: Math.round(renders / duration),
      refresh: Math.round(frames / duration),
      speed: document.querySelector("[data-testid=speed]").textContent,
    };
  });
  console.log("Five second driving sample", sample);
  assert.ok(activeAudio, "driving input should unlock audio");
  assert.ok(sample.impact > 0, "holding straight into the bend should graze parked cars");
  assert.ok(sample.fps >= Math.min(60, sample.refresh) * 0.8);
  assert.ok(
    (await page.getByTestId("parked").textContent()).length > 0,
    "a parked vehicle should move after a hit",
  );
  await shot(page, "shunt");
  await page.keyboard.up("w");
  await page.keyboard.down("Space");
  await waitPose(page, 7, 0);
  await page.keyboard.up("Space");
  await reset();
  assert.equal(await page.getByTestId("parked").textContent(), "");
  // start beside the bremner lamp to avoid crossing traffic. a timed
  // turn from the regular spawn changes trajectory with each powertrain.
  const [x, z] = [-6, -301];
  const heading = Math.atan2(-16.1 - x, z + 288.57);
  await page.evaluate(
    async (grid) => {
      const { startGrid } = await import("/deck/drive-controls.js");
      startGrid(grid);
    },
    { x, z, heading },
  );
  await waitPose(page, 0, x);
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => document.querySelector("[data-testid=broken]")?.textContent?.length > 0,
    null,
    { timeout: 4500 },
  );
  await page.keyboard.up("w");
  await page.keyboard.down("Space");
  await page.waitForFunction(() => Number(document.querySelector(".road-view").dataset.flying) > 0, null, {
    timeout: 1200,
  });
  const collisions = await page.getByTestId("broken").textContent();
  const kinds = await page.evaluate(async (rows) => {
    const { props } = await (await fetch("/deck/district.json")).json();
    return rows.split(";").map((r) => props[Number(r.split(",")[0])].kind);
  }, collisions);
  console.log("Breakaway", collisions, kinds);
  await page.waitForTimeout(130);
  await shot(page, "impact");
  assert.ok(kinds.includes("lamp"));
  await waitPose(page, 7, 0);
  await page.keyboard.up("Space");
  await page.waitForFunction(() => Number(document.querySelector(".road-view").dataset.flying) === 0, null, {
    timeout: 14500,
  });
  assert.ok((await page.getByTestId("broken").textContent()).length > 0);
  await shot(page, "settled");
  await reset();
  assert.equal(await page.getByTestId("broken").textContent(), "");
  await page.keyboard.down("w");
  await page.waitForTimeout(1450);
  await page.keyboard.down("d");
  await page.keyboard.down("Space");
  await page.waitForFunction(
    () => Number(document.querySelector("[data-testid=city-pose]").textContent.split(",")[9]) > 0.4,
    null,
    { timeout: 2200 },
  );
  await page.waitForTimeout(210);
  await shot(page, "drift");
  await page.keyboard.up("Space");
  await page.keyboard.up("d");
  await page.keyboard.up("w");
  await reset();
  await page.keyboard.down("s");
  await page.waitForTimeout(800);
  await page.keyboard.up("s");
  assert.ok(Number((await pose.textContent()).split(",")[1]) > Number(start.split(",")[1]));
  await reset();
  await page.keyboard.press("c");
  await camera(page, "driver");
  await shot(page, "driver");
  await page.keyboard.press("c");
  await camera(page, "cinematic");
  await shot(page, "cinematic");
  await page.keyboard.press("t");
  await camera(page, "tower");
  await shot(page, "tower");
  await page.mouse.move(710, 570);
  await page.mouse.down();
  await page.mouse.move(490, 690, { steps: 10 });
  await page.mouse.up();
  await camera(page, "free");
  assert.equal(await pose.textContent(), start);
  await shot(page, "look");
  await page.locator(".sound").click();
  assert.equal(await page.locator(".sound").getAttribute("aria-pressed"), "false");
  await page.locator(".sound").click();
  await reset();
  await page.keyboard.press("e");
  await waitPose(page, 6, 1);
  await camera(page, "follow");
  await shot(page, "walk");
  await page.keyboard.down("w");
  await waitPose(page, 7, 1.8);
  await page.keyboard.down("Shift");
  await waitPose(page, 7, 5.6);
  await page.waitForFunction(() => document.querySelector("[data-testid=world]").dataset.near === "false");
  await page.keyboard.up("Shift");
  await page.keyboard.up("w");
  await waitPose(page, 7, 0);
  assert.equal(await page.getByTestId("interact").isVisible(), false);
  await shot(page, "parked");
  await page.keyboard.down("s");
  await page.waitForFunction(
    () => document.querySelector("[data-testid=world]").dataset.near === "true",
    null,
    { timeout: 5000 },
  );
  await page.keyboard.up("s");
  await page.keyboard.press("e");
  await waitPose(page, 6, 0);
  await camera(page, "chase");
  assert.equal(await pose.textContent(), start);
  await waterfront(page);
  await page.close();

  const phone = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  await load(phone);
  await shot(phone, "touch");
  async function separated(a, b) {
    const [one, two] = await Promise.all([a.boundingBox(), b.boundingBox()]);
    assert.ok(one && two, "both touch targets must be visible");
    assert.ok(
      one.x + one.width <= two.x ||
        two.x + two.width <= one.x ||
        one.y + one.height <= two.y ||
        two.y + two.height <= one.y,
      a + " overlaps " + b,
    );
  }
  const garage = phone.locator(".vehicle-choice");
  async function phoneAction(item) {
    await phone.locator(".quick-menu").tap();
    await phone.locator('.city-menu [data-item="' + item + '"]').tap();
  }
  const parking = phone.locator(".place-go");
  const event = phone.locator(".at-grid");
  await separated(parking, event);
  await separated(garage, phone.locator(".tach"));
  assert.ok(await phone.getByTestId("drive").isVisible());
  await phoneAction("view");
  await phone.waitForTimeout(660);
  await shot(phone, "touchdrive");
  const stick = await phone.getByTestId("drive").boundingBox();
  const session = await phone.context().newCDPSession(phone);
  async function touch(type, x, y) {
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
    });
  }
  const middle = stick.x + stick.width / 2;
  await touch("touchStart", middle, stick.y + stick.height / 2);
  await touch("touchMove", middle, stick.y + 6);
  await phone.waitForFunction(
    () => Number(document.querySelector("[data-testid=speed]").textContent) > 5,
    undefined,
    { timeout: 3500 },
  );
  await touch("touchEnd");
  const brake = await phone.getByTestId("brake").boundingBox();
  await touch("touchStart", brake.x + brake.width / 2, brake.y + brake.height / 2);
  await waitPose(phone, 7, 0);
  await touch("touchEnd");
  await touch("touchStart", 180, 450);
  await touch("touchMove", 110, 280);
  await touch("touchEnd");
  await camera(phone, "free");
  await phoneAction("car");
  await waitPose(phone, 6, 1);
  await camera(phone, "follow");
  await shot(phone, "touchwalk");
  await phoneAction("car");
  await waitPose(phone, 6, 0);
  await phone.setViewportSize({ width: 844, height: 390 });
  await camera(phone, "chase");
  const transit = await phone.locator(".transit").boundingBox();
  const minimap = await phone.locator(".atlas").boundingBox();
  assert.ok(transit.y + transit.height < minimap.y, "transit must leave the landscape minimap visible");
  await shot(phone, "landscape");
  await separated(parking, event);
  await phone.locator(".camera").tap();
  await camera(phone, "driver");
  await separated(garage, phone.getByTestId("drive"));
  await separated(parking, event);
  await shot(phone, "touch-cockpit");
  await phone.close();

  const failure = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await failure.route("**/deck/bremner.glb", (route) => route.abort());
  await failure.goto(url);
  await failure.getByRole("button", { name: "Reload" }).waitFor({ timeout: 15000 });
  await shot(failure, "failure");
  await failure.unroute("**/deck/bremner.glb");
  await failure.getByRole("button", { name: "Reload" }).click();
  await failure.waitForSelector(".road-view > canvas");
  await failure.waitForSelector(".loading", { state: "detached" });
  assert.deepEqual(errors, []);
  console.log("Driving, reverse, camera, restart, touch driving, touch look and retry passed.");
} finally {
  await browser.close();
}
