// each walker has a stable route seed. simulate the blocks around the player,
// rebuilding the distant walkers from their own movement clocks on re-entry.
import { place } from "./location.js";
import { carSweep, rejoin, strike, tumble } from "./walker-impacts.js";

const tau = 2 * Math.PI;
const cell = 96;
const key = (x, z) => x * 2048 + z;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const ramp = (x) => clamp(x, 0, 1);
const mix = (a, b, t) => a + (b - a) * t;
function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

function route(points, crossing) {
  const spans = [0];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i],
      [a, b] = points[i - 1];
    length += Math.hypot(x - a, z - b);
    spans.push(length);
  }
  return { points, spans, length, crossing };
}

function point(path, s) {
  let left = 0,
    right = path.spans.length - 1;
  while (right - left > 1) {
    const m = (left + right) >> 1;
    if (path.spans[m] < s) left = m;
    else right = m;
  }
  const t = ramp((s - path.spans[left]) / Math.max(0.001, path.spans[right] - path.spans[left]));
  const [x, z] = path.points[left],
    [a, b] = path.points[right];
  return [mix(x, a, t), mix(z, b, t)];
}

// nearby walkers travel in lanes. crossings have long waits on the curb,
// and the gait and look direction change while pivoting to turn around.
function sample(person) {
  const { path, from, to, phase, duration, wait } = person;
  const forward = phase < duration + wait;
  const time = forward ? phase : phase - duration - wait;
  const fraction = ramp(time / duration);
  const s = mix(forward ? from : to, forward ? to : from, fraction);
  const [x, z] = point(path, s),
    [x0, z0] = point(path, s - 0.55),
    [x1, z1] = point(path, s + 0.55);
  const pivot = ramp((time - duration - 0.12) / 0.62);
  const yaw = Math.atan2(x1 - x0, z1 - z0) + (forward ? 0 : Math.PI) + Math.PI * pivot;
  const lateral = path.crossing ? 0 : (forward ? 1 : -1) * person.lane * Math.cos(pivot * Math.PI);
  const bearing = Math.atan2(x1 - x0, z1 - z0);
  const offset = lateral + person.dodge;
  person.x = x + Math.cos(bearing) * offset;
  person.z = z - Math.sin(bearing) * offset;
  person.yaw = yaw;
  person.moving = time < duration;
  person.s = s;
  person.y = 0.147;
  if (path.crossing) {
    const [a, b] = path.crossing;
    person.y = 0.022 + 0.125 * ramp((Math.max(a - s, s - b) + 0.09) / 0.18);
  }
}

function seedWalkers(section, clock) {
  const { path, from, to, density, id } = section;
  const r = random(Math.imul(id + 7, 2654435761));
  const crossing = Boolean(path.crossing);
  const n = crossing ? 1 : Math.max(1, Math.round(((to - from) * density) / 14));
  const speed = 1.15 + r() * 0.45,
    duration = (to - from) / speed;
  const wait = crossing ? 9 + 8 * r() : 1.5 + 3 * r();
  const cycle = 2 * (duration + wait);
  const phase0 = clock + r() * cycle;
  const people = [];
  for (let i = 0; i < n; i++) {
    const phase = (phase0 + (cycle * (i + 0.22 * r())) / n) % cycle;
    const pair = !crossing && r() < 0.22;
    const threshold = r() / (crossing ? Math.min(1, density) : 1);
    for (let j = 0; j <= (pair ? 1 : 0); j++) {
      const person = {
        path,
        from,
        to,
        duration,
        wait,
        phase,
        cycle,
        threshold,
        lane: pair ? (j === 0 ? 0.49 : -0.21) : 0.32 + 0.16 * r(),
        dodge: 0,
        walking: 1,
        pace: 1,
        style: Math.floor(r() * 0xffffffff),
        speed,
        gait: r() * tau,
        scale: 0.925 + r() * 0.14,
      };
      sample(person);
      people.push(person);
    }
  }
  return people;
}

