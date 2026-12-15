// run against the local exact web game. set webkit_root to also test touch in webkit.
import assert from "node:assert/strict";
import { chromium, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const errors = [];

async function openGame(browser, touch = false) {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1440, height: 820 };
  const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const requests = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.endsWith(".mp3")) requests.push(req.url());
  });
  await page.addInitScript(() => {
    // the live synth loops two seconds of noise. count the longer field recordings separately.
    window.streetLoops = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = start.apply(this, args);
      if (this.loop && this.buffer?.duration > 5) window.streetLoops++;
      return result;
    };
    // tap the game's final mix in parallel, leaving the real speaker path intact.
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination) {
        const meter = this.context.createAnalyser();
        meter.fftSize = 4096;
        connect.call(this, meter);
        const samples = new Float32Array(meter.fftSize);
        window.rms = () => {
          if (meter.context.state !== "running") return 0;
          meter.getFloatTimeDomainData(samples);
          return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
        };
      }
      return connect.call(this, destination, ...args);
    };
  });
  await page.goto(url);
  await ready(page);
  assert.deepEqual(requests, [], "no music downloads before player input");
  return page;
}

async function ready(page) {
  await page.locator(".fm-toggle").waitFor({ timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 60000 });
}

function playing(page, track) {
  return page.waitForFunction(
    (file) => {
      const audio = document.querySelector(".car-radio.on-air audio");
      return (
        audio?.currentSrc.endsWith(file) && !audio.paused && audio.currentTime > 0.25 && window.rms() > 0.001
      );
    },
    "/" + track + ".mp3",
  );
}

function quiet(page) {
  return page.waitForFunction(
    () => document.querySelector(".car-radio audio").paused && window.rms() < 0.0001,
  );
}

async function resumeDrive(page) {
  // headless tabs stay visible. exercise the same visibility handlers as a tab switch.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });
  await quiet(page);
  const ticks = Number(await page.getByTestId("ticks").textContent());
  await page.evaluate(() => {
    delete document.hidden;
    delete document.visibilityState;
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });
  await playing(page, "afterhours-1");
  // a stationary vehicle can sleep until the next input.
  await drive(page);
  await page.waitForFunction(
    before => Number(document.querySelector("[data-testid=ticks]").textContent) > before,
    ticks,
    { timeout: 5000 },
  );
}

async function drive(page) {
  await page.getByTestId("world").focus();
  await page.keyboard.down("w");
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=speed]").textContent) > 8);
  await page.keyboard.up("w");
}

async function streetAmbience(page) {
  const sound = page.locator(".tools .sound");
  const player = page.locator(".car-radio audio");
  const position = await player.evaluate((audio) => audio.currentTime);
  await page.keyboard.press("e");
  await page.locator('[data-walking="true"]').waitFor();
  await page.waitForFunction(() => window.streetLoops === 1);
  // let the door and engine decay, then sample separate windows while standing still.
  for (const delay of [800, 250, 250]) {
    await page.waitForTimeout(delay);
    assert.equal(await page.getByTestId("speed").textContent(), "0");
    assert((await page.evaluate(() => window.rms())) > 0.0003, "expected sustained street ambience");
  }
  await sound.click();
  await quiet(page);
  await sound.click();
  await page.waitForFunction(() => window.rms() > 0.0003);
  const evening = page.waitForResponse("**/ambience/night.mp3");
  await page.keyboard.press("n");
  assert((await evening).ok());
  await page.waitForFunction(() => window.streetLoops === 2);
  await page.keyboard.press("n");
  await page.locator(".daylight span").filter({ hasText: "23:00" }).waitFor();
  await page.keyboard.press("e");
  await page.locator(".fm-toggle").waitFor();
  assert(await player.evaluate((audio, time) => audio.paused && audio.currentTime === time, position));
  console.log("stationary street ambience, mute and unmute with the radio off passed");
}

