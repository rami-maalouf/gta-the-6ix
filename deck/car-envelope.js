// the player's car on dry pavement, mirrored from logic/src/powertrain.rs and logic/src/physics.rs.
// rivals drive this same envelope, so a race is settled by the line and the braking, not by a faster car.
// a full-throttle probe of the Rust drivetrain measured top speeds of 51, 58 and 62 m/s for the
// Avenue S, Vector GT and Vector R, braking of 13.7, 14.9 and 15.9 m/s², and cornering of about 15 to 16 m/s².

// road speed at each gear's redline, then the drive force per unit mass in that gear.
const RATIOS = [
  [13, 8.1],
  [21, 7.6],
  [29, 7.1],
  [37, 6.5],
  [45, 6],
  [54, 5.5],
];
const TUNES = {
  gt: { torque: 1.24, gearing: 1.14, brakes: 1.09, grip: 1.07 },
  track: { torque: 1.39, gearing: 1.24, brakes: 1.16, grip: 1.14 },
  trail: { torque: 0.87, gearing: 0.92, brakes: 0.91, grip: 0.94 },
};
const STOCK = { torque: 1, gearing: 1, brakes: 1, grip: 1 };

// the garage reports Vector R as `gt` with the track flag set.
export function vehicleTune(vehicle, track = false) {
  return track ? TUNES.track : (TUNES[vehicle] ?? STOCK);
}

// drive force per unit mass in the gear the car is in at this speed. tyres cap launch force at first gear.
// the clutch is lost for a moment at every shift below top gear, which the probe measured as about 4%.
function engineForce(tune, speed, traction) {
  const along = speed / tune.gearing;
  let torque = RATIOS[RATIOS.length - 1][1];
  let topGear = true;
  for (const [limit, value] of RATIOS) {
    if (along <= limit * 0.95) {
      torque = value;
      topGear = limit === RATIOS[RATIOS.length - 1][0];
      break;
    }
  }
  return Math.min(torque, 8.1 * traction) * tune.torque * (topGear ? 1 : 0.96);
}

// forward acceleration in metres per second squared at a speed (rolling loss and drag are subtracted).
export function forwardAccel(tune, torque, speed, traction = 1) {
  const engine = engineForce(tune, speed, traction) * torque;
  return Math.max(0, engine - 1.05 - 0.0017 * speed * speed);
}

// the speed at which drag and rolling loss balance the drive force, or the gearing's cap.
export function topSpeed(tune, torque = 1, traction = 1) {
  const cap = 54 * tune.gearing;
  for (let v = 0; v < cap; v += 0.05) {
    if (forwardAccel(tune, torque, v, traction) <= 0) return v;
  }
  return cap;
}

export function brakeDecel(tune, scale = 1, traction = 1) {
  return 13.6 * tune.brakes * scale * traction;
}

// lateral grip in metres per second squared, scaled gently by the tune because the car saturates early.
export function lateralLimit(tune, scale = 1, traction = 1) {
  return 14.9 * (1 + 0.6 * (tune.grip - 1)) * scale * traction;
}
