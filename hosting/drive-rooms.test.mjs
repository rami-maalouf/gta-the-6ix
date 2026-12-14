import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sockets = new Set();
const pose = {
  x: 21.745, z: -268.604, heading: -0.47884, carX: 21.745, carZ: -268.604, carHeading: -0.47884,
  walking: false, speed: 18.23, steering: -0.2, slip: 0.13, impact: 0, rpm: 4800, gear: 2,
  throttle: 0.8, brake: 0, roadY: 11.35, roadPitch: -0.056,
};
let dir, worker, base;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "drive-rooms-"));
  const reservation = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const port = String(reservation.port);
  base = "http://127.0.0.1:" + port;
  await reservation.stop(true);
  await mkdir(join(dir, "hosting"));
  await mkdir(join(dir, "deck"));
  for (const path of [
    "hosting/drive-rooms.js", "hosting/drive-budget.js", "hosting/district.js", "hosting/neighborhood.js", "deck/vehicle-options.js",
  ]) {
    await copyFile(join(import.meta.dir, "..", path), join(dir, path));
  }
  // only this loopback fixture accepts identity headers directly and can advance deadlines.
  await Bun.write(join(dir, "fixture.mjs"), `
    import { DriveRooms as Relay } from "./hosting/drive-rooms.js";
    import { DriveDistrict as District } from "./hosting/district.js";
    export class DriveDistrict extends District {
      resetUsage() { this.ctx.storage.sql.exec("DELETE FROM drive_usage"); }
    }
    export class DriveRooms extends Relay {
      async count() {
        if (this.failedReports > 0) {
          this.failedReports--;
          throw Error("simulated reporting outage");
        }
        return super.count();
      }
      async reserve(id) {
        if (this.hold) await new Promise(resolve => { this.resume = resolve; });
        return super.reserve(id);
      }
      async fetch(req) {
        const path = new URL(req.url).pathname;
        if (path === "/lose-report") {
          this.failedReports = 1;
          this.nextCount = 0;
          this.schedule(0);
          return new Response(null, { status: 204 });
        }
        if (path === "/missed") return new Response(null, { status: this.misses ? 204 : 404 });
        if (path === "/empty") return new Response(null, { status: this.clients.size ? 409 : 204 });
        if (path === "/exhaust" || path === "/reset") {
          const presence = this.env.DISTRICTS.getByName("toronto:presence");
          if (path === "/exhaust") {
            await presence.population("fixture", [], { requests: 80000000, hostMs: 0, messages: 0 });
          } else await presence.resetUsage();
          return new Response(null, { status: 204 });
        }
        if (path === "/hold") {
          this.hold = true;
          return new Response(null, { status: 204 });
        }
        if (path === "/pending") return new Response(null, { status: this.resume ? 204 : 404 });
        if (path === "/release") {
          this.hold = false;
          this.resume();
          return new Response(null, { status: 204 });
        }
        if (path === "/idle" || path === "/refresh") {
          for (const { driver } of this.clients.values()) {
            if (driver.account === req.headers.get("X-Player-Id")) driver[path.slice(1)] = Date.now() - 1;
          }
          await this.alarm();
          return new Response(null, { status: 204 });
        }
        if (path === "/restore") {
          this.clients.clear();
          this.accounts.clear();
          for (const socket of this.ctx.getWebSockets()) {
            if (socket.readyState === WebSocket.OPEN) this.attach(socket, socket.deserializeAttachment());
          }
          this.schedule(10);
          return new Response(null, { status: 204 });
        }
        return super.fetch(req);
      }
    }
    export default { fetch(req, env) {
      if (new URL(req.url).pathname === "/ready") return new Response("ready");
      return env.DRIVES.getByName(req.headers.get("X-Test-Shard") || "test").fetch(req);
    }};
  `);
  await Bun.write(join(dir, "wrangler.json"), JSON.stringify({
    name: "drive-rooms-test", main: "fixture.mjs", compatibility_date: "2026-06-01",
    durable_objects: { bindings: [
      { name: "DRIVES", class_name: "DriveRooms" },
      { name: "DISTRICTS", class_name: "DriveDistrict" },
    ] },
    migrations: [{ tag: "v1", new_sqlite_classes: ["DriveRooms", "DriveDistrict"] }],
  }));
  worker = Bun.spawn([
    join(import.meta.dir, "node_modules/.bin/wrangler"), "dev", "--local",
    "--ip", "127.0.0.1", "--port", port, "--inspector-port", "0",
    "--show-interactive-dev-session=false", "--log-level", "error",
  ], {
    cwd: dir, env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdout: "ignore", stderr: "inherit",
  });
  for (let i = 0; i < 450 && worker.exitCode === null; i++) {
    const ready = await fetch(base + "/ready").catch(() => null);
    if (ready && await ready.text() === "ready") return;
    await Bun.sleep(100);
  }
  throw Error("local drives worker did not start");
}, 50000);

