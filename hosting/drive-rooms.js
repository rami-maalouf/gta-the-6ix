import { DurableObject } from "cloudflare:workers";
import { isPaint, vehicles } from "../deck/vehicle-options.js";
import { coverage, home } from "./district.js";
import { presence, withDeadline } from "./drive-budget.js";
import { distanceSquared, exitRadius } from "./neighborhood.js";

const models = new Set(vehicles.map(([id]) => id).filter(id => id !== "track"));
const idleMs = 25_000;
const refreshMs = 600_000;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// only forward the driving fields. never relay client identity, text, or private game state.
function cleanPose(value) {
  if (!value || typeof value !== "object") return;
  const {
    x, z, heading, carX, carZ, carHeading, walking, speed, steering, slip,
    impact, rpm, gear, throttle, brake, roadY = 0, roadPitch = 0, vehicle, track, paint,
  } = value;
  if (![x, z, heading, carX, carZ, carHeading, speed, steering, slip, impact,
    rpm, gear, throttle, brake, roadY, roadPitch].every(Number.isFinite)) return;
  // toronto district bounds in metres, shared by the street and raised carriageways.
  if ([x, carX].some(v => v < -3630 || v > 380) || [z, carZ].some(v => v < -3000 || v > 1800)) return;
  if (typeof walking !== "boolean" || (!walking && (x !== carX || z !== carZ))) return;
  if (Math.abs(heading) > 1e6 || Math.abs(carHeading) > 1e6 || Math.abs(speed) > 100 ||
      Math.abs(steering) > 1.01 || [slip, impact, throttle, brake].some(v => v < 0 || v > 1.01) ||
      rpm < 0 || rpm > 12_000 || !Number.isInteger(gear) || gear < -1 || gear > 10 ||
      Math.abs(roadY) > 30 || Math.abs(roadPitch) > 0.5) return;
  // older clients omit all three fields. the track edition uses the gt model.
  const appearance = vehicle !== undefined || track !== undefined || paint !== undefined;
  if (appearance && (!models.has(vehicle) || typeof track !== "boolean" ||
      (track && vehicle !== "gt") || !isPaint(paint))) return;
  return {
    x, z, heading, carX, carZ, carHeading, walking, speed, steering, slip,
    impact, rpm, gear, throttle, brake, roadY, roadPitch,
    ...(appearance ? { vehicle, track, paint } : {}),
  };
}

const socketLimit = 56;
const frameMs = 80;
// allow a short network stall to drain in one burst. sustained input stays at 20 hz.
const burst = 24;
const publicInfo = ({ id, name, color, number }) => ({ id, name, color, number });

function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

// a single socket follows the driver through the city. only public snapshots
// cross into districts. private identity and session deadlines stay here.
export class DriveRooms extends DurableObject {
  clients = new Map();
  accounts = new Map();
  joins = new Map();
  districts = new Map();
  joining = new Map();
  nextCount = 0;
  messages = 0;
  requests = 0;
  activeSince = null;
  misses = 0;

  constructor(ctx, env) {
    super(ctx, env);
    this.host = ctx.id.toString();
    for (const socket of ctx.getWebSockets()) {
      if (socket.readyState === WebSocket.OPEN) this.attach(socket, socket.deserializeAttachment());
    }
    if (this.clients.size) this.schedule(0);
  }

  attach(socket, driver) {
    this.activeSince ??= Date.now();
    // derived subscriptions are rebuilt on wake. keep socket attachments small.
    const entry = { socket, driver, seen: new Map(), roster: "", synced: Date.now() };
    this.clients.set(socket, entry);
    this.accounts.set(driver.account, entry);
    this.nextCount = 0;
  }

  async reserve(id) {
    this.requests++;
    return withDeadline(presence(this.env).reserve(id));
  }

