import * as T from "/deck/three.js";
import { createVehicle } from "/deck/vehicle.js";
import { createPeople } from "/deck/pedestrians.js";
import { surfaceHeight } from "/deck/spatial.js";
import { canvasMap } from "/deck/surfaces.js";
import { trafficPaint } from "/deck/traffic.js";
import { mobile } from "/deck/mobile.js";

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const viewLimit = mobile ? 12 : 31;
const detailLimit = mobile ? 5 : 10;

// ease between the close and distant update rates. an abrupt change in
// playback delay would make the driver reverse as they cross a boundary.
class Motion {
  frames = [];
  interval = 80;
  delay = 120;
  sampled = 0;

  push({ pose, timestamp }, received) {
    const prev = this.frames.at(-1);
    if (prev && timestamp <= prev.timestamp) return;
    const gap = prev ? timestamp - prev.timestamp : 0;
    if (prev && (gap > 800 || received - prev.received > 800 || prev.pose.walking !== pose.walking ||
        Math.hypot(pose.x - prev.pose.x, pose.z - prev.pose.z) > Math.max(16, 2 + gap / 10))) this.frames.length = 0;
    let time = received;
    if (this.frames.length) {
      const predicted = prev.time + gap;
      time = Math.max(prev.time + 1, predicted + clamp(received - predicted, -5, 5));
      if (Math.abs(time - received) > 200) {
        this.frames.length = 0;
        time = received;
      }
    }
    if (this.frames.length) this.interval += (clamp(gap, 70, 350) - this.interval) * 0.5;
    else {
      this.interval = 80;
      this.delay = 120;
      this.sampled = received;
    }
    this.frames.push({ time, received, timestamp, pose });
    if (this.frames.length > 8) this.frames.shift();
  }

  sample(now) {
    if (!this.frames.length) return;
    const step = clamp(now - this.sampled, 0, 80) * 0.32;
    this.sampled = now;
    this.delay += clamp(clamp(this.interval + 40, 120, 370) - this.delay, -step, step);
    const at = now - this.delay;
    while (this.frames.length > 2 && this.frames[1].time <= at) this.frames.shift();
    const [a, b] = this.frames;
    if (!b || at < a.time) return a?.pose;
    const extra = Math.abs(b.pose.speed) > 0.1 ? Math.min(100, this.interval * 0.8) : 0;
    const t = (Math.min(at, b.time + extra) - a.time) / Math.max(1, b.time - a.time);
    const pose = { ...b.pose };
    for (const k of ["x", "z", "carX", "carZ", "roadY", "roadPitch"]) {
      const x = a.pose[k] || 0;
      pose[k] = x + ((b.pose[k] || 0) - x) * t;
    }
    for (const k of ["heading", "carHeading"]) {
      const delta = b.pose[k] - a.pose[k];
      pose[k] = a.pose[k] + Math.atan2(Math.sin(delta), Math.cos(delta)) * t;
    }
    return pose;
  }
}

