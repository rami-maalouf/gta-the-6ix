// run the browser client with local modules and a simulated drive relay.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const kit = process.env.WEBKIT_ROOT;
const browser = process.argv.includes("--webkit")
  ? await webkit.launch(kit ? { executablePath: join(kit, "pw_run.sh") } : {})
  : await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/play/") return route.fulfill({ contentType: "text/html", body: `
      <link rel="stylesheet" href="/deck/city.css"><link rel="stylesheet" href="/online.css">
      <div class="road-view"></div>` });
    if (path === "/online.js" || path === "/online.css") return route.fulfill({ path: join(import.meta.dir, path) });
    if (/^\/deck\/[\w.-]+\.(js|css)$/.test(path)) return route.fulfill({ path: join(import.meta.dir, "..", path) });
    return route.abort();
  });
  let seat, attempts = 0, reject = false;
  await page.routeWebSocket("**/drive", ws => {
    attempts++;
    if (reject) return ws.close();
    seat = ws;
    ws.send(JSON.stringify({ type: "welcome", me: "1", players: [
      { id: "1", name: "Local", color: "#f89349" }, { id: "2", name: "Peer", color: "#a4fae6" },
    ] }));
  });
  await page.clock.install();
  async function start() {
    await page.goto("about:blank");
    attempts = 0;
    await page.goto("https://game.test/play/?start=union&online=1#test");
    await page.evaluate(async () => {
      const { sixOnline } = await import("/online.js");
      const { Scene } = await import("/deck/three.js");
      const view = document.querySelector(".road-view");
      view.addEventListener("drive-solo", () => view.dataset.solo = "true");
      sixOnline({ view, scene: new Scene(), schedule() {}, signal: new AbortController().signal });
    });
    if (!reject) await page.getByText("1 nearby").waitFor();
  }
  async function expectSolo(connections) {
    const notice = page.locator(".online-solo[role=status]");
    await notice.waitFor();
    assert.match(await notice.innerText(), /solo/i);
    assert.equal(page.url(), "https://game.test/play/?start=union&online=0#test");
    assert.equal(await page.locator(".road-view[data-solo]").count(), 1);
    assert.equal(await page.locator(".online-drive").count(), 0);
    await page.evaluate(() => {
      for (const type of ["pagehide", "pageshow"]) window.dispatchEvent(new PageTransitionEvent(type, { persisted: true }));
    });
    await page.clock.fastForward(600000);
    assert.equal(await notice.count(), 0);
    assert.equal(attempts, connections);
  }
  await start();
  seat.send(JSON.stringify({ type: "closed", code: 4004 }));
  await expectSolo(1);
  await start();
  await page.evaluate(() => {
    const pause = document.createElement("dialog");
    document.body.append(pause);
    pause.showModal();
  });
  await seat.close({ code: 4004 });
  await page.locator(".road-view[data-solo]").waitFor();
  await page.clock.fastForward(8000);
  assert.equal(await page.locator(".online-solo").count(), 0);
  await page.locator("dialog").evaluate(dialog => dialog.close());
  await expectSolo(1);
  for (const [code, label] of [[4001, "Sign in again"], [4002, "Playing in another tab"], [1008, "Offline"]]) {
    await start();
    await seat.close({ code });
    await page.getByText(label).waitFor();
    assert.equal(await page.locator(".online-solo").count(), 0);
  }
  reject = true;
  await start();
  await page.getByText("Reconnecting").waitFor();
  for (const ms of [1000, 2000, 4000, 8000]) await page.clock.runFor(ms);
  await expectSolo(5);
  assert.deepEqual(errors, []);
  console.log("solo fallback preserves the scene, stops retries and respects sign-out and seat replacement");
} finally {
  await browser.close();
}
