import { expect, mock, test } from "bun:test";
import { Database } from "bun:sqlite";
import { session } from "./session.js";

// exercise the sign-in page and worker without requiring a staged game.
const gate = await Bun.file(new URL("./gate.html", import.meta.url)).text();
mock.module("cloudflare:workers", () => ({ DurableObject: class {} }));
mock.module("./gate.html", () => ({ default: gate }));
mock.module("./.build/landing.json", () => ({ default: ["/index.html"] }));
mock.module("./.build/media.json", () => ({ default: {} }));
const canonical = "/_shared/" + "a".repeat(64) + ".glb";
mock.module("./.build/shared.json", () => ({ default: {
  aliases: { "/deck/car.glb": canonical },
  objects: { [canonical]: { type: "model/gltf-binary", size: 32, etag: '"' + "a".repeat(64) + '"' } },
} }));
const { default: worker } = await import("./worker.js");

const origin = "https://example.test";
const env = {
  SESSION_KEY: "test".repeat(12),
  ASSETS: { fetch: async url => new Response(url.pathname) },
};

function visit(path, cookie = "") {
  return worker.fetch(new Request(origin + path, { headers: { Cookie: cookie } }), env);
}

const entry = async response => JSON.parse((await response.text()).match(/id="account-state">([^<]+)</)[1]);

test("count play links on both homepages without counting account redirects or mode choices", async () => {
  const hub = (await import("./ocs/worker.js")).default;
  const keys = [];
  const state = { ...env, PLAYERS: { prepare: () => ({ bind: (...args) => ({ run: () => keys.push(args) }) }) } };
  const pending = [];
  const ctx = { waitUntil(promise) { pending.push(promise); } };
  const headers = { "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", Referer: origin + "/" };
  for (const [site, paths] of [[hub, ["/", "/beirut", "/toronto", "/account", "/unknown"]],
    [worker, ["/", "/play/?start=union", "/play/?online=1", "/account/?next=%2Fplay%2F", "/controller/"]]]) {
    for (const path of paths) await site.fetch(new Request(origin + path, { headers }), state, ctx);
  }
  await Promise.all(pending);
  expect(keys).toEqual([
    ["hub", "XX", "other"], ["hub_select", "beirut", "XX"], ["hub_select", "toronto", "XX"],
    ["toronto", "XX", "other"], ["toronto_select", "toronto", "XX"],
  ]);
});

test("account screens stay private and use only first-party scripts", async () => {
  for (const path of ["/play/", "/account/", "/controller/"]) {
    const response = await visit(path);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store, no-transform");
    expect(response.headers.get("Content-Security-Policy")).toContain("script-src 'self';");
  }
});

test("sign-in remembers each map start without preselecting a mode", async () => {
  for (const scene of [
    "flight", "yonge", "union", "drift", "bitondos", "sumaq", "uoft", "tmu", "lake-devo",
    "allan-gardens", "queens-park", "berczy", "harbourfront", "hto", "front", "st-george", "city-hall", "kensington",
  ]) {
    const next = "/play/?start=" + scene;
    const redirect = await visit("/play?start=" + scene);
    expect(redirect.status).toBe(308);
    expect(redirect.headers.get("Location")).toBe(origin + next);
    for (const query of ["", "&online=0", "&online=1"]) {
      const response = await visit(next + query);
      expect(response.headers.has("Set-Cookie")).toBe(false);
      expect(await entry(response)).toEqual({ next, player: null, email: false, google: false });
    }
  }
});

test("unknown redirects cannot become sign-in return destinations", async () => {
  for (const next of ["/play/", "/controller/", "/play/?start=drift"]) {
    expect((await entry(await visit("/account/?next=" + encodeURIComponent(next)))).next).toBe(next);
  }
  for (const next of [
    "/play/?start=unknown", "/play/?start=drift&other=1", "/play/?start=union#x",
    "/controller/?claimed=1", "/app.wasm", "//example.invalid/", "https://example.invalid/",
  ]) {
    expect((await entry(await visit("/account/?next=" + encodeURIComponent(next)))).next).toBe("/play/");
  }
  expect((await entry(await visit("/play/?start=invalid"))).next).toBe("/play/");
});

