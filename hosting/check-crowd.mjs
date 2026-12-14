// bun hosting/check-crowd.mjs [drivers, default 100]
// real loopback sockets and durable objects, no accounts, remote bindings or live traffic.
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const count = Number(process.argv[2] ?? 100);
assert(Number.isInteger(count) && count >= 2 && count <= 500, "choose 2 to 500 drivers");
const drivers = [];
const byId = new Map();
let worker, problem, stats;
const scratch = await mkdtemp(join(tmpdir(), "toronto-crowd-"));

async function until(ready, reason, timeout = 10000) {
  const deadline = performance.now() + timeout;
  while (true) {
    if (problem) throw problem;
    if (worker.exitCode !== null) throw Error("local worker exited");
    if (await ready()) return;
    if (performance.now() >= deadline) throw Error(reason());
    await Bun.sleep(25);
  }
}

async function launch() {
  await mkdir(join(scratch, "deck"));
  await mkdir(join(scratch, "hosting"));
  for (const file of [
    "hosting/drive-rooms.js", "hosting/drive-budget.js", "hosting/drive-routing.js", "hosting/district.js",
    "hosting/neighborhood.js", "deck/vehicle-options.js",
  ]) await copyFile(join(import.meta.dir, "..", file), join(scratch, file));
  await Bun.write(join(scratch, "fixture.mjs"), `
    export { DriveRooms } from "./hosting/drive-rooms.js";
    export { DriveDistrict } from "./hosting/district.js";
    import { driveKey } from "./hosting/drive-routing.js";
    export default { fetch(request, env) {
      const path = new URL(request.url).pathname;
      if (path === "/ready") return new Response("ready");
      if (path !== "/drive") return new Response(null, { status: 404 });
      const account = crypto.randomUUID();
      const headers = new Headers(request.headers);
      headers.set("X-Player-Id", account);
      headers.set("X-Driver-Name", "Driver " + crypto.randomUUID().slice(0, 8));
      return env.DRIVES.getByName(driveKey(account)).fetch(request.url, { headers });
    }};
  `);
  await Bun.write(join(scratch, "wrangler.json"), JSON.stringify({
    name: "local-crowd", main: "fixture.mjs", compatibility_date: "2026-06-01",
    durable_objects: { bindings: [
      { name: "DRIVES", class_name: "DriveRooms" },
      { name: "DISTRICTS", class_name: "DriveDistrict" },
    ] },
    migrations: [{ tag: "v1", new_sqlite_classes: ["DriveRooms", "DriveDistrict"] }],
  }));
  const reservation = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const port = reservation.port;
  await reservation.stop(true);
  worker = Bun.spawn([
    join(import.meta.dir, "node_modules/.bin/wrangler"), "dev", "--local",
    "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", "0",
    "--show-interactive-dev-session=false", "--log-level", "error",
  ], {
    cwd: scratch, env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdout: "ignore", stderr: "inherit",
  });
  await until(async () => {
    const ready = await fetch("http://127.0.0.1:" + port + "/ready").catch(() => null);
    return ready && await ready.text() === "ready";
  }, () => "local worker did not start", 45000);
  return "ws://127.0.0.1:" + port + "/drive";
}

function connect(url, index) {
  const socket = new WebSocket(url);
  const driver = { socket, limit: index % 2 ? 31 : 12, peers: new Map(), sent: new Map() };
  drivers.push(driver);
  socket.onerror = () => problem ??= Error("websocket failure on driver " + index);
  socket.onclose = ({ code }) => problem ??= Error("driver " + index + " closed with " + code);
  socket.onmessage = ({ data }) => {
    const packet = JSON.parse(data);
    if (packet.type === "welcome") {
      driver.id = packet.me;
      byId.set(packet.me, driver);
      socket.send(JSON.stringify({ type: "view", limit: driver.limit }));
    }
    if (packet.type === "population") driver.total = packet.total;
    if (packet.players) {
      const next = new Map();
      for (const { id } of packet.players) if (id !== driver.id) next.set(id, driver.peers.get(id));
      if (next.size > driver.limit || next.size + 1 !== packet.players.length) {
        problem ??= Error("invalid roster on driver " + index);
      }
      driver.peers = next;
    }
    if (!stats) return;
    stats.bytes += data.length;
    const now = Date.now();
    for (const { id, pose, timestamp } of packet.poses ?? (packet.type === "pose" ? [packet] : [])) {
      if (id === driver.id) continue;
      if (!driver.peers.has(id)) problem ??= Error("pose outside roster on driver " + index);
      driver.peers.set(id, pose);
      const start = byId.get(id)?.sent.get(pose.rpm);
      if (start !== undefined) {
        stats.lag.push(now - start);
        stats.ingress.push(timestamp - start);
      }
    }
  };
}

