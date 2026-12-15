// use the installed game, its real street crowd, and both keyboard and multi-touch input.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({ channel: "chromium" });

async function check(touch) {
  const name = touch ? "phone" : "desktop";
  const page = await browser.newPage(touch
    ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }
    : { viewport: { width: 1440, height: 900 } });
  const errors = [], modules = new Set();
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (/\/(walking|player-model)\.js$/.test(request.url())) modules.add(request.url());
  });
  page.setDefaultTimeout(8000);
  const el = selector => page.locator(selector);
  const key = page.keyboard;
  const world = page.getByTestId("world");
  const pose = async () => (await page.getByTestId("city-pose").textContent()).split(",").map(Number);
  const speed = target => page.waitForFunction(n =>
    +document.querySelector("[data-testid=city-pose]").textContent.split(",")[7] === n, target);
  const shot = async label => {
    if (process.env.SHOTS) await page.screenshot({
      path: join(process.env.SHOTS, name + "-" + label + ".jpg"), quality: 94, scale: "css",
    });
  };
  const interact = async () => {
    if (!touch) return key.press("e");
    await el(".quick-menu").tap();
    await el('[data-item="car"]').tap();
  };
  const follow = async () => {
    await el('.road-view[data-camera="follow"]').waitFor();
    await el(".greeting").waitFor({ state: "attached" });
  };
  await page.goto(url, { timeout: 60000 });
  await el(".quick-menu").waitFor({ timeout: 90000 });
  await world.focus();
  const start = await pose();
  assert.equal(modules.size, 0);
  await interact();
  await follow();
  assert.equal(modules.size, 2);
  assert.equal((await pose())[6], 1);
  await shot("beside-car");
  await el(".camera").click();
  await el('[data-camera="eyes"]').waitFor();
  await key.press("c");
  await follow();
  await interact();
  await el('[data-walking="false"]').waitFor();
  await el(".greeting").waitFor({ state: "detached" });
  assert.deepEqual(await pose(), start);

  // use a map visit to put us a couple of strides from a busy bremner sidewalk.
  await page.evaluate(async ([x, z, h]) => {
    const { journey } = await import("/deck/drive-controls.js");
    journey("visit", x, z, h, 21, -281.5, 0);
  }, start);
  await follow();
  await key.down("w");
  await speed(1.8);
  await page.waitForFunction(() => +document.querySelector("[data-testid=city-pose]").textContent.split(",")[1] < -283.3);
  await key.up("w");
  await speed(0);
  const hello = el("[data-greet] .say-hello");
  await hello.waitFor({ timeout: 22000 });
  await shot("hello");
  if (touch) {
    const box = await hello.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  } else await key.press("q");
  await el(".greeting .reply").waitFor();
  assert(await el(".reply strong").textContent());
  assert(await el(".reply span").textContent());
  await page.waitForTimeout(480);
  await shot("waving");
  await el(".greeting .reply").waitFor({ state: "hidden" });
  assert.deepEqual((await pose()).slice(3, 6), start.slice(3, 6));

  if (touch) {
    const session = await page.context().newCDPSession(page);
    const stick = await page.getByTestId("drive").boundingBox();
    const run = await page.getByTestId("brake").boundingBox();
    const move = { x: stick.x + stick.width / 2, y: stick.y - 16, id: 1 };
    const press = { x: run.x + run.width / 2, y: run.y + run.height / 2, id: 2 };
    const dispatch = (type, ...touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
    await dispatch("touchStart", { ...move, y: stick.y + stick.height / 2 });
    await dispatch("touchMove", move);
    await speed(1.8);
    await dispatch("touchStart", move, press);
    await speed(5.6);
    await shot("running");
    await dispatch("touchEnd");
  } else {
    await key.down("Shift");
    await key.down("w");
    await speed(5.6);
    await shot("running");
    await key.up("Shift");
    await speed(1.8);
    await key.up("w");
  }
  await speed(0);
  const walking = await pose();
  for (const [shortcut, selector] of [["f", '[data-flight="true"]'], ["u", "[data-watercraft]"]]) {
    await key.press(shortcut);
    await el(selector).waitFor();
    await el(".greeting").waitFor({ state: "detached" });
    await key.press(shortcut);
    await follow();
    assert.deepEqual(await pose(), walking);
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(name, "walk, sprint, greeting and return to walking passed");
}

try {
  await check(false);
  await check(true);
} finally {
  await browser.close();
}
