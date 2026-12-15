import { place } from "./location.js";
import { createRivals } from "./rivals.js";
import { tiers } from "./rival-drivers.js";
import { cityEvents, eventRun, career } from "./events.js";
import { eventBoard, objective } from "./event-board.js";
import { createReplay } from "./replay.js";
import { setGridHold } from "./drive-controls.js";
import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { start, eaton, makeCourses, metres, distance } from "./routes.js";
import { readRecord, sprint, clock } from "./sprint.js";
import { stunt, stuntBest } from "./stunt.js";

const flag =
  '<svg viewBox="0 0 24 24"><path d="M4 21V4m0 1c5-5 10 4 16 0v10c-6 4-11-5-16 0"/><path d="M9 4v10m6-8v10M4 10c5-5 10 4 16 0"/></svg>';
const arrow = '<svg viewBox="0 0 24 24"><path d="M12 21V3m-7 8 7-8 7 8"/></svg>';
const text = (el, s) => {
  if (el.textContent !== s) el.textContent = s;
};

function courseArt(canvas, route) {
  const ctx = canvas.getContext("2d");
  const xs = route.points.map((p) => p[0]),
    zs = route.points.map((p) => p[1]);
  const x = Math.min(...xs),
    z = Math.max(...zs);
  const w = z - Math.min(...zs),
    h = Math.max(...xs) - x;
  const scale = Math.min(132 / w, 88 / h);
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "#72f6d2";
  ctx.translate((canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2);
  ctx.beginPath();
  for (const [u, v] of route.points) ctx.lineTo((z - v) * scale, (u - x) * scale);
  ctx.stroke();
  for (const [u, v] of [route.points[0], route.points.at(-1)]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc((z - v) * scale, (u - x) * scale, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function raceObjects(scene, car) {
  const ghost = car.clone();
  ghost.material = car.material.clone();
  Object.assign(ghost.material, { transparent: true, opacity: 0.34, depthWrite: false, roughness: 0.35 });
  ghost.material.color.setHex(0x73ffdf);
  ghost.material.emissive.setHex(0x15816f);
  ghost.scale.setScalar(2.39);
  ghost.castShadow = false;
  ghost.visible = false;
  const gate = new T.Object3D();
  const glow = canvasMap(128, 256, (ctx, w, h) => {
    const light = ctx.createLinearGradient(0, 0, w, 0);
    light.addColorStop(0, "#ffffff00");
    light.addColorStop(0.46, "#ffffff50");
    light.addColorStop(0.5, "white");
    light.addColorStop(0.54, "#ffffff50");
    light.addColorStop(1, "#ffffff00");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);
  });
  const beam = new T.MeshBasicMaterial({
    map: glow,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
  });
  const stripe = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  for (const sign of [-1, 1]) {
    const pole = new T.Mesh(new T.PlaneGeometry(1.5, 5.6), beam);
    pole.position.set(sign * 5, 2.8, 0);
    gate.add(pole);
  }
  const cross = new T.Mesh(new T.PlaneGeometry(10, 0.7).rotateX(-Math.PI / 2), stripe);
  cross.position.y = 0.065;
  gate.add(cross);
  gate.visible = false;
  scene.add(ghost, gate);
  // a broken row of directional chevrons sits just above the road.
  const texture = canvasMap(128, 128, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(8, 76);
    ctx.lineTo(64, 12);
    ctx.lineTo(120, 76);
    ctx.lineWidth = 21;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "white";
    ctx.stroke();
  });
  texture.flipY = true;
  const markers = new T.InstancedMesh(
    new T.PlaneGeometry(1.65, 1.75).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: texture,
      color: 0x51ffcc,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
      toneMapped: false,
    }),
    14,
  );
  markers.frustumCulled = false;
  const temp = new T.Object3D();
  scene.add(markers);
  let lastLine, lastStep;
  return (race, pose, route, along, off, elapsed) => {
    const run = race && race.phase !== "complete";
    gate.visible = Boolean(run);
    ghost.visible = false;
    markers.visible = Boolean(run && off < 20);
    if (!run) return;
    const replay = race.ghost(elapsed);
    if (replay) {
      const [x, z, h] = replay;
      ghost.visible = Math.hypot(x - pose.x, z - pose.z) > 3;
      ghost.position.set(x, 0.02 - car.geometry.boundingBox.min.y * 2.39, z);
      ghost.rotation.y = Math.PI - h;
    }
    const m = route.gates[race.passed],
      [x, z] = route.at(m);
    gate.position.set(x, 0, z);
    gate.rotation.y = -route.heading(m);
    const last = race.passed === route.gates.length - 1;
    beam.color.setHex(last ? 0xffca64 : 0x54ffd1);
    stripe.color.copy(beam.color);
    stripe.opacity = 0.74;
    const step = Math.max(0, Math.floor(along / 6) - 1);
    if (step === lastStep && lastLine === route) return;
    lastLine = route;
    lastStep = step;
    markers.count = 0;
    for (let i = 0; i < 14; i++) {
      const s = (step + i) * 6;
      if (s >= route.length) break;
      const [x, z] = route.at(s);
      temp.position.set(x, 0.05, z);
      temp.rotation.y = -route.heading(s);
      temp.updateMatrix();
      markers.setMatrixAt(markers.count++, temp.matrix);
    }
    markers.instanceMatrix.needsUpdate = true;
  };
}

