import { createTrams } from "./trams.js";
import { createSubway } from "./subway.js";
import { createTraffic } from "./traffic.js";
import { corridors } from "./rail-service.js";
import { mobile } from "./mobile.js";

export function transitData(signal) {
  return Promise.all(
    ["streetcars", "subway", "traffic"].map(async (name) => {
      const response = await fetch(new URL(name + ".json", import.meta.url), { signal });
      if (!response.ok) throw Error("Missing " + name + " data");
      return response.json();
    }),
  );
}
const front =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><rect x="5" y="5" width="14" height="14" rx="4"/><path d="M5 13h14M12 5V2M9 2h6M8 19l-2 3m10-3 2 3M9 16h.01m6 0h.01"/></svg>';
function label(el, value) {
  if (el.textContent !== value) el.textContent = value;
}
export function cityTransit(view, scene, renderer, cars, district, assets, controls) {
  // the cockpit also renders the traffic behind us into the mirrors.
  const trafficCamera = (camera) => (mobile && view.dataset.camera !== "driver" ? camera : null);
  if (!assets) {
    const traffic = createTraffic(scene, district, cars, { sites: [] }, [], controls.signals);
    return {
      active: false,
      underground: () => false,
      dispose: () => traffic.dispose(),
      update(pose, dt, flight, hour, camera, walkers, closedRoad) {
        const moving = walkers.update(pose, dt, flight, hour, closedRoad);
        const driving = traffic.update(pose, dt, flight, hour, walkers.people, [], closedRoad, trafficCamera(camera));
        view.dataset.traffic = String(traffic.count);
        view.dataset.pedestrians = String(walkers.count);
        return { eye: pose, fleet: traffic.fleet, active: moving || driving };
      },
    };
  }
  const [routes, metro, volumes] = assets;
  const { signal, focus, schedule, clock, sound, home, rig } = controls;
  const rail = createTrams(scene, renderer, routes, sound);
  const subway = createSubway(scene, metro);
  const traffic = createTraffic(scene, district, cars, volumes, routes.services, controls.signals);
  const world = view.parentNode;
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("transit.css", import.meta.url).href;
  view.append(css);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "transit";
  button.title = "Explore transit (B)";
  button.innerHTML = front + "<span>Transit</span>";
  view.append(button);
  const pane = document.createElement("section");
  pane.className = "rail-view";
  pane.hidden = true;
  pane.innerHTML = `
  <div class="rail-switch">
   <button type="button" class="back-street" aria-label="Return to street" title="Return to street (Esc)"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12H4m7-7-7 7 7 7" /></svg>Street</button>
   <div><button type="button" class="tram-tab">Streetcars</button><button type="button" class="metro-tab">Subway</button></div>
  </div>
  <div class="rail-ticket">
   <span class="rail-badge"></span>
   <div class="rail-info">
    <label><strong></strong><svg viewBox="0 0 16 16" width="15" height="15"><path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg><select aria-label="Line or station"></select></label>
    <span class="rail-status"></span>
   </div>
   <button type="button" class="rail-angle" title="Switch view (C)"></button>
  </div>`;
  view.append(pane);
  const el = (s) => pane.querySelector(s),
    select = el("select");
  let mode = "",
    lastPose,
    near = null,
    selected = 0;
  const silent = () => ({ ...lastPose, speed: 0, rpm: 900, slip: 0, impact: 0, throttle: 0, walking: true });
  function redraw() {
    const urban = mode === "tram";
    const car = rail.focus;
    if (urban) {
      const { line, next } = car;
      const index = rail.lines.indexOf(line);
      if (index !== selected) {
        selected = index;
        select.value = String(index);
      }
      const stop = line.stops[next];
      label(el(".rail-badge"), line.route);
      label(el("strong"), corridors[line.route][0] + " · " + line.destination);
      label(
        el(".rail-status"),
        car.dwell > 0
          ? (car.doors > 0.05 ? "Doors open" : "Stopped") + " · " + stop[1]
          : stop
            ? "Next · " + stop[1]
            : "End of surface route",
      );
      label(el(".rail-angle"), "View · " + rail.mode);
      const doors = car.doors > 0.5 ? "open" : "closed";
      if (pane.dataset.doors !== doors) pane.dataset.doors = doors;
    } else {
      if (pane.dataset.doors) delete pane.dataset.doors;
      label(el(".rail-badge"), "1");
      label(el("strong"), subway.station);
      label(el(".rail-status"), subway.status);
      label(el(".rail-angle"), subway.mode === "platform" ? "Board train" : "Platform");
      if (select.value !== subway.station) select.value = subway.station;
    }
  }
  function choose() {
    if (mode === "metro" && select.value === "St Clair") {
      select.value = subway.station;
      import("./georgian.js").then(m => m.visitGeorgian(signal, "Subway"));
      return;
    }
    if (mode === "tram") {
      selected = +select.value;
      rail.board(selected);
    } else subway.enter(select.value);
    redraw();
    focus();
    schedule();
  }
  function open(kind, station = near || "Union") {
    if (!lastPose || world.dataset.flight === "true") return;
    if (!mode) {
      home();
      rig.park(lastPose);
    }
    clock.close();
    rail.leave();
    subway.exit();
    sound.leaveStreet();
    mode = kind;
    world.dataset.transit = kind;
    pane.hidden = false;
    el(".metro-tab").setAttribute("aria-pressed", String(kind === "metro"));
    el(".tram-tab").setAttribute("aria-pressed", String(kind === "tram"));
    select.replaceChildren();
    if (kind === "tram") {
      rail.lines.forEach(({ route, destination }, i) =>
        select.add(new Option(route + " " + corridors[route][0] + " · " + destination, i)),
      );
      select.value = String(selected);
    } else {
      subway.stations.forEach((name) => select.add(new Option(name, name)));
      // Beyond the downtown rail geometry. Start the visit on the sidewalk.
      select.add(new Option("St Clair · Georgian", "St Clair"));
      select.value = station;
    }
    sound.activate(silent());
    choose();
  }
  function close() {
    if (!mode) return;
    mode = "";
    pane.hidden = true;
    delete world.dataset.transit;
    subway.exit();
    rail.leave();
    clock.close();
    rig.reset();
    rig.setMode("chase");
    sound.update(lastPose);
    renderer.shadowMap.needsUpdate = true;
    schedule();
    focus();
  }
  function toggle() {
    if (mode) close();
    else open(near ? "metro" : "tram");
  }
  function cycle() {
    if (subway.active) subway.cycle();
    else rail.cycle();
    redraw();
    focus();
    schedule();
  }
  button.onclick = toggle;
  el(".back-street").onclick = close;
  el(".metro-tab").onclick = () => open("metro");
  el(".tram-tab").onclick = () => open("tram");
  select.onchange = choose;
  el(".rail-angle").onclick = cycle;
  window.addEventListener(
    "keydown",
    (e) => {
      if (!mode || e.ctrlKey || e.altKey || e.metaKey || !world.contains(e.target)) return;
      if (e.target === select && !["Escape", "KeyB"].includes(e.code)) {
        e.stopPropagation();
        return;
      }
      if (e.target.matches?.("input[type=range]") && e.key.startsWith("Arrow")) return;
      if (e.key === "Escape" && !view.querySelector(".time-panel").hidden) {
        clock.close();
        e.stopPropagation();
        return;
      }
      if (
        ["Enter", "Tab", "Space"].includes(e.code) &&
        e.target.closest?.(".rail-view button,.tools button,.time-panel")
      )
        return;
      e.stopPropagation();
      if (e.repeat) return;
      if (e.code === "KeyC") cycle();
      if (e.code === "Escape" || e.code === "KeyB") close();
      if (e.code === "KeyN" && mode === "tram") clock.next();
    },
    { signal, capture: true },
  );
  world.addEventListener(
    "wheel",
    (e) => {
      if (mode === "tram") {
        rail.zoom(e.deltaY);
        e.preventDefault();
      }
    },
    { passive: false, signal },
  );
  function underground(dt) {
    if (!subway.active) return false;
    subway.render(renderer, dt, sound.effectsLevel);
    redraw();
    return true;
  }
  function update(pose, dt, flight, hour, camera, walkers, closedRoad) {
    lastPose = pose;
    if (flight && mode) close();
    const eye = rail.update(pose, dt, flight, hour, traffic, walkers.people, closedRoad);
    const moving = walkers.update(eye, dt, flight, hour, closedRoad);
    if (rail.focus) {
      rail.cameraView(camera);
      redraw();
    }
    const driving = traffic.update(
      eye, dt, flight, hour, walkers.people, rail.obstacles, closedRoad, trafficCamera(camera),
    );
    if (!mode && !flight) {
      const location = pose.walking ? subway.nearby(pose) : null;
      if (location !== near) {
        near = location;
        label(button.querySelector("span"), near ? "Subway" : "Transit");
        button.title = near ? "Enter " + near + " Station (B)" : "Explore transit (B)";
      }
    }
    for (const [key, value] of [
      ["traffic", traffic.count],
      ["streetcars", rail.count],
      ["pedestrians", walkers.count],
    ]) {
      if (view.dataset[key] !== String(value)) view.dataset[key] = String(value);
    }
    return { eye, fleet: traffic.fleet, active: moving || driving || rail.count > 0 || Boolean(mode) };
  }
  return {
    get active() {
      return !!mode;
    },
    toggleSound() {
      sound.toggle(silent());
      if (subway.active) sound.rail(0, 120);
    },
    update,
    underground,
    mute: subway.mute,
    openStation: (station) => open("metro", station),
    toggle,
    close,
    drag(dx, dy) {
      if (subway.active) subway.drag(dx, dy);
      else rail.drag(dx, dy);
    },
    dispose() {
      rail.dispose();
      subway.dispose();
      traffic.dispose();
    },
  };
}
