import { spatialGrid } from "./spatial.js";
import { vehicleTune, forwardAccel, topSpeed, brakeDecel, lateralLimit } from "./car-envelope.js";

// every rival drives the player's car. each driver only scales its drive force, braking and
// grip by a percent or two from that car, so the field differs by style and not by machinery.
export const drivers = [
  {
    name: "Maya",
    color: "#ff723b",
    style: "Late braking",
    power: 0.995,
    brake: 1,
    grip: 1,
    delay: 0.34,
  },
  {
    name: "Jules",
    color: "#b186ff",
    style: "Fast launch",
    power: 1,
    brake: 0.985,
    grip: 0.99,
    delay: 0.21,
  },
  {
    name: "Noah",
    color: "#35d4ff",
    style: "Top speed",
    power: 0.985,
    brake: 0.995,
    grip: 1,
    delay: 0.43,
  },
];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const mix = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function courseEdges(district, parking) {
  const widths = spatialGrid(20),
    objects = spatialGrid(20);
  for (const road of district.roads) {
    for (let i = 1; i < road.points.length; i++) {
      const [x, z] = road.points[i - 1],
        [u, v] = road.points[i];
      widths.add(Math.min(x, u) - 1, Math.min(z, v) - 1, Math.max(x, u) + 1, Math.max(z, v) + 1, {
        x,
        z,
        dx: u - x,
        dz: v - z,
        width: road.width,
      });
    }
  }
  function include(x, z, r) {
    objects.add(x - 8, z - 8, x + 8, z + 8, { x, z, r });
  }
  for (const [x, z, r] of district.obstacles ?? []) include(x, z, r);
  for (const { x, z } of district.props ?? []) include(x, z, 0.22);
  for (const [x, z, angle] of parking) {
    for (const t of [-1.27, 0, 1.27]) include(x - Math.sin(angle) * t, z - Math.cos(angle) * t, 0.99);
  }
  return (x, z, heading) => {
    let width = 9.5,
      best = 1;
    for (const edge of widths.at(x, z)) {
      const u = x - edge.x,
        v = z - edge.z;
      const t = clamp((u * edge.dx + v * edge.dz) / (edge.dx ** 2 + edge.dz ** 2 || 1), 0, 1);
      const d = (u - t * edge.dx) ** 2 + (v - t * edge.dz) ** 2;
      if (d < best) {
        best = d;
        width = edge.width;
      }
    }
    let right = Math.max(0, Math.min(2.38, width / 2 - (width < 7 ? 2.12 : 1.36))),
      left = -right;
    const co = Math.cos(heading),
      si = Math.sin(heading);
    for (const ob of objects.at(x, z)) {
      const u = ob.x - x,
        v = ob.z - z;
      const along = u * si - v * co;
      if (Math.abs(along) > 3.45 + ob.r) continue;
      const side = u * co + v * si;
      if (side > 0) right = Math.min(right, Math.max(0, side - ob.r - 1.22));
      else left = Math.max(left, Math.min(0, side + ob.r + 1.22));
    }
    return { right, left };
  };
}

