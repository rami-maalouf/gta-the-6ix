import { place } from "./location.js";
import { buildPlace, garageCamera } from "./places-models.js";

// terrace centres and elevations follow the roofs in each district mesh.
// the entrance stays at the start of the drive, matching the simulation.
const sites = {
  Calgary: {
    name: "The Bow",
    road: "CENTRE STREET S",
    roof: [-99, 237.4, -142],
    lookAt: [241, 47],
    pitch: -0.21,
    roofLift: 0.85,
    roofRange: 36000,
    roofHaze: 0.08,
    accent: "#185369",
  },
  "New York": {
    name: "Times Square",
    road: "7TH AVENUE",
    roof: [-9.9, 232.32, 93.8],
    pitch: -0.08,
    accent: "#224d7c",
  },
  "San Francisco": {
    name: "Embarcadero",
    road: "THE EMBARCADERO",
    roof: [14, 65.32, -198],
    lookAt: [-122, -339],
    pitch: -0.13,
    accent: "#b7472d",
  },
  Dubai: {
    name: "Downtown",
    road: "THE BOULEVARD",
    roof: [-406.5, 275.32, -183.4],
    pitch: 0.33,
    accent: "#866133",
  },
  Beirut: {
    name: "Raouché",
    road: "CORNICHE",
    roof: [532.4, 24.32, 2686.5],
    pitch: -0.06,
    accent: "#13614d",
  },
};
const site = place.regional ? sites[place.city] : undefined;
const names = site
  ? {
      garage: site.name + " · P1",
      lobby: site.name + " · Lobby",
      roof: site.name + " · Sky terrace",
    }
  : {
      garage: "Bremner · P1",
      lobby: "Bremner · Lobby",
      roof: "Sky terrace",
      island: "Centre Island",
    };

// rooms have separate collision space. the two outdoor cameras look back into
// the same live city, with the deck's local forward axis facing the skyline.
const levels = {
  garage: [-8000, -8000, 0, 0, 0],
  lobby: [-8200, -8200, 0, 0, 0],
  roof: [-8400, 105, 122.32, -91, 0.87],
  // the promenade starts 39 metres in front of its origin, at the playable quay.
  island: [-8600, 1939, 1, -1190, Math.PI / 2],
};

if (site) {
  const [x, y, z] = site.roof;
  const [tx, tz] = site.lookAt ?? place.tower;
  levels.roof = [-8400, x, y, z, Math.atan2(x - tx, z - tz)];
  // streets and terrain now extend through the old interior coordinates.
  // put the enclosed floors below terrain and keep physics coordinates local.
  levels.garage[2] = levels.lobby[2] = -60;
}

function entry(pose) {
  if (pose.carriageway || (!site && pose.roadY != null) || Math.abs(pose.speed) > 1.45) return;
  if (Math.hypot(pose.x - place.start[0], pose.z - place.start[1]) <= 30)
    return pose.walking ? ["lobby", "Lobby & roof"] : ["garage", "Underground parking"];
  if (!site && Math.hypot(pose.x + 53.11, pose.z + 1179.74) <= 64)
    return pose.walking ? ["island", "Centre Island ferry"] : [null, "Get out for the ferry"];
}

