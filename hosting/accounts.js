import { betterAuth } from "better-auth";
import { getOAuthState } from "better-auth/api";
import { getSessionCookie } from "better-auth/cookies";
import { accountOptions, cookiePrefix, providers } from "./auth-config.js";
import { driveKey } from "./drive-routing.js";
import { signupWorld } from "./world-activity.js";

const prefix = "/api/auth/";
const error = status => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
const drive = (env, player) => env.DRIVES.getByName(driveKey(player.id), { locationHint: "enam" });

export function accountOrigin(env, url) {
  return ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ? url.origin : env.ACCOUNT_ORIGIN;
}

// a submitted signup or controller grant can never select someone's player.
export async function currentPlayer(request, env) {
  const url = new URL(request.url);
  if (!env.PLAYERS || url.origin !== accountOrigin(env, url) ||
      !getSessionCookie(request, { cookiePrefix })) return null;
  const auth = betterAuth(accountOptions(env, url.origin));
  const result = await auth.api.getSession({ headers: request.headers });
  const user = result?.user;
  if (!user?.emailVerified || user.banned) return null;
  const db = env.PLAYERS;
  async function find() {
    const player = await db.prepare(`
      SELECT p.id, COALESCE(d.username, p.name) AS name, d.username, d.number, p.created_at AS joined
      FROM players p JOIN driver_profiles d ON d.player_id = p.id
      WHERE p.auth_user_id = ?
    `).bind(user.id).first();
    return player && { ...player, sessionId: result.session.id };
  }
  const existing = await find();
  if (existing) return existing;
  const id = crypto.randomUUID();
  const name = "Driver " + id.slice(0, 8).toUpperCase();
  await db.prepare("INSERT INTO players(id, auth_user_id, name) VALUES (?, ?, ?) ON CONFLICT(auth_user_id) DO NOTHING")
    .bind(id, user.id, name).run();
  return find();
}

// never include private account or routing ids in page state or profile responses.
export function publicPlayer({ name, username, number }) {
  return { name, username, number };
}

const protectedNames = new Set(["admin", "administrator", "moderator", "staff", "support", "system", "playthe6ix", "the6ix"]);
const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function usernameRequest(request, env, ctx) {
  const url = new URL(request.url);
  if (request.method !== "POST" || request.headers.get("Origin") !== url.origin || url.search) return error(403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return error(415);
  const size = Number(request.headers.get("Content-Length"));
  if (!size || size > 512) return error(413);
  const body = await request.json().catch(() => null);
  const username = typeof body?.username === "string" ? body.username.trim().replace(/^@/, "") : "";
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) return reply(400, { error: "invalid" });
  const reserved = protectedNames.has(username.toLowerCase().replaceAll("_", ""));
  if (url.pathname === "/api/username/check") {
    const key = request.headers.get("CF-Connecting-IP") || "local";
    if (!(await env.NAME_LOOKUPS.limit({ key })).success) return error(429);
    const taken = reserved || await env.PLAYERS.prepare("SELECT 1 FROM driver_profiles WHERE username = ?")
      .bind(username).first();
    return reply(200, { username, available: !taken });
  }

  const player = await currentPlayer(request, env);
  if (!player) return error(401);
  if (!(await env.NAME_CLAIMS.limit({ key: player.id })).success) return error(429);
  // the unique, case-insensitive index decides races. a conflict leaves the old name intact.
  const saved = !reserved && await env.PLAYERS.prepare(`
    UPDATE OR IGNORE driver_profiles SET username = ? WHERE player_id = ?
    RETURNING username AS name, username, number
  `).bind(username, player.id).first();
  if (!saved) return reply(409, { error: "taken" });
  // a disconnected socket reads the saved name on its next join.
  ctx.waitUntil(drive(env, player).fetch(url.origin + "/rename", {
    method: "POST", headers: { "X-Player-Id": player.id, "X-Driver-Name": saved.name },
  }).then(response => {
    if (!response.ok) console.warn("live driver name update failed", response.status);
  }).catch(() => console.warn("live driver name update unavailable")));
  return reply(200, { player: publicPlayer(saved) });
}

async function allowCode(env, address) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.BETTER_AUTH_SECRET + ":" + address));
  const key = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
  const now = Math.floor(Date.now() / 1000);
  const [, grant] = await env.PLAYERS.batch([
    env.PLAYERS.prepare("DELETE FROM code_limits WHERE sent_at < ?").bind(now - 600),
    env.PLAYERS.prepare(`INSERT INTO code_limits(bucket, sent_at) VALUES (?, ?)
      ON CONFLICT(bucket) DO UPDATE SET sent_at = excluded.sent_at
      WHERE code_limits.sent_at <= ?`).bind(key, now, now - 60),
  ]);
  return grant.meta.changes === 1;
}

