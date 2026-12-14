import { place } from "./location.js";
import * as T from "./three.js";
import { makeAirframe } from "./airframe.js";
import { cockpit } from "./airliner-cockpit.js";
import { mobile } from "./mobile.js";
import { crashEffects } from "./crash-effects.js";
import { crashCamera } from "./crash-projection.js";
export { createTrafficAircraft } from "./airframe.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export function createAircraft(scene, camera) {
  const airframe = makeAirframe(scene);
  let effects;
  let panel = mobile ? null : cockpit(airframe.plane);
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
    viewYaw = 0,
    viewPitch = 0;
  function reset() {
    effects?.reset();
    mode = freeFrom = "chase";
    glance = false;
    pan = undefined;
    yaw = orbit = viewYaw = viewPitch = 0;
    elevation = 0.31;
  }
  function setMode(next) {
    if (next === "free" && mode !== "free") freeFrom = mode;
    if ((next === "driver") !== (mode === "driver" || (mode === "free" && freeFrom === "driver")))
      pan = undefined;
    mode = next;
    glance = false;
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
    if (freeFrom === "driver") {
      viewYaw = clamp(viewYaw + dx * 0.004, -1.66, 1.66);
      viewPitch = clamp(viewPitch - dy * 0.004, -1.12, 1.24);
    } else {
      yaw = wrap(yaw + dx * 0.004);
      elevation = clamp(elevation + dy * 0.004, -1.28, 1.42);
    }
  }
  function update(pose, elapsed) {
    const { x, y, z, heading, bank, pitch, speed, state } = pose;
    const dt = clamp(elapsed, 0, 0.08);
    let animating = false;
    if (state === 5) {
      effects ??= crashEffects(scene);
      animating = effects.update(pose, dt);
    } else if (effects?.elapsed) effects.reset();
    const stopped = state === 0 || (state === 4 && speed === 0);
    if (terminal && !stopped && mode === "tower") setMode("chase");
    terminal = stopped;
    pearson = z > 9500;
    const inside = !glance && (mode === "driver" || (mode === "free" && freeFrom === "driver"));
    const aspect = Math.max(0.24, camera.aspect);
    const portrait = clamp((1.21 - aspect) / 0.76, 0, 1);
    const fast = clamp(speed / 119, 0, 1);
    const spec = airframe.update(pose, dt, inside);
    if (inside) panel ??= cockpit(airframe.plane);
    panel?.(inside, pose, dt, spec);
    if (terminal && mode === "tower" && !glance) {
      // from the apron, frame terminal 1 or the island gates against the waterfront.
      orbit += dt * 0.078;
      const swing = Math.sin(orbit) * 0.29;
      const distance = (pearson ? 620 : 300) * (1 + portrait * 0.32);
      const angle = (pearson ? -0.568 : 0.23) + swing;
      const u = place.regional ? x : pearson ? -4500 : 989;
      const v = place.regional ? z : pearson ? 17752 : 312;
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
      const impact = state === 5 && mode === "chase" && !glance && crashCamera(pose, effects.elapsed);
      if (!glance && mode !== "free") {
        if (mode === "tower") {
          const dx = (place.regional ? place.tower[0] : pearson ? -4500 : -209) - x;
          const dz = (place.regional ? place.tower[1] : pearson ? 17752 : -357) - z;
          yaw = wrap(Math.atan2(dx, -dz) - heading + 0.32 - 0.13 * portrait);
          elevation = clamp(
            Math.atan2(y - (place.regional ? place.tower[2] * 0.7 : pearson ? 15 : 350), Math.hypot(dx, dz)),
            -1.2,
            1.2,
          );
        } else if (cinema) {
          orbit = wrap(orbit + dt * 0.19);
          yaw = 0.86 + orbit;
          elevation = 0.16 + 0.16 * Math.sin(orbit * 2);
        } else if (impact) {
          yaw = impact.yaw;
          elevation = impact.elevation;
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
      const angle = cinema ? 43 : 49 + 4 * fast;
      const fov = angle + (84 - angle) * portrait;
      const ease = mode === "free" ? 22 : 8;
      if (pan === undefined) {
        pan = bearing;
        tilt = targetElev;
        roll = targetRoll;
        camera.fov = fov;
      }
      pan = bearing - damp(wrap(bearing - pan), 0, ease, dt);
      roll = damp(roll, targetRoll, 5, dt);
      // Cut above foreground roofs on impact, then ease down alongside the skid.
      if (impact && effects.elapsed <= dt) tilt = targetElev;
      tilt = damp(tilt, targetElev, ease, dt);
      camera.fov = damp(camera.fov, fov, 6, dt);
      const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
      const reach = Math.max(
        spec.length * (cinema ? 1.22 : 1.196 + fast * 0.082),
        (spec.span * 0.68) / (aspect * halfHeight),
        (spec.length * 0.75 * Math.abs(Math.sin(tilt))) / halfHeight,
      );
      const center = y + spec.center + 0.755;
      const arm = Math.cos(tilt) * reach;
      const rise = Math.max(1.08 - center, reach * Math.sin(tilt));
      camera.position.set(x - Math.sin(pan) * arm, center + rise, z + Math.cos(pan) * arm);
      if (impact) {
        // A long skid at high speed must not push the tail out of frame.
        const lead = Math.hypot(impact.leadX, impact.leadZ);
        const margin = Math.max(0, reach * halfHeight - spec.length / 2);
        const scale = lead > margin ? margin / lead : 1;
        camera.position.x += impact.leadX * scale;
        camera.position.z += impact.leadZ * scale;
      }
      // preserve nearby pavement on the runway, then use the available depth
      // precision for distant roads as the external camera climbs.
      camera.near = clamp(Math.min(y, camera.position.y) * 0.06, 0.55, 12);
      const offset = impact ? -.09 :
        mode === "chase" && !glance ? 0.132 - 0.145 * portrait : mode === "tower" ? 0.14 : 0.08;
      camera.rotation.set(-Math.atan2(rise, arm) + Math.atan(offset * halfHeight), -pan, roll, "YXZ");
    }
    camera.updateProjectionMatrix();
    return state !== 5 || animating || mode === "cinematic" || mode === "free";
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
    get landmark() {
      return terminal ? "Terminal" : place.regional ? place.towerName : pearson ? "Pearson" : "CN Tower";
    },
    get mode() {
      return mode;
    },
  };
}
