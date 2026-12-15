import { expect, test } from "bun:test";
import { crowdActivity } from "../deck/activity.js";
import survey from "../deck/activity.json";
import district from "../deck/district.json";
import { footTraffic } from "../deck/foot-traffic.js";
import paths from "../deck/footways.json";
import { createPedestrians, createPeople, legPose } from "../deck/pedestrians.js";
import { Matrix4, Scene } from "../deck/three.js";
import { streetClearance } from "../deck/spatial.js";
import { carSweep, strike, tumble } from "../deck/walker-impacts.js";

const parked = { x: 0, z: 0, carX: 120, carZ: 120, carHeading: 0, speed: 0 };
const crossing = { walks: [], crossings: [[[-6, 0], [6, 0], 1.7, 10.3]] };
const sidewalk = {
  walks: [
    [
      [0, 0],
      [80, 0],
    ],
  ],
  crossings: [],
};

test("baked routes have a curb at both ends of each crossing and lie inside the district", () => {
  expect(paths.bounds).toEqual(district.bounds);
  const [north, east, south, west] = paths.bounds;
  const inside = ([x, z]) => x > north && x < south && z > east && z < west;
  expect(paths.walks.every((points) => points.length >= 2 && points.every(inside))).toBe(true);
  expect(
    paths.crossings.every(
      ([a, b, start, end]) =>
        inside(a) && inside(b) && start > 0 && end > start && end < Math.hypot(b[0] - a[0], b[1] - a[1]),
    ),
  ).toBe(true);
  const stale = createPedestrians(null, { bounds: [0, 0, 0, 0] }, null, null, paths);
  expect(stale.update(parked, 0)).toBe(false);
  expect(stale.canGreet({})).toBeFalse();
  expect(stale.greet(null)).toBeFalse();
  expect(stale.greeting).toBeNull();
});

test("the opening block has pedestrians by day, fewer after midnight and none in high flight", () => {
  const update = footTraffic(paths, crowdActivity(survey.sites));
  const spawn = { ...parked, x: 21.745, z: -268.604, carX: 21.745, carZ: -268.604 };
  const nearby = update(spawn, 0, null, 14);
  const day = nearby.length;
  expect(nearby.filter((p) => p.distance2 <= 40 ** 2).length).toBeGreaterThanOrEqual(4);
  expect(update(spawn, 0, null, 2).length).toBeLessThan(day);
  expect(update(spawn, 0, { x: spawn.x, z: spawn.z, y: 200 })).toHaveLength(0);
  expect(update(spawn, 0, { x: spawn.x, z: spawn.z, y: 20 })).toHaveLength(day);
});

test("busier pavements get more walkers, with pairs keeping their place as the camera moves", () => {
  const quiet = footTraffic(sidewalk, () => 0.55);
  const busy = footTraffic(sidewalk, () => 1.65);
  const before = busy(parked, 0);
  expect(before.length).toBeGreaterThan(quiet(parked, 0).length);
  expect(
    before.some((a, i) => before.some((b, j) => i !== j && a.phase === b.phase && Math.abs(a.z - b.z) > 0.5)),
  ).toBe(true);
  const positions = new Map(before.map((p) => [p.style, p.x]));
  for (const p of busy({ ...parked, x: 25 }, 1 / 30)) {
    expect(p.y).toBeCloseTo(0.147);
    expect(Math.abs(p.x - positions.get(p.style))).toBeLessThan(0.06);
  }
  const replay = footTraffic(sidewalk, () => 1.65);
  expect(replay(parked, 0).map((p) => p.style)).toEqual([...positions.keys()]);
});

test("walkers wait on a raised pavement, descend onto the crossing and yield to an approaching car", () => {
  const update = footTraffic(crossing);
  let waited = false,
    crossed = false,
    departure;
  for (let i = 0; i < 60 * 60; i++) {
    const [p] = update(parked, 1 / 60);
    if (!p.moving && p.y > 0.14) waited = true;
    if (p.moving && p.y < 0.03) crossed = true;
    if (waited && crossed && p.moving && p.s < 0.1 && Math.sin(p.yaw) > 0) {
      departure = p;
      break;
    }
  }
  expect(departure).toBeDefined();
  const car = { ...parked, carX: departure.x, carZ: 8, speed: 9 };
  const start = departure.x;
  for (let i = 0; i < 60; i++) update(car, 1 / 60);
  expect(departure.x - start).toBeLessThan(0.2);
  expect(departure.walking).toBeLessThan(0.05);
  for (let i = 0; i < 120; i++) update(parked, 1 / 60);
  expect(departure.x - start).toBeGreaterThan(2);
  expect(departure.y).toBeCloseTo(0.022);
});

