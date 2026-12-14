// bun hosting/ocs/check.mjs [site-origin] [screenshot-directory]
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, webkit } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";

const local = "http://127.0.0.1:9182";
const [address = local, shots] = process.argv.slice(2);
const origin = new URL(address).origin;
if (shots) await mkdir(shots, { recursive: true });

async function check(browser, device, width, height) {
  const mobile = device === "phone";
  const page = await browser.newPage({
    viewport: { width, height }, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block",
  });
  page.setDefaultTimeout(10000);
  const requestCity = "Lisbon, Portugal";
  const email = "ocs-" + device + "@example.org";
  const problems = [];
  const submissions = [];
  const artwork = new Set();
  let globeRequests = 0;
  page.on("request", request => {
    const { pathname } = new URL(request.url());
    const image = pathname.match(/^\/media\/(cities|calgary|toronto-day)\./);
    if (image) artwork.add(image[1]);
    if (/^\/globe\..*js$/.test(pathname)) globeRequests++;
  });
  page.on("pageerror", error => problems.push(error.message));
  page.on("response", response => {
    if (response.status() >= 400 && ["document", "script", "stylesheet", "font", "image"].includes(response.request().resourceType())) {
      problems.push(response.status() + " " + response.url());
    }
  });

  // allow real writes only to the local test worker, with no redirect hops.
  await page.context().route("**/*", async route => {
    const request = route.request();
    if (["GET", "HEAD"].includes(request.method())) return route.continue();
    // keep synthetic page views out of cloudflare web analytics.
    const url = new URL(request.url());
    if (request.method() === "POST" && url.origin === origin && /^\/cdn-cgi\/rum\/?$/.test(url.pathname)) {
      return route.fulfill({ status: 204 });
    }
    const api = new URL(page.url()).origin + "/api/cities";
    if (request.method() !== "POST" || request.url() !== api || !request.headers()["content-type"]?.startsWith("application/json")) {
      problems.push("blocked unexpected " + request.method() + " " + request.url());
      return route.abort();
    }
    const body = request.postDataJSON();
    submissions.push(body);
    if (origin !== local || api !== local + "/api/cities") return route.fulfill({ status: 204 });
    if (body.email !== email || body.city !== requestCity || body.consent !== true || body.website !== "") {
      problems.push("blocked invalid local submission");
      return route.abort();
    }
    const response = await route.fetch({ maxRedirects: 0 });
    if (response.status() !== 204) problems.push("waitlist returned " + response.status());
    return route.fulfill({ status: response.status() === 204 ? 204 : 503 });
  });

  async function inspect(state, capture = true) {
    const overflow = await page.evaluate(async () => {
      await document.fonts.ready;
      return [document.documentElement, ...document.querySelectorAll("dialog[open]")]
        .filter(el => el.scrollWidth > el.clientWidth || el.scrollWidth > innerWidth)
        .map(el => [el.id || el.tagName, el.scrollWidth, el.clientWidth]);
    });
    assert.deepEqual(overflow, [], device + " " + state + " overflows horizontally");
    assert.deepEqual(problems, []);
    if (shots && capture) await page.screenshot({
      path: join(shots, device + "-" + state + ".png"), animations: "disabled",
    });
  }

  const dialog = page.locator("#city-waitlist");
  const form = dialog.locator("form");
  const submit = form.locator('button[type="submit"]');
  const consent = form.locator('[name="consent"]');
  async function expectCity(hash, value) {
    await form.waitFor();
    assert.equal(new URL(page.url()).hash, hash);
    assert.equal(await form.locator('[name="destination"]:checked').inputValue(), value);
  }
  async function invalid(field) {
    await submit.click();
    assert.equal(await form.locator('[name="' + field + '"]').getAttribute("aria-invalid"), "true");
    assert.match(await form.locator(".city-error").innerText(), /\S/);
  }
  async function dismiss(target) {
    await page.keyboard.press("Escape");
    await target.waitFor({ state: "hidden" });
  }
  async function expectCards() {
    await page.waitForFunction(() => [...document.querySelectorAll(".destinations .city-art")]
      .every(card => getComputedStyle(card).backgroundImage.startsWith("url(")));
    await page.evaluate(() => {
      const urls = new Set([...document.querySelectorAll(".destinations .city-art")]
        .map(card => getComputedStyle(card).backgroundImage.slice(4, -1).replace(/^["']|["']$/g, "")));
      return Promise.all([...urls].map(src => {
        const image = new Image();
        image.src = src;
        return image.decode();
      }));
    });
    assert.deepEqual([...artwork].sort(), ["calgary", "cities", "toronto-day"]);
  }

  await page.goto(origin);
  await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())));
  const globe = page.locator("#globe");
  await page.locator(".model.ready").waitFor();
  assert.equal(artwork.size, 0, "offscreen cards downloaded on first paint");
  const lighting = page.locator("#lighting");
  const action = page.locator("#action");
  const regional = (await page.locator("#account").count()) > 0;
  const routes = ["toronto","new-york","calgary","san-francisco","dubai","beirut"];
  assert.equal(await lighting.getAttribute("aria-pressed"), "false");
  assert.equal(await action.getAttribute("href"), origin + "/toronto");
  await inspect("home");
  await lighting.click();
  assert.equal(await lighting.getAttribute("aria-pressed"), "true");
  await inspect("night");
  await lighting.click();
  await page.evaluate(() => {
    const tour = document.querySelector(".tour");
    scrollTo(0, (tour.offsetHeight - tour.firstElementChild.offsetHeight) / 5);
  });
  await page.waitForSelector('.stage[data-city="New York"]');
  await globe.press("ArrowRight");
  await page.waitForSelector('.stage[data-city="Calgary"]');
  for (const [index, slug] of routes.entries()) {
    const button = page.locator(".stops button").nth(index);
    await button.click();
    await page.waitForFunction(i => document.querySelectorAll(".stops button")[i].getAttribute("aria-current") === "true", index);
    const href = regional || index === 0 ? "/" + slug : "#" + slug;
    assert.equal(await action.getAttribute("href"), origin + "/" + href.replace(/^\//,""));
    assert.equal(await page.locator(".destinations a").nth(index).getAttribute("href"), href);
    await inspect(slug, false);
  }
  await page.locator("#forward").click();
  await page.waitForSelector('.stage[data-city="Toronto"]');
  await page.locator(".marker").waitFor();
  const box = await globe.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - box.width * .37, y, {steps:4});
  await page.mouse.up();
  await page.locator(".marker").waitFor({state:"hidden"});
  await page.locator("#prev").click();
  await page.waitForSelector('.stage[data-city="Beirut"]');
  await page.locator(".marker").waitFor();
  await inspect("beirut");
  await expectCards();
  await page.locator("#forward").click();

  await page.locator("#watch").click();
  await page.locator("#trailer[open]").waitFor();
  assert.equal(await page.locator("#trailer video").count(), 1);
  await inspect("trailer", false);
  await dismiss(page.locator("#trailer"));

  if (!regional) {
    await page.locator('.destinations a[href="#calgary"]').click();
    await expectCity("#calgary", "Calgary");
    await inspect("city");
    await dismiss(dialog);
  }
  for (const duplicate of [false,true]) {
    await page.locator('.request[href="#request"]').click();
    await form.waitFor();
    if (!regional) await expectCity("#request","other");
    assert.equal(await consent.isChecked(),false);
    if (!duplicate) {
      await inspect("custom");
      await invalid("city");
    }
    await form.locator('[name="city"]').fill(requestCity);
    if (!duplicate) await invalid("email");
    await form.locator('[name="email"]').fill(email);
    if (!duplicate) {
      await invalid("consent");
      assert.equal(submissions.length, 0);
      await inspect("error");
    }
    await consent.check();
    await submit.click();
    const success = dialog.locator(".city-success");
    await success.waitFor();
    assert.match(await success.textContent(), /Lisbon/);
    assert.equal(await form.isVisible(), false);
    if (!duplicate) await inspect("success");
    await dismiss(dialog);
  }

  const expected = { city: requestCity, email, consent: true, website: "" };
  assert.deepEqual(submissions, [expected, expected]);

  // check a direct link on a fresh document, without relying on tour scroll.
  await page.goto("about:blank");
  artwork.clear();
  await page.goto(origin + "/#next");
  await expectCards();
  await inspect("cards");

  await page.goto("about:blank");
  await page.emulateMedia({ reducedMotion:"reduce" });
  artwork.clear();
  await page.goto(origin);
  await page.locator(".model.ready").waitFor();
  await globe.press("ArrowRight");
  await page.waitForSelector('.stage[data-city="New York"]');
  assert.equal(artwork.size, 0);
  await inspect("reduced");

  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type === "webgl2" ? null : getContext.call(this, type, ...args);
    };
  });
  const before = globeRequests;
  await page.emulateMedia({ reducedMotion:"no-preference" });
  await page.reload();
  await page.locator(".stage.still").waitFor();
  assert.equal(globeRequests, before);
  assert.equal(await globe.isVisible(), false);
  assert.equal(artwork.size, 0);
  await inspect("poster");
  await page.locator('nav [href="#next"]').click();
  await expectCards();
  await page.close();
  console.log(device + " passed with " + (origin === local ? "local" : "simulated") + " submissions");
}

const browser = await (process.env.BROWSER === "webkit" ? webkit : chromium).launch();
try {
  await check(browser, "desktop", 1440, 900);
  await check(browser, "phone", 390, 844);
} finally {
  await browser.close();
}
