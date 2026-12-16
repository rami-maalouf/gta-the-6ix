import { createOpponent } from "./georgian-opponent.js";
import { pingTable } from "./georgian-layout.js";
import * as T from "./three.js";

// Table-local metres. Positive z points towards the player, +x to their right.
const halfLength = 1.37,
  halfWidth = 0.7625,
  end = 1.49;
const radius = 0.02,
  restitution = 0.9,
  gravity = 9.81,
  step = 1 / 240;
const limit = (x, n) => Math.max(-n, Math.min(n, x));
const slide = (x, target, distance) => x + limit(target - x, distance);

export function pingPongMatch() {
  const ball = {};
  const game = {
    ball,
    score: [0, 0],
    rally: 0,
    best: 0,
    target: 0,
    player: 0,
    cpu: 0,
    phase: "ready",
    message: "First to 5",
    server: 1,
    swing: 0,
    contact: null,
    power: false,
    action,
    update,
  };
  let elapsed = 0,
    age = 0,
    bounced = false,
    serve = false;
  function ready() {
    const points = game.score[0] + game.score[1];
    game.server = Math.floor(points / 2) % 2 ? -1 : 1;
    game.phase = "ready";
    game.rally = 0;
    game.power = false;
    game.cpu = game.swing = 0;
    game.contact = null;
    Object.assign(ball, {
      x: game.server === 1 ? game.player : 0,
      y: 0.3,
      z: game.server * end,
      vx: 0,
      vy: 0,
      vz: 0,
    });
  }
  function action() {
    if (game.phase === "over") {
      game.score.fill(0);
      game.message = "First to 5";
      ready();
    } else if (game.phase === "ready") {
      game.phase = "live";
      const s = game.server;
      ball.vz = -s * 3.65;
      ball.vy = -0.81;
      ball.vx =
        (((s === 1 ? -ball.x * 0.54 : 0.4 * Math.sin(2.4 + game.score[0] * 2 + game.score[1] * 2)) - ball.x) *
          3.65) /
        (end * 2);
      if (s === 1) game.swing = 0.24;
      else game.contact = { age: 0, x: 0, y: ball.y, side: 1 };
      age = 0;
      bounced = false;
      serve = true;
    } else if (game.phase === "live" && ball.vz > 0 && game.swing <= 0) {
      game.swing = 0.28;
    }
  }
  function point(side, reason) {
    const i = side === 1 ? 0 : 1;
    const won = ++game.score[i] === 5;
    game.message = won
      ? i
        ? "Madalin wins"
        : "You win!"
      : (i ? "Madalin’s point" : "Your point") + " · " + reason;
    game.phase = won ? "over" : "point";
    game.swing = 0;
    age = 0;
  }
  function strike(side) {
    const human = side === 1;
    const offset = ball.x - (human ? game.player : game.cpu);
    const power = human && game.swing > 0.075;
    // Assisted paddle height, with lateral reach including a short lunge.
    if (!bounced) return point(side, "Long");
    if (!human)
      game.contact = {
        age: 0,
        x: game.cpu + limit(offset * 0.3, 0.034),
        y: ball.y,
        side: Math.tanh(game.cpu * 8 + 0.4),
      };
    if (Math.abs(offset) > (human ? 0.154 : 0.12)) return point(-side, "Miss");
    game.rally++;
    game.best = Math.max(game.best, game.rally);
    game.power = power;
    if (human) game.swing = 0.15;

    const speed = power ? 6.55 : 4.02 + Math.min(0.95, 0.085 * game.rally);
    const phase = game.rally * 1.76 + game.score[0] * 1.1 + game.score[1] * 2.7;
    // Off-centre hits steer the return. Aim through a chosen first bounce;
    // solve for launch velocity rather than interpolating a scripted arc.
    const aim = human ? limit(offset * 5.8 - ball.x * (power ? 1.2 : 0.31), 0.83) : Math.sin(phase) * 0.64;
    const flight = (end + (power ? 0.95 : 0.81)) / speed;
    ball.vx = ((aim - ball.x) * speed) / (2 * end);
    ball.vy = (radius - ball.y) / flight + (gravity * flight) / 2;
    ball.vz = -side * speed;
    ball.z = side * end;
    bounced = false;
    age = 0;
  }
  function advance(direction) {
    if (game.phase === "over") {
      if (game.contact) game.contact.age += step;
      game.cpu = slide(game.cpu, 0, step * 1.55);
      return;
    }
    if (direction) game.target = limit(game.player + direction * step * 1.8, 0.82);
    game.player = slide(game.player, game.target, step * 3.8);
    if (game.phase === "ready") {
      if (game.server === 1) ball.x = game.player;
      return;
    }
    age += step;
    game.swing = Math.max(0, game.swing - step);
    if (game.contact) game.contact.age += step;
    if (game.phase !== "live") {
      game.cpu = slide(game.cpu, 0, step * 1.55);
      if (game.phase === "point" && age > 0.5) ready();
      return;
    }
    // Read the incoming trajectory after a reaction delay. A rapid shot
    // to the opposite corner can outrun the opponent's lateral movement.
    if (ball.vz < 0 && age > 0.155) {
      const intercept = ball.x + (ball.vx * (-end - ball.z)) / ball.vz;
      game.cpu = slide(game.cpu, intercept, step * 1.13);
    } else if (ball.vz > 0) game.cpu = slide(game.cpu, 0, step * 0.58);
    // Predict racket height before the last bounce too. Otherwise a fast
    // smash would drag the wrist down to the table, then pop it back up.
    if (ball.vz < 0 && !serve) {
      let arrival = (-end - ball.z) / ball.vz;
      let { y, vy } = ball;
      if (!bounced) {
        const impact = Math.sqrt(vy * vy + 2 * gravity * (y - radius));
        arrival -= (vy + impact) / gravity;
        y = radius;
        vy = impact * restitution;
      }
      game.interceptHeight = y + arrival * (vy - (gravity * arrival) / 2);
    } else game.interceptHeight = null;
    const oldZ = ball.z;
    ball.x += ball.vx * step;
    ball.z += ball.vz * step;
    ball.y += (ball.vy - (gravity * step) / 2) * step;
    ball.vy -= gravity * step;
    const receiver = Math.sign(ball.vz);
    if (oldZ * receiver < 0 && ball.z * receiver >= 0 && (serve || ball.y < 0.159 + radius))
      return point(receiver, "Net");
    if (ball.y <= radius && ball.vy < 0) {
      if (bounced) return point(-receiver, "Double bounce");
      if (Math.abs(ball.x) > halfWidth || Math.abs(ball.z) > halfLength) return point(receiver, "Out");
      if (ball.z * receiver < 0 !== serve) return point(receiver, "Short");
      ball.y = radius;
      ball.vy *= -restitution;
      bounced = !serve;
      serve = false;
    }
    if (ball.z * receiver >= end) strike(receiver);
  }
  function update(dt, direction = 0) {
    elapsed += dt;
    while (elapsed + 1e-10 >= step) {
      elapsed -= step;
      advance(direction);
    }
  }
  ready();
  return game;
}