// insert attribution with the verified account itself. returning users, including
// those who have never launched a game, cannot acquire or replace an attribution.
function signInOptions(env, origin, next) {
  const options = accountOptions(env, origin);
  options.user = { additionalFields: {
    signup_world: { type: "string", required: false, input: false, returned: false },
  } };
  options.databaseHooks = { user: { create: {
    async before(user) {
      if (!user.emailVerified) return;
      return { data: { signup_world: signupWorld(await next()) } };
    },
  } } };
  return options;
}

// expose just the flows used by the game, including a fixed redirect back to its mode chooser.
export async function authenticate(request, env, destination) {
  const url = new URL(request.url);
  if (url.origin !== accountOrigin(env, url)) return error(403);
  const path = url.pathname.slice(prefix.length);
  const available = providers(env);
  if (path === "callback/google" && request.method === "GET" && available.google) {
    // the state contains the server-built callback url, checked by better auth before user creation.
    const options = signInOptions(env, url.origin, async () => {
      const callback = (await getOAuthState())?.callbackURL;
      return callback ? new URL(callback, url.origin).searchParams.get("next") : null;
    });
    return betterAuth(options).handler(request);
  }
  if (request.method !== "POST" || request.headers.get("Origin") !== url.origin || url.search) return error(403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return error(415);
  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 2048) return error(413);
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object") return error(400);
  let player;
  let body;
  let options;
  if (path === "sign-out") {
    player = await currentPlayer(request, env);
    body = {};
  } else if (path === "sign-in/social" && available.google && input.provider === "google") {
    if (typeof input.callbackURL !== "string" || !input.callbackURL.startsWith("/account/?")) return error(400);
    const next = new URL(input.callbackURL, url.origin).searchParams.get("next");
    const callbackURL = "/account/?next=" + encodeURIComponent(destination(next));
    body = { provider: "google", callbackURL, errorCallbackURL: callbackURL };
  } else if (available.email && (path === "email-otp/send-verification-otp" || path === "sign-in/email-otp")) {
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    if (email.length > 254 || !/^[^\s@,<>;]+@[^\s@,<>;]+\.[^\s@,<>;]+$/.test(email)) return error(400);
    if (path === "email-otp/send-verification-otp") {
      if (input.type !== "sign-in") return error(400);
      if (!await allowCode(env, email)) return error(429);
      body = { email, type: "sign-in" };
    } else {
      if (typeof input.otp !== "string" || !/^\d{6}$/.test(input.otp)) return error(400);
      const next = typeof input.next === "string" && input.next === destination(input.next) ? input.next : null;
      options = signInOptions(env, url.origin, () => next);
      body = { email, otp: input.otp };
    }
  } else return error(404);

  const headers = new Headers(request.headers);
  headers.delete("Content-Length");
  const auth = betterAuth(options ?? accountOptions(env, url.origin));
  const response = await auth.handler(new Request(url, { method: "POST", headers, body: JSON.stringify(body) }));
  if (player && response.ok) {
    // always return the revoked session's clearing cookies, even during a service pause.
    try {
      await drive(env, player).fetch(url.origin + "/leave", { method: "POST", headers: { "X-Player-Id": player.id } });
    } catch {
      console.warn("live sign-out unavailable");
    }
  }
  // forward cookies but never expose the session token or provider user object to page scripts.
  const result = new Headers(response.headers);
  result.set("Cache-Control", "private, no-store");
  result.delete("Content-Length");
  result.delete("Location");
  const data = response.ok && path === "sign-in/social" ? { url: (await response.json()).url } : { ok: response.ok };
  return Response.json(data, { status: response.status, headers: result });
}

export async function joinDrive(request, env) {
  const url = new URL(request.url);
  if (request.method !== "GET" || request.headers.get("Origin") !== url.origin || url.search ||
      request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return error(403);
  const player = await currentPlayer(request, env);
  if (!player) return error(401);
  const headers = new Headers({
    "X-Player-Id": player.id, "X-Driver-Name": player.name, "X-Driver-Number": String(player.number),
  });
  for (const name of ["Upgrade", "Connection", "Sec-WebSocket-Key", "Sec-WebSocket-Version"]) {
    if (request.headers.has(name)) headers.set(name, request.headers.get(name));
  }
  return drive(env, player).fetch(request.url, { headers });
}
