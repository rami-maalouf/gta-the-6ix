// run against one or more local exact city builds. set webkit_root for touch webkit.
import assert from "node:assert/strict";
import { chromium, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const urls = process.argv.slice(2);
if (!urls.length) urls.push("http://127.0.0.1:8765/");
const phone = [[320, 568], [350, 720], [375, 812], [390, 844], [430, 932], [480, 320], [568, 320], [667, 375], [768, 1024], [852, 393]];
const desktop = [[800, 600], [970, 540], [1111, 680], [1280, 720], [1321, 768], [1440, 900]];

async function layout(page, width, height) {
  await page.setViewportSize({ width, height });
  // give the minimap and the renderer time to update after a rotation.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const issues = await page.evaluate(() => {
    const problems = [];
    const name = el => el?.className || el?.dataset.testid || el?.textContent || "viewport";
    const buttons = [...document.querySelectorAll('[data-testid="world"] :is(button, a, [data-testid="dashboard"])')]
      .filter(el => el.offsetWidth && getComputedStyle(el).visibility === "visible");
    for (const [i, el] of buttons.entries()) {
      const box = el.getBoundingClientRect();
      if (box.left < -1 || box.top < -1 || box.bottom > innerHeight + 1 || box.right > innerWidth + 1)
        problems.push(name(el) + " offscreen");
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (!el.contains(top) && el.matches("button:enabled, a")) problems.push(name(el) + " blocked by " + name(top));
      for (const other of buttons.slice(i + 1)) {
        const b = other.getBoundingClientRect();
        if (Math.min(b.right, box.right) - Math.max(b.x, box.x) > 1 &&
            Math.min(b.bottom, box.bottom) - Math.max(b.y, box.y) > 1)
          problems.push(name(el) + " overlaps " + name(other));
      }
    }
    return problems;
  });
  return issues.map(message => width + "x" + height + " " + message);
}

async function check(browser, url, touch) {
  const errors = [];
  const page = await browser.newPage({ hasTouch: touch, isMobile: touch });
  page.setDefaultTimeout(6000);
  page.on("pageerror", error => errors.push(error.message));
  const menu = page.locator(".city-menu");
  const world = page.getByTestId("world");
  const trigger = page.locator(".quick-menu");
  const press = key => page.keyboard.press(key);
  const click = el => touch ? el.tap() : el.click();
  const item = name => menu.locator('[data-item="' + name + '"]');
  async function open() {
    await click(trigger);
    await menu.waitFor();
    assert(await world.evaluate(el => el.hasAttribute("data-paused")));
  }
  async function action(name) {
    await open();
    await click(item(name));
    await menu.waitFor({ state: "hidden" });
  }
  async function back() {
    await press("Escape");
    await trigger.waitFor();
    assert.equal(await page.locator("dialog[open]").count(), 0);
    assert(!await world.evaluate(el => el.hasAttribute("data-paused")));
  }
  try {
    await page.goto(url, { timeout: 60000 });
    await trigger.waitFor({ timeout: 90000 });
    await page.locator(".loading").waitFor({ state: "detached", timeout: 90000 });
    const city = await world.getAttribute("data-city");
    const sizes = touch ? phone : desktop;
    console.log(city, touch ? "touch" : "keyboard");
    for (const [width, height] of sizes) {
      errors.push(...await layout(page, width, height));
      await open();
      assert(await menu.locator("h2").textContent());
      assert(await menu.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
      assert(await menu.locator(".menu-grid").evaluate(el =>
        el.clientWidth >= el.scrollWidth && el.clientHeight > 44 &&
        [...el.children].every(button => button.scrollWidth <= button.clientWidth && button.offsetHeight >= 44)
      ), "menu tile overflow at " + width + "x" + height);
      await click(menu.locator(".menu-close"));
      assert(await world.evaluate(el => el === document.activeElement));
    }
    assert.deepEqual(errors, [], "road controls in " + city + " " + errors.join(", "));
    if (!touch) {
      await press("o");
      if (await page.locator(".journey-open").count()) await back();
      else {
        await page.locator(".fm-panel").waitFor();
        await press("/");
        await menu.waitFor();
        await click(item("weather"));
        await page.locator(".time-panel").waitFor();
        await back();
        assert.equal(await page.locator(".fm-panel").isVisible(), false);
      }
      for (let i = 0; i < 5; ++i) {
        await press("/");
        await menu.waitFor();
        await press("ArrowRight");
        assert(await item("races").evaluate(el => el === document.activeElement));
        await press("ArrowLeft");
        await press("ArrowDown");
        await press("ArrowUp");
        assert(await item("map").evaluate(el => el === document.activeElement));
        await press(i % 2 ? "/" : "Escape");
        await menu.waitFor({ state: "hidden" });
      }
    } else {
      await open();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.touchscreen.tap(3, 3);
      await menu.waitFor({ state: "hidden" });
    }
    for (const [name, selector] of [
      ["weather", ".time-panel"], ["radio", ".fm-panel"], ["garage", ".garage"],
      ["races", ".event-picker"], ["map", '.atlas[aria-expanded="true"]'],
      ["controls", ".controller-panel"], ["pause", ".game-pause"],
    ]) {
      await action(name);
      const panel = page.locator(selector);
      await panel.waitFor();
      await back();
      await panel.waitFor({ state: "hidden" });
    }
    if (await page.locator(".journey-open").count()) {
      await action("atlas");
      await page.locator("dialog.journey[open]").waitFor();
      await back();
    } else if (await page.locator(".transit").count()) {
      await action("transit");
      await page.locator("[data-transit]").first().waitFor();
      await back();
    }
    await action("car");
    await page.locator('[data-walking="true"]').first().waitFor();
    for (const [w, h] of sizes) errors.push(...await layout(page, w, h));
    assert.deepEqual(errors, [], "walking controls in " + city + " " + errors.join(", "));
    await open();
    assert.equal(await item("garage").count(), 0);
    assert(await item("camera").isVisible());
    await click(item("car"));
    await page.locator('[data-walking="true"]').first().waitFor({ state: "hidden" });
    await page.locator('.road-view[data-camera="chase"]').waitFor();
    await action("camera");
    await page.locator(".road-view[data-cabin]").waitFor();
    await action("camera");
    await page.locator(".road-view[data-cabin]").waitFor({ state: "detached" });
    await action("fly");
    await page.locator('[data-flight="true"]').first().waitFor();
    for (const [w, h] of sizes) errors.push(...await layout(page, w, h));
    await click(page.getByTestId("plane"));
    await trigger.waitFor();
    assert.deepEqual(errors, [], "flight controls in " + city + " " + errors.join(", "));
  } finally {
    await page.close();
  }
}

for (const engine of process.env.WEBKIT_ROOT ? [chromium, webkit] : [chromium]) {
  const browser = await engine.launch(engine === chromium ? { channel: "chromium" } :
    { executablePath: process.env.WEBKIT_ROOT + "/pw_run.sh" });
  try {
    for (const url of urls) {
      if (engine === chromium) await check(browser, url, false);
      await check(browser, url, true);
    }
  } finally {
    await browser.close();
  }
}
