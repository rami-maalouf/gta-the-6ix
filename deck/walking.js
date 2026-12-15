import * as T from "./three.js";
import { createPlayerModel } from "./player-model.js";
import { streetClearance, surfaceHeight } from "./spatial.js";
import { place } from "./location.js";

const names = ["Ali", "Riley", "Amara", "Jules", "Min", "Sasha", "Mateo", "Kai",
  "Nadia", "Sam", "Ivy", "Dev", "Alex", "Grace", "Noor", "Tariq", "Priya", "Leo"];
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

// a short exchange leaves time for both waves without taking the controls away.
function reply(pose, person, hour) {
  const evening = hour >= 18 || hour < 5;
  const lines = [
    "Hey! How’s your day going?",
    "Oh, hi! I was miles away.",
    "Hi there! Enjoy the walk.",
    "Hey, good to see a friendly face.",
    "Hi! Just stretching my legs.",
  ];
  if (pose.sky === "rain") lines.push("Hi! Hope you packed an umbrella.");
  else if (pose.sky === "snow") lines.push("Hey! Good day for hot chocolate.");
  else if (evening) lines.push("Evening! I love the city lights.");
  else if (hour < 12) lines.push("Morning! Coffee run for me.");
  if (place.key === "toronto-drive") {
    if (pose.x > -270) lines.push("Hey! Heading down to the lake?", "The ferry’s my favourite skyline view.");
    if (Math.hypot(pose.x - place.start[0], pose.z - place.start[1]) < 240)
      lines.push("Hey! Going to the game?", "Hi! I’m meeting a friend by the tower.");
    else lines.push("Hi! I’m off to catch a streetcar.");
  }
  const seed = person.style >>> 0;
  return [names[seed % names.length], lines[(seed >>> 8) % lines.length]];
}

// the player's own car isn't in the street index. test its two ends and centre.
function acrossCar(pose, dx, dz, range) {
  if (Math.hypot(pose.carX - pose.x, pose.carZ - pose.z) > range + 2.5) return false;
  for (const offset of [-1.24, 0, 1.24]) {
    const x = pose.carX - pose.x + Math.sin(pose.carHeading) * offset;
    const z = pose.carZ - pose.z - Math.cos(pose.carHeading) * offset;
    const along = x * dx + z * dz;
    if (along > 0 && along < range && Math.abs(x * dz - z * dx) < 0.94) return true;
  }
  return false;
}