export function createPlaces(view, scene, camera, cars, controls) {
  if (!site && place.key !== "toronto-drive") return;
  const { signal, focus, schedule, races, clock, rig, lighting, weather, conditions, maps, airfield } =
    controls;
  const world = view.parentNode;
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("places.css", import.meta.url).href;
  const dock = document.createElement("div");
  dock.className = "places";
  dock.hidden = true;
  dock.innerHTML = `
    <button type="button" class="place-back"><kbd>Esc</kbd> Street</button>
    <button type="button" class="place-go"><kbd>J</kbd><span></span></button>
    <button type="button" class="place-park">P1</button>
    <span class="place-title"></span>`;
  view.append(css, dock);
  const [back, go, park, title] = dock.children;
  const label = go.querySelector("span");
  const layers = new Map();
  let current = "",
    next,
    serial = 0,
    outdoor = false,
    cached,
    crossing = 0,
    landed = false;
  function prompt(action, note) {
    const key = current + "/" + action + "/" + note;
    if (cached === key) return;
    cached = key;
    next = action;
    dock.hidden = !current && !note;
    title.hidden = !current;
    title.textContent = names[current] || "";
    back.hidden = !current || (current === "garage" && action !== "lobby");
    back.lastChild.textContent = current === "island" ? " Return ferry" : " Street";
    park.hidden = current !== "lobby";
    go.hidden = !note;
    go.disabled = !action;
    label.textContent = note || "";
  }
  function visit(room) {
    if (!room || dock.hidden || view.classList.contains("event-map") || races.open) return;
    clock.close();
    if (!current) races.suspend();
    request(room);
  }
  function request(room) {
    landed = room === "landing";
    const field = document.querySelector('[data-testid="place-input"]');
    field.value = room + "," + ++serial;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    focus();
    schedule();
  }
  back.onclick = () => visit("street");
  go.onclick = () => visit(next);
  park.onclick = () => visit("garage");
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        !world.contains(e.target) ||
        world.dataset.watercraft ||
        dock.hidden ||
        view.querySelector(".garage:not([hidden])") ||
        (site && document.querySelector("dialog[open]"))
      )
        return;
      if (
        current &&
        ["KeyR", "KeyH", "KeyB", "KeyM", "KeyT", "KeyP", "KeyY", "KeyF", "KeyL", "Enter"].includes(e.code) &&
        !e.target.closest("button")
      ) {
        e.stopPropagation();
        return;
      }
      if (e.repeat || !view.querySelector(".time-panel").hidden) return;
      if (e.code === "KeyJ" && next) visit(next);
      if (current && e.key === "Escape") {
        e.stopPropagation();
        visit("street");
      }
    },
    { signal, capture: true },
  );

  function switchRoom(room) {
    if (room === current) return;
    if (current) layers.get(current).group.visible = false;
    if (current === "island") airfield(null, 0);
    current = room;
    const atlas = site && view.querySelector(".journey-dock");
    if (atlas) atlas.hidden = !!room;
    rig.reset();
    rig.setMode("chase");
    camera.far = 1900;
    camera.updateProjectionMatrix();
    if (!room) {
      delete world.dataset.room;
      return;
    }
    world.dataset.room = room;
    outdoor = room === "roof" || room === "island";
    if (!layers.has(room)) {
      const [origin, x, y, z, turn] = levels[room];
      const model = buildPlace(room, cars, maps, site && { ...site, city: place.city }, origin);
      model.group.position.set(x, y, z);
      model.group.rotation.y = turn;
      model.group.updateMatrix();
      scene.add(model.group);
      layers.set(room, model);
    }
    const model = layers.get(room);
    model.group.visible = true;
    if (room === "island") crossing = landed || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 5.5;
  }

  const broken = world.querySelector('[data-testid="broken"]');
  const cameraName = view.querySelector(".camera span");
  const timing = view.querySelector(".timing");
  const result = view.querySelector(".event-result");
  function update(driver, dt, hour, disabled, renderer, foot) {
    const room = driver.room;
    if (disabled || !room) {
      switchRoom("");
      const offer = !disabled && !races.closedRoad && timing.hidden && result.hidden && entry(driver);
      prompt(offer?.[0], offer?.[1]);
      return false;
    }
    switchRoom(room);
    if (site) {
      const roadY = outdoor ? 0 : levels[room][2];
      driver = { ...driver, roadY, carY: roadY };
    }
    const { group, trees, ferry, cameraClearance } = layers.get(room);
    const { x, z } = driver;
    if (room === "garage") {
      if (driver.walking) prompt("lobby", "Lobby & roof");
      else
        prompt(
          Math.abs(driver.speed) <= 1.45 ? "street" : null,
          Math.abs(driver.speed) <= 1.45 ? "Exit parking" : "Stop to exit",
        );
    } else if (room === "lobby") prompt("roof", "Lift to terrace");
    else if (room === "roof") prompt("lobby", "Lift to lobby");
    else prompt(null);
    const [origin] = levels[room];
    if (driver.walking) driver = { ...driver, cameraClearance };
    rig.update(driver, dt);
    if (view.dataset.camera !== rig.mode) {
      view.dataset.camera = rig.mode;
      cameraName.textContent =
        { chase: "Chase", driver: "Cockpit", follow: "Follow", eyes: "First person", cinematic: "Cinema", free: "Free look" }[rig.mode] || "Camera";
    }
    if (room === "garage" && rig.mode !== "driver" && !view.dataset.cabin) garageCamera(camera, driver);
    if (outdoor) {
      camera.position.x -= origin;
      camera.position.applyMatrix4(group.matrix);
      camera.quaternion.premultiply(group.quaternion);
      if (room === "roof") {
        camera.position.y += site?.roofLift ?? 0;
        if (!rig.showPlayer && rig.mode !== "free") camera.rotateX(site ? site.pitch : 0.26);
      }
      if (room === "island") {
        if (crossing > 0 && (driver.speed || rig.mode === "free")) crossing = 0;
        ferry(camera, crossing);
        crossing = Math.max(0, crossing - dt);
        airfield(camera.position, dt, hour);
      }
      trees?.({ x: x - origin, z });
      camera.far = site?.roofRange ?? 8500;
      camera.updateProjectionMatrix();
    }
    foot?.update(driver, dt, hour, rig.showPlayer && !crossing, false, group, origin);
    const eye = { ...driver, x: camera.position.x, y: camera.position.y, z: camera.position.z };
    lighting.update(eye, hour, null, broken.textContent);
    weather.update(camera, dt, outdoor ? conditions.kind : "clear", hour, null, eye);
    const fog = scene.fog.density;
    if (outdoor) scene.fog.density *= room === "roof" ? (site?.roofHaze ?? 0.38) : 0.2;
    rig.cabin?.(driver, hour, "clear", dt);
    renderer.render(scene, camera);
    scene.fog.density = fog;
    return true;
  }
  return {
    update,
    land: () => request("landing"),
    dispose() {
      dock.remove();
      css.remove();
    },
  };
}