function panel(view, signal) {
  const dock = document.createElement("div");
  dock.className = "online-drive";
  dock.innerHTML = `
    <button type="button" aria-controls="drive-players" aria-expanded="false">
      <i></i><span>Connecting</span>
      <svg viewBox="0 0 12 8" width="10" height="7" fill="none" aria-hidden="true"><path d="m1 1 5 5 5-5" stroke="currentColor" stroke-width="1.6"/></svg>
    </button>
    <section id="drive-players" hidden>
      <strong>Toronto</strong>
      <ul></ul>
      <nav><a href="/account/">Account</a><a class="play-solo" href="/play/?online=0">Play solo</a></nav>
    </section>`;
  const button = dock.querySelector("button"), message = dock.querySelector("span");
  const sheet = dock.querySelector("section"), list = dock.querySelector("ul");
  const heading = sheet.querySelector("strong");
  const solo = new URL(location.href);
  solo.searchParams.set("online", "0");
  sheet.querySelector(".play-solo").href = solo.href;
  const toggle = (open) => {
    sheet.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
  };
  button.onclick = () => toggle(sheet.hidden);
  dock.addEventListener("pointerdown", e => e.stopPropagation());
  window.addEventListener("pointerdown", e => {
    if (!sheet.hidden && !dock.contains(e.target)) toggle(false);
  }, { signal, capture: true });
  window.addEventListener("keydown", e => {
    if (e.key === "Escape" && !sheet.hidden) {
      toggle(false);
      button.focus();
      e.stopPropagation();
    }
  }, { signal, capture: true });
  view.append(dock);
  signal.addEventListener("abort", () => dock.remove(), { once: true });
  const rows = new Map();
  let total = 0;
  function population(value = total) {
    total = value;
    const label = total ? "Toronto · " + Math.max(total, rows.size) + " online" : "Toronto";
    if (heading.textContent !== label) heading.textContent = label;
  }
  return {
    population,
    status(text) {
      message.textContent = text;
      dock.removeAttribute("data-connected");
      list.replaceChildren();
      rows.clear();
      population(0);
    },
    roster(players, me) {
      dock.toggleAttribute("data-connected", true);
      const nearby = Math.max(0, players.length - 1) + " nearby";
      if (message.textContent !== nearby) message.textContent = nearby;
      // preserve the scroll position and current rows as drivers change order.
      const active = new Set(players.map(p => p.id));
      for (const [id, row] of rows) {
        if (active.has(id)) continue;
        row.remove();
        rows.delete(id);
      }
      for (const player of players) {
        let row = rows.get(player.id);
        if (!row) {
          row = document.createElement("li");
          rows.set(player.id, row);
          if (player.id === me) list.prepend(row);
          else list.append(row);
        }
        const name = player.name + (player.id === me ? " (you)" : "");
        if (row.textContent !== name) row.textContent = name;
        if (row.style.getPropertyValue("--paint") !== player.color) row.style.setProperty("--paint", player.color);
      }
      population();
    },
  };
}