  admit(account, now) {
    // fixed windows are inserted in expiry order. bound churn even across many accounts.
    for (const [id, record] of this.joins) {
      if (record.until > now) break;
      this.joins.delete(id);
    }
    const record = this.joins.get(account);
    if (record) return ++record.count <= 10;
    if (this.joins.size >= 512) return false;
    this.joins.set(account, { count: 1, until: now + 60_000 });
    return true;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const account = request.headers.get("X-Player-Id");
    if (!uuid.test(account) || url.search) return new Response(null, { status: 403 });
    const old = this.accounts.get(account);
    if (url.pathname === "/leave" && request.method === "POST") {
      this.joining.delete(account);
      if (old) this.remove(old.socket, 4001, "signed out");
      return new Response(null, { status: 204 });
    }
    let name = request.headers.get("X-Driver-Name");
    if (url.pathname === "/rename" && request.method === "POST") {
      if (!name || !/^[a-z0-9_]{3,16}$/i.test(name)) return new Response(null, { status: 403 });
      const pending = this.joining.get(account);
      if (pending) pending.name = name;
      if (old && old.driver.name !== name) {
        old.driver.name = name;
        old.socket.serializeAttachment(old.driver);
        if (old.driver.pose) {
          // refresh quiet districts without advancing the parked car's pose timestamp.
          for (const key of coverage(old.driver.pose)) {
            const link = this.districts.get(key);
            if (link) link.due = 0;
          }
          this.schedule(10);
        } else this.deliver(old, [], Date.now());
      }
      return new Response(null, { status: 204 });
    }
    if (url.pathname !== "/drive" || request.method !== "GET" ||
        request.headers.get("Upgrade")?.toLowerCase() !== "websocket" ||
        !name || !/^[a-z0-9 _-]{1,32}$/i.test(name)) return new Response(null, { status: 403 });
    if (!this.admit(account, Date.now())) return new Response(null, { status: 429 });
    if (!old && this.clients.size >= socketLimit) return new Response(null, { status: 503 });

    // only the worker can supply a number. older socket hosts may omit it.
    const number = Number(request.headers.get("X-Driver-Number"));
    if (request.headers.has("X-Driver-Number") && (!Number.isSafeInteger(number) || number < 1)) {
      return new Response(null, { status: 403 });
    }
    const id = old?.driver.id ?? crypto.randomUUID();
    const previous = old?.driver;
    // check the budget even when a tab is renewing a live seat. a later tab
    // or sign-out invalidates this join while the reservation is in flight.
    this.requests++;
    const pending = { name };
    this.joining.set(account, pending);
    const paint = await this.reserve(id).catch(() => null);
    if (this.joining.get(account) !== pending) return new Response(null, { status: 409 });
    this.joining.delete(account);
    if (!paint || (!this.accounts.has(account) && this.clients.size >= socketLimit)) {
      return new Response(null, { status: 503 });
    }
    const color = previous?.color ?? paint;
    name = pending.name;
    const now = Date.now();
    const driver = {
      account, name, id, color, number: number || previous?.number,
      pose: previous?.pose ?? null, timestamp: previous?.timestamp ?? 0,
      idle: now + idleMs, refresh: now + refreshMs, credits: burst, updated: now, limit: 12, frames: false,
    };
    const [browser, socket] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(socket);
    socket.serializeAttachment(driver);
    if (old) this.remove(old.socket, 4002, "connected elsewhere");
    this.attach(socket, driver);
    send(socket, { type: "welcome", nearby: true, me: driver.id, now, players: [publicInfo(driver)], poses: [] });
    this.schedule(10);
    if (this.clients.size === 1) await this.ctx.storage.setAlarm(driver.idle);
    return new Response(null, { status: 101, webSocket: browser });
  }