export function createRaces(view, scene, car, district, controls) {
  const { directions, courses } = makeCourses(district.roads);
  const events = cityEvents(directions);
  const raceCount = events.filter((event) => event.type === "race").length;
  const objects = raceObjects(scene, car);
  const ui = document.createElement("div");
  ui.className = "racing";
  ui.innerHTML = `
    <button class="events" type="button" title="Races (R)" aria-label="Races" aria-expanded="false">${flag}<span>Races</span></button>
    <div class="guide"><span class="arrow">${arrow}</span><div><strong></strong><small></small></div></div>
    <div class="timing"><span class="course-title"></span><strong></strong><small></small></div>
    <div class="event-picker" hidden>
      <div class="event-list" role="dialog" aria-label="Choose a race">
        <div class="event-header"><div><small>${place.title.toUpperCase()}</small><h2>Driving events</h2></div><button type="button" aria-label="Close races">×</button></div>
        <button class="open-series" type="button">City events <small>${raceCount} street races · ${events.length - raceCount} jobs</small> <b>›</b></button>
        <div class="courses">
          <button class="stunt" type="button">
            <svg viewBox="0 0 160 104" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round">
              <path d="M31 89c55-33 75-26 50-53-13-14 6-19 33-27M63 92c66-32 73-39 48-58-9-7-2-11 15-17" stroke-dasharray="29 10"/>
              <path d="M45 9l-3 15-15 4 15 3 4 14 3-14 14-4-14-3z" fill="currentColor"/>
            </g></svg>
            <span><strong>Street scramble</strong><small>90 s · Drift &amp; smash</small></span><b class="best"></b>
          </button>
        </div>
        <div class="event-actions"><button type="button" class="cruise">Free drive</button><button type="button" class="directions"></button></div>
        <p>Select a city event to race other drivers, or chase your best ghost in a solo time trial.</p>
      </div>
    </div>`;
  view.append(ui);
  const el = (s) => ui.querySelector(s);
  const button = el(".events"),
    panel = el(".event-picker"),
    guide = el(".guide"),
    timer = el(".timing");
  const records = new Map(courses.map((c) => [c.id, readRecord(c)]));
  let challenge = null,
    highScore = stuntBest(),
    race = null,
    target = eaton,
    targetName = place.destinationName,
    route = courses[0].route,
    along = 0,
    off = 0,
    lastReroute = null;
  let pending = null,
    lastPoint = null,
    lastTick = 0,
    idle = 0,
    userPose,
    oldPassed = 0;

  const profile = career(events);
  const state = { route, along: 0, next: null, goal: eaton, events, profile };
  const rivals = createRivals(scene, car, district, controls.positions);
  const replay = createReplay(view, controls, rivals);
  const board = eventBoard(ui, scene, state, profile, { ...controls, launch, navigate, watch: replay.watch });
  let gridTime = 0;
  function dismiss() {
    replay.reset();
    if (race?.course.type && race.phase !== "racing") setGridHold(false);
    board.reset();
    rivals.clear();
    state.rivals = null;
  }
  // the player's chosen rival tier, falling back to the course's own label. only races have rivals.
  function launch(course, key) {
    if (profile.locked(course)) return;
    const tier = course.type !== "race" ? undefined : tiers[key] ? key : tiers[course.difficulty] ? course.difficulty : "club";
    dismiss();
    controls.map(false);
    toggle(false);
    race = eventRun(course, tier);
    replay.reset(course);
    challenge = target = lastPoint = lastReroute = pending = null;
    route = course.route;
    along = off = oldPassed = lastTick = 0;
    gridTime = controls.gameTime();
    if (course.type === "race") rivals.start(course, tiers[tier], { vehicle: userPose?.vehicle, track: userPose?.track });
    controls.grid(course.grid);
    controls.schedule();
  }
  el(".open-series").onclick = () => {
    toggle(false);
    controls.map(true);
  };

  function toggle(open = panel.hidden) {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) {
      text(el(".stunt .best"), highScore ? highScore.toLocaleString("en-CA") + " pts" : "Play");
      for (const c of courses) {
        const record = records.get(c.id);
        text(el("." + c.id + " .best"), record ? clock(record.ticks) : "Race");
      }
      text(el(".directions"), target && !race ? "Hide route" : "Route to " + place.routeLabel);
      el(".event-header button").focus({ preventScroll: true });
    } else controls.focus();
    controls.schedule();
  }
  function reset() {
    dismiss();
    challenge = pending?.id === "stunt" ? stunt(controls.positions) : null;
    race = pending && !challenge ? sprint(pending, records.get(pending.id), controls.pace[pending.id]) : null;
    target = race || challenge ? null : eaton;
    targetName = place.destinationName;
    route = challenge ? null : race ? race.course.route : courses[0].route;
    along = 0;
    lastPoint = null;
    lastReroute = null;
    oldPassed = 0;
    lastTick = 0;
    pending = null;
    if (!panel.hidden) toggle(false);
    controls.schedule();
  }
  function begin(course) {
    pending = course;
    toggle(false);
    controls.reset();
  }
  function navigate(point, name) {
    dismiss();
    race = null;
    challenge = null;
    target = point;
    targetName = name;
    route = point && directions(userPose ? [userPose.x, userPose.z] : start, point);
    lastPoint = null;
    lastReroute = null;
    along = 0;
    toggle(false);
  }
  for (const course of courses) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = course.id;
    item.innerHTML = `<canvas width="160" height="104"></canvas><span><strong>${course.name}</strong><small>${metres(course.route.length)} · ${course.route.gates.length} gates</small></span><b class="best"></b>`;
    courseArt(item.querySelector("canvas"), course.route);
    item.onclick = () => begin(course);
    el(".stunt").before(item);
  }
  el(".stunt").onclick = () => begin({ id: "stunt" });
  button.onclick = () => toggle();
  panel.onclick = (e) => {
    if (e.target === panel) toggle(false);
  };
  el(".event-header button").onclick = () => toggle(false);
  el(".cruise").onclick = () => navigate(null, "");
  el(".directions").onclick = () => navigate(target && !race ? null : eaton, place.destinationName);

  function updateChallenge(pose, now, broken, parked) {
    const c = challenge;
    const score = c.score,
      wasComplete = c.phase === "complete";
    if (pose.ticks !== lastTick) {
      lastTick = pose.ticks;
      idle = now;
    }
    c.update(pose, broken, parked);
    c.advance(pose.ticks + Math.floor((now - idle) * 0.06));
    const done = c.phase === "complete";
    if (done && !wasComplete) {
      controls.beep(true);
      highScore = Math.max(highScore, c.best);
    } else if (c.score > score) controls.beep(false);
    const points = c.score.toLocaleString("en-CA") + " pts";
    timer.dataset.phase = c.phase;
    text(el(".course-title"), done ? "Street scramble" : points + (c.combo > 1 ? "  ×" + c.combo : ""));
    text(el(".timing strong"), done ? points : clock(c.remaining));
    text(
      el(".timing small"),
      done
        ? c.record
          ? "Personal best"
          : "Best " + highScore.toLocaleString("en-CA") + " pts"
        : c.phase === "ready"
          ? "Accelerate to start"
          : c.message || "Drift or hit a post or car",
    );
  }

  function update(pose, now, broken, parked, hour) {
    userPose = pose;
    const p = [pose.x, pose.z];
    if (pose.walking && challenge?.phase !== "complete") challenge = null;
    if (challenge) updateChallenge(pose, now, broken, parked);
    if (race && pose.walking && race.phase !== "complete" && race.phase !== "grid") {
      dismiss();
      race = null;
      target = null;
      route = null;
    }
    const city = race?.course.type;
    const record = city && race.phase !== "complete";
    if (city) {
      const before = race.phase;
      if (before === "grid" && now - gridTime > 5000) {
        navigate(null, "");
        controls.gridError();
        return false;
      }
      race.update(pose, now);
      if (before === "ready" && race.phase === "racing") setGridHold(false);
      if (before !== "complete" && race.phase === "complete") setGridHold(true);
      if (oldPassed !== race.passed || (before !== "complete" && race.phase === "complete")) {
        oldPassed = race.passed;
        controls.beep(race.phase === "complete" && !race.reason);
      }
    } else if (race && !pose.walking && pose.ticks !== lastTick) {
      race.update(pose);
      lastTick = pose.ticks;
      idle = now;
      if (race.passed !== oldPassed) {
        oldPassed = race.passed;
        controls.beep(race.phase === "complete");
        if (race.phase === "complete" && race.record) records.set(race.course.id, race.best);
      }
    }
    const active = race && race.phase !== "complete";
    board.approach(pose, now, !!(race || challenge) || !panel.hidden);
    const changed = !lastPoint || distance(lastPoint, p) > 0.2;
    if (changed && route) {
      const prev = active && race.passed > 0 ? route.gates[race.passed - 1] : 0;
      let match = route.closest(
        p,
        Math.max(0, prev - 22),
        active ? route.gates[race.passed] + 8 : route.length,
      );
      if (!race && target && match.d > 23 && (!lastReroute || distance(lastReroute, p) > 18)) {
        lastReroute = p;
        const reroute = directions(p, target);
        if (reroute) {
          route = reroute;
          match = route.closest(p);
        }
      }
      along = match.along;
      off = match.d;
      lastPoint = p;
    }
    timer.hidden = (!race && !challenge) || pose.walking;
    button.classList.toggle("running", Boolean(active || challenge?.phase === "racing"));
    let elapsed = 0;
    if (city) {
      const { course, phase } = race;
      const field = rivals.update(
        pose,
        race.elapsed,
        along,
        phase === "grid" ? "ready" : phase,
        controls.weather(),
      );
      state.rivals = phase === "complete" ? null : field?.rivals;
      if (record) replay.record(race, pose, field?.rivals, hour, broken, parked);
      board.show(race, field);
      timer.hidden = phase === "complete";
      timer.dataset.phase = phase;
      text(el(".course-title"), race.tier ? course.name + " · " + tiers[race.tier].name : course.name);
      text(
        el(".timing strong"),
        clock(course.limit ? (phase === "ready" ? course.limit * 60 : race.remaining) : race.elapsed),
      );
      text(el(".timing small"), objective(race, field, along, view.dataset.controls));
    } else if (race) {
      timer.dataset.phase = race.phase;
      const passed = race.passed;
      text(el(".course-title"), race.course.name);
      elapsed = race.elapsed + (race.phase === "racing" ? Math.max(0, now - idle) * 0.06 : 0);
      text(el(".timing strong"), clock(elapsed));
      const split = race.delta;
      const reference = race.best ? "Best" : "Pace";
      const comparison =
        split === null
          ? race.reference
            ? " · " + reference + " " + clock(race.reference.ticks)
            : ""
          : " · " + reference + " " + (split > 0 ? "+" : "") + (split / 60).toFixed(2) + "s";
      text(
        el(".timing small"),
        race.phase === "ready"
          ? "Accelerate to start"
          : race.phase === "complete"
            ? (race.record ? "Personal best" : "Finished") + " · Races to retry"
            : passed + " / " + race.course.route.gates.length + " gates" + comparison,
      );
    }
    guide.hidden = !route || Boolean(race && !active) || pose.walking;
    let gate = null;
    if (!guide.hidden) {
      const next = route.turns.find((t) => t.m > along + 3);
      const remaining = route.length - along;
      const name = active ? race.course.name : targetName;
      gate = active ? route.at(route.gates[race.passed]) : null;
      const missed = active && (off > 18 || along > route.gates[race.passed] + 3);
      const goal = missed ? gate : route.at(Math.min(route.length, along + 18));
      const heading = Math.atan2(goal[0] - p[0], p[1] - goal[1]) - pose.heading;
      const back = Math.cos(heading) < -0.33;
      const near = next && next.m - along < 160;
      const turn = near ? (Math.sign(next.bend) * Math.PI) / 2 : 0;
      const arrive = !active && distance(route.points.at(-1), p) < 15;
      const stopping = race?.stop && (!missed || distance(p, gate) <= 11);
      const dropoff = stopping && race.course.dropoff && race.passed === route.gates.length - 1;
      const arrowAngle = stopping ? 0 : missed || back ? heading : turn;
      el(".arrow svg").style.transform = "rotate(" + arrowAngle + "rad)";
      text(
        el(".guide strong"),
        stopping
          ? (dropoff ? "Stop to deliver" : "Stop for pickup")
          : arrive
            ? "Arrived"
            : missed
              ? "Return to gate"
              : back
                ? "Turn around"
                : near
                  ? next.name
                  : name,
      );
      text(
        el(".guide small"),
        arrive
          ? name
          : missed || stopping
            ? metres(distance(p, gate))
            : near
              ? metres(next.m - along) + " · " + name
              : metres(remaining) + " remaining",
      );
    }
    objects(race, pose, route, along, off, elapsed);
    Object.assign(state, {
      route: guide.hidden ? null : route,
      along,
      next: gate,
      goal: route?.points.at(-1),
    });
    return active || challenge?.phase === "racing";
  }
  return {
    reset,
    update,
    toggle,
    navigate,
    board,
    replay,
    get closedRoad() {
      return !!race?.course.type;
    },
    suspend() {
      board.hideMarker();
      if (race || challenge) navigate(null, "");
      else if (!panel.hidden) toggle(false);
      objects(null);
    },
    state,
    get open() {
      return !panel.hidden;
    },
  };
}
