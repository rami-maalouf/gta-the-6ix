import { afterEach, expect, test } from "bun:test";
import { place } from "../deck/location.js";

const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else delete globalThis.localStorage;
});

const win = { won: true, done: true, reward: 3000 };

test("only a complete win can pay and the local unlock survives a reload", async () => {
  const saves = new Map([[place.key + ":garage:1", '{"owned":true}']]);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key) => saves.get(key), setItem: (key, value) => saves.set(key, value) },
  });
  const first = await import("../deck/venture-reward.js?first");
  expect(first.ventureCredits()).toBe(0);
  expect(first.finishVenture({ ...win, won: false })).toBe(0);
  expect(first.finishVenture({ ...win, done: false })).toBe(0);
  expect(first.finishVenture({ ...win, reward: 10000 })).toBe(0);
  expect(first.finishVenture(win)).toBe(3000);
  expect(first.finishVenture(win)).toBe(0);
  const second = await import("../deck/venture-reward.js?reload");
  expect(second.ventureCredits()).toBe(3000);
  expect(second.finishVenture(win)).toBe(0);
  expect(saves.get(place.key + ":garage:1")).toBe('{"owned":true}');
  expect(saves.size).toBe(2);
});

test("when local storage is blocked the prize is usable once for the session", async () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw Error("storage disabled");
    },
  });
  const session = await import("../deck/venture-reward.js?session");
  expect(session.ventureCredits()).toBe(0);
  expect(session.finishVenture(win)).toBe(3000);
  expect(session.ventureCredits()).toBe(3000);
  expect(session.finishVenture(win)).toBe(0);
});