  webSocketMessage(socket, raw) {
    const entry = this.clients.get(socket);
    if (!entry) return;
    this.messages++;
    const player = entry.driver;
    const now = Date.now();
    if (this.expired(socket, player, now)) return;
    player.credits = Math.min(burst, player.credits + (now - player.updated) / 50) - 1;
    player.updated = now;
    const invalid = () => this.remove(socket, 1008, "invalid drive message");
    if (player.credits < 0 || typeof raw !== "string" || raw.length > 768) return invalid();
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return invalid();
    }
    if (msg?.type === "leave") return this.remove(socket);
    if (msg?.type === "ping" && Number.isFinite(msg.echo)) {
      send(socket, { type: "pong", echo: msg.echo, now });
    } else if (msg?.type === "view" && !player.frames &&
               Number.isInteger(msg.limit) && msg.limit >= 1 && msg.limit <= 31) {
      player.frames = true;
      player.limit = msg.limit;
    } else if (msg?.type === "away") {
      player.pose = null;
      this.deliver(entry, [], now);
      this.schedule(frameMs);
    } else if (msg?.type === "pose") {
      const pose = cleanPose(msg.pose);
      if (!pose) return invalid();
      player.pose = pose;
      player.timestamp = Math.max(now, player.timestamp + 1);
      if (pose.paint) player.color = pose.paint;
      this.schedule(frameMs);
    } else return invalid();
    player.idle = now + idleMs;
    socket.serializeAttachment(player);
  }

  // coalesce movement from a socket host into one exchange per touched district.
  // never queue ticks behind a slow exchange. quiet streets poll less often.
  schedule(delay) {
    const due = Date.now() + delay;
    if (this.timer && this.due <= due) return;
    clearTimeout(this.timer);
    this.due = due;
    this.timer = setTimeout(() => this.tick(), delay);
  }

  tick() {
    this.timer = null;
    const now = Date.now();
    const groups = new Map();
    const viewers = new Map();
    for (const entry of this.clients.values()) {
      const { driver } = entry;
      const { id, pose, timestamp, limit } = driver;
      if (!pose) continue;
      viewers.set(id, entry);
      const district = home(pose);
      for (const key of coverage(pose)) {
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ ...publicInfo(driver), pose, timestamp, limit: key === district ? limit : 0 });
      }
    }
    // explicitly withdraw a host's last driver from a district on exit.
    for (const key of this.districts.keys()) if (!groups.has(key)) groups.set(key, []);
    if (now >= this.nextCount && !this.counting) {
      this.nextCount = now + 3000;
      this.counting = true;
      this.ctx.waitUntil(this.count().catch(() => {
        // allow a transient rpc failure. repeated failures include an account pause.
        if (++this.misses >= 2) this.pause();
      }).finally(() => { this.counting = false; }));
    }
    let delay = 300;
    for (const [key, group] of groups) {
      // at most one request per district in flight. drop intermediate samples
      // behind a slow district instead of blocking the entire socket host.
      const link = this.districts.get(key) ?? { since: 0, due: 0, busyUntil: 0 };
      if (link.pending) {
        delay = frameMs;
        continue;
      }
      if (group.length !== link.size || group.some(p => p.timestamp >= link.since)) link.busyUntil = now + 500;
      const due = link.busyUntil > now ? link.since + frameMs : link.due;
      if (group.length && now < due) {
        delay = Math.min(delay, due - now);
        continue;
      }
      link.since = now;
      link.size = group.length;
      link.due = now + (group.some(p => p.limit) ? 260 : 1200);
      link.pending = true;
      this.districts.set(key, link);
      this.ctx.waitUntil(this.exchange(key, group, viewers, link).catch(() => {
        // a broken stub must be replaced before the next exchange.
        link.stub = null;
      }).finally(() => {
        link.pending = false;
        if (!group.length) this.districts.delete(key);
        else if (this.districts.has(key) && link.busyUntil > Date.now()) {
          this.schedule(Math.max(10, link.since + frameMs - Date.now()));
        }
      }));
      if (link.busyUntil > now) delay = frameMs;
    }
    for (const entry of viewers.values()) {
      if (entry.seen.size && now - entry.synced > 2500) this.deliver(entry, [], now);
    }
    if (viewers.size || this.districts.size || !this.nextCount) this.schedule(delay);
    else if (this.clients.size) this.schedule(3000);
  }

  pause() {
    this.joining.clear();
    this.districts.clear();
    for (const socket of this.clients.keys()) this.remove(socket, 4004, "solo");
    clearTimeout(this.timer);
    this.timer = null;
    this.activeSince = null;
    this.misses = 0;
    this.messages = this.requests = 0;
  }

  async count() {
    const now = Date.now();
    this.requests++;
    const usage = {
      hostMs: Math.max(0, now - (this.activeSince ?? now)),
      messages: this.messages, requests: this.requests,
    };
    const seats = Array.from(this.clients.values(), ({ driver }) => [driver.id, driver.color]);
    const total = await withDeadline(presence(this.env).population(this.host, seats, usage));
    if (total === null) return this.pause();
    this.misses = 0;
    // retain any work that arrived while the report was in flight.
    this.messages -= usage.messages;
    this.requests -= usage.requests;
    this.activeSince = this.clients.size ? now : null;
    for (const entry of this.clients.values()) {
      if (entry.total === total) continue;
      entry.total = total;
      send(entry.socket, { type: "population", total });
    }
  }

  async exchange(key, group, viewers, link) {
    this.requests++;
    link.stub ??= this.env.DISTRICTS.getByName(key, { locationHint: "enam" });
    const { rows, peers } = await link.stub.exchange(this.host, group);
    const now = Date.now();
    for (const [id, ids] of rows) {
      const entry = viewers.get(id);
      if (!entry || !this.clients.has(entry.socket)) continue;
      const { driver } = entry;
      if (!driver.pose || home(driver.pose) !== key) continue;
      const visible = ids.map(id => peers.get(id)).filter(peer =>
        distanceSquared(driver, peer) <= exitRadius ** 2);
      if (this.deliver(entry, visible.slice(0, driver.limit), now)) link.busyUntil = now + 500;
    }
  }

  deliver(entry, visible, now) {
    const { socket, driver, seen } = entry;
    entry.synced = now;
    // keep the roster stable when two nearby cars trade places.
    const roster = driver.color + driver.name + "|" +
      visible.map(p => p.id + p.color + p.name + ":" + (p.number || "")).sort().join("|");
    if (roster !== entry.roster) {
      entry.roster = roster;
      const ids = new Set(visible.map(p => p.id));
      for (const id of seen.keys()) if (!ids.has(id)) seen.delete(id);
      send(socket, { type: "state", players: [publicInfo(driver), ...visible.map(publicInfo)] });
    }
    const poses = [];
    for (const [rank, peer] of visible.entries()) {
      const { id, pose, timestamp } = peer;
      const last = seen.get(id);
      if (last?.timestamp === timestamp) continue;
      const distance = distanceSquared(driver, peer);
      const delay = distance > 165 ** 2 || rank >= 16 ? 240 : distance > 85 ** 2 || rank >= 8 ? 145 : 0;
      if (last && now - last.sent < delay) continue;
      seen.set(id, { timestamp, sent: now });
      poses.push({ id, pose, timestamp });
    }
    if (!poses.length) return;
    if (driver.frames) send(socket, { type: "frame", poses });
    else for (const pose of poses) send(socket, { type: "pose", ...pose });
    return true;
  }

  expired(socket, player, now) {
    if (player.refresh <= now) this.remove(socket, 4003, "refresh");
    else if (player.idle <= now) this.remove(socket, 4000, "idle");
    else return false;
    return true;
  }

  remove(socket, code = 1000, reason = "") {
    const entry = this.clients.get(socket);
    if (!entry) return;
    this.clients.delete(socket);
    this.accounts.delete(entry.driver.account);
    this.nextCount = 0;
    this.schedule(10);
    if (socket.readyState === WebSocket.OPEN) {
      if (code === 4000 || code === 4001 || code === 4003 || code === 4004) send(socket, { type: "closed", code });
      socket.close(code, reason);
    }
  }

  webSocketClose(socket) { this.remove(socket); }
  webSocketError(socket) { this.remove(socket); }

  async alarm() {
    const now = Date.now();
    let next = Infinity;
    for (const [socket, entry] of this.clients) {
      const driver = entry.driver;
      if (!this.expired(socket, driver, now)) next = Math.min(next, driver.idle, driver.refresh);
    }
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(next);
  }
}
