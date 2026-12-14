import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";

mock.module("cloudflare:workers", () => ({ DurableObject: class {} }));
const { default: worker } = await import("./worker.js");
const read = path => Bun.file(new URL(path, import.meta.url)).text();
const origin = "https://opencitystreets.com";
const visit = (path, options, env = {}) => worker.fetch(new Request(origin + path, options), env);

test("only the domains environment attaches hostnames, both deployments share the city list", async () => {
  const site = Bun.JSONC.parse(await read("./wrangler.jsonc"));
  const toronto = Bun.JSONC.parse(await read("../wrangler.jsonc"));
  expect(site.routes).toBeUndefined();
  expect(site.assets.run_worker_first).toBe(true);
  expect(site.env.domains.routes).toEqual([
    { pattern: "opencitystreets.com", custom_domain: true },
    { pattern: "www.opencitystreets.com", custom_domain: true },
  ]);
  for (const config of [site, site.env.domains]) {
    expect(config.name).toBe("open-city-streets");
    expect(config.d1_databases).toEqual([{ ...toronto.d1_databases[0], migrations_dir: "../migrations" }]);
    expect(config.ratelimits).toEqual(toronto.ratelimits.filter(limit => limit.name === "CITY_REQUESTS"));
  }
});

test("www and insecure navigation preserve path and query, but never redirect form data", async () => {
  for (const base of ["https://www.opencitystreets.com", "http://www.opencitystreets.com", "http://opencitystreets.com"]) {
    const response = await worker.fetch(new Request(base + "/calgary?from=map"));
    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe(origin + "/calgary?from=map");
    const post = await worker.fetch(new Request(base + "/api/cities", { method: "POST" }));
    expect(post.status).toBe(403);
    expect(post.headers.has("Location")).toBe(false);
  }
});

test("city and project links redirect only to their fixed destinations", async () => {
  const account = next => "https://playthe6ix.com/account/?next=" + encodeURIComponent(next);
  const routes = [
    ["/toronto", account("/play/")],
    ["/account", account("/cities/")],
    ["/github", "https://github.com/rami-maalouf/open-city-streets"],
    ["/contribute", "https://github.com/rami-maalouf/open-city-streets/blob/main/CONTRIBUTING.md"],
    ...["new-york", "dubai", "beirut", "san-francisco", "calgary"].map(city => ["/" + city, account("/worlds/" + city + "/")]),
  ];
  for (const [path, target] of routes) {
    for (const suffix of ["", "/?next=https://example.invalid"]) {
      const response = await visit(path + suffix);
      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(target);
    }
  }
});

test("the hub serves its own files, keeps conditional requests and drops private headers", async () => {
  const env = { ASSETS: { fetch: async (url, { headers }) => {
    expect([...headers]).toEqual([["if-none-match", "previous"]]);
    return new Response(url.pathname + url.search);
  } } };
  const headers = { "If-None-Match": "previous", Cookie: "session=secret", Authorization: "secret" };
  for (const path of [
    "/", "/index.html", "/styles.css", "/app.js", "/globe.js", "/media/three-license.txt", "/cities.js", "/favicon.svg", "/robots.txt",
    "/media/toronto.webp", "/media/trailer.vtt", "/fonts/title.woff2", "/fonts/OFL.txt", "/fonts/archivo-license.txt",
  ]) {
    const response = await visit(path + "?tracking=example", { headers }, env);
    expect(await response.text()).toBe(path === "/" ? "/index.html" : path);
    expect(response.headers.get("Cache-Control")).toBe("public, no-cache");
    const policy = response.headers.get("Content-Security-Policy");
    if (path === "/" || path === "/index.html") {
      expect(policy).toContain("script-src 'self' https://static.cloudflareinsights.com;");
    } else {
      expect(policy).toContain("script-src 'self';");
      expect(policy).not.toContain("cloudflareinsights.com");
    }
    expect(policy).toContain("media-src 'self' https://playthe6ix.com;");
    expect(policy).toContain("connect-src 'self';");
    expect(policy).not.toContain("unsafe-inline");
  }
  expect(await (await visit("/", { method: "HEAD", headers }, env)).text()).toBe("");
});

