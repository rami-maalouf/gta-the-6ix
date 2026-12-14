const halfLength = (car) => car.style % 4 === 3 ? 1.99 : 2.18;
const cooldown = 0.18;
const contactRangeSq = 26;

// Send only the small neighbourhood needed by a pedestrian or someone
// slowing to get out. The exit test reaches up to 3 m from the car centre.
export function streetFootprints(pose, streets) {
  if (pose.spectating || pose.replay || pose.room || pose.roadY != null ||
      (!pose.walking && Math.abs(pose.speed) > 4)) return "";
  let packet = "";
  for (const car of streets) {
    if ((car.x - pose.x) ** 2 + (car.z - pose.z) ** 2 > 8 ** 2) continue;
    const heading = Math.atan2(car.dx, -car.dz);
    if (packet) packet += ";";
    packet += [car.x.toFixed(3), car.z.toFixed(3), heading.toFixed(5), halfLength(car)].join(",");
  }
  return packet;
}

// Project both footprints onto their longitudinal and lateral axes. Without a
// separated previous sample, resolve the smallest overlap as usual.
export function contact(p, car, previousX = 0, previousZ = 0) {
  const x = car.x - p.carX,
    z = car.z - p.carZ;
  if (p.walking || p.spectating || p.roadY != null || x * x + z * z > contactRangeSq) return;
  // A relative jump larger than the contact envelope in a single 50 ms
  // frame is a reset or relocation, not a continuous approach.
  const sweep = (x - previousX) ** 2 + (z - previousZ) ** 2 <= contactRangeSq;
  const dx = Math.sin(p.carHeading),
    dz = -Math.cos(p.carHeading);
  const a = car.dx,
    b = car.dz;
  const playerLength = p.vehicle === "trail" ? 1.99 : 2.18;
  const length = halfLength(car);
  let entry = -1,
    depth = Infinity,
    nx,
    nz;
  for (const [u, v] of [
    [dx, dz],
    [-dz, dx],
    [a, b],
    [-b, a],
  ]) {
    const span =
      playerLength * Math.abs(dx * u + dz * v) +
      0.94 * Math.abs(dx * v - dz * u) +
      length * Math.abs(a * u + b * v) +
      0.94 * Math.abs(a * v - b * u);
    const offset = x * u + z * v;
    const penetration = span - Math.abs(offset);
    if (penetration <= 0) return;
    // At high speed the smallest overlap can already be a side panel.
    // Sweep the relative centres along the current axes. First contact is
    // when the last separating axis closes, not when the first one does.
    const previous = previousX * u + previousZ * v;
    if (sweep && Math.abs(previous) >= span) {
      const sign = Math.sign(previous);
      const gap = Math.abs(previous) - span;
      const travel = span - sign * offset;
      const t = gap / (gap + travel);
      if (t > entry) {
        entry = t;
        depth = travel;
        nx = sign * u;
        nz = sign * v;
      }
    } else if (entry < 0 && penetration < depth) {
      depth = penetration;
      nx = offset < 0 ? -u : u;
      nz = offset < 0 ? -v : v;
    }
  }
  const vx = a * car.speed,
    vz = b * car.speed;
  const closing = (dx * p.speed - vx) * nx + (dz * p.speed - vz) * nz;
  return { depth, nx, nz, vx, vz, closing };
}

// add the equal and opposite reaction to the lane simulation. longitudinal
// speed stays on the route and a damped offset lets a struck car regain its lane.
export function transfer(pose, fleet, dt, report, hold) {
  const driving = pose && !pose.walking && !pose.spectating && pose.roadY == null;
  let hit, pressure;
  for (const car of fleet) {
    // Route progress starts each frame on the lane. Test the recovered
    // position actually shown on screen, including the spring back to lane.
    let s = car.recovery;
    if (s) {
      // A shunt can temporarily open a gap while the two paths still
      // intersect. The spring returning to that path isn't a new crash.
      if (s.cooldown && !(pose && contact(pose, car))) s.cooldown = Math.max(0, s.cooldown - dt);
      for (const axis of ["x", "z"]) {
        const key = "v" + axis;
        s[key] -= (3.7 * s[key] + 2.7 * s[axis]) * dt;
        s[axis] += s[key] * dt;
        car[axis] += s[axis];
      }
    }
    const c = driving && contact(pose, car, car.contactX, car.contactZ);
    // Only sweep from a separated driving frame. Clear the sample on
    // contact so ongoing shunts still use the normal overlap correction.
    const track = driving && !c;
    car.contactX = track ? car.x - pose.carX : 0;
    car.contactZ = track ? car.z - pose.carZ : 0;
    if (!c) {
      if (s && !s.cooldown && Math.hypot(s.x, s.z, s.vx, s.vz) < 0.025) delete car.recovery;
      continue;
    }

    // Separate on every overlap, including during the impulse cooldown.
    // Keep the correction in the route offset so progress cannot undo it.
    s = (car.recovery ??= { x: 0, z: 0, vx: 0, vz: 0, cooldown: 0 });
    const { nx, nz, depth, closing } = c;
    const dx = nx * (depth + 1e-6), dz = nz * (depth + 1e-6);
    car.x += dx;
    car.z += dz;
    s.x += dx;
    s.z += dz;
    const inward = Math.min(0, s.vx * nx + s.vz * nz);
    s.vx -= nx * inward;
    s.vz -= nz * inward;
    if (s.cooldown) {
      // Renew only while touching. Resuming throttle against a stopped
      // bumper must not cause a new impact every 180 ms.
      s.cooldown = cooldown;
      if (closing > 0 && (!pressure || closing > pressure.c.closing)) pressure = { car, c };
    } else if (closing > 0.2 && (!hit || closing > hit.c.closing)) {
      hit = { car, c };
    }
  }
  if (!hit && !pressure) return;
  const {
    car,
    c: { nx, nz, vx, vz, closing },
  } = hit ?? pressure;
  const event = [car.x, car.z, nx, nz, vx, vz];
  if (!hit) {
    hold?.(event);
    return;
  }
  const mass = pose.track ? 0.89 : pose.vehicle === "gt" ? 0.93 : pose.vehicle === "trail" ? 1.29 : 1;
  const push = (1.12 * closing * mass) / (1 + mass);
  const along = nx * car.dx + nz * car.dz;
  const change = Math.min(22 - car.speed, Math.max(-car.speed, along * push));
  car.speed += change;
  const state = car.recovery;
  state.vx = Math.max(-9, Math.min(9, nx * push - change * car.dx));
  state.vz = Math.max(-9, Math.min(9, nz * push - change * car.dz));
  state.cooldown = cooldown;
  report(event);
}