async function desktop(browser) {
  const page = await openGame(browser);
  const sound = page.locator(".tools .sound");
  const effects = page.locator('.fm-panel input[name="effects"]');
  const music = page.locator('.fm-panel input[name="music"]');
  await drive(page);
  await playing(page, "afterhours-1");
  await resumeDrive(page);
  await page.locator(".fm-toggle").click();
  await effects.press("Home");
  await music.press("Home");
  await quiet(page);
  await music.press("End");
  await playing(page, "afterhours-1");
  await page.locator('.fm-stations [data-station="1"]').click();
  await playing(page, "junction-1");
  await page.locator(".fm-skip").click();
  await playing(page, "junction-2");
  // let the browser reach the end and dispatch its own ended event.
  await page.locator(".car-radio audio").evaluate((audio) => {
    audio.currentTime = audio.duration - 0.5;
  });
  await playing(page, "junction-1");
  await music.press("Home");
  await quiet(page);
  await effects.press("End");
  await page.waitForFunction(() => document.querySelector(".car-radio audio").paused && window.rms() > 0.001);
  await effects.press("Home");
  await music.press("End");
  await page.locator(".fm-close").click();
  await playing(page, "junction-1");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Paused" }).waitFor();
  await quiet(page);
  await page.keyboard.press("Escape");
  await playing(page, "junction-1");
  await sound.click();
  await quiet(page);
  await page.reload();
  await ready(page);
  await drive(page);
  assert.equal(await page.locator(".car-radio audio").getAttribute("src"), null);
  assert.equal(await sound.getAttribute("aria-pressed"), "false");
  assert.equal(await effects.inputValue(), "0");
  assert.equal(await music.inputValue(), "100");
  await sound.click();
  await playing(page, "junction-1");
  await page.close();
  console.log(
    "driving, isolated music and effects, tuning, skip, natural advance, pause, mute and saved preferences passed",
  );

  const fresh = await openGame(browser);
  await fresh.locator(".tools .sound").click();
  await playing(fresh, "afterhours-1");
  await fresh.keyboard.press("[");
  await playing(fresh, "club-1");
  await fresh.keyboard.press("]");
  await playing(fresh, "afterhours-1");
  await fresh.locator(".fm-toggle").click();
  for (const [station, file] of [
    [3, "mixtape-1"],
    [4, "boombap-1"],
    [5, "dub-1"],
    [6, "lounge-1"],
    [7, "club-1"],
  ]) {
    await fresh.locator(`.fm-stations [data-station="${station}"]`).click();
    await playing(fresh, file);
  }
  await fresh.locator(".fm-toggle").click();
  const regional = await fresh.locator(".journey-open").count() > 0;
  const shortcut = regional ? "Shift+O" : "O";
  assert.equal(await fresh.locator(".fm-toggle").getAttribute("aria-keyshortcuts"), shortcut);
  if (regional) {
    await fresh.keyboard.press("o");
    await fresh.locator(".journey[open]").waitFor();
    assert.equal(await fresh.locator(".fm-panel").isVisible(), false);
    await fresh.keyboard.press("Escape");
    await fresh.locator(".journey").waitFor({ state: "hidden" });
  }
  await fresh.keyboard.press(regional ? "Shift+o" : "o");
  await fresh.locator(".fm-panel").waitFor();
  await fresh.locator(".fm-power").click();
  await fresh.waitForFunction(
    () => document.querySelector(".car-radio audio").paused && window.rms() > 0.001,
  );
  await fresh.keyboard.press("Escape");
  await streetAmbience(fresh);
  await fresh.keyboard.press("]");
  await playing(fresh, "afterhours-1");
  const player = fresh.locator(".car-radio audio");
  const dial = fresh.locator(".fm-toggle");
  for (const key of ["e", "f"]) {
    const position = await player.evaluate((audio) => audio.currentTime);
    await fresh.keyboard.press(key);
    await dial.waitFor({ state: "hidden" });
    await fresh.waitForFunction(() => document.querySelector(".car-radio audio").paused);
    await fresh.keyboard.press(key);
    await dial.waitFor();
    await playing(fresh, "afterhours-1");
    assert((await player.evaluate((audio) => audio.currentTime)) >= position);
  }
  await fresh.close();
  console.log("first sound click, station keys, radio power and returning from walking and flight passed");
}

for (const engine of process.env.WEBKIT_ROOT ? [chromium, webkit] : [chromium]) {
  const browser = await engine.launch(
    engine === chromium
      ? { channel: "chromium" }
      : { executablePath: process.env.WEBKIT_ROOT + "/pw_run.sh" },
  );
  try {
    if (engine === chromium) await desktop(browser);
    const page = await openGame(browser, true);
    const { x, y, width } = await page.getByTestId("drive").boundingBox();
    await page.touchscreen.tap(x + width / 2, y + 10);
    await playing(page, "afterhours-1");
    await resumeDrive(page);
    await page.waitForFunction(() => window.streetLoops === 1);
    await page.locator(".fm-toggle").tap();
    await page.locator('.fm-stations [data-station="2"]').tap();
    await playing(page, "islands-1");
    const panel = await page.locator(".fm-panel").boundingBox();
    const speed = await page.getByTestId("speed").boundingBox();
    assert(panel.y + panel.height < speed.y, "radio must clear the speedometer");
    console.log(engine.name(), "touch driving, station change and tuner layout passed");
  } finally {
    await browser.close();
  }
  assert.deepEqual(errors, []);
}