// only react to a moving car headed towards the walker. people wait on
// the near curb, hurry out of the crossing or lean away on the sidewalk.
function move(p, driver, dt, player) {
  const { carX, carZ, carHeading } = driver;
  const dx = p.x - carX,
    dz = p.z - carZ;
  const speed = driver.walking ? 0 : driver.speed;
  const approach = (dx * Math.sin(carHeading) - dz * Math.cos(carHeading)) * Math.sign(speed);
  const across = dx * Math.cos(carHeading) + dz * Math.sin(carHeading);
  const alert =
    Math.abs(speed) > 1 && approach > 0 && approach < 4 + Math.abs(speed) * 1.65 && Math.abs(across) < 3.8;
  const gap = dx * dx + dz * dz;
  const cross = p.path.crossing;
  const headingOut = p.phase < p.duration + p.wait;
  const onCurb = cross && (headingOut ? p.s < cross[0] - 0.48 : p.s > cross[1] + 0.48);
  let yieldToCar = alert && onCurb;
  // also wait when a stopped car is blocking the next step.
  if (gap < 10 && dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) < 0) yieldToCar = true;
  let target = yieldToCar ? 0 : alert ? 1.6 : 1;
  const side = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
  const turn = headingOut ? 1 : -1;
  let sidestep = alert && !cross ? (0.53 * Math.sign(side) - p.lane) * turn : 0;
  if (player && p.moving) {
    const x = player.x - p.x, z = player.z - p.z;
    if (x * x + z * z < 6.25) {
      const ahead = x * Math.sin(p.yaw) + z * Math.cos(p.yaw);
      // measure from the original lane, so taking a step doesn't flip the
      // choice of passing side. favour the centre of the path when head-on.
      const across = x * Math.cos(p.yaw) - z * Math.sin(p.yaw);
      const lane = across + p.dodge * turn;
      if (ahead > -1.65 && Math.abs(lane) < 0.87) {
        const offset = cross ? 0 : p.lane;
        const pass = Math.sign(lane + offset) || Math.sign(p.lane);
        const aim = clamp(lane + offset - pass * 0.87, -0.7, 0.7);
        const blend = ramp(Math.min((2.4 - ahead) / 1.4, (ahead + 1.65) / 1.15));
        sidestep = (aim - offset) * turn * blend;
        if (ahead > 0 && ahead < 1 && Math.abs(across) < 0.65) target = 0;
      }
    }
  }
  p.pace = mix(p.pace, target, Math.min(1, dt * 12));
  p.phase = (p.phase + dt * p.pace) % p.cycle;
  p.dodge = mix(p.dodge, sidestep, Math.min(1, dt * 6));
  sample(p);
  const moving = p.moving ? p.pace : 0;
  p.walking = mix(p.walking, moving, Math.min(1, dt * 12));
  p.gait = (p.gait + (dt * moving * p.speed * Math.PI) / (0.655 * p.scale)) % tau;
  p.look = mix(p.look || 0, alert ? -0.68 * Math.sign(side) : 0, Math.min(1, dt * 5));
}

// hold the route clock while talking and turn back before stepping off.
// the head leads the shoulders through the shorter arc in both directions.
function respond(p, player, dt) {
  const reply = p.reply;
  p.x = reply.x;
  p.z = reply.z;
  const target = player ? Math.atan2(player.x - p.x, player.z - p.z) : reply.yaw;
  const delta = Math.atan2(Math.sin(target - p.yaw), Math.cos(target - p.yaw));
  p.yaw += clamp(delta * (1 - Math.exp(-10 * dt)), -5.8 * dt, 5.8 * dt);
  p.look = mix(p.look, clamp(delta, -0.64, 0.64), 1 - Math.exp(-14 * dt));
  p.moving = false;
  p.pace = 0;
  p.walking *= Math.exp(-13 * dt);
  reply.age += dt;
  reply.weight = ramp(reply.weight + (player ? 1 : -1) * dt * 4);
  if (!player && !reply.weight && Math.abs(delta) < 0.035) p.reply = null;
}