afterEach(() => {
  for (const socket of sockets) socket.close();
  sockets.clear();
});

afterAll(async () => {
  if (worker) {
    worker.kill();
    await worker.exited;
  }
  if (dir) await rm(dir, { recursive: true, force: true });
});

function shard() {
  const id = crypto.randomUUID();
  async function open(name, account = crypto.randomUUID(), path = "/drive", number) {
    const headers = { "X-Player-Id": account, "X-Driver-Name": name, "X-Test-Shard": id };
    if (number !== undefined) headers["X-Driver-Number"] = String(number);
    const socket = new WebSocket(base.replace("http:", "ws:") + path, { headers });
    sockets.add(socket);
    const messages = new ReadableStream({
      start(controller) {
        socket.onmessage = ({ data }) => controller.enqueue(JSON.parse(data));
        socket.onclose = ({ code }) => {
          controller.enqueue({ type: "close-event", code });
          controller.close();
        };
      },
    }).getReader();
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(Error("upgrade denied"));
    });
    async function next(type, matches = () => true) {
      for (;;) {
        const { value, done } = await messages.read();
        if (done) throw Error("unexpected end of socket");
        if ((!type || value.type === type) && matches(value)) return value;
      }
    }
    const welcome = await next();
    expect(welcome.type).toBe("welcome");
    expect(welcome.nearby).toBe(true);
    expect(JSON.stringify(welcome)).not.toContain(account);
    return {
      account, welcome, next, socket,
      send: (type, data) => socket.send(JSON.stringify({ type, ...data })),
      post: async path => (await fetch(base + path, { method: "POST", headers })).status,
    };
  }
  open.post = async (path, account, name) => {
    const headers = { "X-Test-Shard": id, "X-Player-Id": account };
    if (name !== undefined) headers["X-Driver-Name"] = name;
    return (await fetch(base + path, { method: "POST", headers })).status;
  };
  return open;
}

const at = (x, z = -500) => ({ ...pose, x, z, carX: x, carZ: z });
const has = driver => packet => packet.players.some(p => p.id === driver.welcome.me);
const missing = driver => packet => !has(driver)(packet);
const from = driver => m => m.id === driver.welcome.me;

test("one missed report keeps the drive live, a second switches to solo", async () => {
  const driver = await shard()("West");
  await driver.next("population");
  expect(await driver.post("/lose-report")).toBe(204);
  for (let i = 0; i < 40 && await driver.post("/missed") !== 204; i++) await Bun.sleep(20);
  expect(await driver.post("/missed")).toBe(204);
  driver.send("ping", { echo: 42 });
  expect((await driver.next("pong")).echo).toBe(42);
  expect(await driver.post("/lose-report")).toBe(204);
  expect((await driver.next("closed")).code).toBe(4004);
});

