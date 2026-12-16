import { pingTable, poolTable, officeBounds } from "./georgian-layout.js";
import { createPingPong } from "./georgian-pingpong.js";
import { createPoolMatch } from "./georgian-pool-match.js";
import { createPoolPlayer, poolCamera } from "./georgian-pool-player.js";
import { createEntry, openOfficeSources } from "./georgian-entry.js";
import { playVenture } from "./georgian-venture.js";
import { finishVenture, ventureCredits, ventureReward } from "./venture-reward.js";
import * as T from "./three.js";
import { georgianModel } from "./georgian-model.js";
import { createDirectory } from "./georgian-directory.js";

const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
const titles = ["2 St Clair Ave W", "Georgian", "The lounge"];
const levels = ["Yonge & St Clair   /   Toronto", "14   /   Reception", "15   /   Games & portfolio"];
const spawns = [
  [0, 8.1, 0, 0.135],
  [2.15, 5.48, 0.03, -0.04],
  [-0.65, 3.62, -Math.PI / 2, -0.165],
];
const radius = 0.23;

export function walk(position, dx, dz, floor, obstacles) {
  const [left, top, right, bottom] = officeBounds[floor];
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1));
  const blocked = (x, z) =>
    obstacles.some(([a, b, c, d]) => (x - clamp(x, a, c)) ** 2 + (z - clamp(z, b, d)) ** 2 < radius ** 2);
  for (let i = 0; i < count; i++) {
    const x = clamp(position.x + dx / count, left, right);
    if (!blocked(x, position.z)) position.x = x;
    const z = clamp(position.z + dz / count, top, bottom);
    if (!blocked(position.x, z)) position.z = z;
  }
}