test("regional games require sign-in and never expose their source or another city as a redirect", async () => {
  for (const city of ["new-york", "san-francisco", "beirut", "dubai", "calgary"]) {
    const next = "/worlds/" + city + "/";
    expect((await visit(next.slice(0, -1))).headers.get("Location")).toBe(origin + next);
    for (const path of [next, next + "?online=1", "/account/?next=" + encodeURIComponent(next)]) {
      expect(await entry(await visit(path))).toMatchObject({ player: null, next });
    }
    expect((await visit(next + "index.html")).status).toBe(404);
    for (const file of ["app.wasm", "deck/bremner.glb", "deck/scenery/index.json", "flights"]) {
      expect((await visit(next + file)).status).toBe(403);
    }
  }
  expect((await visit("/worlds/london/")).status).toBe(404);
  for (const next of ["/worlds/london/", "/worlds/dubai/?online=1", "/worlds/new-york/app.wasm"]) {
    expect((await entry(await visit("/account/?next=" + encodeURIComponent(next)))).next).toBe("/play/");
  }
});

test("protect shared redirects, canonical keys and scenery with the same play grant", async () => {
  const login = "__Secure-six-player.session_token=fixture";
  const auth = await session(new Request(origin, { headers: { Cookie: login } }), env);
  const qr = (await auth.issue("qr", "q".repeat(32), 120)).split(";")[0];
  const play = login + "; " + (await auth.issue("play", "verified", 120)).split(";")[0];
  for (const path of ["/deck/car.glb", canonical, "/deck/scenery/index.json", "/worlds/beirut/deck/scenery/core.glb.gz"]) {
    expect((await visit(path)).status).toBe(403);
    expect((await visit(path, qr)).status).toBe(403);
  }
  expect((await visit("/deck/car.glb", play)).headers.get("Location")).toBe(canonical);
  expect((await visit("/deck/scenery/index.json", play)).status).toBe(200);
  expect((await visit("/_shared/unknown.glb", play)).status).toBe(404);
});

test("only a signed-in game launch can record a city start", async () => {
  const post = (body, source = origin) => worker.fetch(new Request(origin + "/api/world-ready", {
    method: "POST", body, headers: { Origin: source, "Content-Type": "text/plain", "Content-Length": String(body.length) },
  }), env);
  expect((await post("/worlds/new-york/", "https://other.example")).status).toBe(403);
  expect((await post("/unknown/")).status).toBe(400);
  expect((await post("/worlds/dubai/")).status).toBe(401);
  expect((await post("/play/")).status).toBe(401);
});

test("the old signup and guest cookie cannot launch a game or grant asset access", async () => {
  const form = new URLSearchParams({ email: "test@example.invalid", next: "/play/" });
  const result = await worker.fetch(new Request(origin + "/signup", {
    method: "POST", body: form, headers: { Origin: origin, "Content-Length": String(form.toString().length) },
  }), env);
  expect(result.status).toBe(403);
  expect(result.headers.has("set-cookie")).toBe(false);
  const auth = await session(new Request(origin), env);
  const cookie = (await auth.issue("play", "guest", 600)).split(";")[0];
  for (const path of ["/play/", "/play/?online=1", "/play/?online=0", "/account/?online=1"]) {
    expect((await entry(await visit(path, cookie))).player).toBeNull();
  }
  for (const path of ["/app.wasm", "/online.js", "/flights"]) expect((await visit(path, cookie)).status).toBe(403);
  expect((await visit("/play/index.html", cookie)).status).toBe(404);
  const request = new Request(origin + "/drive", {
    headers: { Origin: origin, Cookie: cookie, Upgrade: "websocket", "X-Player-Id": crypto.randomUUID() },
  });
  expect((await worker.fetch(request, env)).status).toBe(401);
  expect((await visit("/drive", cookie)).status).toBe(403);
});

test("a phone claim grants only the controller, never the game or host socket", async () => {
  const auth = await session(new Request(origin), env);
  const qr = (await auth.issue("qr", "q".repeat(32), 120)).split(";")[0];
  expect(await (await visit("/controller/?claimed=1", qr)).text()).toBe("/controller/index.html");
  expect((await visit("/controller/controller.js", qr)).status).toBe(200);
  expect((await entry(await visit("/play/?online=0", qr))).player).toBeNull();
  expect((await visit("/app.wasm", qr)).status).toBe(403);
  const host = new Request(origin + "/host", { headers: { Origin: origin, Cookie: qr, Upgrade: "websocket" } });
  expect((await worker.fetch(host, env)).status).toBe(403);
});