// lay a smooth racing line through the original route, retaining its metre scale
// for ranking, checkpoints and the map. constrain both lanes before narrow gaps.
function racingLine(route, edges) {
  const n = Math.ceil(route.length / 2),
    step = route.length / n;
  const path = Array.from({ length: n + 1 }, (_, i) => {
    const along = i * step;
    const [x, z] = route.at(along);
    const limits = edges(x, z, route.heading(along));
    let sx = x,
      sz = z;
    for (let d = 2; d <= 8; d += 2) {
      const [a, b] = route.at(along - d),
        [u, v] = route.at(along + d);
      sx += a + u;
      sz += b + v;
    }
    const weight = clamp(Math.min(along, route.length - along) / 8, 0, 1);
    return { x: mix(x, sx / 9, weight), z: mix(z, sz / 9, weight), ...limits };
  });
  const at = (i) => path[clamp(i, 0, n)];
  for (let i = 0; i <= n; i++) {
    const p = path[i],
      a = at(i - 1),
      b = at(i + 1);
    p.h = Math.atan2(b.x - a.x, a.z - b.z);
    p.scale = Math.max(0.57, Math.hypot(b.x - a.x, b.z - a.z) / (i === 0 || i === n ? step : 2 * step));
  }
  for (let i = 0; i <= n; i++) {
    const p = path[i];
    p.bend = wrap(at(i + 1).h - at(i - 1).h) / (2 * step * p.scale);
    // a driver's inside track must still leave space around the corner kerb.
    if (p.bend > 0.045) p.right = Math.min(p.right, 1.45);
    if (p.bend < -0.045) p.left = Math.max(p.left, -1.45);
  }
  for (const direction of [1, -1]) {
    for (let j = 1; j <= n; j++) {
      const i = direction === 1 ? j : n - j;
      path[i].left = Math.max(path[i].left, path[i - direction].left - step * 0.1);
      path[i].right = Math.min(path[i].right, path[i - direction].right + step * 0.1);
    }
  }
  // work backwards from every apex to find the last safe braking point.
  function speedPlan(profile) {
    const speed = new Float32Array(n + 1);
    for (let i = n; i >= 0; i--) {
      const p = path[i];
      const bend = Math.abs(p.bend);
      const corner = Math.sqrt(profile.grip / Math.max(0.001, bend));
      const brake =
        i === n ? Infinity : Math.sqrt(speed[i + 1] ** 2 + 2 * profile.brake * step * p.scale * 0.91);
      speed[i] = Math.min(profile.top, corner, brake);
    }
    return speed;
  }
  function sample(along, speeds) {
    const value = clamp(along / step, 0, n),
      i = Math.min(n - 1, Math.floor(value)),
      f = value - i;
    const a = path[i],
      b = path[i + 1];
    return {
      x: mix(a.x, b.x, f),
      z: mix(a.z, b.z, f),
      h: a.h + wrap(b.h - a.h) * f,
      left: mix(a.left, b.left, f),
      right: mix(a.right, b.right, f),
      scale: mix(a.scale, b.scale, f),
      bend: mix(a.bend, b.bend, f),
      speed: speeds ? mix(speeds[i], speeds[i + 1], f) : 0,
    };
  }
  return { sample, speedPlan };
}

function position(car, point, steer = 0) {
  const { h, x, z } = point;
  car.x = x + Math.cos(h) * car.offset;
  car.z = z + Math.sin(h) * car.offset;
  car.heading = h + steer;
  car.steering = clamp(point.bend * 6 + steer * 1.55, -1, 1);
}
const lanePosition = (line, side) => (side < 0 ? Math.max(line.left, -2.21) : Math.min(line.right, 2.21));

// how far each tier is from the player's own car. nightmare is that car exactly: the same
// drive force, braking and grip, driven on the same racing line. the easier tiers give up a
// little drive, grip and braking, so a rookie is a few percent slower on every straight and
// corner. pace scales the target speed the rival aims for, a small allowance for missed lines.
export const tiers = {
  rookie: { name: "Rookie", pace: 0.95, power: 0.93, grip: 0.94, brake: 0.93 },
  club: { name: "Club", pace: 0.98, power: 0.96, grip: 0.97, brake: 0.96 },
  pro: { name: "Pro", pace: 0.99, power: 0.98, grip: 0.99, brake: 0.98 },
  nightmare: { name: "Nightmare", pace: 1, power: 1, grip: 1, brake: 1 },
};
export const tierNames = Object.keys(tiers);

// a course's own label sets its default tier, and the player may pick any tier.
export function tierFor(course) {
  return tiers[course.difficulty] ?? tiers.club;
}