test("exhaustion closes moving and parked drivers on separate hosts and rejects fresh joins", async () => {
  const a = await shard()("Downtown");
  const b = await shard()("Parked");
  a.send("pose", { pose });
  await a.next("population");
  try {
    expect(await a.post("/exhaust")).toBe(204);
    await expect(shard()("Late")).rejects.toThrow("upgrade denied");
    for (const driver of [a, b]) {
      expect((await driver.next("closed")).code).toBe(4004);
      // the client closes on the revocation packet, before the tcp close timeout.
      driver.socket.close();
      expect(await driver.post("/empty")).toBe(204);
    }
  } finally {
    await a.post("/reset");
  }
  expect((await shard()("Fresh")).welcome.type).toBe("welcome");
}, 12000);

async function pendingJoin() {
  const open = shard();
  const account = crypto.randomUUID();
  await open.post("/hold", account);
  const attempt = open("Union", account).catch(() => null);
  let pending;
  for (let i = 0; i < 50; i++) {
    pending = await open.post("/pending", account);
    if (pending === 204) break;
    await Bun.sleep(20);
  }
  expect(pending).toBe(204);
  return { open, account, attempt };
}

test("sign-out cancels a join still waiting for a starting colour", async () => {
  const { open, account, attempt } = await pendingJoin();
  expect(await open.post("/leave", account)).toBe(204);
  await open.post("/release", account);
  expect(await attempt).toBeNull();
});

test("a rename during a join reaches the welcome roster and a parked socket", async () => {
  const { open, account, attempt } = await pendingJoin();
  expect(await open.post("/rename", account, "Queen_6")).toBe(204);
  await open.post("/release", account);
  const a = await attempt;
  expect(a.welcome.players[0].name).toBe("Queen_6");
  expect(await open.post("/rename", account, "Queen_7")).toBe(204);
  expect((await a.next("state")).players[0].name).toBe("Queen_7");
});

test("a verified rename reaches both parked rosters and survives restoration and a district change", async () => {
  const open = shard();
  const a = await open("Driver 712");
  const b = await shard()("East");
  const car = { ...at(-1570), speed: 0, vehicle: "gt", track: false, paint: "#2852db" };
  a.send("pose", { pose: car });
  b.send("pose", { pose: { ...at(-1540), speed: 0 } });
  await a.next("state", has(b));
  await b.next("state", has(a));
  const initial = await b.next("pose", from(a));
  for (const invalid of [undefined, "xx", "@Pilot", "King St", "Queen-1", "x".repeat(17)]) {
    expect(await open.post("/rename", a.account, invalid)).toBe(403);
  }
  const name = "Sky_6ix";
  const renamed = { name, id: a.welcome.me, color: car.paint };
  expect(await open.post("/rename", a.account, name)).toBe(204);
  for (const client of [a, b]) {
    const state = await client.next("state");
    expect(state.players.find(from(a))).toEqual(renamed);
    expect(has(b)(state)).toBe(true);
  }
  expect(await a.post("/restore")).toBe(204);
  expect((await a.next("state", has(b))).players[0]).toEqual(renamed);
  b.send("pose", { pose: at(-3100) });
  await b.next("state", missing(a));
  b.send("pose", { pose: at(-1600) });
  expect((await b.next("state", has(a))).players.find(from(a))).toEqual(renamed);
  expect(await b.next("pose", from(a))).toEqual(initial);
  const fresh = await open(name, a.account);
  expect(fresh.welcome.players[0]).toEqual(renamed);
}, 10000);