test("a pedestrian sidesteps, looks at the car and resumes walking once it passes", () => {
  const update = footTraffic(sidewalk);
  const walker = update(parked, 0).find((p) => p.x > 10 && p.x < 35 && p.z > 0);
  const lane = walker.z;
  const car = { ...parked, carZ: 8, carX: walker.x, speed: 8 };
  for (let i = 0; i < 20; i++) update(car, 1 / 60);
  expect(walker.z).toBeLessThan(lane - 0.5);
  expect(Math.abs(walker.look)).toBeGreaterThan(0.4);
  expect(walker.pace).toBeGreaterThan(1.35);
  for (let i = 0; i < 60; i++) update(parked, 1 / 60);
  expect(walker.z).toBeCloseTo(lane);
  expect(walker.look).toBeCloseTo(0);
  expect(walker.pace).toBeCloseTo(1);
});

test("walkers pass the player at walking and running speeds, then regain their lane", () => {
  for (const speed of [0, 1.6, 6]) {
    const update = footTraffic(sidewalk);
    const player = { ...parked, walking: true, speed };
    const walker = update(player, 0).find(p => p.x > 10 && p.x < 35 && p.z > 0);
    const lane = walker.z;
    player.x = walker.x - 2.7;
    player.z = lane;
    let closest = Infinity;
    for (let i = 0; i < 300; i++) {
      player.x += speed / 60;
      update(player, 1 / 60);
      closest = Math.min(closest, Math.hypot(player.x - walker.x, player.z - walker.z));
    }
    expect(closest).toBeGreaterThan(0.71);
    expect(closest).toBeLessThan(1);
    expect(walker.x).toBeLessThan(player.x - 2);
    expect(walker.z).toBeCloseTo(lane, 3);
  }
});

test("a greeting pauses one trip, turns toward the player and releases without catching up", () => {
  const update = footTraffic(sidewalk);
  const player = { ...parked, walking: true, x: 24, z: -2 };
  const crowd = update(player, 0);
  const walker = crowd.find(p => p.distance2 < 9);
  const neighbour = crowd.find(p => p !== walker && p.moving);
  const { x, z, yaw, phase } = walker;
  const neighbourPhase = neighbour.phase;
  expect(update.greet(walker)).toBeTrue();
  expect(update.greeting).toBe(walker);
  for (let i = 0; i < 270; i++) update(player, 1 / 60);
  expect(walker.phase).toBe(phase);
  expect(walker.walking).toBeLessThan(0.01);
  expect(walker.x).toBe(x);
  expect(walker.z).toBe(z);
  expect(Math.cos(walker.yaw - Math.atan2(player.x - x, player.z - z))).toBeCloseTo(1, 5);
  expect(neighbour.phase).not.toBe(neighbourPhase);
  update.greet(null);
  expect(update.greeting).toBeNull();
  for (let i = 0; i < 120; i++) {
    const prev = walker.yaw;
    update(player, 1 / 60);
    expect(Math.cos(walker.yaw - prev)).toBeGreaterThan(0.99);
  }
  expect(walker.reply).toBeNull();
  expect(walker.yaw).toBeCloseTo(yaw);
  expect(walker.phase - phase).toBeGreaterThan(1);
  expect(walker.phase - phase).toBeLessThan(2);
});

test("running past a speaker leaves room without dragging them off their path", () => {
  const update = footTraffic(sidewalk);
  const player = { ...parked, walking: true, x: 24, z: -2, heading: Math.PI };
  const walker = update(player, 0).find(p => p.distance2 < 9);
  const { x, z } = walker;
  player.x = x;
  expect(update.greet(walker)).toBeTrue();
  for (let i = 0; i < 50; i++) {
    player.z += 0.1;
    update(player, 1 / 60);
    expect(Math.hypot(walker.x - x, walker.z - player.z)).toBeGreaterThan(0.71);
  }
  expect(walker.x).toBeCloseTo(x);
  expect(walker.z).toBeCloseTo(z);
});