test("username checks disclose only availability and require a same-origin, rate-limited request", async () => {
  let allow = true;
  const profiles = {
    ...env, ACCOUNT_ORIGIN: origin,
    NAME_LOOKUPS: { limit: async ({ key }) => ({ success: allow && key === "192.0.2.1" }) },
    PLAYERS: { prepare: () => ({ bind: name => ({ first: () => name === "Bay" ? { id: "hidden" } : null }) }) },
  };
  const post = (name, path = "check", extra = {}) => {
    const body = JSON.stringify({ username: name, player_id: "ignored" });
    return worker.fetch(new Request(origin + "/api/username/" + path, {
      method: "POST", body, headers: {
        Origin: origin, "Content-Type": "application/json", "Content-Length": String(body.length),
        "CF-Connecting-IP": "192.0.2.1", ...extra,
      },
    }), profiles);
  };
  expect((await visit("/api/username/check")).status).toBe(403);
  for (const path of ["check", "claim"]) {
    expect((await post("Bay", path, { Origin: "https://other.example.test" })).status).toBe(403);
    expect((await post("Bay", path, { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await post("X".repeat(512), path)).status).toBe(413);
    for (const bad of [null, 123, "ab", "a".repeat(17), "Bay St", "@@Queen", "école"]) {
      expect((await post(bad, path)).status).toBe(400);
    }
  }
  const available = await post(" @King_St ");
  expect(available.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await available.json()).toEqual({ username: "King_St", available: true });
  for (const name of ["Bay", "AdMin", "the_6ix", "Support"]) {
    expect(await (await post(name)).json()).toEqual({ username: name, available: false });
  }
  allow = false;
  expect((await post("Yonge")).status).toBe(429);
  expect((await post("Yonge", "claim")).status).toBe(401);
  const auth = await session(new Request(origin), env);
  const qr = (await auth.issue("qr", "q".repeat(32), 120)).split(";")[0];
  expect((await post("Yonge", "claim", { Cookie: qr })).status).toBe(401);
});

test("provider switches, canonical origin and account paths do not expose private config", async () => {
  const prod = {
    ...env, PLAYERS: {}, DRIVES: {}, EMAIL: {}, ACCOUNT_ORIGIN: origin,
    BETTER_AUTH_SECRET: crypto.randomUUID(), GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "secret",
  };
  const path = "/account/?online=1&next=" + encodeURIComponent("/play/?start=union");
  const page = () => worker.fetch(new Request(origin + path), prod);
  expect(await entry(await page())).toEqual({ next: "/play/?start=union", player: null, email: false, google: true });
  prod.LOGIN_MAIL = "cloudflare";
  expect((await entry(await page())).email).toBe(true);
  const alias = await worker.fetch(new Request("https://beta.example.test" + path), prod);
  expect(alias.headers.get("location")).toBe(origin + path);
});

test("account handlers reject foreign origins and omit internal auth endpoints", async () => {
  const root = { ...env, ACCOUNT_ORIGIN: origin };
  function post(path, source, input) {
    const body = JSON.stringify(input);
    return worker.fetch(new Request(origin + "/api/auth/" + path, {
      method: "POST", body, headers: { Origin: source, "Content-Type": "application/json", "Content-Length": String(body.length) },
    }), root);
  }
  expect((await post("sign-out", "https://example.invalid", {})).status).toBe(403);
  expect((await post("admin/list-users", origin, {})).status).toBe(404);
  expect((await post("email-otp/send-verification-otp", origin, { email: "a@example.invalid", type: "sign-in" })).status).toBe(404);
});

const signup = { email: "River+NY@EXAMPLE.invalid", city: "New York", consent: true, website: "" };

function requestCity(bindings, input = signup, extra = {}, query = "") {
  const body = typeof input === "string" ? input : JSON.stringify(input);
  return worker.fetch(new Request(origin + "/api/cities" + query, {
    method: "POST", body, headers: {
      Origin: origin, "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(body)), "CF-Connecting-IP": "192.0.2.1", ...extra,
    },
  }), bindings);
}

const allowCities = { limit: async ({ key }) => ({ success: key === "192.0.2.1" }) };

test("city consent is private, independent of sign-in and unique per normalized email and city", async () => {
  using db = new Database(":memory:");
  db.exec(await Bun.file(import.meta.dir + "/migrations/0004_city_waitlist.sql").text());
  const bindings = {
    CITY_REQUESTS: allowCities,
    PLAYERS: { prepare: sql => ({ bind: (...args) => ({ run() {
      db.run(sql, ...args);
      return { success: true };
    } }) }) },
  };
  const first = await requestCity(bindings);
  expect(first.status).toBe(204);
  expect(first.headers.get("Cache-Control")).toContain("no-store");
  expect(first.headers.has("Set-Cookie")).toBe(false);
  expect(await first.text()).toBe("");
  const rows = db.query("SELECT * FROM city_waitlist ORDER BY rowid");
  const [record] = rows.all();
  expect(record).toEqual({
    email: "river+ny@example.invalid", city: "New York", city_key: "new york",
    consent_version: 1, consented_at: expect.any(Number),
  });
  expect(record.consented_at).toBeWithin(Date.now() / 1000 - 10, Date.now() / 1000 + 1);
  db.run("UPDATE city_waitlist SET consented_at = 1");
  const duplicates = await Promise.all([" new  YORK ", "NYC", "New York City"].map(city =>
    requestCity(bindings, { ...signup, city, email: " river+ny@example.invalid ", consent_version: 10 })));
  for (const response of duplicates) {
    expect(response.status).toBe(first.status);
    expect([...response.headers]).toEqual([...first.headers]);
    expect(await response.text()).toBe("");
  }
  expect(rows.all()).toEqual([{ ...record, consented_at: 1 }]);
  for (const city of ["SF", "San Francisco", "dubai", "BEIRUT", "Sa\u0303o Paulo", "SÃO PAULO", "St. John’s", "St. John's", "دبي", "東京"]) {
    expect((await requestCity(bindings, { ...signup, city })).status).toBe(204);
  }
  expect(rows.all().map(row => row.city)).toEqual([
    "New York", "San Francisco", "Dubai", "Beirut", "São Paulo", "St. John's", "دبي", "東京",
  ]);
  expect((await requestCity(bindings, { ...signup, email: "another@example.invalid" })).status).toBe(204);
  expect(rows.all()).toHaveLength(9);
});

test("city submissions reject missing consent, bad fields, honeypots and malformed bodies before storage", async () => {
  const bindings = { CITY_REQUESTS: allowCities };
  for (const [field, values] of Object.entries({
    city: [undefined, null, true, "", "  ", "x".repeat(81), "123", "..", "A\nB", "A\u0000B", "<b>City</b>"],
    email: [undefined, null, 3, "not-an-email", "a@@b.test", "a..b@example.test", "a@-bad.domain", "a@b.test\r\n"],
    consent: [undefined, 1, false, "true", null],
    website: [undefined, true, "https://example.invalid"],
  })) {
    for (const value of values) {
      const response = await requestCity(bindings, { ...signup, [field]: value });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ field: field === "website" ? "form" : field });
    }
  }
  for (const body of ["{", null, [], 1]) expect((await requestCity(bindings, body)).status).toBe(400);
});

test("city waitlist rejects reads and cross-origin requests and fails closed on limiter or write errors", async () => {
  expect((await visit("/api/cities")).status).toBe(405);
  expect((await requestCity({}, signup, { Origin: "https://another.example.test" })).status).toBe(403);
  expect((await requestCity({}, signup, {}, "?city=Dubai")).status).toBe(403);
  expect((await requestCity({}, signup, { "Content-Type": "text/plain" })).status).toBe(415);
  expect((await requestCity({}, "x".repeat(1025))).status).toBe(413);
  const bindings = { CITY_REQUESTS: allowCities };
  const limited = await requestCity(bindings, signup, { "CF-Connecting-IP": "192.0.2.2" });
  expect(limited.status).toBe(429);
  expect(limited.headers.get("Retry-After")).toBe("60");
  for (const env of [{}, bindings, { ...bindings, PLAYERS: { prepare() { throw Error(signup.email); } } }]) {
    const failed = await requestCity(env);
    expect(failed.status).toBe(503);
    expect(failed.headers.get("Cache-Control")).toContain("no-store");
    expect(await failed.text()).toBe("");
  }
});