// `car` is the player's selection: the garage model id and whether it is the track edition.
export function rivalField(course, district, parking = [], tier = tierFor(course), car = {}) {
  const { route } = course;
  const track = racingLine(route, courseEdges(district, parking));
  const difficulty = tier.pace;
  const tune = vehicleTune(car.vehicle, car.track);
  const rivals = drivers.map((base, i) => {
    const torque = base.power * tier.power;
    const driver = {
      ...base,
      tune,
      torque,
      top: topSpeed(tune, torque),
      grip: lateralLimit(tune, base.grip * tier.grip),
      brake: brakeDecel(tune, base.brake * tier.brake),
    };
    const along = (drivers.length - i) * Math.min(7, route.length / 8),
      edge = track.sample(along);
    const lane = i === 1 ? 1 : -1;
    const car = {
      ...driver,
      along,
      lane,
      offset: lanePosition(edge, lane),
      speed: 0,
      brakeLight: false,
      speeds: track.speedPlan(driver),
      finishTicks: null,
      place: i + 1,
      cooldown: 0,
      yaw: 0,
    };
    position(car, edge);
    return car;
  });
  const state = { rivals, place: 4, total: 4 };
  let time = 0,
    complete = false;
  const player = {};
  const field = [...rivals, player];
  function advance(car, dt, grip) {
    const road = track.sample(car.along, car.speeds);
    const pace = Math.sqrt(grip) * difficulty;
    let target = road.speed * pace;
    const feeler = 4.7 + car.speed * 0.66;
    const upcoming = track.sample(car.along + feeler);
    // form a single file before a pinch point, while there is still room to brake.
    const beyond = track.sample(car.along + 1.8 * feeler);
    const distant = track.sample(car.along + 3.0 * feeler);
    const merge = [road, upcoming, beyond, distant].some((p) => p.right - p.left < 2.65);
    let lane = car.lane;
    let steerTo = lanePosition(upcoming, lane);
    let leader = null,
      gap = Infinity;
    car.cooldown = Math.max(0, car.cooldown - dt);
    for (const other of field) {
      const distance = other.along - car.along;
      if (other === car || other.finishTicks != null || distance <= 0 || distance > 92 || distance >= gap)
        continue;
      if (
        (!merge || other === player) &&
        Math.abs(other.offset - car.offset) > 2.14 &&
        Math.abs(other.offset - steerTo) > 2.14
      )
        continue;
      leader = other;
      gap = distance;
    }
    if (leader) {
      const alternate = lanePosition(upcoming, -lane);
      const blocked = field.some(
        (other) =>
          other !== car &&
          other.finishTicks == null &&
          Math.abs(other.offset - alternate) < 2.14 &&
          other.along - car.along > -6 - Math.max(0, other.speed - car.speed) * 1.3 &&
          other.along - car.along < feeler + 13 + Math.max(0, car.speed - other.speed) * 1.5,
      );
      const passing =
        !blocked &&
        !merge &&
        !car.cooldown &&
        gap < feeler + 12 &&
        leader.speed < target - 0.4 &&
        Math.abs(alternate - leader.offset) > 2.14;
      if (passing) {
        lane = car.lane = -lane;
        steerTo = alternate;
        car.cooldown = 2.25;
      }
      // brake until the rear bumper has cleared the intended passing line.
      if (Math.abs(car.offset - leader.offset) < 2.15 || !passing) {
        // leave enough approach distance to steer around a stopped player
        // when an occupied passing lane finally opens.
        const queued = leader.speed < 2 && Math.abs(steerTo - leader.offset) < 2.14;
        const room = gap - (queued ? 14 : merge ? 8 : 5.6) - car.speed * 0.12;
        const safe = Math.sqrt(leader.speed ** 2 + 2 * car.brake * grip * Math.max(0, room));
        target = Math.min(target, Math.max(0, safe + Math.min(0, room) * 2));
      }
    }
    const speed = car.speed;
    const power = forwardAccel(car.tune, car.torque, speed, grip);
    car.speed = clamp(target, Math.max(0, speed - car.brake * grip * dt), speed + power * dt);
    car.brakeLight = car.speed < speed - 0.5 * dt;
    const step = (speed + car.speed) * 0.5 * dt;
    car.along = Math.min(
      route.length,
      car.along + step / (road.scale * clamp(1 - road.bend * car.offset, 0.72, 1.28)),
    );
    const next = track.sample(car.along);
    const old = car.offset;
    const shift = step * (speed < 9 ? 0.38 : 0.23);
    car.offset = clamp(old + clamp((steerTo - old) * 3.1 * dt, -shift, shift), next.left, next.right);
    // steering has inertia. ease in a pass rather than snapping the body sideways.
    car.yaw += (Math.atan2(car.offset - old, Math.max(step, 0.02)) - car.yaw) * Math.min(1, dt * 7);
    position(car, next, car.yaw);
    if (car.along >= route.length - 11) car.finishTicks = time;
  }
  function update(pose, elapsedTicks, along, phase, weather) {
    if (complete || phase === "ready") return state;
    const road = track.sample(along);
    player.offset = (pose.x - road.x) * Math.cos(road.h) + (pose.z - road.z) * Math.sin(road.h);
    player.along = along;
    player.speed = Math.max(0, (pose.speed || 0) * Math.cos((pose.heading ?? road.h) - road.h));
    const grip = weather === "snow" ? 0.52 : weather === "rain" ? 0.82 : 1;
    while (time < elapsedTicks && rivals.some((car) => car.finishTicks === null)) {
      const step = Math.min(1, elapsedTicks - time);
      time += step;
      for (const car of rivals) {
        if (car.finishTicks === null && time > car.delay * 60) advance(car, step / 60, grip);
      }
    }
    complete = phase === "complete";
    player.finishTicks = complete ? elapsedTicks : null;
    const sorted = field
      .slice()
      .sort((a, b) => (a.finishTicks ?? Infinity) - (b.finishTicks ?? Infinity) || b.along - a.along);
    sorted.forEach((car, i) => (car.place = i + 1));
    state.place = player.place;
    return state;
  }
  return { state, update };
}
