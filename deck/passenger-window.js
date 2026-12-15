import * as T from "./three.js";

// the surround sits between the rendered scenery and the flight instruments.
function windowTrim(view) {
  const trim = document.createElement("div");
  trim.className = "passenger-window";
  trim.ariaHidden = "true";
  trim.hidden = true;
  trim.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none";
  const pane = document.createElement("div");
  pane.style.cssText = `
    position:absolute;
    inset:4.8vmin 5.6vmin;
    border-radius:32vmin / 37vmin;
    box-shadow:
      inset 0 0 1vmin .2vmin #07131c77,
      inset 0 1.8vmin 4vmin #11274244,
      0 0 0 .35vmin #111a20,
      0 .18vmin .15vmin .62vmin #c6d3d7,
      0 0 .25vmin 1.1vmin #303c47,
      0 .5vmin .61vmin 1.75vmin #8b989f,
      0 .6vmin .9vmin 2.5vmin #48515c,
      0 .2vmin .1vmin 3vmin #111c28,
      0 .4vmin 1.4vmin 3.5vmin #3d4754,
      0 0 0 25vmin #1c2531;`;
  trim.append(pane);
  view.querySelector("canvas").after(trim);
  return trim;
}

export function createPassengerWindow(camera, view) {
  const trim = windowTrim(view);
  const seat = new T.Vector3();
  const look = new T.Object3D();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let elapsed = 0;
  function update(plane, spec, pose, dt, yaw, pitch) {
    if (trim.hidden) trim.hidden = false;
    const portrait = Math.max(0, Math.min(1, (1.21 - camera.aspect) / 0.76));
    const pod = spec.engines?.[0] ?? spec.engine;
    // sit just ahead of the left engine. the dash's high wing hangs above the window.
    const row = pod ? pod.front - Math.max(3, pod.radius * 2.1) : -8.6;
    const eye = spec.center + spec.fuselageRadius * (spec.engines ? 0.52 : 0.23);
    elapsed += dt;
    const motion = reduced.matches ? 0 : Math.min(1, pose.speed / 62);
    const bob = Math.sin(elapsed * 1.6) * 0.003 + Math.sin(elapsed * 2.7) * 0.0015;
    const rumble = pose.state === 1 || pose.state === 4 ? Math.sin(elapsed * 61) * 0.002 : 0;
    // keep the eye inside the hull so a glance aft never clips its outer skin.
    seat.set(-spec.fuselageRadius * 0.85, eye, row).applyQuaternion(plane.quaternion);
    camera.position.copy(plane.position).add(seat);
    camera.fov = 58 + portrait * 31;
    camera.near = 0.32;
    // keep the trailing edge of the view outside the cabin, including on wide screens.
    const halfWidth = camera.aspect * Math.tan((camera.fov * Math.PI) / 360);
    const aft = Math.min(0.43 + portrait * 0.12 - yaw, Math.atan2(1, halfWidth));
    const elevation = (pod ? -0.18 : -0.085) + pitch + (bob + rumble) * motion;
    look.rotation.set(elevation, Math.PI / 2 + aft, 0, "YXZ");
    camera.quaternion.copy(plane.quaternion).multiply(look.quaternion);
  }
  update.hide = () => {
    if (!trim.hidden) trim.hidden = true;
  };
  return update;
}