test("only existing fingerprinted files are immutable, never the page, profile or arbitrary query versions", async () => {
  const hash = "a35fb90f9cdaf57cf42db31a";
  const paths = ["/globe.js", "/app.js", "/cities.js", "/styles.css", "/favicon.svg", "/media/planet.webp", "/fonts/fredoka.woff2", "/media/trailer.vtt"];
  const hashed = paths.map(path => path.replace(".", "." + hash + "."));
  const env = { ASSETS: { fetch: async (url, { headers }) => {
    if (!hashed.includes(url.pathname) && !paths.includes(url.pathname)) return new Response(null, { status: 404 });
    return headers.has("If-None-Match") ? new Response(null, { status: 304 }) : new Response(url.pathname);
  } } };
  for (const [i, path] of hashed.entries()) {
    const response = await visit(path, {}, env);
    expect(await response.text()).toBe(path);
    const cache = "public, max-age=31536000, immutable";
    expect(response.headers.get("Cache-Control")).toBe(cache);
    const conditional = await visit(path, { headers: { "If-None-Match": "same" } }, env);
    expect(conditional.status).toBe(304);
    expect(conditional.headers.get("Cache-Control")).toBe(cache);
    const mutable = await visit(paths[i] + "?v=" + hash, {}, env);
    expect(mutable.headers.get("Cache-Control")).toBe("public, no-cache");
    const missing = await visit(path.replace(hash, "0".repeat(24)), {}, env);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("Cache-Control")).toContain("no-store");
  }
  for (const path of ["/index." + hash + ".html", "/worker." + hash + ".js", "/globe.abcd.js"]) {
    expect((await visit(path)).status).toBe(404);
  }
  const profile = await visit("/api/player", {}, env);
  expect(await profile.json()).toEqual({ player: null });
  expect(profile.headers.get("Cache-Control")).toBe("private, no-store");
});

test("unlisted files, encoded paths, account and game routes never reach storage", async () => {
  for (const path of [
    "/play/", "/signup", "/api/users", "/app.wasm", "/worker.js", "/wrangler.jsonc",
    "/.dev.vars", "/media/.private.webp", "/media/worker.js", "/media/%2Ftest.png", "/fonts/secret.sql",
    "/media/%252e%252e%252fw.png", "/fonts/secret.txt", "//example.invalid", "/toronto//", "/toString",
  ]) {
    const response = await visit(path);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
  }
});

test("missing or unavailable assets cannot leak upstream errors", async () => {
  for (const status of [404, 500]) {
    const ASSETS = { fetch: async () => new Response("storage details", { status }) };
    const response = await visit("/media/missing.webp", {}, { ASSETS });
    expect(response.status).toBe(status === 404 ? 404 : 503);
    expect(await response.text()).toBe("");
  }
  const error = await visit("/");
  expect(error.status).toBe(503);
  expect(error.headers.get("Content-Security-Policy")).toContain("script-src 'self';");
});

function submit(env, input = {}, headers = {}) {
  const body = JSON.stringify({ city: "Calgary", email: "Reader@example.org", consent: true, website: "", ...input });
  return visit("/api/cities", {
    method: "POST", body, headers: {
      Origin: origin, "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)),
      "CF-Connecting-IP": "192.0.2.1", ...headers,
    },
  }, env);
}

test("same-origin consent is required and duplicates cannot reveal or replace a subscription", async () => {
  const db = new Database(":memory:");
  try {
    db.exec(await read("../migrations/0004_city_waitlist.sql"));
    const env = {
      CITY_REQUESTS: { limit: async ({ key }) => ({ success: key === "192.0.2.1" }) },
      PLAYERS: { prepare: sql => ({ bind: (...args) => ({ run: () => {
        db.prepare(sql).run(...args);
        return { success: true };
      } }) }) },
    };
    expect((await visit("/api/cities")).status).toBe(405);
    expect((await submit(env, {}, { Origin: "https://playthe6ix.com" })).status).toBe(403);
    expect((await submit(env, {}, { "Content-Length": "1025" })).status).toBe(413);
    expect((await submit(env, {}, { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await submit(env, {}, { "CF-Connecting-IP": "192.0.2.2" })).status).toBe(429);
    for (const input of [{ consent: false }, { consent: undefined }, { website: "bot" }, { city: "" }, { email: "a" }]) {
      expect((await submit(env, input)).status).toBe(400);
    }
    expect(db.query("SELECT * FROM city_waitlist").all()).toEqual([]);
    for (const city of ["Calgary", "CALGARY", "nyc", "New York"]) {
      const response = await submit(env, { city });
      expect(response.status).toBe(204);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(await response.text()).toBe("");
    }
    expect(db.query("SELECT email, city, consent_version FROM city_waitlist ORDER BY city").all()).toEqual([
      { email: "reader@example.org", city: "Calgary", consent_version: 1 },
      { email: "reader@example.org", city: "New York", consent_version: 1 },
    ]);
  } finally {
    db.close();
  }
});

test("missing or failing rate limits and database bindings return a private error", async () => {
  const CITY_REQUESTS = { limit: async () => ({ success: true }) };
  const PLAYERS = { prepare() { throw new Error("sensitive database details"); } };
  for (const env of [{}, { CITY_REQUESTS }, { CITY_REQUESTS, PLAYERS }]) {
    const response = await submit(env);
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.text()).toBe("");
  }
});