test("greetings are local to active street walkers and cannot freeze recovery or road crossings", () => {
  const update = footTraffic(sidewalk);
  const player = { ...parked, walking: true, x: 80, z: 2 };
  const pair = update(player, 0).filter(p => p.distance2 < 9);
  expect(pair).toHaveLength(2);
  expect(pair.every(p => !p.moving && update.canGreet(p))).toBeTrue();
  expect(update.greet({ ...pair[0] })).toBeFalse();
  expect(update.canGreet({ ...pair[0], fall: {} })).toBeFalse();
  expect(update.canGreet({ ...pair[0], returnTo: {} })).toBeFalse();
  for (const [mode, flight] of [
    [{ walking: false }], [{ replay: true }], [{ spectating: true }], [{ room: "lobby" }],
    [{ roadY: 12 }], [{ x: 65 }], [{}, { x: 80, z: 0, y: 100 }],
  ]) {
    update(player, 0);
    expect(update.greet(pair[0])).toBeTrue();
    update({ ...player, ...mode }, 1 / 60, flight);
    expect(update.greeting).toBeNull();
    expect(update.greet(pair[1])).toBeFalse();
  }
  const intersection = footTraffic(crossing);
  const observer = { ...player, x: 0 };
  let person;
  for (let i = 0; i < 900; i++) {
    [person] = intersection(observer, 1 / 30);
    if (person.y < 0.03) break;
  }
  expect(person.y).toBeCloseTo(0.022);
  expect(intersection.greet(person)).toBeFalse();
});

test("the existing hand instance rises to eye level, waves, then rests", () => {
  const scene = new Scene();
  const previous = globalThis.document;
  const context = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  let crowd;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => context }) };
    crowd = createPeople(scene, { domElement: { clientWidth: 390 } }, footTraffic(sidewalk));
  } finally {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  }
  const player = { ...parked, walking: true, x: 24, z: -2 };
  crowd.update(player, 0);
  const i = crowd.people.findIndex(p => p.distance2 < 9);
  const walker = crowd.people[i];
  expect(crowd.greet(walker)).toBeTrue();
  const matrix = new Matrix4();
  const hands = scene.getObjectByName("foot-hand");
  const raised = [];
  for (let frame = 0; frame < 135; frame++) {
    crowd.update(player, 1 / 60);
    hands.getMatrixAt(i * 2 + 1, matrix);
    if (matrix.elements[13] > walker.y + 1.6 * walker.scale) raised.push(matrix.elements[12]);
  }
  expect(raised.length).toBeGreaterThan(30);
  expect(Math.max(...raised) - Math.min(...raised)).toBeGreaterThan(0.15);
  expect(matrix.elements[13]).toBeLessThan(walker.y + walker.scale);
  expect(hands.count).toBe(2 * crowd.count);
  crowd.reset();
  expect(crowd.greeting).toBeNull();
  expect(crowd.greet(walker)).toBeFalse();
  crowd.dispose();
});

function approach(speed = 14, options = {}, flight = null) {
  const update = footTraffic(sidewalk, undefined, () => 0.145);
  const walker = update(parked, 0).find((p) => p.x > 10 && p.x < 35 && p.z > 0);
  const { x, z } = walker;
  const car = { ...parked, x, carX: x, speed, ...options };
  for (let offset = 2.8; offset > 0 && !walker.fall; offset -= Math.abs(speed) / 60) {
    car.z = car.carZ = z + offset * Math.sign(speed);
    update(car, 1 / 60, flight);
  }
  return { walker, update, car };
}

test("the same walker lifts, bounces, slides, gets up and returns to the sidewalk without a jump", () => {
  const { walker: p, update } = approach();
  const start = p.z;
  expect(p.fall.vz).toBeLessThan(0);
  const height = p.fall.height;
  const phase = p.phase;
  update(parked, 0);
  expect(p.fall.height).toBe(height);
  let peak = 0, contact, rest, rose = false;
  for (let i = 0; i < 60 * 16; i++) {
    const x = p.x, z = p.z;
    const crowd = update(parked, 1 / 60);
    expect(crowd.includes(p)).toBe(true);
    expect(Math.hypot(x - p.x, z - p.z)).toBeLessThan(0.28);
    if (!p.fall) continue;
    peak = Math.max(peak, p.fall.height);
    expect(p.fall.height).toBeGreaterThanOrEqual(0.17 * p.scale);
    if (p.fall.age > 0.5 && p.fall.vy > 0) contact ??= p.z;
    if (p.fall.still > 0) rest ??= p.z;
    if (p.fall.rise > 0) rose = true;
  }
  expect(peak).toBeGreaterThan(height + 0.45);
  expect(contact).toBeLessThan(start - 4);
  expect(rest).toBeLessThan(contact - 0.2);
  expect(rose).toBe(true);
  expect(p.fall).toBeNull();
  expect(p.returnTo).toBeNull();
  expect(p.phase).not.toBe(phase);
});

