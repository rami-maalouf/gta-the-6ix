// bun hosting/check-flight.mjs <local wrangler origin> [screenshot directory]
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { isLocal, signInLocally } from "./check-login.mjs";

const [address, shots] = process.argv.slice(2);
const { origin } = new URL(address);
assert(isLocal(origin), "flight checks require a local worker");
const root = process.env.WEBKIT_ROOT;
const browser = await webkit.launch(root ? { executablePath: join(root, "pw_run.sh") } : {});
try {
  if (shots) await mkdir(shots, { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 874, height: 402 },
    deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  });
  page.setDefaultTimeout(15000);
  const problems = [];
  const assets = new Set();
  page.on("crash", () => problems.push("WebKit crashed"));
  page.on("websocket", socket => {
    if (new URL(socket.url()).pathname === "/drive") problems.push("unexpected multiplayer connection");
  });
  page.on("pageerror", e => problems.push(e.message));
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/deck/")) {
      assets.add(pathname);
      if (response.status() >= 400) problems.push(response.status() + " " + pathname);
    }
  });
  await page.addInitScript(() => {
    window.lostContext = false;
    document.addEventListener("webglcontextlost", () => { window.lostContext = true; }, true);
  });
  const shot = async name => {
    if (shots) await page.screenshot({ path: join(shots, name + ".jpg"), quality: 90, scale: "css" });
  };
  await page.goto(origin + "/play/", { waitUntil: "domcontentloaded" });
  try {
    await signInLocally(page);
  } catch {
    throw Error("failed to sign in with simulated email");
  }
  await page.locator("#drive").tap();
  await page.locator(".connect-pad").waitFor({ state: "attached", timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 90000 });
  const tap = id => page.getByTestId(id).tap();
  const flight = active => page.waitForFunction(expected =>
    document.querySelector("[data-testid=world]")?.dataset.flight === String(expected), active);
  const jet = expected => page.waitForFunction(type =>
    Number(document.querySelector("[data-testid=flight]")?.textContent.split(",")[11]) === type, expected);
  const rendered = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const detail = async visible => {
    await page.waitForFunction(visible => {
      const state = document.querySelector(".road-view").dataset;
      return +state.sceneryPending === 0 && +state.sceneryErrors === 0 &&
        (visible ? +state.sceneryTiles > 0 : +state.sceneryTiles === 0);
    }, visible);
    const bytes = Number(await page.locator(".road-view").getAttribute("data-scenery-bytes"));
    assert(visible ? bytes > 0 && bytes <= 16 * 1024 * 1024 : bytes === 0);
  };

  await detail(true);
  await page.getByTestId("world").focus();
  await page.keyboard.down("w");
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=city-pose]").textContent.split(",")[7]) > 8);
  await page.keyboard.up("w");
  await shot("driving");
  for (const path of assets) {
    assert.doesNotMatch(path, /\/(region[.-]|airports\.json|aircraft\.js|airfield\.js|air-traffic\.js|flight-clouds[.])/);
  }
  for (let i = 0; i < 3; i++) {
    const start = Date.now();
    await tap("plane");
    await flight(true);
    await rendered();
    console.log("street to flight", i + 1, Date.now() - start, "ms");
    if (i === 0) {
      await shot("runway");
      await tap("pearson");
      await jet(1);
      await detail(false);
      await rendered();
      await shot("pearson");
      await page.locator(".camera").tap();
      await page.locator('.road-view[data-camera="driver"]').waitFor();
      await rendered();
      await shot("cockpit");
      await tap("bishop");
      await jet(0);
      await tap("approach");
      await page.waitForFunction(() => Number(document.querySelector("[data-testid=flight]").textContent.split(",")[1]) > 10);
      await rendered();
      await shot("approach");
    }
    await tap("plane");
    await flight(false);
    await rendered();
    await detail(true);
    assert.equal(await page.evaluate(() => window.lostContext), false);
    assert.deepEqual(problems, []);
  }
  for (const i of [0, 1]) {
    assert(assets.has(`/deck/region-${i}-mobile.webp`));
    assert(!assets.has(`/deck/region-${i}.webp`));
  }
  for (const car of ["vector-gt", "realistic-modern-car", "red-crossover-suv"]) {
    assert(assets.has(`/deck/mobile/${car}.glb`));
    assert(!assets.has(`/deck/${car}.glb`));
  }
  assert(!assets.has("/deck/bremner.glb"));
  console.log("mobile assets, drive, both airports, cockpit, approach, detail eviction and street returns passed");
} finally {
  await browser.close();
}
