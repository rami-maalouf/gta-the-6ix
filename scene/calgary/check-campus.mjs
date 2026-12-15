// exercise the packaged city, including the mobile atlas and the walk off university court.
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const mobile = process.argv.includes("--phone");
const browser = await chromium.launch({
  args: ["--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
});
const page = await browser.newPage(
  mobile
    ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }
    : { viewport: { width: 1600, height: 900 } },
);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const world = page.getByTestId("world");
const data = JSON.parse(
  new TextDecoder().decode(
    Bun.gunzipSync(await Bun.file(join(import.meta.dir, "region/world.json.gz")).bytes()),
  ),
);
async function shot(id) {
  await page.waitForTimeout(800);
  assert.deepEqual(errors, []);
  if (process.env.SHOTS)
    await page.screenshot({ path: join(process.env.SHOTS, (mobile ? "phone-" : "") + id + ".png") });
}
async function select(name) {
  if (mobile) {
    await page.locator(".quick-menu").tap();
    await page.locator('.city-menu [data-item="atlas"]').tap();
  } else await page.locator(".journey-open").click();
  await page.locator(".journey-pick select").selectOption({ label: name });
}
try {
  await page.goto("http://127.0.0.1:8815/");
  await page.locator(".journey-open").waitFor({ state: "attached", timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 60000 });
  const main = "University of Calgary";
  for (const name of data.campus.stops) {
    await select(name);
    if (name === main) await shot("atlas");
    await page.locator('.journey [data-do="drive"]')[mobile ? "tap" : "click"]();
    const [x, z, heading] = data.driveStarts[name];
    await page.waitForFunction(
      ([x, z, heading]) => {
        const [a, b, h] = document
          .querySelector('[data-testid="city-pose"]')
          .textContent.split(",")
          .map(Number);
        return Math.hypot(a - x, b - z) < 0.25 && Math.cos(h - heading) > 0.999;
      },
      [x, z, heading],
    );
    await shot(name);
    console.log(name, (await page.getByTestId("city-pose").textContent()).slice(0, 58));
    if (mobile) break;
    if (name === main) {
      await world.focus();
      await page.keyboard.press("e");
      await page.keyboard.down("w");
      try {
        await page.waitForFunction(
          () => {
            const [a, b, , , , , walking] = document
              .querySelector('[data-testid="city-pose"]')
              .textContent.split(",")
              .map(Number);
            return walking === 1 && a < -3400 && b < 4686;
          },
          null,
          { timeout: 35000 },
        );
      } finally {
        await page.keyboard.up("w");
        await shot("walk");
      }
    }
  }
  await select(main);
  await page.locator('.journey [data-do="cruise"]')[mobile ? "tap" : "click"]();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="flight"]').textContent.split(",")[9] === "2",
  );
  const [x, , z, h] = (await page.getByTestId("flight").textContent()).split(",").map(Number);
  const [, a, b] = data.places.find(([name]) => name === main);
  assert.ok(
    Math.cos(h) < -0.99 && b - z > 1500 && Math.abs(a - x) < 10,
    "campus should lie ahead of the plane",
  );
  await shot("flyover");
} finally {
  await browser.close();
}
