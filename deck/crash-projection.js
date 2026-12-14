// The simulation forecasts travel from the current position. Keep camera
// and instruments on that trajectory even when the nose turns off axis.
export function projectSkid({ skidX: dx, skidZ: dz }) {
  return { distance: Math.hypot(dx, dz), dx, dz };
}

export function crashCamera(pose, elapsed) {
  // Ease out to a three-quarter view. Lead the skid by a fraction of a
  // second so the contact point and the pavement ahead stay in frame.
  const t = Math.min(1, Math.max(0, elapsed / 2.4));
  const turn = t * t * (3 - 2 * t);
  const { distance, dx, dz } = projectSkid(pose);
  const lead = distance ? Math.min(1, pose.speed * Math.min(.24, Math.max(0, elapsed)) / distance) : 0;
  return { yaw: -1.18 * turn, elevation: 1.06 - .78 * turn, leadX: dx * lead, leadZ: dz * lead };
}