function paddle(color) {
  const group = new T.Group();
  const wood = new T.MeshStandardMaterial({ color: 0xe7b981 });
  const core = new T.Mesh(new T.CylinderGeometry(0.093, 0.093, 0.012, 32), wood);
  core.rotation.x = Math.PI / 2;
  group.add(core);
  for (const side of [-1, 1]) {
    const face = new T.Mesh(
      new T.CylinderGeometry(0.092, 0.092, 0.004, 32),
      new T.MeshStandardMaterial({ color: side === 1 ? color : 0x1a1922 }),
    );
    face.rotation.x = Math.PI / 2;
    face.position.z = side * 0.008;
    group.add(face);
  }
  const handle = new T.Mesh(new T.BoxGeometry(0.033, 0.138, 0.024), wood);
  handle.position.y = -0.138;
  group.add(handle);
  return group;
}

export function createPingPong(tour, camera, leave, anatomy) {
  const canvas = tour.querySelector("canvas");
  const group = new T.Group();
  group.position.set(pingTable.x, 0.76, pingTable.z);
  group.rotation.y = Math.PI / 2;
  const player = paddle(0xec2436),
    cpu = paddle(0x397cff);
  let portraitReady = false;
  const opponent = createOpponent(cpu, anatomy);
  group.add(opponent.group);
  // The color stream follows the exported head vertex order.
  if (anatomy)
    fetch(new URL("georgian-madalin.bin", import.meta.url))
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((bytes) => {
        const mesh = opponent.head.geometry;
        if (bytes?.byteLength !== mesh.attributes.position.count * 3) return;
        const rgb = new Uint8Array(bytes);
        const color = mesh.attributes.color;
        for (let i = 0; i < rgb.length; i++) color.array[i] = rgb[i] / 255;
        color.needsUpdate = true;
        portraitReady = true;
        opponent.group.visible = !!game;
        settle = 0;
      })
      .catch(() => {}); // Keep the paddle playable if the portrait fails to load.
  const ball = new T.Mesh(
    new T.SphereGeometry(radius, 20, 16),
    new T.MeshStandardMaterial({ color: 0xffbb33, emissive: 0xc34400 }),
  );
  const shadow = new T.Mesh(
    new T.CylinderGeometry(0.035, 0.035, 0.001, 20),
    new T.MeshBasicMaterial({ color: 0x080516, transparent: true, opacity: 0.6 }),
  );
  // Project the incoming ball to paddle depth so it stays readable
  // against the mural, including when a finger covers the near paddle.
  const guide = new T.Mesh(
    new T.BoxGeometry(0.185, 0.005, 0.023),
    new T.MeshBasicMaterial({ color: 0xffbc2b }),
  );
  group.add(player, cpu, ball, shadow, guide);
  const hud = document.createElement("div");
  hud.className = "ping-hud";
  hud.innerHTML = `
    <div class="ping-score" role="status">You <b>0</b><i></i><b>0</b> Madalin <small>Fictional match</small></div>
    <button class="ping-exit">Stand up</button>
    <div class="ping-tray"><span aria-live="polite"></span>
      <button class="ping-play"></button>
      <div class="ping-keys">Mouse or ← → to move · Space to serve or smash</div>
      <div class="ping-touch">Drag to move · Tap to serve or smash</div>
    </div>`;
  tour.append(hud);
  const start = hud.querySelector(".ping-play"),
    result = hud.querySelector("span");
  const score = hud.querySelectorAll("b");
  hud.querySelector(".ping-exit").onclick = leave;
  start.onclick = () => {
    game.action();
    canvas.focus();
  };
  let game,
    scale,
    drawn,
    opening = 0,
    settle = 0;
  function resize() {
    drawn = null;
    const aspect = camera.aspect;
    const portrait = aspect < 0.94;
    camera.position.set(pingTable.x + (portrait ? 2.67 : 3.42), portrait ? 2.81 : 2.24, pingTable.z);
    camera.lookAt(pingTable.x, portrait ? 0.91 : 0.76, pingTable.z);
    camera.fov = (2 * Math.atan(Math.max(0.396, 0.423 / aspect)) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    const edge = new T.Vector3(pingTable.x + end, 1.02, pingTable.z - 1);
    camera.updateMatrixWorld();
    scale = edge.project(camera).x;
  }
  // Pull back from the far end. Serving early cuts straight to the
  // calibrated match view so neither input nor a bounce can be missed.
  function introduce(dt) {
    opening = game.phase === "ready" ? Math.max(0, opening - dt) : 0;
    if (!opening) return resize();
    const portrait = camera.aspect < 0.94;
    const t = Math.min(1, opening / 1.28);
    const f = t * t * (3 - 2 * t);
    const dx = portrait ? 2.67 : 3.42;
    const y = portrait ? 2.81 : 2.24;
    const look = portrait ? 0.91 : 0.76;
    camera.position.set(pingTable.x + dx - (dx + 0.835) * f, y + (1.42 - y) * f, pingTable.z + 0.145 * f);
    camera.lookAt(pingTable.x - 1.86 * f, look + (1.335 - look) * f, pingTable.z);
    const playFov = (2 * Math.atan(Math.max(0.396, 0.423 / camera.aspect)) * 180) / Math.PI;
    camera.fov = playFov + ((portrait ? Math.max(55, playFov * 0.72) : 40) - playFov) * f;
    camera.updateProjectionMatrix();
  }
  function move(e) {
    if (!game || (e.pointerType !== "mouse" && !e.buttons)) return;
    const rect = canvas.getBoundingClientRect();
    game.target = limit((((e.clientX - rect.left) * 2) / rect.width - 1) / scale, 0.82);
  }
  function set(active) {
    game = active ? pingPongMatch() : null;
    opening = active && portraitReady && !matchMedia("(prefers-reduced-motion: reduce)").matches ? 2.1 : 0;
    opponent.group.visible = active && portraitReady;
    opponent.reset();
    tour.classList.toggle("ping-mode", active);
    hud.hidden = !active;
    canvas.onpointermove = active ? move : null;
    if (!active) {
      for (const [p, s] of [
        [player, 1],
        [cpu, -1],
      ]) {
        p.position.set(-0.459 * s, 0.014, 0.883 * s);
        p.rotation.set(-Math.PI / 2, 0, -0.55 + (s < 0 ? Math.PI : 0));
      }
      ball.visible = true;
      ball.position.set(-0.332, 0.023, 0.786);
      ball.scale.setScalar(1);
      shadow.visible = guide.visible = false;
    }
  }
  function update(dt, dir) {
    const lastX = game.player;
    game.update(dt, dir);
    if (opening) {
      introduce(dt);
      settle = 0;
    }
    if (game.phase !== drawn || lastX !== game.player) settle = 0;
    if (game.phase === "ready" || game.phase === "over") {
      if (settle > 0.85) return false;
      settle += dt;
    }
    drawn = game.phase;
    const b = game.ball;
    ball.visible = game.phase !== "over" && game.phase !== "point";
    ball.position.copy(b);
    ball.scale.setScalar(camera.aspect < 0.94 ? 1.8 : 1.52);
    shadow.visible = ball.visible && Math.abs(b.x) < halfWidth && Math.abs(b.z) < halfLength;
    shadow.position.set(b.x, 0.004, b.z);
    shadow.material.opacity = 0.69 - 0.73 * b.y;
    guide.visible = game.phase === "live" && b.vz > 0;
    if (guide.visible) guide.position.set(b.x + (b.vx * (end - b.z)) / b.vz, 0.007, 1.313);
    const tilt = Math.sin(Math.PI * Math.min(1, game.swing / 0.28));
    const approach = Math.max(0, (b.z - 1.03) / (end - 1.03));
    const height = game.phase === "ready" ? 0.185 : 0.24 + (Math.max(0.16, b.y) - 0.24) * approach;
    player.position.set(game.player, height, end + 0.12 - 0.09 * tilt);
    player.rotation.set(-0.24 + tilt * 0.49, tilt * 0.34, -0.86);
    const face = opponent.head.geometry;
    const close = face.userData.closeCount;
    if (close) {
      if (opening > 0.55) face.setDrawRange(0, close);
      else face.setDrawRange(close, face.index.count - close);
    }
    opponent.pose(game, dt, end);
    const live = game.phase === "live";
    const message =
      opening > 0.75
        ? "Madalin Mihailescu"
        : live
          ? (game.power ? "Smash! · " : "") + "Rally " + game.rally
          : game.message;
    if (result.textContent !== message) result.textContent = message;
    score.forEach((n, i) => {
      if (n.textContent !== String(game.score[i])) n.textContent = game.score[i];
    });
    const hide = live || game.phase === "point";
    if (start.hidden !== hide) start.hidden = hide;
    const button =
      game.phase === "over"
        ? "Play again · Best rally " + game.best
        : game.server === 1
          ? "Serve"
          : "Receive serve";
    if (start.textContent !== button) start.textContent = button;
    return true;
  }
  set(false);
  return {
    group,
    set,
    resize,
    update,
    move,
    action: () => game.action(),
    get active() {
      return !!game;
    },
  };
}