// groups of up to ten cross the x=-1550 and z=-500 seams. gather in one
// intersection, then disperse with different neighbours to catch stale rosters.
async function drive(phase) {
  const groups = Math.ceil(count / 10);
  const packed = phase === 1;
  const lanes = new Map();
  for (const driver of drivers) driver.sent.clear();
  stats = { lag: [], ingress: [], bytes: 0 };
  const start = performance.now();
  // stagger clients across each 100 ms tick instead of sending 500 sockets in one burst.
  const ticks = 20, batch = Math.ceil(count / 10);
  const interval = 100 / Math.ceil(count / batch);
  let rpm;
  for (let tick = 0; tick <= ticks; tick++) {
    if (problem) throw problem;
    // an ordinary pose field carries a marker for end-to-end latency measurement.
    rpm = 3000 + phase * 100 + tick;
    const motion = (tick - ticks / 2) * 2;
    for (const [i, driver] of drivers.entries()) {
      if (i && i % batch === 0) await Bun.sleep(interval);
      const lane = Math.floor(i / groups);
      const group = (i + (phase === 2 ? lane : 0)) % groups;
      const dx = packed ? (i % 23 - 11) * 4 : ((group % 8 + 4) % 8 - 4) * 440;
      const dz = packed ? (Math.floor(i / 23) - 10) * 4 :
        ((Math.floor(group / 8) + 3) % 7 - 3) * 500 + lane * 4 - 18;
      const x = -1550 + dx + motion, z = -500 + dz + motion;
      if (tick === ticks) {
        driver.group = group;
        lanes.set(group, (lanes.get(group) || 0) + 1);
      }
      driver.sent.set(rpm, Date.now());
      driver.socket.send(JSON.stringify({ type: "pose", pose: {
        x, z, carX: x, carZ: z, heading: 0.785, carHeading: 0.785, walking: false,
        speed: tick === ticks ? 0 : 28, steering: 0, slip: 0, impact: 0, rpm, gear: 2,
        brake: 0, throttle: 0.5, vehicle: "gt", track: false, paint: "#dc283a",
      } }));
    }
    if (tick < ticks) await Bun.sleep(interval);
  }
  const settled = driver => {
    const size = packed ? Math.min(count - 1, driver.limit) : lanes.get(driver.group) - 1;
    if (driver.peers.size !== size) return false;
    for (const [id, pose] of driver.peers) {
      if (pose?.rpm !== rpm || !byId.has(id) || (!packed && byId.get(id).group !== driver.group)) return false;
    }
    return true;
  };
  const label = ["distributed", "intersection", "dispersed"][phase];
  await until(() => drivers.every(settled), () =>
    label + ": " + drivers.filter(d => !settled(d)).length + " drivers missing final nearby poses");
  const seconds = (performance.now() - start) / 1000;
  const p95 = samples => samples.sort((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1];
  console.log(label, {
    drivers: count, sentPerSecond: Math.round(count * (ticks + 1) / seconds),
    deliveredPerSecond: Math.round(stats.lag.length / seconds),
    p95ms: p95(stats.lag), ingressP95ms: p95(stats.ingress),
    meanKbpsPerDriver: Math.round(stats.bytes * 8 / 1000 / count / seconds),
  });
}

try {
  const url = await launch();
  for (let i = 0; i < count; i += 25) {
    for (let j = i; j < Math.min(count, i + 25); j++) connect(url, j);
    await until(() => drivers.every(d => d.id), () => "missing welcome after " + i + " connections");
  }
  assert.equal(byId.size, count);
  for (let phase = 0; phase < 3; phase++) await drive(phase);
  await until(() => drivers.every(d => d.total === count), () => "city population did not converge");
  console.log("all", count, "drivers saw the same population and received their final nearby poses");
} finally {
  for (const { socket } of drivers) socket.close();
  if (worker) {
    worker.kill();
    await worker.exited;
  }
  await rm(scratch, { recursive: true, force: true });
}