export function createWalking({ scene, camera, world, view, district, parking, walkers, focus }) {
  const player = createPlayerModel();
  const ground = surfaceHeight(scene);
  const clear = streetClearance(district, { parking, radius: 0.06 });
  const anchor = new T.Vector3();
  const bubble = document.createElement("div");
  bubble.className = "greeting";
  bubble.hidden = true;
  bubble.innerHTML = `
    <button type="button" class="say-hello"><kbd>Q</kbd>Say hello</button>
    <div class="reply" role="status" hidden><strong></strong><span></span></div>`;
  view.append(bubble);
  const [prompt, message] = bubble.children;
  let target, speaking, recent, wait = 0, age = 0, previous, bearing;
  let lastPose, lastHour;

  function greet() {
    if (!target || speaking || bubble.hidden || !walkers.greet(target)) return;
    speaking = target;
    age = 0;
    world.removeAttribute("data-greet");
    const [name, line] = reply(lastPose, target, lastHour);
    message.firstElementChild.textContent = name;
    message.lastElementChild.textContent = line;
    prompt.hidden = true;
    focus();
  }
  prompt.onclick = greet;
  prompt.onpointerdown = event => {
    if (event.pointerType === "touch") {
      event.preventDefault();
      greet();
    }
  };

  function dismiss() {
    if (speaking) {
      recent = speaking;
      wait = 3;
      walkers.greet(null);
    }
    target = speaking = null;
    world.removeAttribute("data-greet");
    bubble.hidden = true;
  }

  function conversation(pose, dt, hour) {
    lastPose = pose;
    lastHour = hour;
    wait -= dt;
    if (speaking) {
      age += dt;
      if (age > 4.6 || walkers.greeting !== speaking) return dismiss();
    }
    camera.updateMatrixWorld();
    let best = Infinity, nearest, left, top;
    for (let i = 0; i < walkers.count; i++) {
      const p = walkers.people[i];
      if (p.distance2 > 25 || (speaking && p !== speaking) || (wait > 0 && p === recent)) continue;
      const x = p.x - pose.x, z = p.z - pose.z;
      const range = Math.hypot(x, z);
      if (range > (speaking ? 5 : p === target ? 4.4 : 3.9) || range < 0.01 || !walkers.canGreet(p)) continue;
      const dx = x / range, dz = z / range;
      const facing = dx * Math.sin(pose.heading) - dz * Math.cos(pose.heading);
      if (facing < (speaking ? -0.3 : 0.14)) continue;
      anchor.set(p.x, p.y + p.scale * 1.78, p.z).project(camera);
      if (Math.abs(anchor.x) > 0.92 || anchor.y > 0.83 || anchor.y < -0.48 || Math.abs(anchor.z) > 1) continue;
      const cost = range + 1.8 * Math.abs(anchor.x) - facing - (p === target ? 0.85 : 0);
      if (cost >= best || acrossCar(pose, dx, dz, range) || clear(pose.x, pose.z, dx, dz, range) < range - 0.1) continue;
      nearest = p;
      best = cost;
      left = (1 + anchor.x) * 50;
      top = (1 - anchor.y) * 50;
    }
    if (!nearest) {
      if (target) dismiss();
      return;
    }
    target = nearest;
    world.toggleAttribute("data-greet", !speaking);
    if (bubble.hidden) bubble.hidden = false;
    if (prompt.hidden !== !!speaking) prompt.hidden = !!speaking;
    const hideReply = !speaking || age < 0.36;
    if (message.hidden !== hideReply) message.hidden = hideReply;
    const width = view.clientWidth, half = bubble.offsetWidth / 2;
    const x = left * width / 100;
    const center = Math.min(width - half - 10, Math.max(half + 10, x));
    const tip = Math.min(2 * half - 16, Math.max(16, half + x - center));
    const y = Math.max(72 + bubble.offsetHeight, Math.round(top * view.clientHeight / 100));
    bubble.style.setProperty("--tip", Math.round(tip) + "px");
    bubble.style.left = Math.round(center) + "px";
    bubble.style.top = y + "px";
  }

  return {
    greet,
    update(pose, dt, hour, visible, talk, parent = scene, origin = 0) {
      if (talk) conversation(pose, dt, hour);
      else if (target) dismiss();
      if (player.parent !== parent) parent.add(player);
      player.visible = visible;
      const turn = previous == null || !dt ? 0 : wrap(pose.heading - previous) / dt;
      previous = pose.heading;
      if (!visible) return;
      const facing = speaking && Math.abs(pose.speed) < 0.25
        ? Math.atan2(speaking.x - pose.x, pose.z - speaking.z)
        : pose.heading;
      bearing = facing - wrap(facing - (bearing ?? facing)) * Math.exp(-dt * 14);
      let floor = pose.room ? 0.01 : pose.roadY ?? ground(pose.x, pose.z);
      if (pose.room === "island" && pose.z > -27) floor = Math.abs(pose.x - origin) <= 3.5 ? -0.03 : -0.12;
      player.position.set(pose.x - origin, floor, pose.z);
      player.rotation.y = -bearing;
      player.userData.animate(pose.speed, turn, !!speaking && age < 1.02, dt);
    },
    dispose() {
      dismiss();
      bubble.remove();
      player.removeFromParent();
      player.userData.dispose();
    },
  };
}