export async function visitGeorgian(signal, back = "Bremner") {
  // The two games share an anatomy mesh, fetched only inside the office.
  if (signal.aborted || document.querySelector(".georgian-tour")) return;
  let anatomy;
  try {
    const result = await fetch(new URL("georgian-head.bin", import.meta.url), { signal });
    if (!result.ok) throw new Error("Could not load the player mesh");
    const data = await result.arrayBuffer();
    const header = new DataView(data);
    const vertices = header.getUint16(0, true);
    const skin = header.getUint16(2, true);
    const indices = header.getUint32(4, true);
    if (
      skin <= 48 ||
      vertices <= skin ||
      indices % 3 ||
      !indices ||
      data.byteLength !== 8 + 7 * vertices + 2 * indices
    ) {
      throw new Error("Invalid opponent mesh");
    }
    anatomy = data;
  } catch (error) {
    if (!signal.aborted) console.warn(error);
    // The visit and match are also playable if this asset is unavailable.
  }
  if (signal.aborted || document.querySelector(".georgian-tour")) return;
  if (!document.querySelector("link[data-georgian-entry]")) {
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = new URL("georgian-entry.css", import.meta.url);
    style.dataset.georgianEntry = "";
    document.head.append(style);
  }
  if (!document.querySelector("link[data-georgian-pingpong]")) {
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = new URL("georgian-pingpong.css", import.meta.url);
    style.dataset.georgianPingpong = "";
    document.head.append(style);
  }
  const tour = document.createElement("dialog");
  tour.className = "georgian-tour";
  tour.setAttribute("aria-label", "Unofficial Georgian office at 2 St Clair Avenue West");
  tour.innerHTML = `
    <canvas tabindex="0" autofocus aria-label="Walk with WASD, drag or use the arrows to look, E to interact"></canvas>
    <header><div><small></small><strong></strong><button class="office-sources">Fan project · Sources</button></div><button class="leave">Return</button></header>
    <div class="guide" role="status"></div>
    <div class="touch"><button data-key="KeyW" aria-label="Forward">↑</button><button data-key="KeyA" aria-label="Left">←</button><button data-key="KeyS" aria-label="Back">↓</button><button data-key="KeyD" aria-label="Right">→</button></div>
    <div class="interact"><button class="use"></button><small>WASD to walk　/　Drag or arrows to look</small></div>
    <div class="billiards" hidden>
      <div class="ping-score" role="status">You <b>0</b><i></i><b>0</b> David <small>First to 8 · Alternate shots</small></div>
      <div class="pool-actions"><button class="reset">Re-rack</button><button class="stand">Stand up</button></div>
      <label>Power <input type="range" aria-label="Power" value="90" min="10" max="100"><output>90%</output></label>
    </div>
    <dialog class="georgian-entry"></dialog>
    <dialog class="georgian-sources"></dialog>
    <dialog class="georgian-directory" aria-label="Georgian portfolio"></dialog>
    <div class="lift" hidden></div>`;
  const el = (s) => tour.querySelector(s);
  const canvas = el("canvas"),
    use = el(".use"),
    hint = el(".guide"),
    tray = el(".billiards"),
    entry = el(".georgian-entry"),
    sources = el(".georgian-sources"),
    wall = el(".georgian-directory");
  el(".leave").textContent = "←  " + back;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(67, 1, 0.035, 360);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  let dirty = true;
  const invalidate = () => {
    dirty = true;
  };
  canvas.addEventListener("webglcontextrestored", invalidate);
  const model = georgianModel(scene, invalidate);
  const { pool, directory } = model;
  const match = createPoolMatch(pool);
  const scoreboard = tray.querySelectorAll("b");
  const powerInput = tray.querySelector("input");
  const powerLabel = tray.querySelector("label");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let poolPlayer, loadingPlayer = false;
  const ping = createPingPong(tour, camera, () => pingMode(false), anatomy);
  model.floors[2].group.add(ping.group);
  let venture,
    entered = false;
  const showEntry = createEntry(
    entry,
    () => {
      entered = true;
      canvas.focus();
    },
    () => {
      arrive(0);
      canvas.focus();
    },
  );
  const directoryView = createDirectory(wall, directory, () => {
    if (tour.open) canvas.focus();
  });
  document.body.append(tour);
  tour.showModal();
  let floor = 0,
    yaw = 0,
    pitch = 0,
    playing = false,
    angle = 0,
    pending = null,
    frame,
    action;
  let last = performance.now(),
    note = "",
    until = 0;
  const held = new Set(),
    position = new T.Vector3();
  function arrive(i, spawn = spawns[i]) {
    floor = i;
    const [x, z, a, b] = spawn;
    position.set(x, 1.58, z);
    yaw = a;
    pitch = b;
    tour.dataset.floor = String(i);
    el("header strong").textContent = titles[i];
    el("header small").textContent = levels[i];
    model.show(i);
    invalidate();
    renderer.shadowMap.needsUpdate = true;
    until = 0;
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = tour;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.fov = clamp(67 / Math.min(1, camera.aspect), 67, 89);
    camera.near = 0.035;
    if (playing) poolCamera(camera, pool, match, reduced.matches || !poolPlayer);
    if (ping.active) ping.resize();
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    invalidate();
  }
  function travel(i, spawn) {
    held.clear();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return arrive(i, spawn);
    const lift = el(".lift");
    lift.textContent =
      i === 2 ? "↑    15     /     Lounge" : i === 0 ? "↓    G     /     St Clair" : "14     /     Georgian";
    lift.hidden = false;
    pending = { i, spawn, start: performance.now() };
  }
  function pingMode(mode) {
    held.clear();
    ping.set(mode);
    resize();
    canvas.focus();
  }
  // Delay David's vertex colors and rig until the first visit to the table.
  // If unavailable, keep the whole match playable from above.
  async function loadPoolPlayer() {
    if (poolPlayer || loadingPlayer || !anatomy) return;
    loadingPlayer = true;
    try {
      const response = await fetch(new URL("georgian-david.bin", import.meta.url), { signal });
      if (!response.ok) return;
      const rgb = await response.arrayBuffer();
      if (!tour.open || signal.aborted) return;
      poolPlayer = createPoolPlayer(anatomy, rgb, pool.shadowMap);
      if (poolPlayer) pool.group.add(poolPlayer.group);
    } catch (error) {
      if (!signal.aborted) console.warn(error);
    } finally {
      loadingPlayer = false;
    }
  }
  function poolMode(mode) {
    held.clear();
    canvas.onpointermove = null;
    playing = mode;
    tray.hidden = !mode;
    if (mode) loadPoolPlayer();
    if (poolPlayer) poolPlayer.group.visible = false;
    resize();
    if (!mode) pool.aim(null);
    tour.classList.toggle("at-table", mode);
    canvas.focus();
  }
  function rack() {
    match.reset();
    angle = 0;
    if (poolPlayer) poolPlayer.group.visible = false;
    invalidate();
  }
  function inspectWall() {
    held.clear();
    canvas.onpointermove = null;
    directoryView.open();
  }
  function info(s) {
    note = s;
    until = performance.now() + 2300;
  }
  function startVenture() {
    held.clear();
    canvas.onpointermove = null;
    venture = playVenture({
      signal,
      onFinish: finishVenture,
      onClose() {
        venture = null;
        if (!tour.open) return;
        canvas.focus();
        last = performance.now();
        frame = requestAnimationFrame(tick);
      },
    });
    if (venture) cancelAnimationFrame(frame);
  }
  function prompt() {
    if (ping.active) return;
    const { x, z } = position;
    const near = (u, v, r) => Math.hypot(x - u, z - v) < r;
    let help = "",
      text = "";
    action = null;
    function offer(s, fn) {
      text = s;
      action = fn;
    }
    if (playing) {
      const { phase, score, result } = match;
      const power = +powerInput.value / 100;
      scoreboard.forEach((el, i) => {
        if (el.textContent !== String(score[i])) el.textContent = score[i];
      });
      if (powerLabel.hidden !== (phase !== "aim")) powerLabel.hidden = phase !== "aim";
      if (phase === "over") {
        offer("New rack", rack);
        help = score[0] > score[1] ? "You win" : "David wins";
      } else if (phase === "aim") {
        pool.aim(angle, power);
        offer("Shoot", () => match.shoot(angle, power));
        help = (result ? "Your turn" : "Your break") + " · Drag or use ← → to aim";
      } else if (phase === "lineup") help = "David lines up a shot";
      else help = phase === "rolling" ? "Your shot" : "David’s shot";
      if (result?.scratch && phase !== "over") help = "Scratch · " + help;
    } else if (floor === 0) {
      if (near(0, -5.32, 2.95)) offer("Take lift to 14", () => travel(1));
      else help = z > 0.3 ? "Walk through the glass entrance" : "Georgian   /   Lift straight ahead";
    } else if (floor === 1) {
      const inEvent = x > -9.8 && x < -2.25 && z > 0.45;
      if (inEvent) offer("Play Compute Rush", startVenture);
      else if (near(-0.65, 1.05, 2.65)) offer("Climb to games lounge", () => travel(2));
      else if (x > 1.38 && x < 5.25 && z < 3.45 && z > 0.52)
        offer("Check in at reception", () =>
          info("Welcome!   Play Compute Rush past the stairs on the left."),
        );
      else if (z > 4.43 && x > 1 && Math.cos(yaw) < 0)
        offer("Lift to St Clair", () => travel(0, [0, -4.67, Math.PI, 0]));
      help =
        x < -9.8
          ? "Kitchen   /   Follow the windows back to reception"
          : z < -1.18 && x < 0.94
            ? "Kitchen past the boardroom   /   Return to the stairs for games"
            : x > -9.8 && x < -2.05
              ? "Compute Rush   /   Through the glass doors"
              : "Reception ahead   /   Games up the spiral staircase";
      if (inEvent)
        help = ventureCredits()
          ? "Compute Rush   /   Prize claimed"
          : "Reach AGI   /   Win " + ventureReward.toLocaleString("en-CA") + " garage credits";
    } else {
      if (near(pingTable.x, pingTable.z, 2.66)) offer("Play table tennis", () => pingMode(true));
      else if (near(poolTable.x, poolTable.z, 2.8)) offer("Play pool with David Tingle", () => poolMode(true));
      else if (x > -0.52 && x < 7.92 && z < -2.38) {
        offer("Inspect portfolio wall", inspectWall);
        help = "Search companies or select a logo to enlarge it";
      } else if (near(-0.65, 1.05, 2.5) && Math.sin(yaw) < 0.35)
        offer("Down to reception", () => travel(1, [-0.65, 3.08, 1.62, 0]));
      if (!help) {
        if (x <= -13) help = "Table tennis   /   Pool";
        else if (x <= -2.9 && z > 1.5) help = "Follow the windows, then turn right for games";
        else if (x <= 0 && z > 1.5 && Math.sin(yaw) < -0.7)
          help = "Follow the windows for table tennis and pool";
        else help = "Portfolio wall by the stairs   /   Games past the café";
      }
    }
    const message = performance.now() < until ? note : help;
    if (hint.textContent !== message) hint.textContent = message;
    const label = "E    " + text;
    if (use.textContent !== label) use.textContent = label;
    use.hidden = !text;
  }
  function interact() {
    if (!pending && !entry.open && !wall.open && !sources.open && !venture) {
      prompt();
      action?.();
      if (!wall.open && !sources.open && !venture) canvas.focus();
    }
  }
  function backOut() {
    if (sources.open) sources.close();
    else if (wall.open) wall.close();
    else if (ping.active) pingMode(false);
    else if (playing) poolMode(false);
    else tour.close();
  }
  const down = (k) => Number(held.has(k));
  function tick(time) {
    const dt = clamp((time - last) / 1000, 0, 0.08);
    last = time;
    if (pending) {
      const t = (time - pending.start) / 900;
      if (t > 0.4 && !pending.done) {
        arrive(pending.i, pending.spawn);
        pending.done = true;
      }
      if (t >= 1) {
        pending = null;
        el(".lift").hidden = true;
      }
    }
    if (!pending && !entry.open && !wall.open && !sources.open && !venture) {
      const turn = down("ArrowRight") - down("ArrowLeft");
      if (ping.active) {
        if (ping.update(dt, Math.sign(turn + down("KeyD") - down("KeyA")))) invalidate();
      } else if (playing) {
        if (match.phase === "aim") angle += turn * dt * 1.55;
        else if (match.phase !== "over") invalidate();
        match.update(dt);
        const closeUp = poolCamera(camera, pool, match, reduced.matches || !poolPlayer);
        if (poolPlayer) poolPlayer.group.visible = closeUp;
        if (closeUp) {
          pool.aim(null);
          poolPlayer.pose(match.shot, match.strokeTime);
        } else if (match.phase === "lineup") pool.aim(match.shot.angle, match.shot.power);
      } else {
        yaw += turn * 1.66 * dt;
        pitch = clamp(pitch + (down("ArrowUp") - down("ArrowDown")) * dt * 1.28, -1.28, 1.28);
        const f = down("KeyW") - down("KeyS"),
          r = down("KeyD") - down("KeyA");
        const step = (dt * 2.65) / Math.max(1, Math.hypot(f, r));
        if (f || r)
          walk(
            position,
            (f * Math.sin(yaw) + r * Math.cos(yaw)) * step,
            (r * Math.sin(yaw) - f * Math.cos(yaw)) * step,
            floor,
            model.floors[floor].obstacles,
          );
        camera.position.copy(position);
        camera.rotation.set(pitch, -yaw, 0, "YXZ");
        if (floor === 0 && !entered && position.z <= 0.3) {
          held.clear();
          canvas.onpointermove = null;
          invalidate();
          showEntry();
        }
      }
      prompt();
    }
    if (dirty && wall.open) directoryView.refresh();
    // Static interiors need no new depth, reflection or colour pass while idle.
    if (!pending && (dirty || held.size)) {
      model.reflect(renderer, camera, floor !== 0 && !playing && !ping.active && !sources.open);
      renderer.render(scene, camera);
      dirty = false;
    }
    frame = requestAnimationFrame(tick);
  }
  el(".office-sources").onclick = () => {
    if (pending) return;
    held.clear();
    canvas.onpointermove = null;
    openOfficeSources(sources, () => {
      if (tour.open) canvas.focus();
    });
  };
  el(".leave").onclick = () => tour.close();
  el(".stand").onclick = () => poolMode(false);
  el(".reset").onclick = rack;
  powerInput.oninput = () => {
    tray.querySelector("output").textContent = powerInput.value + "%";
    invalidate();
  };
  use.onclick = interact;
  tour.oncancel = (e) => {
    e.preventDefault();
    backOut();
  };
  tour.onkeydown = (e) => {
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "Escape") {
      e.preventDefault();
      if (!e.repeat) backOut();
      return;
    }
    if (wall.open || sources.open) return;
    if (ping.active && (e.code === "KeyE" || (e.code === "Space" && !e.target.matches("button")))) {
      e.preventDefault();
      if (!e.repeat) ping.action();
      return;
    }
    if (e.target.matches("input") && e.key.startsWith("Arrow")) return;
    if (e.code === "KeyE" || (playing && e.code === "Space" && !e.target.matches("button"))) {
      e.preventDefault();
      if (!e.repeat) interact();
      return;
    }
    if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code) || e.key.startsWith("Arrow")) {
      e.preventDefault();
      held.add(e.code);
    }
  };
  tour.onkeyup = (e) => {
    e.stopPropagation();
    held.delete(e.code);
  };
  const clear = () => held.clear();
  for (const button of tour.querySelectorAll("[data-key]")) {
    button.onpointerdown = (e) => {
      button.setPointerCapture(e.pointerId);
      held.add(button.dataset.key);
    };
    button.onlostpointercapture = () => held.delete(button.dataset.key);
  }
  canvas.onpointerdown = (e) => {
    canvas.focus();
    canvas.setPointerCapture(e.pointerId);
    if (ping.active) {
      ping.move(e);
      ping.action();
      return;
    }
    let x = e.clientX,
      y = e.clientY;
    canvas.onpointermove = (m) => {
      invalidate();
      const dx = m.clientX - x,
        dy = m.clientY - y;
      if (playing) {
        if (match.phase === "aim") angle += dx * 0.006;
      } else {
        yaw += dx * 0.005;
        pitch = clamp(pitch - dy * 0.005, -1.28, 1.28);
      }
      x = m.clientX;
      y = m.clientY;
    };
  };
  canvas.onlostpointercapture = () => {
    if (!ping.active) canvas.onpointermove = null;
  };
  const close = () => tour.close();
  signal.addEventListener("abort", close, { once: true });
  window.addEventListener("resize", resize);
  window.addEventListener("blur", clear);
  tour.onclose = () => {
    venture?.close();
    entry.close();
    sources.close();
    wall.close();
    signal.removeEventListener("abort", close);
    canvas.removeEventListener("webglcontextrestored", invalidate);
    window.removeEventListener("resize", resize);
    window.removeEventListener("blur", clear);
    cancelAnimationFrame(frame);
    model.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    tour.remove();
  };
  resize();
  arrive(0);
  tick(last);
  return tour;
}
