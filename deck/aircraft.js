import { place } from "./location.js";
import * as T from "./three.js";
import { makeAirframe } from "./airframe.js";
import { cockpit } from "./airliner-cockpit.js";
import { createPassengerWindow } from "./passenger-window.js";
import { mobile } from "./mobile.js";
export { createTrafficAircraft } from "./airframe.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const pearsonTerminal = [-4500, 17752, 35];
export function createAircraft(scene, camera, view, parent) {
  const airframe = makeAirframe(scene, parent);
  let panel = mobile ? null : cockpit(airframe.plane),
    passenger;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const seat = new T.Vector3(),
    look = new T.Object3D();
  let mode = "chase",
    freeFrom = "chase",
    glance = false;
  let terminal = false,
    pearson = false;
  let yaw = 0,
    elevation = 0.31,
    orbit = 0,
    pan,
    tilt,
    roll,
    framing = 0,
    lag = 0,
    lastSpeed,
    viewYaw = 0,
    viewPitch = 0;
  function cabinView() {
    if (glance) return;
    const viewMode = mode === "free" ? freeFrom : mode;
    if (viewMode === "driver" || viewMode === "window") return viewMode;
  }
  function reset() {
    passenger?.hide();
    mode = freeFrom = "chase";
    glance = false;
    pan = lastSpeed = undefined;
    lag = framing = 0;
    yaw = orbit = viewYaw = viewPitch = 0;
    elevation = 0.31;
  }
  function setMode(next) {
    const previous = cabinView();
    if (next === "free" && mode !== "free") freeFrom = mode;
    mode = next;
    glance = false;
    if (previous !== cabinView()) pan = undefined;
    if (next === "cinematic" || next === "tower") orbit = 0;
    if (next !== "free") viewYaw = viewPitch = 0;
  }
  function rearView(held) {
    if (held !== glance) pan = undefined;
    glance = held;
    return glance;
  }
  function drag(dx, dy) {
    if (glance) return;
    if (mode !== "free") setMode("free");
    if (cabinView()) {
      const windowSeat = freeFrom === "window";
      const side = windowSeat ? 0.65 : 1.66;
      viewYaw = clamp(viewYaw + dx * 0.004, -side, side);
      viewPitch = clamp(viewPitch - dy * 0.004, windowSeat ? -0.55 : -1.12, windowSeat ? 0.55 : 1.24);
    } else {
      yaw = wrap(yaw + dx * 0.004);
      elevation = clamp(elevation + dy * 0.004, -1.28, 1.42);
    }
  }
  function update(pose, elapsed) {
    const { x, y, z, heading, bank, pitch, speed, state } = pose;
    const dt = clamp(elapsed, 0, 0.08);
    const stopped = state === 0 || (state === 4 && speed === 0);
    if (terminal && !stopped && mode === "tower") setMode("chase");
    terminal = stopped;
    pearson = !place.regional && z > 9500;
    const cabin = cabinView();
    const inside = cabin === "driver";
    const aspect = Math.max(0.24, camera.aspect);
    const portrait = clamp((1.21 - aspect) / 0.76, 0, 1);
    const fast = clamp(speed / 119, 0, 1);
    // trail the takeoff roll, then settle as acceleration tapers. use simulation seconds.
    const acceleration = lastSpeed == null || !dt ? 0 : (speed - lastSpeed) / (dt * pose.rate);
    lastSpeed = speed;
    lag = damp(lag, reduced.matches ? 0 : clamp(acceleration * 0.011, -0.045, 0.045), 3, dt);
    const spec = airframe.update(pose, dt, inside);
    if (inside) panel ??= cockpit(airframe.plane);
    panel?.(inside, pose, dt, spec);
    if (cabin !== "window") passenger?.hide();
    if (cabin === "window") {
      passenger ??= createPassengerWindow(camera, view);
      passenger(airframe.plane, spec, pose, dt, viewYaw, viewPitch);
    } else if (terminal && mode === "tower" && !glance) {
      // from the apron, frame terminal 1 or the island gates against the waterfront.
      orbit += dt * 0.078;
      const swing = Math.sin(orbit) * 0.29;
      const distance = (pearson ? 620 : 300) * (1 + portrait * 0.32);
      const angle = (pearson ? -0.568 : 0.23) + swing;
      const u = place.regional ? x : pearson ? pearsonTerminal[0] : 989;
      const v = place.regional ? z : pearson ? pearsonTerminal[1] : 312;
      camera.position.set(u + Math.cos(angle) * distance, pearson ? 151 : 54, v + Math.sin(angle) * distance);
      camera.lookAt(u, 10, v);
      camera.near = 8;
      camera.fov = 56 + portrait * 20;
    } else if (inside) {
      seat
        .set(-0.49, spec.center + (spec.cockpitHeight ?? 0.723), -spec.length / 2 + spec.cockpit)
        .applyQuaternion(airframe.plane.quaternion);
      camera.position.copy(airframe.plane.position).add(seat);
      look.rotation.set(viewPitch - 0.076, -viewYaw, 0, "YXZ");
      camera.quaternion.copy(airframe.plane.quaternion).multiply(look.quaternion);
      camera.near = 0.22;
      camera.fov = 71 + portrait * 19;
    } else {
      const cinema = mode === "cinematic" && !glance;
      const tower = mode === "tower" && !glance;
      const wide = clamp((aspect - 0.5) / 1.12, 0, 1);
      const angle = cinema ? 43 : 49 + 4 * fast;
      const fov = tower ? 62 - 17 * wide : angle + (84 - angle) * portrait;
      const aim = Math.atan(Math.min(aspect, 2) * Math.tan((fov * Math.PI) / 360) * (0.1 + 0.27 * wide));
      if (!glance && mode !== "free") {
        if (tower) {
          // separate the aircraft and landmark horizontally on wide screens, vertically in portrait.
          const [tx, tz, height] = pearson ? pearsonTerminal : place.tower;
          const distance = Math.hypot(tx - x, tz - z);
          yaw = wrap(Math.atan2(tx - x, z - tz) - heading + 2 * aim + 0.06 * (1 - wide));
          const line = Math.atan2(y - height * 0.43, distance);
          elevation = clamp(line - (0.39 - 0.23 * wide), -1.2, 1.2);
        } else if (cinema) {
          orbit = wrap(orbit + dt * 0.19);
          yaw = 0.86 + orbit;
          elevation = 0.16 + 0.16 * Math.sin(orbit * 2);
        } else {
          yaw = -0.33 * (1 - clamp(speed / 24, 0, 1)) * (1 - clamp(y / 10, 0, 1));
          elevation = 0.386 + 0.039 * clamp(y / 120, 0, 1) - pitch * 0.53;
          // leave room below the compass for the front ranges on westbound flights.
          if (place.mountainHeading != null) {
            const toward = clamp(2 * Math.cos(heading - place.mountainHeading) - 0.9, 0, 1);
            elevation -= 0.135 * toward * (1 - portrait);
          }
        }
      }
      const bearing = heading + (glance ? Math.PI : yaw);
      const targetRoll = mode === "chase" && !glance ? -bank * 0.15 : 0;
      const targetElev = glance ? 0.21 : elevation;
      const ease = mode === "free" ? 22 : 8;
      if (pan === undefined) {
        pan = bearing;
        tilt = targetElev;
        roll = targetRoll;
        camera.fov = fov;
        framing = Number(tower);
      }
      pan = bearing - damp(wrap(bearing - pan), 0, ease, dt);
      roll = damp(roll, targetRoll, 5, dt);
      tilt = damp(tilt, targetElev, ease, dt);
      camera.fov = damp(camera.fov, fov, 6, dt);
      framing = damp(framing, Number(tower), 8, dt);
      const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
      const chase = mode === "chase" && !glance;
      const normalReach = Math.max(
        spec.length * (cinema ? 1.22 : 1.196 + fast * 0.082 + (chase ? lag : 0)),
        (spec.span * 0.68) / (aspect * halfHeight),
        (spec.length * 0.75 * Math.abs(Math.sin(tilt))) / halfHeight,
      );
      const frameReach =
        Math.max(spec.length, spec.span) * Math.max(1.55, (0.72 + 0.3 * wide) / (aspect * halfHeight));
      const reach = normalReach + (frameReach - normalReach) * framing;
      const center = y + spec.center + 0.755;
      const arm = Math.cos(tilt) * reach;
      const rise = Math.max(1.08 - center, reach * Math.sin(tilt));
      camera.position.set(x - Math.sin(pan) * arm, center + rise, z + Math.cos(pan) * arm);
      // preserve nearby pavement on the runway, then use the available depth
      // precision for distant roads as the external camera climbs.
      camera.near = clamp(Math.min(y, camera.position.y) * 0.06, 0.55, 12);
      const offset = chase ? 0.132 - 0.145 * portrait : 0.08;
      const shift = Math.atan((offset - framing * (offset + 0.4 - 0.12 * wide)) * halfHeight);
      camera.rotation.set(-Math.atan2(rise, arm) + shift, -pan + aim * framing, roll, "YXZ");
    }
    camera.updateProjectionMatrix();
    return state !== 5 || mode === "cinematic" || mode === "free";
  }
  function hide() {
    airframe.hide();
    reset();
  }
  return {
    update,
    setMode,
    drag,
    rearView,
    hide,
    reset,
    get cabinView() {
      return cabinView();
    },
    get landmark() {
      return terminal ? "Terminal" : place.regional ? place.towerName : pearson ? "Pearson" : "CN Tower";
    },
    get mode() {
      return mode;
    },
  };
}
