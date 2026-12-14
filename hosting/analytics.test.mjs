import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { launch, navigation } from "./analytics.js";

const migration = await Bun.file(new URL("./migrations/0007_city_analytics.sql", import.meta.url)).text();
const origin = "https://opencitystreets.com";
function request(headers = {}, country = "CA") {
  const r = new Request(origin + "/?private=do-not-store", { headers: {
    "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", ...headers,
  } });
  r.cf = { country };
  return r;
}

test("group hourly loads and city activity without passing identifiers to storage", async () => {
  using db = new Database(":memory:");
  db.exec(migration);
  let now = 3600;
  db.function("unixepoch", () => now);
  const pending = [];
  const ctx = { waitUntil(task) { pending.push(task); } };
  const env = { PLAYERS: { prepare(sql) {
    return { bind: (...keys) => ({ run: () => db.run(sql, ...keys) }) };
  } } };
  const social = request({ Referer: "https://t.co/private?email=test", Cookie: "sensitive" });
  navigation(social, env, ctx, "hub");
  now += 3400;
  navigation(social, env, ctx, "hub");
  navigation(request({ Referer: "https://notx.com/" }, "invalid"), env, ctx, "toronto");
  const selection = request({ Referer: origin + "/index.html?query=test" });
  navigation(selection, env, ctx, "hub", "dubai");
  launch(selection, env, ctx, "dubai");
  now += 200;
  launch(selection, env, ctx, "dubai");
  await Promise.all(pending);
  expect(db.query("SELECT * FROM site_activity ORDER BY site").values()).toEqual([
    [3600, "hub", "CA", "x", 2], [3600, "toronto", "XX", "other", 1],
  ]);
  expect(db.query("SELECT * FROM city_activity ORDER BY hour, event").values()).toEqual([
    [3600, "hub_select", "dubai", "CA", 1], [3600, "launch", "dubai", "CA", 1],
    [7200, "launch", "dubai", "CA", 1],
  ]);
});

test("exclude speculative fetches, non-documents, opt-outs and known bots", () => {
  const ctx = { waitUntil() { throw Error("unexpected measurement"); } };
  for (const headers of [{ "Sec-Purpose": "prefetch;prerender" }, { Purpose: "prefetch" },
    { "Sec-Fetch-Mode": "cors" }, { "Sec-Fetch-Dest": "iframe" }]) {
    navigation(request(headers), {}, ctx, "hub");
  }
  const bot = request();
  bot.cf.botManagement = { verifiedBot: true };
  for (const r of [bot, request({ DNT: "1" }), request({ "Sec-GPC": "1" })]) {
    navigation(r, {}, ctx, "hub");
    launch(r, {}, ctx, "dubai");
  }
  for (const Referer of ["", "malformed", origin + "/account/", origin + ".other.example/"]) {
    navigation(request({ Referer }), {}, ctx, "hub", "dubai");
  }
});
