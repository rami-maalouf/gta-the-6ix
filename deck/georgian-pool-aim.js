import { poolDimensions, railDistance } from "./georgian-pool.js";

const { X, Z, R, pockets, pocketRadius, maxSpeed } = poolDimensions;

function crosses(p, dx, dz, length, obstacle, radius) {
  const x = obstacle.x - p.x,
    z = obstacle.z - p.z;
  const t = Math.min(length, Math.max(0, x * dx + z * dz));
  return (x - t * dx) ** 2 + (z - t * dz) ** 2 < radius ** 2;
}

// Plan once on a still table. All balls count, and the actual shot goes
// through the same cue and fixed-step simulation as a human player's.
export function planPoolShot(balls) {
  const cue = balls[0];
  if (!cue || cue.sunk) return null;
  const live = balls.slice(1).filter((b) => !b.sunk);
  let best = null,
    cost = Infinity;
  function consider(ball, dx, dz, power, difficulty) {
    // Whole degrees and percent power keep long cuts fallible. Recheck
    // contact after rounding as a small angular error grows with distance.
    const degree = Math.PI / 180;
    const angle = Math.round(Math.atan2(dz, dx) / degree) * degree;
    const ax = Math.cos(angle),
      az = Math.sin(angle);
    if (!crosses(cue, ax, az, Infinity, ball, 2 * R)) return;
    // Prefer a comfortable stance. Take an open full-ball hit before
    // attempting a pot that would require a mechanical rest.
    const reach = railDistance(cue, -ax, -az);
    const score = difficulty + (reach > 1.4 ? 20 : reach > 1 ? 3 : 0);
    if (score >= cost) return;
    cost = score;
    best = { angle, power: Math.round(power * 100) / 100 };
  }

  for (const ball of live) {
    const blocked = (p, dx, dz, length) =>
      live.some((b) => b !== ball && crosses(p, dx, dz, length, b, 2 * R));
    const d = Math.hypot(ball.x - cue.x, ball.z - cue.z);
    const ax = (ball.x - cue.x) / d,
      az = (ball.z - cue.z) / d;
    // A tight cluster may leave no clear line. Still hit into it if necessary.
    consider(ball, ax, az, 0.57, (blocked(cue, ax, az, d - 2 * R) ? 40 : 10) + d);

    for (const pocket of pockets) {
      // Aim just inside the mouth so even a ball frozen to a cushion can roll in.
      const x = pocket.x - Math.sign(pocket.x) * R - ball.x;
      const z = pocket.z - Math.sign(pocket.z) * R - ball.z;
      const out = Math.hypot(x, z);
      if (!out || blocked(ball, x / out, z / out, out)) continue;
      const nx = x / out,
        nz = z / out;
      const ghost = { x: ball.x - 2 * R * nx, z: ball.z - 2 * R * nz };
      if (Math.abs(ghost.x) > X - R || Math.abs(ghost.z) > Z - R) continue;
      const travel = Math.hypot(ghost.x - cue.x, ghost.z - cue.z);
      if (!travel) continue;
      const dx = (ghost.x - cue.x) / travel,
        dz = (ghost.z - cue.z) / travel;
      const cut = dx * nx + dz * nz;
      if (cut < 0.5 || blocked(cue, dx, dz, travel)) continue;

      // Estimate v² = u² + 2ad with average cloth drag of 0.6 m/s²,
      // leaving ~0.5 m/s at the pocket. Only normal speed transfers.
      const impact2 = (0.25 + 1.2 * out) / (0.98 * cut) ** 2;
      const power = Math.sqrt(impact2 + 1.2 * travel) / maxSpeed;
      if (power > 1) continue;
      // Equal masses leave the cue travelling along the tangent. Reject
      // scratches either before contact or on that first run to the rail.
      const side = dx * nz - dz * nx;
      const tx = Math.sign(side) * nz,
        tz = -Math.sign(side) * nx;
      const drift = Math.min(railDistance(ghost, tx, tz, R), (impact2 * side ** 2) / 1.2);
      if (
        pockets.some(
          (p) =>
            crosses(cue, dx, dz, travel, p, pocketRadius) || crosses(ghost, tx, tz, drift, p, pocketRadius),
        )
      )
        continue;

      consider(ball, dx, dz, power, travel + out + 2 * (1 - cut));
    }
  }
  return best;
}