test("only trusted identity upgrades, no private fields or forged identity in nearby data", async () => {
  const open = shard();
  await expect(open("Pilot", "")).rejects.toThrow("upgrade denied");
  await expect(open("Pilot", "guest")).rejects.toThrow("upgrade denied");
  await expect(open("player@example.com")).rejects.toThrow("upgrade denied");
  await expect(open("Pilot", undefined, "/drive?room=1")).rejects.toThrow("upgrade denied");
  await expect(open("Pilot", undefined, "/drive", -1)).rejects.toThrow("upgrade denied");
  const a = await open("Harbour-42", undefined, "/drive", 425);
  const b = await open("Yonge 73");
  expect(b.welcome.players).toHaveLength(1);
  a.send("pose", { id: b.welcome.me, number: 1, pose: { ...pose, name: "spoof", email: "private", number: 1 } });
  b.send("pose", { pose });
  const roster = await b.next("state", has(a));
  const driver = roster.players.find(from(a));
  expect(Object.keys(driver).sort()).toEqual(["color", "id", "name", "number"]);
  expect(driver.number).toBe(425);
  expect(driver.name).toBe("Harbour-42");
  expect(JSON.stringify(roster)).not.toContain(a.account);
  expect(await b.next("pose", from(a))).toEqual({ type: "pose", id: a.welcome.me, pose, timestamp: expect.any(Number) });
  a.send("ping", { echo: 55.5 });
  expect(await a.next("pong")).toEqual({ type: "pong", echo: 55.5, now: expect.any(Number) });
});

test("different socket hosts meet across a district corner, separate and rediscover stopped peers", async () => {
  const a = await shard()("West");
  const b = await shard()("East");
  a.send("view", { limit: 12 });
  b.send("pose", { pose: at(-1500, -470) });
  a.send("pose", { pose: at(-3100) });
  const initial = await a.next("state");
  expect(has(b)(initial)).toBe(false);
  a.send("pose", { pose: at(-1570, -505) });
  await a.next("state", has(b));
  expect((await a.next("frame")).poses.find(from(b)).pose).toEqual(at(-1500, -470));
  await b.next("state", has(a));
  a.send("pose", { pose: at(-1540, -498) });
  await b.next("pose", m => from(a)(m) && m.pose.x === -1540);
  a.send("pose", { pose: at(-2000) });
  await a.next("state", missing(b));
  await b.next("state", missing(a));
  a.send("pose", { pose: at(-1550) });
  await a.next("state", has(b));
  expect((await a.next("frame")).poses.find(from(b)).pose).toEqual(at(-1500, -470));
  b.send("away");
  await a.next("state", missing(b));
  b.send("pose", { pose: { ...at(-1500), walking: true, x: -100 } });
  await a.next("state", has(b));
  expect((await a.next("frame")).poses.find(from(b)).pose.walking).toBe(true);
}, 10000);

test("garage and pose survive late joins, socket restoration and refresh without changing identity", async () => {
  const open = shard();
  const a = await open("Harbour");
  const b = await open("York");
  expect(a.welcome.players[0].color).not.toBe(b.welcome.players[0].color);
  const car = { ...at(-2480), vehicle: "gt", track: false, paint: "#dc283a" };
  b.send("pose", { pose: car });
  a.send("pose", { pose: { ...car, owned: true, credits: 5000 } });
  expect((await b.next("pose", from(a))).pose).toEqual(car);
  const track = { ...car, track: true, paint: "#2852db" };
  a.send("pose", { pose: track });
  b.send("pose", { pose: track });
  let roster, changed;
  while (!roster || !changed) {
    const packet = await b.next();
    if (packet.type === "state" && packet.players.find(from(a))?.color === track.paint &&
        packet.players.find(from(b))?.color === track.paint) roster = packet;
    if (packet.type === "pose" && from(a)(packet)) changed = packet;
  }
  expect(roster.players.filter(p => p.color === track.paint)).toHaveLength(2);
  expect(changed.pose).toEqual(track);
  expect(await a.post("/restore")).toBe(204);
  const c = await open("King");
  c.send("pose", { pose: car });
  await c.next("state", has(a));
  expect(await c.next("pose", from(a))).toEqual(changed);
  const fresh = await open("Harbour", a.account);
  expect(fresh.welcome.me).toBe(a.welcome.me);
  expect(fresh.welcome.players[0].color).toBe(track.paint);
  expect((await a.next("close-event")).code).toBe(4002);
  for (const vehicle of ["sedan", "trail"]) {
    const next = { ...track, vehicle, track: false };
    fresh.send("pose", { pose: next });
    expect((await c.next("pose", from(fresh))).pose).toEqual(next);
  }
  expect(await fresh.post("/leave")).toBe(204);
  await c.next("state", missing(fresh));
  expect((await fresh.next("closed")).code).toBe(4001);
  expect(await fresh.post("/leave")).toBe(204);
});

