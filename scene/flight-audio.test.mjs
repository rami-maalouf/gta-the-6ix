import { expect, test } from "bun:test";
import { flightMix } from "../deck/flight-audio.js";

const plane = { jet: false, speed: 60, throttle: 0.8, verticalSpeed: -1, gear: 1, state: 2 };

test("the runway fades out at rotation while wind keeps growing to cruise", () => {
  for (const jet of [false, true]) {
    const rolling = { ...plane, jet, state: 1, speed: jet ? 71 : 58 };
    const airborne = { ...rolling, state: 2 };
    const lift = flightMix(airborne, undefined, rolling);
    const cruise = flightMix({ ...airborne, speed: jet ? 141 : 112 });
    expect(flightMix(rolling).rumble).toBeGreaterThan(flightMix({ ...rolling, speed: 15 }).rumble);
    expect(lift.rumble).toBe(0);
    expect(lift.wind).toBe(flightMix(rolling).wind);
    expect(cruise.wind).toBeGreaterThan(lift.wind);
    expect(lift.liftoff).toBe(true);
    expect(flightMix(airborne, undefined, airborne).liftoff).toBe(false);
  }
});

test("the cabin softens the engine and the passenger seat favours it over the wind", () => {
  const chase = flightMix(plane);
  const cockpit = flightMix(plane, "driver");
  const window = flightMix(plane, "window");
  expect(window.engine).toBeLessThan(chase.engine);
  expect(window.engine).toBeGreaterThan(cockpit.engine);
  expect(window.wind).toBeLessThan(cockpit.wind);
  expect(cockpit.wind).toBeLessThan(chase.wind);
  expect(window.cutoff).toBeLessThan(cockpit.cutoff);
  expect(cockpit.cutoff).toBeLessThan(chase.cutoff);
  expect(window.pitch).toBe(chase.pitch);
});

test("manual and gradual gear changes sound once, never on a fresh approach", () => {
  const up = { ...plane, gear: 0 };
  expect(flightMix(up, undefined, plane).gearMoved).toBe(true);
  expect(flightMix(plane, undefined, up).gearMoved).toBe(true);
  const gear = [0, 0.2, 0.48, 0.5, 0.7, 1].map((gear) => ({ ...plane, gear }));
  expect(gear.filter((p, i) => flightMix(p, undefined, gear[i - 1]).gearMoved)).toHaveLength(1);
  expect(flightMix(up).gearMoved).toBe(false);
});

test("touchdown uses the last descent rate and never repeats during rollout or a crash", () => {
  const landed = { ...plane, state: 4, verticalSpeed: 0 };
  const soft = flightMix(landed, undefined, plane);
  const firm = flightMix(landed, undefined, { ...plane, verticalSpeed: -4 });
  expect(soft.touchdown).toBeGreaterThan(0);
  expect(firm.touchdown).toBeGreaterThan(soft.touchdown);
  expect(soft.rumble).toBeGreaterThan(0);
  expect(flightMix(landed, "driver", landed).touchdown).toBeNull();
  expect(flightMix({ ...landed, speed: 0 }).rumble).toBe(0);
  expect(flightMix({ ...plane, state: 5 }, undefined, plane)).toMatchObject({
    touchdown: null, wind: 0, intake: 0, engine: 0, rumble: 0,
  });
});