// keep the relay session separate from the simulation. during a credential
// refresh, wait for a new welcome before retiring the previous connection.
function connect(signal, receive, status, solo) {
  const url = new URL("/drive", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  let active, pending, lastReply, timeout, retry, refresh, failures = 0;
  let suspended = false;
  function send(packet) {
    if (active?.readyState !== WebSocket.OPEN || active.bufferedAmount > 16384) return false;
    active.send(JSON.stringify(packet));
    return true;
  }
  function stop() {
    clearTimeout(refresh);
    clearTimeout(timeout);
    clearTimeout(retry);
    const sockets = [active, pending];
    active = pending = null;
    for (const ws of sockets) ws?.close();
  }
  function open() {
    if (pending || suspended || signal.aborted) return;
    const ws = pending = new WebSocket(url);
    timeout = setTimeout(() => ws.close(), 10000);
    ws.onmessage = ({ data }) => {
      if (ws !== pending && ws !== active) return;
      const packet = JSON.parse(data);
      // the relay can revoke a seat before the browser finishes closing tcp.
      if (packet.type === "closed") {
        disconnected(packet);
        ws.close();
        return;
      }
      if (ws === pending) {
        if (packet.type !== "welcome") return;
        clearTimeout(timeout);
        clearTimeout(refresh);
        const old = active;
        active = ws;
        pending = null;
        old?.close();
        failures = 0;
        refresh = setTimeout(open, 9 * 60 * 1000);
      }
      lastReply = performance.now();
      receive(packet, lastReply);
    };
    ws.onclose = disconnected;
    function disconnected({ code }) {
      if (ws !== active && ws !== pending) return;
      // a pause applies to both the active drive and any refresh in progress.
      if (code === 4004) return solo();
      if (ws === active) {
        active = null;
        clearTimeout(refresh);
        if (pending) return;
      } else {
        pending = null;
        clearTimeout(timeout);
      }
      const final = { 4001: "Sign in again", 4002: "Playing in another tab", 1008: "Offline" }[code];
      if (final) {
        stop();
        status(final);
        return;
      }
      if (failures >= 4) return solo();
      if (!active) status("Reconnecting");
      clearTimeout(retry);
      retry = setTimeout(open, 1000 * 2 ** failures++);
    }
  }
  const heartbeat = setInterval(() => {
    if (!active) return;
    const now = performance.now();
    if (now - lastReply > 18000) active.close();
    else send({ type: "ping", echo: now });
  }, 5000);
  window.addEventListener("pagehide", () => { suspended = true; stop(); }, { signal });
  window.addEventListener("pageshow", e => {
    if (e.persisted && suspended) {
      suspended = false;
      open();
    }
  }, { signal });
  signal.addEventListener("abort", () => { clearInterval(heartbeat); stop(); }, { once: true });
  open();
  return send;
}

function explainSolo(view, signal) {
  // wait until a paused driver can see the road again.
  const dialog = document.querySelector("dialog[open]");
  if (dialog) {
    dialog.addEventListener("close", () => explainSolo(view, signal), { once: true, signal });
    return;
  }
  const note = document.createElement("div");
  note.className = "online-solo";
  note.setAttribute("role", "status");
  view.append(note);
  note.innerHTML = "<strong>Multiplayer unavailable</strong>Keep driving solo.";
  setTimeout(() => note.remove(), 6000);
}

// bind one reusable nameplate texture to each car. depth testing lets buildings
// occlude names, and the plate follows the driver when they get out.
function nameplate(scene) {
  const map = canvasMap(384, 96, () => {});
  map.flipY = true;
  const mat = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  const tag = new T.Mesh(new T.PlaneGeometry(1, 0.25), mat);
  tag.visible = false;
  scene.add(tag);
  function paint({ name, color }) {
    const ctx = map.image.getContext("2d");
    ctx.clearRect(0, 0, 384, 96);
    ctx.fillStyle = "#081523eb";
    ctx.beginPath();
    ctx.roundRect(0, 0, 384, 90, 45);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(43, 45, 14, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = "#ffffff88";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "white";
    ctx.font = "bold 47px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name, 212, 44, 278);
    map.needsUpdate = true;
  }
  return { tag, paint };
}

// use the city's textured traffic shells for overflow, in two draws regardless
// of crowd size. keep each car's own paint and its ground position.
function distantCars(scene, cars, ground) {
  const transform = new T.Object3D(), tint = new T.Color();
  const fleet = cars.map((car, i) => {
    const mesh = new T.InstancedMesh(car.geometry, trafficPaint(car, i === 1, true), viewLimit);
    mesh.name = "online-traffic";
    mesh.visible = mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  });
  return (visible) => {
    for (const mesh of fleet) mesh.count = 0;
    for (let i = detailLimit; i < visible.length; i++) {
      const { pose, color } = visible[i];
      const suv = pose.vehicle === "trail";
      const mesh = fleet[Number(suv)];
      const scale = suv ? 2.16 : 2.39;
      const y = pose.roadY || ground(pose.carX, pose.carZ);
      transform.position.set(pose.carX, y + 0.016 - mesh.geometry.boundingBox.min.y * scale, pose.carZ);
      transform.rotation.set(-(pose.roadPitch || 0), Math.PI - pose.carHeading, 0, "YXZ");
      transform.scale.setScalar(scale);
      transform.updateMatrix();
      mesh.setMatrixAt(mesh.count, transform.matrix);
      mesh.setColorAt(mesh.count++, tint.set(pose.paint || color));
    }
    for (const mesh of fleet) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  };
}

export function sixOnline({ scene, camera, renderer, cars, gt, suggestPaint, setDriverNumber, view, signal, schedule }) {
  const session = new AbortController();
  const drive = AbortSignal.any([signal, session.signal]);
  const display = panel(view, drive);
  const peers = new Map(), vehicles = [], plates = [], walkers = [], visible = [];
  const labels = [], placed = [];
  const point = new T.Vector3();
  const ground = surfaceHeight(scene);
  let people, distant, me, sent, lastSent = -Infinity, previous = 0;

  function release(peer) {
    if (!peer.vehicle) return;
    peer.vehicle.root.visible = false;
    peer.vehicle.reset();
    vehicles.push(peer.vehicle);
    peer.vehicle = null;
  }
  function remove(peer) {
    release(peer);
    if (peer.plate) {
      peer.plate.tag.visible = false;
      plates.push(peer.plate);
    }
    peers.delete(peer.id);
  }
  function clear(text) {
    for (const peer of peers.values()) remove(peer);
    me = null;
    display.status(text);
    schedule();
  }
  function packet(m, now) {
    if (m.type === "population") {
      display.population(m.total);
      return;
    }
    if (m.type === "welcome" || m.type === "state") {
      if (m.type === "welcome") {
        if (me !== m.me) for (const peer of peers.values()) remove(peer);
        me = m.me;
        sent = undefined;
        if (m.nearby === true) send({ type: "view", limit: viewLimit });
        const driver = m.players.find(player => player.id === me);
        suggestPaint?.(driver?.color);
        if (driver?.number) setDriverNumber?.(driver.number);
      }
      const active = new Set(m.players.map(p => p.id));
      for (const peer of peers.values()) if (!active.has(peer.id)) remove(peer);
      for (const player of m.players) {
        if (player.id === me) continue;
        const current = peers.get(player.id);
        if (current) {
          if (current.number !== player.number) {
            current.number = player.number;
            current.vehicle?.setDriverNumber(player.number);
          }
          if (current.name === player.name && current.color === player.color) continue;
          current.plate?.paint(player);
          current.name = player.name;
          current.color = player.color;
          current.actor.paint.set(player.color);
          continue;
        }
        peers.set(player.id, { ...player, motion: new Motion(), actor: {
          style: parseInt(player.color.slice(1), 16), gait: 0, scale: 1, look: 0,
          paint: new T.Color(player.color),
        } });
      }
      display.roster(m.players, me);
    }
    if (m.poses) {
      for (const pose of m.poses) peers.get(pose.id)?.motion.push(pose, now);
    } else if (m.type === "pose") {
      peers.get(m.id)?.motion.push(m, now);
    } else if (m.type === "away") {
      const peer = peers.get(m.id);
      if (peer) peer.motion.frames.length = 0;
    } else if (m.type !== "state" && m.type !== "welcome") return;
    schedule();
  }
  function solo() {
    session.abort();
    for (const peer of peers.values()) remove(peer);
    distant?.([]);
    people?.dispose();
    const url = new URL(location.href);
    url.searchParams.set("online", "0");
    history.replaceState(history.state, "", url);
    view.dispatchEvent(new Event("drive-solo"));
    explainSolo(view, signal);
  }
  const send = connect(drive, packet, clear, solo);
  function publish(local, now) {
    if (!me) return;
    if (!local) {
      if (sent !== null && send({ type: "away" })) sent = null;
      return;
    }
    if (now - lastSent < 70) return;
    // share the visible car only. credits, unlocks and other saved paints stay local.
    const { x, z, heading, carX, carZ, carHeading, walking, speed, steering, slip,
      impact, rpm, gear, throttle, brake, roadY, roadPitch, vehicle, track, paint } = local;
    const pose = { vehicle, track, paint, x, z, heading, carX, carZ, carHeading, walking, speed, steering,
      slip, impact, rpm, gear, throttle, brake, roadY: roadY || 0, roadPitch: roadPitch || 0 };
    lastSent = now;
    const next = JSON.stringify(pose);
    if (next !== sent && send({ type: "pose", pose })) sent = next;
  }
  return (local, now) => {
    publish(local, now);
    const dt = clamp((now - previous) / 1000, 0, 0.08);
    previous = now;
    visible.length = walkers.length = labels.length = placed.length = 0;
    let active = false;
    const width = Math.max(1, view.clientWidth);
    const height = Math.max(1, view.clientHeight);
    const labelWidth = clamp(width * 0.22, 82, 108);
    const lens = camera.projectionMatrix.elements[0];
    const vertical = camera.projectionMatrix.elements[5];
    const marginX = Math.hypot(lens, 1) * 3.6;
    const marginY = Math.hypot(vertical, 1) * 3.6;
    camera.updateMatrixWorld();
    const sin = Math.sin(local?.carHeading || 0), cos = Math.cos(local?.carHeading || 0);
    for (const peer of peers.values()) {
      peer.detail = false;
      if (peer.plate) peer.plate.tag.visible = false;
      const pose = local && peer.motion.sample(now);
      if (!pose) continue;
      const dist = Math.hypot(pose.x - local.x, pose.z - local.z);
      const carDist = Math.hypot(pose.carX - local.x, pose.carZ - local.z);
      if (Math.min(dist, carDist) > 240) continue;
      peer.pose = pose;
      // a restart can put several drivers on the same grid point. keep the
      // local car and chase camera clear until their paths separate.
      const dx = pose.carX - local.carX, dz = pose.carZ - local.carZ;
      const overlap = Math.abs(dx * cos + dz * sin) < 1.9 && Math.abs(dx * sin - dz * cos) < 4.5;
      const duplicate = visible.some(p => (p.pose.carX - pose.carX) ** 2 + (p.pose.carZ - pose.carZ) ** 2 < 1.8 ** 2);
      const behind = Math.hypot(camera.position.x - pose.carX, camera.position.z - pose.carZ) < 3.2;
      point.set(pose.carX, (pose.roadY || 0) + 0.8, pose.carZ).applyMatrix4(camera.matrixWorldInverse);
      if (!overlap && !duplicate && !behind && carDist < 240 && point.z < 3.6 &&
          Math.abs(point.x * lens) < marginX - point.z && Math.abs(point.y * vertical) < marginY - point.z) {
        peer.carDist = carDist;
        peer.priority = carDist - (peer.vehicle ? 4 : 0);
        visible.push(peer);
      }
      const y = dist < 115 ? (pose.roadY || ground(pose.x, pose.z)) : 0;
      if (pose.walking && dist < 100 && dist > 0.55) {
        const p = peer.actor;
        const speed = Math.abs(pose.speed);
        p.gait += dt * speed * 4;
        Object.assign(p, { x: pose.x, y, z: pose.z, yaw: Math.PI - pose.heading,
          walking: Math.min(1, speed / 1.6), moving: speed > 0.1 });
        walkers.push(p);
      }
      if (dist < 115 && (pose.walking || (!duplicate && !behind && !overlap))) {
        point.set(pose.x, y + 2.55, pose.z).applyMatrix4(camera.matrixWorldInverse);
        if (point.z < -1 && Math.abs(point.x * lens) < -point.z * (1 - labelWidth / width) &&
            Math.abs(point.y * vertical) < -point.z) {
          peer.distance = dist;
          peer.labelHeight = y + 2.55;
          peer.screenX = -point.x * lens * width / (2 * point.z);
          peer.screenY = -point.y * vertical * height / (2 * point.z);
          peer.scale = clamp(-2 * point.z * labelWidth / (lens * width), 0.1, 11);
          labels.push(peer);
        }
      }
      if (now - peer.motion.frames.at(-1).received < peer.motion.delay + 100) active = true;
    }
    // in a queue of cars, let the nearest driver's name take precedence.
    labels.sort((a, b) => a.distance - b.distance);
    for (const peer of labels) {
      if (placed.some(p => Math.abs(p.screenX - peer.screenX) < labelWidth + 4 &&
          Math.abs(p.screenY - peer.screenY) < labelWidth / 4 + 3)) continue;
      placed.push(peer);
      if (!peer.plate) {
        peer.plate = plates.pop() || nameplate(scene);
        peer.plate.paint(peer);
      }
      const { tag } = peer.plate;
      tag.visible = true;
      tag.position.set(peer.pose.x, peer.labelHeight, peer.pose.z);
      tag.quaternion.copy(camera.quaternion);
      tag.scale.setScalar(peer.scale);
      tag.material.opacity = clamp((115 - peer.distance) / 30, 0, 1);
    }
    // recycle articulated models before taking any new slots. a four metre
    // bias keeps equally close drivers from swapping detail every frame.
    visible.sort((a, b) => a.priority - b.priority);
    const end = Math.min(detailLimit, visible.length);
    for (let i = 0; i < end; i++) visible[i].detail = true;
    for (const peer of peers.values()) if (!peer.detail) release(peer);
    for (let i = 0; i < end; i++) {
      const peer = visible[i];
      if (!peer.vehicle) {
        peer.vehicle = vehicles.pop() || createVehicle(scene, cars, undefined, gt, { remote: true });
        // recycled vehicles must drop the last driver's plate even for an unnumbered peer.
        peer.vehicle.setDriverNumber(peer.number);
        peer.vehicle.root.name = "online-car";
      }
      const { pose } = peer;
      peer.vehicle.update({
        ...pose, vehicle: pose.vehicle ?? "gt", paint: pose.paint ?? peer.color,
        slip: 0, roadY: pose.roadY || undefined,
      }, dt, true, peer.carDist);
    }
    if (visible.length > detailLimit) distant ??= distantCars(scene, cars, ground);
    distant?.(visible);
    if (walkers.length) {
      people ??= createPeople(scene, renderer, () => walkers);
      for (const p of walkers) if (p.clothes) p.clothes.coat = p.paint;
    }
    if (people) people.update(local, dt);
    if (active) schedule();
  };
}
