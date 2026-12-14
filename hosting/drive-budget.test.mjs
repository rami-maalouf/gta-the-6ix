import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { billingPeriod, DriveBudget, multiplayerAvailable, withDeadline } from "./drive-budget.js";

const december = Date.UTC(2026, 11, 6);
const january = Date.UTC(2027, 0, 6);
const sql = db => ({
  exec(query, ...args) {
    const rows = db.query(query).all(...args);
    return { toArray: () => rows };
  },
});

test("requests and inbound messages from all hosts share a persistent cycle", () => {
  using db = new Database(":memory:");
  const budget = new DriveBudget(sql(db));
  expect(budget.available(december)).toBe(true);
  expect(budget.available(december, { requests: 79_999_999, messages: 19, hostMs: 0 })).toBe(true);
  expect(budget.available(december + 3000, { requests: 0, messages: 1, hostMs: 0 })).toBe(false);
  const restored = new DriveBudget(sql(db));
  expect(restored.available(january - 1)).toBe(false);
  expect(restored.available(january)).toBe(true);
  expect(billingPeriod(january - 1)).toBe(december);
  expect(billingPeriod(january)).toBe(january);
  expect(billingPeriod(Date.UTC(2028, 2, 1))).toBe(Date.UTC(2028, 1, 6));
});

test("active time has a separate ceiling even with few messages", () => {
  using db = new Database(":memory:");
  const budget = new DriveBudget(sql(db));
  const add = hostMs => budget.available(december, { requests: 1, messages: 0, hostMs });
  expect(add(750 * 3600000 - 1)).toBe(true);
  expect(add(1)).toBe(false);
  expect(budget.available(december)).toBe(false);
  expect(budget.available(january)).toBe(true);
});

test("an unavailable presence object leaves solo available", async () => {
  await expect(withDeadline(new Promise(() => {}), 10)).rejects.toThrow("presence unavailable");
  const env = { DISTRICTS: { getByName: () => ({
    available: async () => { throw Error("usage paused"); },
  }) } };
  expect(await multiplayerAvailable(env)).toBe(false);
});
