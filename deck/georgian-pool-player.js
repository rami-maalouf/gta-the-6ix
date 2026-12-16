import * as T from "./three.js";
import { createPlayerRig, hinge, place } from "./georgian-opponent.js";
import { davidFit } from "./georgian-head.js";
import { poolDimensions, railDistance } from "./georgian-pool.js";
import { contactTime } from "./georgian-pool-match.js";

const { R, bed } = poolDimensions;
const vec = (x, y, z) => new T.Vector3(x, y, z);
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const player = {
  ...davidFit,
  shirt: [0x786153, 0x4e4037, 0x887265, 0x725c51],
};

// The hips sit off the line of aim. On diagonals the nearest rail
// behind them can be farther away than the one behind the cue.
const offset = 0.287,
  stance = 1.205;
function cueExtension(shot, dx, dz) {
  const hips = { x: shot.x + dz * offset, z: shot.z - dx * offset };
  return Math.max(0, railDistance(shot, -dx, -dz) - 0.91, railDistance(hips, -dx, -dz, -0.32) - stance);
}

// The cue is modelled from the chalked tip towards the butt along -Z.
// Both hands and the camera share the same frame as the planned shot.
export function createPoolPlayer(anatomy, colors, shadowMap) {
  const { group, piece, head, torso, shorts, limbs, bendNeck, shoulderAnchor } = createPlayerRig(
    anatomy,
    player,
  );
  const color = head.geometry.attributes.color;
  if (!color || colors?.byteLength !== color.array.length) return null;
  const rgb = new Uint8Array(colors);
  for (let i = 0; i < rgb.length; i++) color.array[i] = rgb[i] / 255;
  head.name = "David Tingle";
  head.material.defines.POOL_PORTRAIT = 1;
  head.material.gaze = vec();
  head.material.expression = new T.Vector2();
  // The watch is anchored to the wrist and turns with the forearm.
  const watch = piece((form, oval) => {
    for (const y of [0.026, 0.031, 0.036, 0.041])
      form(
        0xafada4,
        [
          [y, 0.033, 0.034],
          [y + 0.0045, 0.033, 0.034],
        ],
        24,
      );
    oval(0xbbbab7, 0, 0.036, 0.032, 0.023, 0.023, 0.006, 0, 24);
    oval(0x242533, 0, 0.036, 0.036, 0.019, 0.019, 0.004, 0, 24);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      oval(0xe8ded0, 0.015 * Math.cos(a), 0.036 + 0.015 * Math.sin(a), 0.039, 0.001, 0.001, 0.001);
    }
    oval(0xf6e8d5, 0.005, 0.04, 0.04, 0.007, 0.001, 0.001, 0.74);
    oval(0xf6e8d5, 0, 0.03, 0.04, 0.001, 0.007, 0.001);
  });
  limbs[1].forearm.add(watch);
  const cue = piece((form) => {
    form(0x497893, [
      [0, 0.006],
      [0.005, 0.006],
    ]);
    form(0xf0e9da, [
      [0.005, 0.006],
      [0.025, 0.0063],
    ]);
    form(0xe4c088, [
      [0.025, 0.0063],
      [0.78, 0.011],
    ]);
    form(0x352121, [
      [0.78, 0.011],
      [1.437, 0.016],
    ]);
    form(0x273146, [
      [1.016, 0.014],
      [1.345, 0.016],
    ]);
    for (const h of [0.78, 0.79, 1.006, 1.35, 1.43])
      form(0xc9a366, [
        [h, 0.016],
        [h + 0.005, 0.016],
      ]);
    form(0x1a1715, [
      [1.436, 0.016],
      [1.46, 0.014],
    ]);
  });
  const grip = piece((form, oval) => {
    oval(0xd39679, -0.021, 0.022, 0, 0.028, 0.036, 0.05);
    for (let i = 0; i < 4; i++) {
      const z = 0.033 - 0.021 * i;
      oval(0xd39679, -0.018, -0.008, z, 0.019, 0.022, 0.011);
      oval(0xd39679, 0.002, -0.018, z, 0.024, 0.013, 0.01);
      oval(0xd39679, 0.018, -0.006, z, 0.011, 0.019, 0.01);
    }
    oval(0xd89a7c, 0.014, 0.022, 0.021, 0.015, 0.016, 0.038);
  });
  const bridge = piece((form, oval, sweep) => {
    // Spread the bridge fingers on the cloth. Each cross section is in
    // the plane normal to the cue, from the wrist to the fingertips.
    function finger(tint, rows) {
      sweep(
        tint,
        rows.map(([x, y, z, width, depth]) =>
          Array.from({ length: 12 }, (_, j) => {
            const a = (-Math.PI * j) / 6;
            return [x + width * Math.cos(a), y + depth * Math.sin(a), z, 0.84 + 0.16 * Math.sin(a)];
          }),
        ),
      );
    }
    const hand = 0xd39679;
    finger(hand, [
      [0.068, 0.036, -0.108, 0.021, 0.018],
      [0.067, 0.036, -0.081, 0.029, 0.024],
      [0.064, 0.03, -0.053, 0.037, 0.026],
      [0.055, 0.026, -0.022, 0.046, 0.026],
      [0.05, 0.025, 0.004, 0.047, 0.021],
      [0.048, 0.024, 0.018, 0.043, 0.015],
      [0.049, 0.023, 0.03, 0.032, 0.006],
      [0.049, 0.022, 0.031, 0, 0],
    ]);
    finger(0xd39679, [
      [0.041, 0.033, -0.058, 0.021, 0.016],
      [0.018, 0.033, -0.046, 0.022, 0.018],
      [-0.002, 0.034, -0.028, 0.017, 0.016],
      [-0.018, 0.043, -0.014, 0.013, 0.013],
      [-0.023, 0.047, 0, 0.011, 0.01],
      [-0.024, 0.047, 0.008, 0.008, 0.006],
      [-0.024, 0.045, 0.013, 0, 0],
    ]);
    for (let i = 0; i < 4; i++) {
      const x = 0.016 + i * 0.0215;
      const length = [0.093, 0.102, 0.093, 0.074][i],
        spread = [-0.016, 0.001, 0.016, 0.03][i];
      const tip = x + spread;
      finger(hand, [
        [x, 0.024, -0.004, 0.013, 0.018],
        [x, 0.029, 0.018, 0.012, 0.016],
        [x + spread * 0.4, 0.023, length * 0.52, 0.01, 0.013],
        [x + spread * 0.7, 0.011, length * 0.77, 0.0095, 0.0105],
        [tip, 0.0075, length, 0.009, 0.0075],
        [tip, 0.007, length + 0.005, 0.007, 0.006],
        [tip, 0.006, length + 0.009, 0, 0],
      ]);
      oval(0xde9e80, tip, 0.014, length - 0.006, 0.006, 0.0015, 0.007);
    }
  });
  // Use a reach extender when the ball is deep on the far side of the table.
  const rest = piece((form, oval) => {
    form(0xb89250, [
      [0, 0.006],
      [1, 0.012],
    ]);
    for (const s of [-1, 1]) oval(0xac8b50, 0, 0, 0, 0.045, 0.005, 0.006, s);
  });
  // Reuse the table's falloff texture for the bridge hand on the felt.
  const contact =
    shadowMap &&
    new T.Mesh(
      new T.PlaneGeometry(0.217, 0.295).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false }),
    );
  if (contact) group.add(contact);
  group.visible = false;
  function pose(shot, t) {
    const { angle, x, z, power } = shot;
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    group.position.set(x, 0, z);
    group.rotation.y = Math.PI / 2 - angle;
    const reach = railDistance(shot, -dx, -dz);
    const extension = cueExtension(shot, dx, dz);
    const stand = 1 - ease((t + contactTime) / 0.8) + ease((t - 0.31) / 0.68);
    const lean = 1.17 - 0.48 * stand;
    const hips = vec(offset, 0.826 + 0.018 * stand, -stance - extension);
    torso.position.copy(hips);
    shorts.position.copy(hips);
    torso.rotation.set(lean, -0.57, 0.24 - 0.13 * stand, "XYZ");
    const body = (x, y, z) => vec(x, y, z).applyQuaternion(torso.quaternion).add(hips);
    head.position.copy(shoulderAnchor).applyQuaternion(torso.quaternion).add(hips);
    // Track the ball as the torso settles behind the shot.
    const look = ease((t + 1.24) / 0.39) - ease((t + 0.51) / 0.34);
    head.rotation.set(0.257 + 0.176 * stand + 0.116 * look, -0.13 - 0.038 * look, -0.058, "YXZ");
    const approach = t + contactTime;
    const blink = ease((approach - 0.33) / 0.07) - ease((approach - 0.41) / 0.12);
    // Let the greeting settle before concentrating. Follow through with
    // a quieter expression while the balls are still moving.
    const focus = ease((approach - 0.17) / 0.94) - 0.024 * ease((t - 0.29) / 0.63);
    head.material.expression.set(blink, focus);
    // Survey the line before looking back to the cue ball. With the cue
    // extended, the ball is already farther from the eyes on approach.
    const survey = Math.max(0, 0.64 - stand * extension);
    head.material.gaze
      .set(0, bed + R, survey * (1 - look))
      .sub(head.position)
      .applyQuaternion(head.quaternion.clone().invert())
      .multiplyScalar(1000);
    // Glance across the rail during the greeting. Bring both eyes back
    // to the shot line during the blink, before he starts to aim.
    const glance = 1 - ease((approach - 0.24) / 0.26);
    const target = head.material.gaze;
    target.x -= glance * 0.28 * target.z;
    target.y += glance * 0.054 * target.z;
    bendNeck();

    // Two feathering strokes, then draw back and accelerate through contact.
    // t=0 is the instant the same cue velocity enters the physics simulation.
    const practice = Math.sin(((t + 1.5) * Math.PI) / 0.52) ** 2;
    const rail = reach < 0.405;
    const tilt = rail ? 0.219 : 0.088;
    // Invert a centre hit with a 540 g cue, 170 g ball and .98 restitution.
    const speed = (poolDimensions.maxSpeed * power * (0.54 + 0.17)) / (1.98 * 0.54 * Math.cos(tilt));
    const pull = Math.min(0.111 + 0.125 * power, speed * 0.235);
    const drive = (2 * pull) / speed;
    const draw = ease((t + drive + 0.23) / 0.23);
    // Constant acceleration in the drive and deceleration through the ball.
    // Distance and velocity are continuous at contact.
    const through = 0.05 + power * 0.077;
    const stroke =
      t < 0
        ? pull * (1 - Math.max(0, 1 + t / drive) ** 2)
        : through * (Math.max(0, 1 - (t * speed) / (2 * through)) ** 2 - 1);
    const travel = stroke * draw + (0.026 + 0.066 * practice) * (1 - draw) + 0.1 * stand;
    const incline = tilt + 0.052 * stand;
    const back = vec(0, Math.sin(incline), -Math.cos(incline));
    const origin = vec(0, bed + R + 0.147 * stand, 0);
    const along = (distance) => origin.clone().addScaledVector(back, distance);
    cue.position.copy(along(R + travel));
    cue.rotation.x = incline - Math.PI / 2;
    cue.scale.y = 1 + extension / 1.46;
    grip.position.copy(along(1.058 + extension + travel));
    grip.rotation.x = incline;

    const bridgeAt = (rail ? Math.max(0.23, reach + 0.043) : 0.323) + extension + 0.205 * stand;
    const support = along(bridgeAt);
    bridge.position.set(0, Math.max(bed, support.y - 0.057), support.z);
    bridge.rotation.x = 0.12 * stand;
    rest.visible = extension > 0.24;
    if (rest.visible) {
      rest.position.copy(along(0.21)).add(vec(0, -0.029, 0));
      rest.rotation.x = -0.5 * Math.PI + 0.048;
      rest.scale.y = bridgeAt + 0.12;
      bridge.position.y = rest.position.y + 0.048 * bridgeAt - 0.024;
      bridge.position.x = -0.046;
    }
    if (contact) {
      contact.visible = !rail && !rest.visible && stand < 1;
      contact.position.set(bridge.position.x + 0.053, bed + 0.0005, bridge.position.z);
      contact.material.opacity = 1 - ease((bridge.position.y - bed) / 0.105);
    }
    for (const { s, shoe, calf, thigh, footShadow, arm, forearm } of limbs) {
      const hip = hips.clone().add(vec(0.09 * s, 0, 0));
      shoe.position.set(hips.x + 0.185 * s, 0, hips.z - 0.062 + 0.119 * s);
      shoe.rotation.y = 0.45 * s;
      const ankle = shoe.position.clone().add(vec(0, 0.085, 0));
      const knee = hinge(hip, ankle, vec(0.35 * s, 0, 1), 0.402, 0.409);
      place(thigh, knee, hip, 0.402);
      place(calf, ankle, knee, 0.409);
      footShadow.position.copy(shoe.position);
      footShadow.rotation.y = shoe.rotation.y;
      const shoulder = body(0.186 * s, 0.437, 0);
      const wrist =
        s < 0
          ? grip.position.clone().add(vec(-0.018, 0.046, -0.016))
          : bridge.position.clone().add(vec(0.067, 0.037, -0.073));
      const elbow = hinge(shoulder, wrist, s < 0 ? vec(-0.41, 0.68, -1) : vec(1, 0.12, 0), 0.307, 0.281);
      place(arm, elbow, shoulder, 0.307);
      place(forearm, wrist, elbow, 0.281);
    }
  }
  return { group, pose, head, cue, torso, limbs, bridge, grip };
}

