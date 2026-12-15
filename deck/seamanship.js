// world metres, clockwise from east, as in the driving and flight cameras.
export const quay = { name: "Jack Layton", x: 126, z: -1354, island: false };
export const island = { name: "Centre Island", x: 1878, z: -1190, island: true };
const slips = {
  ski: [{ ...quay, x: 106 }, { ...island, x: 1889 }],
  ferry: [quay, island],
};
export const bearing = (from, to) => Math.atan2(to.x - from.x, from.z - to.z);
export const distance = (from, to) => Math.hypot(to.x - from.x, to.z - from.z);
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const approach = (from, to, delta) => from + clamp(to - from, -delta, delta);

// the chain follows the keel, including both ends of the double-ended ferry.
const hulls = {
  ski: { top: 28, reverse: 5, thrust: 8, brake: 10, drag: 0.16, radius: 0.88, keel: [-0.84, 0, 0.84] },
  ferry: { top: 11, reverse: 4, thrust: 1.1, brake: 1.6, drag: 0.035, radius: 5.8, keel: [-14.6, -10, -5, 0, 5, 10, 14.6] },
};

export function departure(kind, origin = kind === "ski" ? island : quay) {
  const inbound = origin.island;
  const [mainland, park] = slips[kind];
  const from = inbound ? park : mainland;
  const to = inbound ? mainland : park;
  return {
    kind, from, to, x: from.x, z: from.z, heading: bearing(from, to),
    speed: 0, sway: 0, yaw: 0, steer: 0, throttle: 0, pace: 0,
    time: 0, contact: 0, docked: false, cruise: false,
  };
}

function resolve(hull, p, contact) {
  const dx = Math.sin(p.heading), dz = -Math.cos(p.heading);
  for (const offset of hull.keel) {
    const hit = contact(p.x + dx * offset, p.z + dz * offset, hull.radius);
    if (!hit) continue;
    const { nx, nz, depth } = hit;
    p.x += nx * depth;
    p.z += nz * depth;
    const along = dx * nx + dz * nz, across = dx * nz - dz * nx;
    const closing = p.speed * along + p.sway * across;
    if (closing < 0) {
      // keep tangential motion so a glancing hit slides off the quay.
      p.speed -= closing * along;
      p.sway -= closing * across;
    }
    if (p.yaw * offset * across < 0) p.yaw = 0;
    p.contact = 1.3;
    p.cruise = false;
  }
}

function step(p, input, dt, contact) {
  const ferry = p.kind === "ferry";
  const hull = hulls[p.kind];
  const range = distance(p, p.to);
  const lever = input.brake ? 0 : input.y || Number(p.cruise);
  const braking = input.brake || p.speed * lever < 0;
  // reduce wash on final approach. steering is always manual.
  const limit = Math.sqrt(Math.max(2.25, (range - 6) * hull.brake * 1.2));
  const target = lever * (lever > 0 ? Math.min(hull.top, limit) : hull.reverse);
  const slowing = Math.abs(p.speed) > limit;
  const force = braking || slowing ? hull.brake : lever ? hull.thrust : 0.1 + hull.drag * Math.abs(p.speed);
  p.speed = approach(p.speed, target, dt * force);
  p.throttle += (Math.abs(lever) - p.throttle) * (1 - Math.exp(-dt * (ferry ? 1.6 : 6)));
  p.steer += (input.x - p.steer) * (1 - Math.exp(-dt * (ferry ? 3 : 10)));
  const flow = Math.min(1, Math.abs(p.speed) / (ferry ? 3.5 : 5));
  const rudder = ferry ? 0.035 + 0.14 * flow : (0.24 + 1.46 * flow) / (1 + Math.abs(p.speed) * 0.036);
  const turn = p.steer * rudder * (p.speed < -0.3 ? -1 : 1);
  p.yaw += (turn - p.yaw) * (1 - Math.exp(-dt * (ferry ? 1.5 : 7)));
  p.heading += dt * p.yaw;
  // conserve lateral momentum as the bow swings, then let the hull bite.
  p.sway = (p.sway - p.speed * p.yaw * dt) * Math.exp(-dt * (ferry ? 1.25 : 4));
  p.speed += p.sway * p.yaw * dt;
  const dx = Math.sin(p.heading), dz = -Math.cos(p.heading);
  p.x += dt * (dx * p.speed - dz * p.sway);
  p.z += dt * (dz * p.speed + dx * p.sway);
  p.contact = Math.max(0, p.contact - dt);
  resolve(hull, p, contact);
  p.pace = Math.min(1, Math.abs(p.speed) / hull.top);
  if (distance(p, p.to) <= 5 && Math.hypot(p.speed, p.sway) < 3) {
    p.docked = true;
    p.cruise = false;
    p.speed = p.sway = p.yaw = p.steer = p.throttle = p.pace = 0;
  }
}

export function advance(p, input, elapsed, contact) {
  p.time += elapsed;
  if (input.y < 0 || input.brake) p.cruise = false;
  // even at full throttle a step travels less than a third of the bow radius.
  const steps = Math.ceil(elapsed * 120);
  for (let i = 0; i < steps && !p.docked; i++) step(p, input, elapsed / steps, contact);
}