export function footTraffic(footways, activity = () => 1, ground = () => 0, clearance) {
  const cells = new Map();
  let id = 0;
  function add(path) {
    const n = Math.ceil(path.length / 90);
    for (let i = 0; i < n; i++) {
      const from = (i * path.length) / n,
        to = ((i + 1) * path.length) / n;
      const [x, z] = point(path, (from + to) / 2);
      const k = key(Math.floor(x / cell), Math.floor(z / cell));
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push({ path, from, to, x, z, id: id++, density: activity(x, z) });
    }
  }
  for (const points of footways.walks) add(route(points, null));
  for (const [a, b, first, last] of footways.crossings) add(route([a, b], [first, last]));
  let clock = 0,
    active = new Map(),
    originX = Infinity,
    originZ = Infinity;
  const visible = [];
  let previous, player;
  function update(pose, dt, flight, hour = 14) {
    clock += dt;
    visible.length = 0;
    const street = !flight && !pose.replay && !pose.spectating && !pose.room &&
      !pose.carriageway && !(pose.roadY > 0.3);
    const car = street && !pose.walking ? pose : null;
    player = street && pose.walking ? pose : null;
    if (update.greeting && !update.canGreet(update.greeting)) update.greet(null);
    const sweep = carSweep(previous, car, dt);
    previous = car && { carX: car.carX, carZ: car.carZ, carHeading: car.carHeading, speed: car.speed };
    if (flight && flight.y > 85) return visible;
    const { x, z } = flight || pose;
    if (Math.hypot(x - originX, z - originZ) > 12) {
      const near = new Map();
      originX = x;
      originZ = z;
      const u = Math.floor(x / cell),
        v = Math.floor(z / cell);
      for (let a = u - 2; a <= u + 2; a++)
        for (let b = v - 2; b <= v + 2; b++) {
          const sections = cells.get(key(a, b));
          if (!sections) continue;
          for (const s of sections) {
            if (Math.hypot(x - s.x, z - s.z) > 175) continue;
            near.set(s.id, active.get(s.id) ?? seedWalkers(s, clock));
          }
        }
      active = near;
    }
    const density =
      place.activityAt?.(hour).walking ?? 0.21 + 0.79 * ramp(Math.min((hour - 4) / 4, (24 - hour) / 5));
    for (const people of active.values())
      for (const p of people) {
        if (p.fall) tumble(p, dt, ground, clearance, car);
        else {
          const { x: startX, z: startZ } = p;
          if (p.returnTo) rejoin(p, car, dt, ground);
          else if (p.reply && player) respond(p, p === update.greeting ? player : null, dt);
          else {
            if (p.reply) p.reply = null;
            move(p, pose, dt, player);
          }
          if (!p.returnTo && p.threshold > density) continue;
          if (sweep) strike(p, startX, startZ, sweep);
        }
        const distance2 = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (distance2 > 110 ** 2) continue;
        p.distance2 = distance2;
        visible.push(p);
      }
    if (update.greeting && !visible.includes(update.greeting)) update.greet(null);
    giveSpace(visible, update.greeting);
    if (player) clearPlayer(visible, player);
    return visible;
  }
  update.greeting = null;
  update.canGreet = (p) => {
    if (!player || !p?.path || p.fall || p.returnTo || (player.x - p.x) ** 2 + (player.z - p.z) ** 2 > 49)
      return false;
    const crossing = p.path.crossing;
    return !crossing || !p.moving || p.s < crossing[0] || p.s > crossing[1];
  };
  update.greet = (person) => {
    if (person && (!visible.includes(person) || !update.canGreet(person))) return false;
    if (!player && update.greeting) update.greeting.reply = null;
    if (person && person !== update.greeting) {
      const { x, z, yaw } = person.reply ?? person;
      person.reply = { x, z, yaw, age: 0, weight: 0 };
    }
    update.greeting = person;
    return true;
  };
  update.reset = () => {
    update.greeting = player = null;
    previous = null;
    active.clear();
    visible.length = 0;
    originX = originZ = Infinity;
    clock = 0;
  };
  return update;
}

// a running player can close the last gap faster than a sidestep.
function clearPlayer(people, { x, z, heading = 0 }) {
  for (const p of people) {
    if (p.fall || p.returnTo || p.distance2 > 1.5) continue;
    const dx = p.x - x, dz = p.z - z;
    if (dx * dx + dz * dz >= 0.72 ** 2) continue;
    // move sideways, so a player running straight through a stationary
    // group doesn't pull anyone forward or flip them across the camera.
    const s = Math.sin(heading), c = Math.cos(heading);
    const along = dx * s - dz * c, across = dx * c + dz * s;
    const side = Math.abs(across) < 0.001 ? Math.sign(p.lane) : Math.sign(across);
    const shift = side * Math.sqrt(Math.max(0, 0.72 ** 2 - along * along)) - across;
    p.x += c * shift;
    p.z += s * shift;
    p.distance2 = 0.72 ** 2;
  }
}

// ease apart where paths meet, especially abreast pairs meeting an oncoming
// walker. these local corrections never alter the underlying trip or its clock.
function giveSpace(people, greeting) {
  for (let i = 1; i < people.length; i++) {
    const a = people[i];
    if (a.fall) continue;
    for (let j = 0; j < i; j++) {
      const b = people[j];
      if (b.fall) continue;
      const dx = a.x - b.x,
        dz = a.z - b.z;
      const gap = dx * dx + dz * dz;
      if (gap >= 0.65 * 0.65 || !gap) continue;
      const push = 0.65 / Math.sqrt(gap) - 1;
      const share = a === greeting ? 0 : b === greeting ? 1 : 0.5;
      a.x += dx * push * share;
      a.z += dz * push * share;
      b.x -= dx * push * (1 - share);
      b.z -= dz * push * (1 - share);
    }
  }
}