// The near-side view is anchored to the cue, not the table centre. Pick the
// side that keeps the lens closest to the clear space above the felt.
export function poolCamera(camera, pool, match, reducedMotion) {
  const table = pool.group.position;
  const t = match.strokeTime;
  const closeUp = !!match.shot && !reducedMotion && t < 0.26;
  if (closeUp) {
    const { angle, x, z } = match.shot;
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    const side = x * dz - z * dx > 0 ? -1 : 1;
    const extension = cueExtension(match.shot, dx, dz);
    const frame = (across, height, ahead) =>
      vec(table.x + x + dx * ahead + dz * across, height, table.z + z + dz * ahead - dx * across);
    const settle = ease((t + contactTime) / 0.88);
    const slide = ease((t + contactTime) / (contactTime + 0.26));
    camera.position.copy(frame(side * (0.37 + 0.46 * slide), 1.13 - 0.095 * settle, 0.72 + 0.03 * slide));
    camera.lookAt(frame(0.045, 1.138 - 0.197 * settle, -0.39 - extension * 0.38));
    camera.fov =
      (2 * Math.atan(Math.max(0.31 + 0.015 * settle, 0.53 / camera.aspect) + 0.11 * extension) * 180) /
      Math.PI;
    camera.near = 0.035;
  } else {
    camera.position.set(table.x, 3.13, table.z + 0.87);
    camera.lookAt(table.x, 0.78, table.z);
    camera.fov = Math.max(58, (2 * Math.atan(1.65 / (2.35 * camera.aspect)) * 180) / Math.PI);
    camera.near = 1.33;
  }
  camera.updateProjectionMatrix();
  return closeUp;
}
