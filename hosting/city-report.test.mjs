import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { cityReport, summarize } from "./city-report.mjs";

function fixture() {
  const db = new Database(":memory:");
  db.function("unixepoch", () => Date.parse("2026-12-14T20:52:31Z") / 1000);
  db.exec("CREATE TABLE city_activity(hour INTEGER, event TEXT, world TEXT, country TEXT, total INTEGER)");
  db.exec("CREATE TABLE site_activity(hour INTEGER, site TEXT, country TEXT, source TEXT, total INTEGER)");
  return db;
}

test("use production by default and reject ambiguous or unsafe inputs before calling wrangler", () => {
  expect(cityReport([])).toEqual(cityReport(["24"]));
  expect(cityReport([]).mode).toBe("--remote");
  expect(cityReport(["--local"]).mode).toBe("--local");
  expect(cityReport(["--local", "7"])).toEqual(cityReport(["7", "--local"]));
  for (const args of [["-1"], ["0"], ["1.5"], ["1e2"], ["1; DROP TABLE city_activity"],
    ["999999999999999999"], ["--unknown"], ["1", "2"], ["--local", "--local"]]) {
    expect(() => cityReport(args)).toThrow("Usage");
  }
});

test("empty periods still show the database clock and all six cities", () => {
  using db = fixture();
  const rows = db.query(cityReport([]).sql).all();
  expect(rows[0].start_utc).toBe("2026-12-13 21:00:00");
  expect(rows[0].cutoff_utc).toBe("2026-12-14 20:52:31");
  const { loads, sources, origins, cities, countries } = summarize(rows);
  expect(loads).toEqual({ hub: 0, toronto: 0 });
  expect(sources).toEqual([]);
  expect(origins).toEqual([]);
  expect(countries).toEqual([]);
  expect(cities.map(row => row.world).sort()).toEqual(["beirut", "calgary", "dubai", "new-york", "san-francisco", "toronto"]);
  for (const { world, ...counts } of cities) expect(counts).toEqual({ hub_select: 0, toronto_select: 0, launch: 0 });
});

test("break down homepage loads by source and country without multiplying overlapping city activity", () => {
  using db = fixture();
  db.exec(`INSERT INTO city_activity VALUES (unixepoch() / 3600 * 3600, 'launch', 'toronto', 'CA', 2);
    INSERT INTO site_activity VALUES
    (unixepoch() / 3600 * 3600 - 7200, 'hub', 'US', 'other', 99),
    (unixepoch() / 3600 * 3600 - 3600, 'hub', 'US', 'x', 4),
    (unixepoch() / 3600 * 3600, 'hub', 'US', 'x', 3),
    (unixepoch() / 3600 * 3600, 'hub', 'CA', 'x', 1),
    (unixepoch() / 3600 * 3600, 'toronto', 'CA', 'x', 8),
    (unixepoch() / 3600 * 3600, 'toronto', 'CA', 'direct', 4),
    (unixepoch() / 3600 * 3600, 'toronto', 'XX', 'internal', 1),
    (unixepoch() / 3600 * 3600 + 3600, 'toronto', 'CA', 'other', 99)`);
  const report = summarize(db.query(cityReport(["2"]).sql).all());
  expect(report.loads).toEqual({ hub: 8, toronto: 13 });
  expect(report.sources).toEqual([
    { source: "x", hub: 8, toronto: 8 },
    { source: "direct", hub: 0, toronto: 4 },
    { source: "internal", hub: 0, toronto: 1 },
  ]);
  expect(report.origins).toEqual([
    { country: "CA", hub: 1, toronto: 12 },
    { country: "US", hub: 7, toronto: 0 },
    { country: "XX", hub: 0, toronto: 1 },
  ]);
  expect(report.countries).toEqual([{ world: "toronto", country: "CA", hub_select: 0, toronto_select: 0, launch: 2 }]);
});

test("separate site selections and launches by city and country across the requested UTC hours", () => {
  using db = fixture();
  db.exec(`INSERT INTO city_activity VALUES
    (unixepoch() / 3600 * 3600 - 7200, 'hub_select', 'toronto', 'CA', 99),
    (unixepoch() / 3600 * 3600 - 3600, 'hub_select', 'toronto', 'CA', 3),
    (unixepoch() / 3600 * 3600, 'hub_select', 'toronto', 'CA', 1),
    (unixepoch() / 3600 * 3600, 'toronto_select', 'toronto', 'CA', 5),
    (unixepoch() / 3600 * 3600, 'launch', 'toronto', 'CA', 6),
    (unixepoch() / 3600 * 3600, 'launch', 'toronto', 'XX', 2),
    (unixepoch() / 3600 * 3600, 'launch', 'beirut', 'CA', 1),
    (unixepoch() / 3600 * 3600 + 3600, 'launch', 'beirut', 'CA', 99)`);
  const rows = db.query(cityReport(["2"]).sql).all();
  expect(rows[0].start_utc).toBe("2026-12-14 19:00:00");
  const { cities, countries } = summarize(rows);
  expect(cities).toContainEqual({ world: "toronto", hub_select: 4, toronto_select: 5, launch: 8 });
  expect(countries).toEqual([
    { world: "beirut", country: "CA", hub_select: 0, toronto_select: 0, launch: 1 },
    { world: "toronto", country: "CA", hub_select: 4, toronto_select: 5, launch: 6 },
    { world: "toronto", country: "XX", hub_select: 0, toronto_select: 0, launch: 2 },
  ]);
});
