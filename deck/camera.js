import { place } from "./location.js";
import { streetClearance, surfaceHeight } from "./spatial.js";
import { driverView } from "./mirrors.js";
import { driverHood } from "./parking.js";
import { createVehicle } from "./vehicle.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const damp = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);

export function createCameraRig(scene, camera, cars, district, parking, gt, renderer, view) {
  const clearance = streetClearance(district, { parking });
  const ground = surfaceHeight(scene);
  const vehicle = createVehicle(scene, cars, camera, gt, { renderer });
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cockpit = driverView(scene, camera, renderer, view);
  let inSeat = false;
  const hood = driverHood();
  hood.material.color.setHex(0x6788a3);
  hood.material.metalness = 0.52;
  scene.add(hood);
  let mode = "intro",
    perspective = "intro",
    drivingMode = "chase";
  let [yaw, pitch] = place.intro,
    orbit = 0,
    stride = 0;
  let pan,
    tilt = pitch,
    height = 1.55,
    arm = 0,
    roll = 0;
  let onFoot = false, walkMode = "follow", showPlayer = false;
  let gear = 1,
    shift = 0;
  let glance, lastHeading, arrivalView;

  function rearView(held) {
    if (!held && glance) {
      camera.fov = glance.fov;
      glance = undefined;
    } else if (held && !glance && !onFoot && ["chase", "driver", "cinematic"].includes(mode)) {
      glance = { fov: camera.fov, arm: undefined };
    }
    return Boolean(glance);
  }

  function reset() {
    arrivalView = null;
    rearView(false);
    cockpit.hide();
    vehicle.reset();
    gear = 1;
    shift = 0;
    pan = undefined;
    onFoot = false;
    roll = stride = 0;
  }

  function setMode(next) {
    arrivalView = null;
    rearView(false);
    if (onFoot && ["driver", "chase", "cinematic"].includes(next)) next = walkMode;
    if (next === "eyes" || next === "follow") {
      walkMode = next;
      pan = undefined;
    }
    // never glide through the shell when entering or leaving the seat.
    if (next !== "free" && (next === "driver" || perspective === "driver")) pan = undefined;
    mode = next;
    if (next === "free") return;
    perspective = next;
    if (next === "cinematic") orbit = 0;
    if (next === "showroom") {
      yaw = 0.88;
      pitch = -0.18;
      pan = undefined;
    }
    if (next === "intro") drivingMode = "chase";
    if (next === "chase" && arm < 1) pan = undefined;
    if (["chase", "driver", "cinematic"].includes(next)) drivingMode = next;
  }

  function drag(dx, dy) {
    if (mode !== "free" && mode !== "showroom") setMode("free");
    yaw = wrap(yaw + dx * 0.004);
    pitch = perspective === "follow"
      ? clamp(pitch - dy * 0.004, -1.16, 0.24)
      : clamp(pitch - dy * 0.004, -1.56, 1.56);
  }

  // orbit the upper body, leaving room to see a person just ahead of the player.
  function followWalker(pose, dt, portrait, speaker) {
    const { x, z, heading, speed, room } = pose;
    const indoors = room === "garage" || room === "lobby";
    const run = clamp((speed - 1.8) / 3.8, 0, 1);
    if (mode !== "free") {
      yaw = 0;
      // ease to one side for a face-to-face greeting so both gestures stay visible.
      if (speaker && !reducedMotion.matches && Math.abs(speed) < 0.25) {
        const angle = wrap(Math.atan2(speaker.x - x, z - speaker.z) - heading);
        if (Math.abs(angle) < 0.65) yaw = angle - (angle < -0.12 ? -0.65 : 0.65);
      }
      pitch = -0.165 - 0.043 * run;
    }
    const bearing = heading + yaw;
    const aim = indoors ? Math.max(pitch, -0.51) : pitch;
    const fov = 57 + portrait * 13 + (reducedMotion.matches ? 0 : 4 * run);
    if (pan === undefined) {
      pan = bearing;
      tilt = aim;
      camera.fov = fov;
      arm = 5;
    }
    pan = bearing - damp(wrap(bearing - pan), 0, mode === "free" ? 24 : speaker ? 5 : 13, dt);
    tilt = damp(tilt, aim, 16, dt);
    const reach = (3.95 - 0.45 * portrait + 0.28 * run) * Math.cos(tilt);
    const shoulder = 0.46 - 0.35 * portrait;
    const dx = -Math.sin(pan) * reach + Math.cos(pan) * shoulder;
    const dz = Math.cos(pan) * reach + Math.sin(pan) * shoulder;
    const length = Math.hypot(dx, dz);
    const sweep = pose.cameraClearance || clearance;
    const safe = sweep(x, z, dx / length, dz / length, length);
    arm = Math.min(safe, damp(arm, safe, 6, dt));
    // if the player backs into a wall, cut inside the head without showing the skull.
    showPlayer = arm > 1.15;
    const fraction = showPlayer ? arm / length : 0;
    const eye = showPlayer ? 1.36 - reach * fraction * Math.tan(tilt) : 1.68;
    const close = clamp((3.3 - arm) / 2, 0, 1);
    camera.fov = damp(camera.fov, fov + close * (21 - portrait * 10), 12, dt);
    const floor = pose.roadY ?? ground(x, z);
    height = Math.abs(floor - height) > 0.25 ? floor : damp(height, floor, 15, dt);
    camera.position.set(x + dx * fraction, height + eye, z + dz * fraction);
    camera.rotation.set(tilt - (showPlayer ? 0.22 * close : 0), -pan, 0, "YXZ");
    camera.updateProjectionMatrix();
    hood.visible = false;
    vehicle.update(pose, dt, true);
    return true;
  }

  function update(pose, elapsed, speaker) {
    const { x, z, heading, walking, speed, steering, slip, impact } = pose;
    const dt = clamp(elapsed, 0, 0.1);
    const pace = Math.abs(speed);
    showPlayer = false;
    if (walking !== onFoot) {
      rearView(false);
      onFoot = walking;
      pan = undefined;
      if (walking) mode = perspective = walkMode;
      else setMode(drivingMode);
    }
    if (mode === "intro" && pace > 0.01) setMode("chase");
    if (arrivalView && (pace > 0.01 || Math.hypot(x - arrivalView.x, z - arrivalView.z) > 5)) {
      arrivalView = null;
      pan = undefined;
    }
    const intro = perspective === "intro",
      tower = perspective === "tower";
    inSeat = perspective === "driver" && !walking && !glance;
    if (!inSeat) cockpit.hide();
    const slope = pose.roadPitch || 0;
    const showcase = mode === "showroom";
    const chase = !walking && perspective === "chase";
    const cinematic = !walking && perspective === "cinematic";
    const portrait = clamp((1.14 - camera.aspect) / 0.7, 0, 1);
    if (walking && perspective === "follow" && !arrivalView) return followWalker(pose, dt, portrait, speaker);
    const fast = walking ? 0 : Math.min(1, pace / 42);
    if (pose.gear > gear && gear > 0) shift = pose.throttle || 0;
    gear = pose.gear ?? 1;
    shift *= Math.exp(-11 * dt);

    // cut to a separate forward arm. hold the original orbit relative to the
    // car so neither the glance nor its release sweeps through the cabin.
    if (glance && pan !== undefined) pan += wrap(heading - lastHeading);
    lastHeading = heading;
    if (glance) {
      const dx = Math.sin(heading),
        dz = -Math.cos(heading);
      const reach = 6.8 + 0.6 * portrait + 0.6 * fast;
      const safe = pose.roadY != null ? reach : clearance(x, z, dx, dz, reach);
      const distance = Math.min(safe, damp(glance.arm ?? safe, safe, 8, dt));
      glance.arm = distance;
      hood.visible = false;
      const settling = vehicle.update(pose, dt, true);
      camera.position.set(
        x + dx * distance,
        3.1 + vehicle.elevation + 0.2 * fast + slope * distance,
        z + dz * distance,
      );
      camera.rotation.set(-0.16 - slope - 0.55 * (1 - distance / reach), Math.PI - heading, 0, "YXZ");
      camera.fov = 60 + 22 * portrait + 6 * fast;
      camera.updateProjectionMatrix();
      return settling || safe - distance > 0.001;
    }
    const [tx, tz, heightToTip] = place.tower;
    const angleToTip = Math.atan2(heightToTip, Math.hypot(tx - x, tz - z));

    if (mode !== "free" && !showcase) {
      if (intro) {
        [yaw, pitch] = place.intro;
        yaw += (place.portraitYaw ?? 0) * portrait;
      } else if (tower) {
        yaw = wrap(Math.atan2(tx - x, z - tz) - heading);
        pitch = angleToTip * 0.53;
      } else if (arrivalView) {
        const [tx, tz] = arrivalView.facade;
        yaw = wrap(Math.atan2(tx - x, z - tz) - heading);
        pitch = arrivalView.pitch ?? (-0.065 - 0.085 * portrait);
      } else if (cinematic) {
        orbit = wrap(orbit + 0.205 * dt);
        yaw = orbit + 0.56;
        pitch = -0.039 - 0.079 * Math.sin(orbit * 2);
      } else {
        // look into ordinary turns, but let the tail move across the frame
        // when the rear tyres slide instead of following the nose all the way.
        const lead = chase ? 0.068 - 0.1 * Math.min(1, slip * 2.8) : 0.037;
        yaw = walking ? 0 : lead * steering * Math.min(1, pace / 14);
        pitch = walking ? -0.025 : chase ? -0.229 : -0.055;
      }
    }

    if (walking) stride += pace * dt * 5.4;
    const bob = walking ? Math.min(1, pace * 0.5) * Math.sin(stride) * 0.019 : 0;
    const desiredHeight = showcase
      ? 1.85
      : walking
        ? 1.68 + bob
        : cinematic
          ? 1.74 + 0.68 * Math.sin(orbit * 2)
          : chase
            ? 3.15 + 0.22 * fast
            : 1.55;
    const reach = showcase
      ? 6.45 + 2.7 * portrait
      : cinematic
        ? 7.5 + 1.6 * portrait
        : chase
          ? 7.18 + 0.6 * portrait + 0.6 * fast + 0.27 * slip
          : 0;
    const fov = showcase
      ? 39 + 43 * portrait
      : intro
        ? 86
        : tower
          ? clamp(angleToTip * 72, 55, 103)
          : cinematic
            ? 44 + 39 * portrait
            : chase
              ? 57 + 25 * portrait + fast * 8
              : inSeat
                ? 65 + 11 * portrait + fast * 6
                : 70 + 13 * portrait + fast * 6;
    const bank = walking ? 0 : steering * Math.min(1, pace / 13) * (0.009 + 0.019 * slip);
    const bearing = heading + yaw;
    const response = mode === "free" ? 22 : chase ? 10 - slip * 4 : cinematic ? 9 : 14;
    if (pan === undefined) {
      pan = bearing;
      tilt = pitch;
      height = desiredHeight;
      arm = reach;
      camera.fov = fov;
    }
    pan = bearing - damp(wrap(bearing - pan), 0, response, dt);
    tilt = damp(tilt, pitch, response, dt);
    height = damp(height, desiredHeight, walking ? 18 : 9, dt);
    roll = damp(roll, bank, 8, dt);
    camera.fov = damp(camera.fov, fov, 8, dt);
    camera.updateProjectionMatrix();

    const dx = -Math.sin(pan),
      dz = Math.cos(pan);
    // retract immediately at obstacles, then ease out as the view clears.
    const desired = damp(arm, reach, 8, dt);
    const limit = Math.max(reach, desired);
    const clear = pose.roadY == null && limit > 0.001 ? clearance(x, z, dx, dz, limit) : limit;
    const safe = Math.min(clear, reach);
    arm = Math.min(desired, clear);
    const close = reach ? Math.max(0, 1 - arm / reach) : 0;
    const lift = cinematic ? close * 1.65 : 0;
    const eye = Math.max(height + lift, 1.55 - Math.max(0, arm - 2.5));
    hood.visible = !walking && arm < 0.55;
    const settling = vehicle.update(pose, dt, !hood.visible);
    const suspension = vehicle.body.rotation;
    const road = walking ? (pose.roadY ?? 0) : vehicle.elevation;
    const incline = slope * Math.cos(pan - heading);
    if (pose.paint) hood.material.color.set(pose.paint);
    // the hood mesh includes the lateral offset from the left-hand seat.
    const seat = walking ? 0 : 0.26 * Math.max(0, 1 - arm / 2);
    const seatX = x - Math.cos(heading) * seat;
    const seatZ = z - Math.sin(heading) * seat;
    hood.position.set(seatX, road, seatZ);
    hood.rotation.set(slope - suspension.x, -heading, -suspension.z, "YXZ");
    const feel = walking || cinematic || intro || tower || mode === "free" ? 0 : chase ? 0.38 : 0.82;
    const chatter = !reducedMotion.matches && slip > 0.35 && pace > 4
      ? Math.sin((pose.ticks ?? 0) * 1.17) * (slip - 0.35) * 0.003
      : 0;
    const angle =
      (mode === "free" ? tilt : tilt - close * 0.31 - impact * 0.035) - feel * (suspension.x + 0.009 * shift + chatter);
    camera.position.set(seatX + dx * arm, eye + road - incline * arm + impact * 0.055, seatZ + dz * arm);
    if (showcase) {
      const wide = view.clientWidth > 740 || view.clientHeight < 550;
      camera.position.y = road + 0.72 + arm * Math.sin(-clamp(tilt, -0.72, 0.04));
      camera.rotation.set(clamp(tilt, -0.72, 0.04) + (wide ? 0 : -0.26), -pan - (wide ? 0.16 : 0), 0, "YXZ");
    } else camera.rotation.set(clamp(angle + incline, -1.56, 1.56), -pan, roll, "YXZ");
    return (
      settling ||
      shift > 0.01 ||
      (cinematic && mode !== "free") ||
      Math.abs(wrap(bearing - pan)) + Math.abs(pitch - tilt) + Math.abs(roll - bank) > 0.0001 ||
      Math.abs(desiredHeight - height) + Math.abs(safe - arm) > 0.001 ||
      Math.abs(camera.fov - fov) > 0.01
    );
  }

  return {
    reset,
    faceLandmark(site) {
      arrivalView = site;
      pan = undefined;
    },
    setDriverNumber: vehicle.setDriverNumber,
    cabin(pose, hour, weather, dt) {
      if (inSeat) cockpit.update(pose, hour, weather, dt);
    },
    dispose: cockpit.dispose,
    park(pose) {
      cockpit.hide();
      rearView(false);
      hood.visible = false;
      vehicle.update({ ...pose, speed: 0, slip: 0 }, 0, true);
    },
    rearView,
    setMode,
    drag,
    update,
    get mode() {
      return mode;
    },
    get showPlayer() {
      return showPlayer;
    },
    toggleWalkView() {
      setMode(walkMode === "follow" ? "eyes" : "follow");
    },
  };
}
