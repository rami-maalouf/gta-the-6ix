// the cockpit hears more airflow. a seat beside the wing hears more of the low engine note.
const exterior = { engine: 1, wind: 1, cutoff: 1 };
const cockpit = { engine: 0.46, wind: 0.7, cutoff: 0.55 };
const windowSeat = { engine: 0.69, wind: 0.48, cutoff: 0.39 };

export function flightMix(p, view, before) {
  const seat = view === "driver" ? cockpit : view === "window" ? windowSeat : exterior;
  const power = p.throttle;
  const running = p.state !== 5;
  const ground = p.state === 1 || p.state === 4;
  const speed = running ? p.speed : 0;
  const cruise = Math.min(1, speed / (p.jet ? 141 : 112));
  return {
    pitch: p.jet ? 62 + 115 * power : 40 + 60 * power + Math.min(1, speed / 90) * 5,
    cutoff: seat.cutoff * (p.jet ? 480 + 870 * power : 205 + 460 * power),
    engine: running ? seat.engine * (p.jet ? 0.009 + 0.014 * power : 0.015 + 0.032 * power) : 0,
    intake: running ? seat.engine * (p.jet ? 0.18 : 0.09) * power : 0,
    wind: seat.wind * 0.24 * cruise,
    // removing this layer as the wheels leave the runway makes rotation audible.
    rumble: ground ? Math.min(1, speed / 70) * (seat === exterior ? 0.42 : 0.29) : 0,
    exposure: seat.engine,
    liftoff: before?.state === 1 && p.state === 2,
    gearMoved: before?.state === 2 && p.state === 2 && (before.gear >= 0.5) !== (p.gear >= 0.5),
    // the landed pose already has zero sink rate. use the last airborne sample.
    touchdown: before?.state === 2 && p.state === 4 ? Math.min(1, Math.max(0, -before.verticalSpeed / 5)) : null,
  };
}