test("reverse throws in reverse and walking, flight, replay, elevated and slow passes do not launch", () => {
  expect(approach(-9).walker.fall.vz).toBeGreaterThan(0);
  expect(approach(22).walker.fall.vy).toBeGreaterThan(approach(6).walker.fall.vy);
  for (const mode of [{ walking: true }, { replay: true }, { spectating: true }, { roadY: 11 }])
    expect(approach(12, mode).walker.fall).toBeUndefined();
  expect(approach(12, {}, { x: 24, z: 0, y: 5 }).walker.fall).toBeUndefined();
  expect(approach(1).walker.fall).toBeUndefined();
  const { update, walker } = approach();
  update.reset();
  const fresh = update(parked, 0).find((p) => p.style === walker.style);
  expect(fresh.fall).toBeUndefined();
});

function launch(speed = 60, offset = 0) {
  const p = { x: offset, z: 0, y: 0, yaw: 0, scale: 1 };
  const car = { carX: 0, carZ: 3, carHeading: 0, speed };
  const sweep = carSweep(car, { ...car, carZ: 3 - 0.1 * speed }, 0.1);
  strike(p, p.x, p.z, sweep);
  return p;
}

test("sweeps catch a hit between frames, distinguish a near miss and reject a teleport", () => {
  expect(launch().fall.vz).toBeLessThan(0);
  expect(launch(60, 1.27).fall).toBeUndefined();
  expect(launch(60, 1.1).fall.vx).toBeGreaterThan(0);
  const car = { carX: 0, carZ: 20, carHeading: 0, speed: 40 };
  expect(carSweep(car, { ...car, carZ: -20 }, 0.05)).toBeUndefined();
});

test("wall deflection keeps the body outside the building and the result stable across frame rates", () => {
  const clearance = streetClearance({ buildings: [[[-10, -5], [10, -5], [10, -8], [-10, -8]]] }, { radius: 0.28 });
  const results = [];
  for (const fps of [24, 60, 120]) {
    const p = launch();
    let closest = Infinity;
    for (let i = 0; i < fps * 2; i++) {
      tumble(p, 1 / fps, () => 0, clearance);
      closest = Math.min(closest, p.z);
    }
    expect(closest).toBeGreaterThanOrEqual(-4.721);
    expect(closest).toBeLessThan(-4.5);
    expect(p.z).toBeGreaterThan(closest + 1);
    expect(p.fall.grounded).toBe(true);
    results.push(p.z);
  }
  expect(Math.max(...results) - Math.min(...results)).toBeLessThan(0.01);
});

test("a walker caught on the hood slides off before recovering", () => {
  const p = launch(9);
  const car = { carHeading: 0, carX: 0, carZ: 2.1 };
  let supported = false;
  for (let i = 0; i < 240 && p.fall; i++) {
    car.carZ = Math.max(-5, car.carZ - 9 / 60);
    tumble(p, 1 / 60, () => 0, null, car);
    if (Math.abs(p.z - car.carZ) < 1.2 && Math.abs(p.x) < 1) {
      supported = true;
      expect(p.fall.height).toBeGreaterThan(0.9);
    }
  }
  expect(supported).toBe(true);
  expect(p.fall).toBeNull();
});

test("the knee links reach the ankle while the planted foot counters forward motion", () => {
  for (let frame = 0; frame < 60; frame++) {
    const phase = (frame / 60) * 2 * Math.PI;
    const { hip, z, lift, upper, lower } = legPose(phase, 1);
    expect(-0.424 * (Math.sin(upper) + Math.sin(lower))).toBeCloseTo(z, 5);
    expect(hip - 0.424 * (Math.cos(upper) + Math.cos(lower))).toBeCloseTo(0.087 + lift, 5);
    if (frame <= 30) {
      expect(lift).toBeCloseTo(0);
      expect(z + (frame * 0.655) / 30).toBeCloseTo(0.655 / 2);
    } else {
      expect(lift).toBeGreaterThan(0);
      expect(legPose(phase + Math.PI, 1).lift).toBeCloseTo(0);
    }
  }
});
