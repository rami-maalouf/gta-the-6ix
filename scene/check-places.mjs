// exercise entry, garage driving, walking, the lift and the return ferry in the web build.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const browser = await chromium.launch({
  headless: false,
  args: [
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
  ],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const pose = async () => (await page.getByTestId("city-pose").textContent()).split(",").map(Number);
  const world = page.getByTestId("world");
  const press = (key) => page.keyboard.press(key);
  const room = async (name) => {
    const selector = name ? '[data-room="' + name + '"]' : '[data-testid="world"]:not([data-room])';
    await page.locator(selector).waitFor({ timeout: 10000 });
    assert.equal(await page.getByTestId("room").textContent(), name);
  };
  const shot = async (name) => {
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 93 });
  };
  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await page.locator(".place-go").waitFor({ timeout: 60000 });
  await world.focus();
  const start = (await pose()).slice(0, 7);
  await press("j");
  await room("garage");
  await shot("p1");
  await page.keyboard.down("w");
  await page.waitForFunction(() => +document.querySelector("[data-testid=speed]").textContent > 8);
  await page.keyboard.up("w");
  await page.keyboard.down("Space");
  await page.waitForFunction(() => +document.querySelector("[data-testid=speed]").textContent === 0);
  await page.keyboard.up("Space");
  const parked = (await pose()).slice(3, 6);
  assert.ok(parked[1] < 14.8);
  await press("e");
  await page.locator('[data-walking="true"] .place-go').waitFor();
  await press("j");
  await room("lobby");
  await shot("lobby");
  await page.locator(".place-go").click();
  await room("roof");
  await shot("terrace");
  await press("n");
  await shot("terrace-sunset");
  await press("j");
  await room("lobby");
  await page.locator(".place-park").click();
  await room("garage");
  assert.deepEqual((await pose()).slice(3, 6), parked);
  await press("e");
  await page.locator('[data-walking="false"] .place-go').waitFor();
  await press("Escape");
  await room("");
  assert.deepEqual((await pose()).slice(0, 7), start);

  // start on the mapped road beside the ferry so the test needn't automate steering through downtown.
  await page.evaluate(async () => {
    const { startGrid } = await import("/deck/drive-controls.js");
    startGrid({ x: -53.11, z: -1179.74, heading: -0.45 });
  });
  await page.locator(".place-go:disabled").waitFor({ timeout: 10000 });
  await world.focus();
  await press("e");
  await page.locator(".place-go:enabled").waitFor();
  const quay = (await pose()).slice(0, 7);
  // failure on the water must leave the player at the same dock, able to board again.
  await page.route("**/deck/region-0.webp", route => route.fulfill({ status: 503 }), { times: 1 });
  await press("j");
  const loading = page.locator(".aerial-loading");
  await loading.locator(".aerial-retry").waitFor();
  await loading.getByRole("button", { name: "Back to street" }).click();
  await page.waitForFunction(() => document.querySelector("[data-testid=room]").textContent === "");
  assert.deepEqual((await pose()).slice(0, 7), quay);
  await press("j");
  await room("island");
  await shot("crossing");
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => Number(document.querySelector("[data-testid=city-pose]").textContent.split(",")[1]) < 23.5,
  );
  await page.keyboard.up("w");
  await shot("island");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("island-portrait");
  await page.locator(".place-back").click();
  await room("");
  assert.deepEqual((await pose()).slice(0, 7), quay);
  assert.deepEqual(errors, []);
  console.log("Garage, lobby, rooftop, ferry and return trips passed");
} finally {
  await browser.close();
}
