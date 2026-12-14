import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { betterAuth } from "better-auth";
import { accountOptions } from "./auth-config.js";
import { isSubscribed, multiplayerNotifications } from "./multiplayer-notifications.js";
import { regions } from "./worlds.js";

const origin = "https://game.example.test";
const endpoint = origin + "/api/multiplayer-notifications";

function request(env, cookie, payload, headers = {}, suffix = "") {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  return multiplayerNotifications(new Request(endpoint + suffix, {
    method: "POST", body,
    headers: {
      Cookie: cookie, Origin: origin, "Content-Type": "application/json",
      "Content-Length": String(body.length), ...headers,
    },
  }), env);
}

// use real session cookies and a local mailbox. add the d1 statement interface to sqlite.
async function fixture(db) {
  db.exec("PRAGMA foreign_keys = ON");
  for (const migration of ["0001_better_auth", "0002_players", "0003_driver_profiles", "0008_multiplayer_notifications"]) {
    db.exec(await Bun.file(import.meta.dir + "/migrations/" + migration + ".sql").text());
  }
  const prepare = db.prepare.bind(db);
  db.prepare = sql => {
    const statement = prepare(sql);
    statement.bind = (...args) => ({
      first: () => statement.get(...args),
      run: () => ({ ...statement.run(...args), success: true }),
    });
    return statement;
  };
  let otp;
  const env = {
    ACCOUNT_ORIGIN: origin, PLAYERS: db, DRIVES: {}, BETTER_AUTH_SECRET: crypto.randomUUID(),
    LOGIN_MAIL: "cloudflare",
    EMAIL: { async send({ text }) { otp = text.match(/Your code is (\d{6})/)[1]; } },
    MULTIPLAYER_REQUESTS: { limit: async () => ({ success: true }) },
  };
  const auth = betterAuth(accountOptions(env, origin));
  async function login(email) {
    await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
    const response = await auth.api.signInEmailOTP({ body: { email, otp }, asResponse: true });
    expect(response.ok).toBe(true);
    return response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  }
  return { env, login };
}

test("each verified driver can subscribe and cancel independently in every solo city", async () => {
  using db = new Database(":memory:");
  const { env, login } = await fixture(db);
  const alice = await login("alice@example.invalid");
  const bob = await login("bob@example.invalid");
  const rows = () => db.query("SELECT * FROM multiplayer_notifications").all();
  expect(rows()).toHaveLength(0);
  async function set(cookie, city, subscribed) {
    const response = await request(env, cookie, { city, subscribed });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ subscribed });
  }
  await set(alice, "beirut", true);
  const [{ player_id: player }] = rows();
  expect(rows()[0]).toEqual({ player_id: player, city: "beirut", consented_at: expect.any(Number), consent_version: 1 });
  expect(await isSubscribed(db, player, "beirut")).toBe(true);
  expect(await isSubscribed(db, player, "dubai")).toBe(false);
  db.run("UPDATE multiplayer_notifications SET consented_at = 1");
  for (const city of Object.keys(regions)) await set(alice, city, true);
  expect(rows()).toHaveLength(5);
  expect(rows().find(r => r.city === "beirut").consented_at).toBe(1);
  await set(bob, "beirut", true);
  await set(alice, "beirut", false);
  await set(alice, "beirut", false);
  expect(await isSubscribed(db, player, "beirut")).toBe(false);
  expect(await isSubscribed(db, player, "dubai")).toBe(true);
  expect(rows()).toHaveLength(5);
  db.run("DELETE FROM user WHERE email = 'alice@example.invalid'");
  expect(rows()).toHaveLength(1);
  expect(rows()[0].city).toBe("beirut");
  expect(rows()[0].player_id).not.toBe(player);
});

test("only a same-origin, explicit preference for a single eligible city can be submitted", async () => {
  const choice = { city: "calgary", subscribed: true };
  const send = (payload, headers, suffix) => request({}, "", payload, headers, suffix);
  const read = await multiplayerNotifications(new Request(endpoint), {});
  expect(read.status).toBe(405);
  expect(read.headers.get("Allow")).toBe("POST");
  expect((await send(choice, { Origin: "https://other.example.test" })).status).toBe(403);
  expect((await send(choice, {}, "?city=dubai")).status).toBe(403);
  expect((await send(choice, { "Content-Type": "text/plain" })).status).toBe(415);
  expect((await send("x".repeat(129))).status).toBe(413);
  for (const body of [
    "{", null, { city: "dubai" }, { ...choice, subscribed: "false" }, { ...choice, city: "toronto" },
    { ...choice, city: "london" }, { ...choice, city: "__proto__" }, { ...choice, city: ["beirut"] },
    { ...choice, player_id: "other" }, { ...choice, email: "other@example.invalid" },
  ]) {
    expect((await send(body)).status).toBe(400);
  }
});

test("invalid sessions, throttling and storage failures never confirm an opt-in", async () => {
  using db = new Database(":memory:");
  const { env, login } = await fixture(db);
  const cookie = await login("test@example.invalid");
  const send = (session = cookie) => request(env, session, { city: "new-york", subscribed: true });
  expect((await send("")).status).toBe(401);
  db.run("UPDATE user SET emailVerified = 0");
  expect((await send()).status).toBe(401);
  db.run("UPDATE user SET emailVerified = 1, banned = 1");
  expect((await send()).status).toBe(401);
  db.run("UPDATE user SET banned = 0");
  let limited;
  env.MULTIPLAYER_REQUESTS.limit = async ({ key }) => { limited = key; return { success: false }; };
  const response = await send();
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("60");
  expect(limited).toBe(db.query("SELECT id FROM players").get().id);
  expect(db.query("SELECT * FROM multiplayer_notifications").all()).toHaveLength(0);
  env.MULTIPLAYER_REQUESTS.limit = async () => ({ success: true });
  db.run("DROP TABLE multiplayer_notifications");
  const unavailable = await send();
  expect(unavailable.status).toBe(503);
  expect(unavailable.headers.get("Cache-Control")).toBe("private, no-store");
  expect(unavailable.body).toBeNull();
});