test("the ninth arrival shares the same street, and dense traffic respects the requested budget", async () => {
  const open = shard();
  const observer = await open("Observer");
  observer.send("view", { limit: 9 });
  observer.send("pose", { pose: at(-3100) });
  for (let i = 1; i <= 13; i++) {
    const car = await open("Driver" + i);
    car.send("pose", { pose: at(-3100 + i * 5) });
  }
  // the city counter and nearby roster arrive independently.
  let full, pop;
  while (!full || !pop) {
    const packet = await observer.next();
    if (packet.type === "state") {
      expect(packet.players.length).toBeLessThanOrEqual(10);
      if (packet.players.length === 10) full = packet;
    }
    if (packet.type === "population" && packet.total >= 14) pop = packet;
  }
  expect(new Set(full.players.map(p => p.id)).size).toBe(10);
  expect(full.players.every(p => /^#[0-9a-f]{6}$/i.test(p.color))).toBe(true);
  expect(pop.total).toBeGreaterThan(full.players.length);
});

test("idle, session deadline, voluntary leave and socket close clear visible seats", async () => {
  const open = shard();
  const a = await open("Observer");
  a.send("pose", { pose: at(0) });
  for (const [action, code] of [["/idle", 4000], ["/refresh", 4003], ["leave", 1000], ["close", 1000]]) {
    const b = await open("Friend");
    b.send("pose", { pose: at(0) });
    await a.next("state", has(b));
    if (action === "leave") b.send("leave");
    else if (action === "close") b.socket.close(1000);
    else expect(await b.post(action)).toBe(204);
    await a.next("state", missing(b));
    if (action.startsWith("/")) expect(await b.next("closed")).toEqual({ type: "closed", code });
  }
});
test("rapid reconnections are bounded without evicting the active seat", async () => {
  const open = shard();
  const first = await open("Harbour");
  let active = first;
  for (let i = 0; i < 9; i++) active = await open("Harbour", first.account);
  await expect(open("Harbour", first.account)).rejects.toThrow("upgrade denied");
  active.send("ping", { echo: 4 });
  expect((await active.next("pong")).type).toBe("pong");
  expect(active.welcome.me).toBe(first.welcome.me);
  expect(active.welcome.players).toHaveLength(1);
});

test("invalid, excessive or non-driving data cannot be broadcast", async () => {
  const open = shard();
  const a = await open("Observer");
  const car = { vehicle: "gt", track: false, paint: "#dc283a" };
  for (const data of [
    JSON.stringify({ type: "rename", name: "Pilot" }),
    JSON.stringify({ type: "view", limit: 32 }), "invalid", "x".repeat(769), new Uint8Array([0]), JSON.stringify({ type: "chat", text: "hello" }),
    ...[
      { x: -8000 }, { x: 24 }, { heading: null }, { rpm: 1e9 }, { roadPitch: 23 }, { gear: "1" },
      { vehicle: "gt" }, { paint: car.paint }, { ...car, track: 1 }, { ...car, paint: "#123456" },
      { ...car, vehicle: "track" }, { ...car, vehicle: "sedan", track: true }, { ...car, vehicle: "unknown" },
    ]
      .map(fields => JSON.stringify({ type: "pose", pose: { ...pose, ...fields } })),
  ]) {
    const b = await open("Driver");
    b.socket.send(data);
    expect(await b.next("close-event")).toEqual({ type: "close-event", code: 1008 });
  }
  const b = await open("Driver");
  for (let i = 0; i < 32; i++) b.send("away");
  expect(await b.next("close-event")).toEqual({ type: "close-event", code: 1008 });
});
