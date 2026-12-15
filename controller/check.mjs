// exercise the real controller page and local relay with a simulated mac and two thumbs.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { startPhoneRelay } from "../scene/phone-relay.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const relay = startPhoneRelay({ hostPort: 0, phonePort: 0, address: "127.0.0.1" });
let host;
const frames = [];
const errors = [];
let paired = false;

async function eventually(test) {
  for (let i = 0; i < 150; i++) {
    if (test()) return;
    await Bun.sleep(20);
  }
  assert.fail("timed out awaiting " + test + ", last input " + JSON.stringify(frames.at(-1)));
}

try {
  // safari may open the bookmarked address before the player presses k on the mac.
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(4500);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(relay.phoneUrl);
  await page.locator("#code").waitFor();
  host = new WebSocket("ws://127.0.0.1:" + relay.port + "/host", {
    headers: { Origin: "http://127.0.0.1:8765" },
  });
  const invite = await new Promise((resolve, reject) => {
    host.onopen = () => host.send(JSON.stringify({ type: "invite" }));
    host.onerror = reject;
    host.onmessage = (event) => resolve(JSON.parse(event.data));
  });
  host.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "connected") paired = true;
    if (message.type === "input") frames.push(message.frame);
    if (message.type === "disconnected") paired = false;
  };
  function send(mode, extra = {}) {
    const state = {
      mode,
      flightEnabled: true,
      railEnabled: true,
      near: true,
      location: "Bremner Boulevard",
      speed: 92,
      gear: "4",
      RPM: 4800,
      heading: 228,
      aircraft: "Dash 8-400",
      airport: "YTZ",
      altitude: 1423,
      pitch: 0.12,
      bank: 0.4,
      throttle: 0.8,
      flightRate: 1,
      canFastForward: true,
      verticalSpeed: 11,
      gearDown: true,
      ...extra,
    };
    host.send(JSON.stringify({ type: "state", state }));
  }

  const dev = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => dev.send("Input.dispatchTouchEvent", { type, touchPoints });
  const center = async (selector, id = 1) => {
    const box = await page.locator(selector).boundingBox();
    assert(box, selector + " should be visible");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, id };
  };
  const shot = async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "phone-" + name + ".png") });
  };
  const action = async (selector, action) => {
    frames.length = 0;
    await page.tap(selector);
    await eventually(() => frames.some((f) => f.action === action));
  };
  const mode = async (name) => page.locator('body[data-mode="' + name + '"]').waitFor();
  assert.equal(page.url(), invite.url);
  await shot("pair");
  await page.fill("#code", invite.code === "000000" ? "111111" : "000000");
  await page.tap("#pair-form button");
  await page.locator("#code").waitFor();
  assert(!paired);
  await shot("wrong-code");
  await page.fill("#code", invite.code);
  await page.tap("#pair-form button");
  await eventually(() => paired);
  send("drive");
  await mode("drive");
  await shot("drive");
  const gas = await center("#gas");
  const wheel = await center("#wheel", 2);
  const checkHandbrake = async (above) => {
    const button = await page.locator("#handbrake").boundingBox();
    const target = await center(above);
    assert(
      button.y > target.y && button.x < target.x && target.x < button.x + button.width,
      "handbrake below " + above,
    );
  };
  await checkHandbrake("#gas");
  const handbrake = await center("#handbrake");
  await touch("touchStart", wheel);
  const turning = { ...wheel, x: wheel.x + 50 };
  await touch("touchMove", turning);
  await touch("touchStart", turning, handbrake);
  await eventually(() => frames.at(-1).brake && frames.at(-1).x > 0.45);
  await shot("handbrake");
  await touch("touchEnd");
  await eventually(() => !frames.at(-1).brake && frames.at(-1).x === 0);
  const width = await page.locator("#wheel").evaluate((el) => el.clientWidth);
  await touch("touchStart", gas);
  await touch("touchStart", gas, wheel);
  await touch("touchMove", gas, { ...wheel, x: wheel.x + width / 4 });
  await eventually(() => frames.filter((f) => f.y === 1 && Math.abs(f.x - 0.625) < 0.01).length >= 3);
  await shot("steer");
  await touch("touchMove", gas, { ...wheel, x: wheel.x + width * 0.45 });
  await eventually(() => frames.at(-1).x === 1 && frames.at(-1).y === 1);
  await touch("touchCancel");
  await eventually(() => frames.at(-1).x === 0 && frames.at(-1).y === 0);
  await touch("touchStart", await center("#reverse"));
  await eventually(() => frames.at(-1).y === -1);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await eventually(() => frames.at(-1).y === 0);
  await touch("touchEnd");

  const checkMode = async (id, hint) => {
    assert.equal(await page.locator('#steering [aria-pressed="true"]').getAttribute("id"), id);
    assert.equal(await page.textContent("#steering-hint"), hint);
  };
  await checkMode("touch", "Drag to steer");
  await page.evaluate(() => {
    DeviceOrientationEvent.requestPermission = async () => "denied";
  });
  await page.tap("#tilt");
  await page.getByText(/Allow motion access/).waitFor();
  await checkMode("touch", "Drag to steer");
  await shot("denied");
  await page.evaluate(() => {
    DeviceOrientationEvent.requestPermission = async () => "granted";
  });
  await page.tap("#tilt");
  await checkMode("tilt", "Hold steady…");
  await shot("calibrating");
  const tilt = (gamma) =>
    page.evaluate(
      (gamma) =>
        window.dispatchEvent(
          new DeviceOrientationEvent("deviceorientation", {
            beta: gamma * Math.sin((screen.orientation.angle * Math.PI) / 180),
            gamma: gamma * Math.cos((screen.orientation.angle * Math.PI) / 180),
          }),
        ),
      gamma,
    );
  await tilt(0);
  await checkMode("tilt", "Tilt to steer");
  await checkHandbrake("#wheel");
  await tilt(20);
  await eventually(() => frames.at(-1).x > 0.7 && frames.at(-1).x < 0.74);
  await shot("tilt");
  await tilt(-30);
  await eventually(() => frames.at(-1).x === -1);
  await page.tap("#touch");
  await checkMode("touch", "Drag to steer");
  await checkHandbrake("#gas");
  await eventually(() => frames.at(-1).x === 0);

  await touch("touchStart", gas);
  await touch("touchStart", gas, await center("#tilt", 2));
  await tilt(0);
  await tilt(10);
  await eventually(() => frames.at(-1).x > 0.3 && frames.at(-1).y === 1);
  await touch("touchEnd");
  await touch("touchStart", gas, wheel);
  await checkMode("touch", "Drag to steer");
  await eventually(() => frames.at(-1).x === 0 && frames.at(-1).y === 1);
  await touch("touchEnd");
  await page.tap("#tilt");
  await page.getByText(/No motion detected/).waitFor();
  await checkMode("touch", "Drag to steer");
  await shot("timeout");

  await action("#interact", "interact");
  const map = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#22546e";
    ctx.fillRect(0, 0, 300, 150);
    ctx.fillStyle = "white";
    ctx.fillText("Toronto", 140, 70);
    return canvas.toDataURL("image/webp");
  });
  send("walk", { map });
  await mode("walk");
  assert(await page.isHidden("#steering"));
  await page.locator("#chart img").waitFor();
  await shot("walk");
  const move = await center("#stick");
  const look = await center("#look", 2);
  const run = await center("#run", 2);
  const forward = { ...move, y: move.y - 60 };
  assert(await page.isHidden("#greet"));
  await touch("touchStart", move);
  await touch("touchMove", forward);
  await touch("touchStart", forward, run);
  await eventually(() => frames.at(-1).y > 0.8 && frames.at(-1).brake);
  send("walk", { greet: true });
  await page.getByRole("button", { name: "Say hello" }).waitFor();
  await shot("run");
  await touch("touchCancel");
  await eventually(() => frames.at(-1).y === 0 && !frames.at(-1).brake);
  await action("#greet", "greet");
  send("walk", { greet: false });
  await page.locator("#greet").waitFor({ state: "hidden" });
  await touch("touchStart", move, look);
  await touch("touchMove", { ...move, y: move.y - 50 }, { ...look, x: look.x - 48, y: look.y + 40 });
  await eventually(() => frames.at(-1).y > 0.5 && frames.at(-1).lookX < -0.3 && frames.at(-1).lookY > 0.3);
  await touch("touchEnd");
  await page.tap("#chart");
  await action('[data-action="map"]', "map");
  send("walk", { menu: "Close chart" });
  await page.locator("#mac-menu").waitFor();
  await shot("menu");
  for (const command of ["next", "prev", "select", "back"])
    await action('[data-action="' + command + '"]', command);
  send("walk");
  await page.locator("#mac-menu").waitFor({ state: "hidden" });
  await action('.street[data-action="plane"]', "plane");

  const faster = '[data-action="faster"]';
  const slower = '[data-action="slower"]';
  const normal = '[data-action="normal"]';
  send("fly", { altitude: 0 });
  await mode("fly");
  await checkMode("touch", "Pull to climb");
  await page.tap("#tilt");
  await tilt(0);
  await tilt(20);
  await checkMode("tilt", "Tilt to fly");
  await eventually(() => frames.at(-1).x > 0.8 && frames.at(-1).x < 0.83);
  await page.tap("#touch");
  assert(await page.isEnabled(faster));
  assert(await page.isDisabled(slower));
  assert(await page.isDisabled(normal));
  await shot("fly-ground");
  await action(faster, "faster");
  send("fly", { altitude: 0, flightRate: 4, canFastForward: false });
  await page.getByText("4×", { exact: true }).waitFor();
  assert(await page.isDisabled(faster));
  assert(await page.isEnabled(slower));
  await action(normal, "normal");
  send("fly");
  await action(faster, "faster");
  frames.length = 0;
  const throttle = await center(".track");
  await touch("touchStart", throttle);
  await touch("touchStart", throttle, await center(faster, 2));
  await eventually(() => frames.some((f) => f.action === "faster" && f.throttle > 0));
  await touch("touchEnd");
  await eventually(() => frames.at(-1).throttle === null);
  assert.equal(frames.filter((f) => f.action === "faster").length, 1);
  send("fly", { flightRate: 20, canFastForward: false });
  await page.getByText("20×", { exact: true }).waitFor();
  assert(await page.isDisabled(faster));
  await shot("fly-max");
  await action(slower, "slower");
  send("fly", { flightRate: 10 });
  await page.getByText("10×", { exact: true }).waitFor();
  await action(normal, "normal");
  send("fly");
  await page.getByText("1×", { exact: true }).waitFor();
  assert(await page.isDisabled(normal));
  assert.equal(await page.textContent("#gear"), "Gear down");
  await shot("fly");
  await action('[data-action="gear"]', "gear");
  const yoke = await center("#stick");
  const lever = await center(".track", 2);
  await touch("touchStart", yoke, lever);
  await touch("touchMove", { ...yoke, x: yoke.x - 48, y: yoke.y + 40 }, { ...lever, y: lever.y - 62 });
  await eventually(() => frames.at(-1).pitch > 0.5 && frames.at(-1).x < -0.5 && frames.at(-1).throttle > 0.7);
  await shot("yoke");
  await touch("touchEnd");
  await eventually(() => frames.at(-1).pitch === 0 && frames.at(-1).throttle === null);

  for (const [width, height] of [
    [320, 568],
    [390, 716],
    [568, 320],
    [667, 292],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    for (const name of ["drive", "fly", "walk"]) {
      send(name, { flightRate: 20, greet: name === "walk" });
      await mode(name);
      const overflow = await page.evaluate(() =>
        Array.from(document.querySelectorAll("#panel button, .pad")).some((el) => {
          const rect = el.getBoundingClientRect();
          return rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight;
        }),
      );
      assert(!overflow, name + " buttons should fit at " + width);
      if (name === "drive") await checkHandbrake("#gas");
      await shot(name + width);
    }
  }
  send("drive", { flightEnabled: false });
  await mode("drive");
  assert(await page.isHidden(".plane-switch.street"));
  await checkHandbrake("#gas");
  await shot("drive-no-flight");
  await page.tap("#options");
  await page.tap("#disconnect");
  await eventually(() => !paired);
  await page.locator("#pair").waitFor();
  await shot("disconnected");
  await page.fill("#code", "000 000");
  assert.equal(await page.inputValue("#code"), "000000");
  await page.tap("#pair-form button");
  await page.getByText("Couldn’t pair").waitFor();
  await shot("unavailable");
  await page.reload();
  await page.getByText("Connect to Mac").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Phone controller passed pairing, multitouch, tilt, running, greeting, menus, flight, viewport and disconnect checks.",
  );
} finally {
  host?.close();
  await relay.stop();
  await browser.close();
}
