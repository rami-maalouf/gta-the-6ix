import { createPlaces } from "./places.js";
import { createGarage } from "./garage.js";
import { approaches, highwaySigns } from "./gardiner.js";
import { place } from "./location.js";
import { hosted } from "./hosted.js";
import { loadScenery, streamScenery } from "./scenery.js";
// exact owns the simulation. this camera reads the published local pose in metres.
import { aerialScenery, flightModels } from "./aerial-scenery.js";
import { createWeather } from "./weather.js";
import { cityConditions } from "./conditions.js";
import { mapExplorer } from "./map-explorer.js";
import { districtArrivals } from "./road-arrival.js";
import { carriageways } from "./carriageways.js";
import { quickMenu } from "./quick-menu.js";
import { journey, startGrid, setPaused, setGridHold, tapKey, visitRoom } from "./drive-controls.js";
import { controllers } from "./controllers.js";
import { pauseMenu } from "./pause.js";
import * as T from "./three.js";
import { applyMaterials, textures } from "./surfaces.js";
import { loadCars, parkCars } from "./parking.js";
import { plantTrees } from "./trees.js";
import { createCameraRig } from "./camera.js";
import { navigation } from "./navigation.js";
import { createProps } from "./props.js";
import { streetClearance, surfaceHeight } from "./spatial.js";
import { createRaces } from "./race.js";
import { mobile } from "./mobile.js";
import { flightPose, createInstruments } from "./flight-deck.js";
import { crowdActivity } from "./activity.js";
import { createPedestrians } from "./pedestrians.js";
import { createRaccoons } from "./raccoons.js";
import { raccoonLife } from "./wildlife.js";
import { cityClock } from "./clock.js";
import { createTime } from "./time.js";
import { cityTransit, transitData } from "./transit.js";
import { createAudio } from "./audio.js";

async function environment(name) {
  const file = new URL("materials/" + name + "_hdri.hdr", import.meta.url);
  const image = await new T.HDRLoader().loadAsync(file.href);
  image.mapping = T.EquirectangularReflectionMapping;
  return image;
}

function mount(world) {
  const startId = new URLSearchParams(location.search).get("start");
  const arrival = place.starts?.find(({ id }) => id === startId);
  const view = document.createElement("div");
  view.className = "road-view";
  world.dataset.city = place.key;
  view.innerHTML = `
    <div class="tools">
      <button class="sound" type="button" title="Enable sound" aria-label="Sound" aria-pressed="false">
        <svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z"/><path class="waves" d="M16 8q4 4 0 8m3-11q7 7 0 14"/><path class="mute" d="m16 9 6 6m0-6-6 6"/></svg>
      </button>
      <button class="camera" type="button" title="Switch camera (C)" aria-label="Switch camera">
        <svg viewBox="0 0 24 24"><path d="M4 7h3l2-3h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2Z"/><circle cx="12" cy="13" r="4"/></svg>
        <span>Camera</span>
      </button>
      <button class="look" type="button" title="Look at ${place.towerName} (T)">${place.towerName}</button>
    </div>
    <button class="atlas" type="button" aria-label="District map" aria-expanded="false" title="Open map (M)">
      <canvas aria-hidden="true"></canvas>
      <span class="map-footer"><span class="street"></span><span class="pin-help">Drag to pan · Tap a road or event</span><span class="map-control">M</span></span>
    </button>
    <div class="road-help">
      <span><b>W S</b> <span class="forward">Drive</span></span>
      <span><b>A D</b> <span class="turn">Steer</span></span>
      <span class="drift"><b>Space</b> Handbrake</span><span class="drift"><b>Q</b> Look back</span>
      <span class="foot"><b>Shift</b> Run</span><span class="foot"><b>Q</b> Say hello</span><span>Drag to look</span>
    </div>
    <div class="tach" aria-hidden="true"><b>1</b><i></i></div>
    <div class="notice" role="status"></div>
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>
    <div class="loading" role="status">Loading ${place.title}</div>`;
  world.append(view);
  const el = (selector) => view.querySelector(selector);
  const status = el(".loading"),
    look = el(".look"),
    map = el(".atlas");
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(86, 1, 0.15, 1900);
  const events = new AbortController();
  const { signal } = events;
  const sound = createAudio(el(".sound"), signal);
  let walkers, wildlife, raccoons, transit, weather, places, garage, regional;
  let initialTrip, pendingArrival, online;
  let boat, launch, foot, startWalking;
  let renderer, rig, drag, frame, timer, lighting, drawMap, bounds, trees, races, props, parking, parked, stream;
  let broken = "",
    lastBroken,
    wasMoving = false;
  const instruments = createInstruments(view, signal);
  let flight = null,
    lastFlight = "",
    roadRig,
    airRig,
    createAircraft,
    ensureScenery,
    flightRegion,
    airspace,
    airTraffic,
    liveAir,
    airfield;
  let groundView = "chase";
  const tach = el(".tach");
  const rpm = tach.querySelector("i");
  const gear = tach.querySelector("b");
  let pose,
    lastPose,
    lastTime,
    ready = false,
    driveMode = "chase";

  // only local time stops. peer interpolation and live feeds use wall time.
  let pausedAt = null, pausedMs = 0;
  const gameTime = (time = performance.now()) => (pausedAt ?? time) - pausedMs;
  const clock = cityClock(view, { schedule, focus, signal, gameTime });
  const pauses = new Set();
  function changePause(paused, reason = "menu") {
    if (paused) pauses.add(reason);
    else pauses.delete(reason);
    if ((pausedAt !== null) === (pauses.size > 0)) return;
    const now = performance.now();
    sound.setPaused(paused);
    if (paused) {
      world.setAttribute("data-paused", "");
      pausedAt = now;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      if (drag && world.hasPointerCapture(drag.id)) world.releasePointerCapture(drag.id);
      drag = null;
      transit.mute?.();
      online?.(null, now);
      // release held keys and touch contacts before suspending exact.
      window.dispatchEvent(new Event("blur"));
      setPaused(true);
    } else {
      setPaused(false);
      world.removeAttribute("data-paused");
      pausedMs += now - pausedAt;
      pausedAt = lastTime = null;
      resize();
    }
  }
  view.addEventListener("drive-solo", () => {
    online = null;
    schedule();
  }, { signal, once: true });
  const dialogs = { signal, focus, ready: () => ready && !status.isConnected, change: changePause };
  const pause = pauseMenu(world, view, {
    ...dialogs,
    info: () => ({
      online: Boolean(online),
      flight: Boolean(flight),
      location: boat ? boat.name : flight ? flight.airline.model : transit.active ? "Transit" : el(".street").textContent,
      canRestart: !boat && !transit.active && !races.replay.active && !races.open && !garage?.open && !pose.room,
    }),
  });
  quickMenu(world, view, {
    ...dialogs,
    online: () => !!online,
    launch: place.key === "toronto-drive" ? (kind) => launch(kind) : null,
    dismissPanels() {
      clock.close();
      sound.radio.close();
    },
  });
  const conditions = cityConditions(view, { schedule, signal });
  for (const file of ["conditions", "events", "controllers", "garage", "flight-speed", "map-explorer", "pause", "radio", "hud"]) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = new URL(file + ".css", import.meta.url).href;
    view.append(css);
  }
  function focus() {
    world.focus({ preventScroll: true });
  }
  function schedule() {
    clearTimeout(timer);
    if (ready && pausedAt === null && !frame) frame = requestAnimationFrame(draw);
  }
  function label(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }
  function draw(timestamp) {
    frame = 0;
    if (!pose || !ready || pausedAt !== null) return;
    const now = gameTime(timestamp);
    // cached assets can finish before exact publishes its initial pose. the
    // first frame with both is the first safe time to send a journey command.
    if (initialTrip) {
      initialTrip();
      initialTrip = null;
    }
    if (status.isConnected && pendingArrival) return;

    const dt = lastTime ? Math.min(0.05, Math.max(0, (now - lastTime) / 1000)) : 1 / 60;
    lastTime = now;
    if (pose.walking && !boat && !flight && !transit.active && !races.replay.active) {
      foot ??= startWalking();
    } else if (foot) {
      foot.dispose();
      foot = null;
    }
    if (boat) {
      online?.(null, timestamp);
      boat.draw(dt, clock.update(now), pose, broken);
      schedule();
      return;
    }
    if (transit.underground(dt)) {
      online?.(null, timestamp);
      schedule();
      return;
    }
    const replay = races.replay.frame(now);
    online?.(flight || transit.active || pose.room || replay ? null : pose, timestamp);
    garage?.update(pose, flight || transit.active || replay);
    const driver = replay ? { ...replay.pose, replay: true } : pose;
    const sky = replay?.weather ?? conditions.kind;
    driver.sky = sky;
    driver.cold = replay ? sky === "snow" : conditions.cold;
    driver.windX = replay ? undefined : conditions.wind?.x;
    driver.windZ = replay ? undefined : conditions.wind?.z;
    driver.ambient = Math.min(1, scene.environmentIntensity * 2);
    const damage = replay?.broken ?? broken;
    parking.sync(replay?.parked ?? parked);
    const subject = flight || driver;
    if (flight && !airRig) airRig = createAircraft(scene, camera, view, airspace);
    rig = flight ? airRig : roadRig;
    const hour = replay?.hour ?? clock.update(now);
    if (places?.update(driver, dt, hour, flight || transit.active || replay, renderer, foot)) {
      schedule();
      return;
    }
    regional?.position(driver);
    if (regional) {
      regional.update(driver, dt, hour, flight, liveAir(flight, dt, conditions.planes));
    } else if (flight) {
      airfield(flight, dt, hour);
      airTraffic(flight, dt, liveAir(flight, dt, conditions.planes));
    }
    const animating = !transit.active && rig.update(subject, dt, foot ? walkers.greeting : null);
    if (flight) sound.flightView(rig.cabinView);
    if (view.dataset.camera !== rig.mode) {
      view.dataset.camera = rig.mode;
      label(
        el(".camera span"),
        rig.mode === "driver" && (flight || !pose.walking)
          ? "Cockpit"
          : { chase: "Chase", driver: "Driver", follow: "Follow", eyes: "First person", cinematic: "Cinema", window: "Window", free: "Free look" }[rig.mode] ||
              "Camera",
      );
    }
    const viewName =
      rig.mode === "tower" || rig.mode === "intro"
        ? flight
          ? "Plane view"
          : "Road view"
        : flight
          ? rig.landmark
          : place.towerName;
    if (look.textContent !== viewName) {
      label(look, viewName);
      look.title = viewName + " (T)";
    }

    // cut power before traffic and the signal lenses advance this frame.
    if (lastBroken !== damage) {
      if (lastBroken && !damage.startsWith(lastBroken)) props.sync("");
      const hits = props.sync(damage);
      if (hits && !replay) sound.crash(pose);
      renderer.shadowMap.needsUpdate = true;
      lastBroken = damage;
    }
    const { eye, fleet, active: peopleMoving } = transit.update(
      driver,
      dt,
      flight,
      hour,
      camera,
      walkers,
      races.closedRoad,
    );
    if (foot) {
      const available = !races.open && !races.closedRoad && map.ariaExpanded !== "true" && el(".time-panel").hidden;
      foot.update(driver, dt, hour, roadRig.showPlayer, available);
    }
    const darkness = lighting.update(eye, hour, flight, damage);
    const animals = wildlife?.update(
      eye, dt, darkness, fleet, walkers.people, flight || replay || races.closedRoad || driver.room,
    );
    if (animals) {
      raccoons.draw(animals);
      if (view.dataset.raccoons !== String(animals.length)) view.dataset.raccoons = String(animals.length);
    }
    regional?.light(camera, hour, flight);
    const precipitation = weather.update(camera, dt, sky, hour, flight, eye, conditions.wind);
    if (!flight) {
      const inside = rig.mode === "driver" && !driver.walking && !transit.active;
      sound.street(eye, fleet, walkers.people, camera, sky, hour, inside);
    }
    stream?.(flight || eye);
    trees?.(flight || eye);
    if (mobile) parking.detail(camera.position);
    const flying = props.update(driver, dt);
    if (wasMoving && !props.active) renderer.shadowMap.needsUpdate = true;
    wasMoving = Boolean(props.active);
    if (view.dataset.flying !== String(props.active)) view.dataset.flying = String(props.active);
    const racing = replay
      ? races.replay.playing
      : !transit.active && !flight && races.update(pose, now, broken, parked, hour);
    // the cockpit reads the corner map's canvas in this same frame.
    const zooming =
      !flight && !transit.active && !replay && !regional?.outside(pose) && drawMap(pose, races.state, dt);
    if (!flight && !transit.active) roadRig.cabin(driver, hour, sky, dt);
    if (status.isConnected && arrival?.station) {
      transit.openStation(arrival.station);
      transit.underground(dt);
    } else renderer.render(scene, camera);
    if (status.isConnected) {
      status.remove();
      focus();
    }
    if (flight && !regional) drawMap.flight(flight, flightRegion);
    if (
      online ||
      regional ||
      zooming ||
      precipitation ||
      peopleMoving ||
      animals?.length ||
      animating ||
      racing ||
      flying ||
      subject.speed ||
      subject.impact ||
      (flight && flight.state !== 5)
    )
      schedule();
    else if (clock.active) timer = setTimeout(schedule, 500);
  }
  function resize() {
    if (!renderer || pausedAt !== null) return;
    const { clientWidth: w, clientHeight: h } = view;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    schedule();
  }
  function walkingControls(walking) {
    world.dataset.walking = String(walking);
    world.querySelector('[data-testid="brake"]')?.setAttribute("aria-label", walking ? "Run" : "Brake");
    label(el(".forward"), walking ? "Walk" : "Drive");
    label(el(".turn"), walking ? "Turn" : "Steer");
  }
  function readFlight(raw) {
    if (!ready || raw === lastFlight) return false;
    const previous = flight;
    let relocated = false;
    flight = flightPose(raw, regional?.runways, previous);
    lastFlight = raw;
    if (Boolean(previous) !== Boolean(flight)) {
      drag = null;
      world.dataset.flight = String(Boolean(flight));
      walkingControls(!flight && pose.walking);
      renderer.shadowMap.needsUpdate = true;
      clock.close();
      if (map.ariaExpanded === "true") toggleMap();
      if (flight) {
        races.suspend();
        roadRig.park(pose);
        groundView = driveMode;
        driveMode = "chase";
        camera.far = regional ? 96000 : 11500;
        camera.near = 0.55;
      } else {
        instruments(null);
        airRig?.hide();
        if (!regional) {
          airfield(null, 0);
          airTraffic(null, 0);
          liveAir(null, 0, conditions.planes);
        }
        camera.far = 1900;
        camera.near = 0.15;
        driveMode = groundView;
        roadRig.reset();
        roadRig.setMode(driveMode);
      }
      camera.updateProjectionMatrix();
      focus();
    }
    if (flight) {
      // scale the teleport threshold so fast-forward keeps the current camera.
      if (
        previous &&
        ((flight.state === 0 && previous.state !== 0) ||
          Math.hypot(flight.x - previous.x, flight.z - previous.z) >
            50 * Math.max(previous.rate, flight.rate))
      ) {
        airRig?.hide();
        relocated = true;
        driveMode = "chase";
      }
      if (flight.state === 5 && previous?.state !== 5) sound.crash(previous || flight);
      world.dataset.aircraft = flight.jet ? "jet" : "prop";
      world.dataset.airport = flight.airport;
      instruments(flight);
    }
    sound.update(flight || pose, relocated);
    schedule();
    return true;
  }
  function readPose() {
    // exact reconciles the canvas children when the flight controls mount or unmount.
    // keep the same renderer and its loaded scene through that transition.
    if (view.parentNode !== world) world.append(view);
    const rawFlight = world.querySelector("[data-testid=flight]")?.textContent || "";
    const room = world.querySelector("[data-testid=room]")?.textContent || "";
    if (rawFlight && pendingArrival?.departure) pendingArrival = null;
    if (ready && ensureScenery && !ensureScenery(!!rawFlight, room === "island")) return;
    readFlight(rawFlight);
    const raw = world.querySelector("[data-testid=city-pose]")?.textContent;
    const nextParked = world.querySelector("[data-testid=parked]")?.textContent || "";
    const nextBroken = world.querySelector("[data-testid=broken]")?.textContent || "";
    const damage = Number(world.querySelector("[data-testid=damage]")?.textContent) || 0;
    const ticks = Number(world.querySelector("[data-testid=ticks]")?.textContent) || 0;
    if (
      !raw ||
      (raw === lastPose &&
        parked === nextParked &&
        nextBroken === broken &&
        damage === pose?.damage &&
        room === pose?.room &&
        ticks === pose?.ticks)
    )
      return;
    broken = nextBroken;
    parked = nextParked;
    const values = raw.split(",").map(Number);
    if (values.length !== 15 || !values.every(Number.isFinite)) return;
    lastPose = raw;
    const [
      x,
      z,
      heading,
      carX,
      carZ,
      carHeading,
      onFoot,
      speed,
      steering,
      slip,
      impact,
      engineRpm,
      transmission,
      throttle,
      brake,
    ] = values;
    const highway = world.querySelector("[data-testid=highway]")?.textContent;
    const [carriageway, roadY, roadPitch] = highway ? highway.split(",").map(Number) : [];
    if (!place.regional && carriageway && !pose?.carriageway && races) races.navigate(null, "");
    const walking = Boolean(onFoot);
    if (pose?.walking !== walking) walkingControls(!flight && walking);
    const goal = pendingArrival?.visit ?? pendingArrival;
    if (
      pendingArrival &&
      !pendingArrival.departure &&
      walking === Boolean(pendingArrival.visit) &&
      !flight &&
      Math.hypot(x - goal.x, z - goal.z) < 6
    ) {
      const shop = place.pizzeria;
      if (pendingArrival.site) roadRig.faceLandmark({ ...pendingArrival.site, x, z });
      else if (shop && Math.hypot(x - shop.x, z - shop.z) < 5) roadRig.faceLandmark(shop);
      pendingArrival = null;
    }
    const distance = Math.hypot(x - carX, z - carZ);
    const canInteract = walking ? distance <= 3.5 : !carriageway && Math.abs(speed) <= 1.5;
    if (world.dataset.near !== String(canInteract)) world.dataset.near = String(canInteract);
    const reverse = !walking && speed < -0.1;
    if (world.dataset.reverse !== String(reverse)) world.dataset.reverse = String(reverse);
    let message = "";
    if (bounds) {
      const [n, e, s, w] = bounds;
      if (!place.regional && Math.min(x - n, s - x, z - e, w - z) < 16) message = "Edge of district";
      else if (walking && !canInteract) message = "Car · " + Math.round(distance) + " m";
    }
    label(el(".notice"), message);
    pose = {
      room,
      sky: conditions.kind,
      damage,
      ...garage?.selection,
      carriageway,
      roadY,
      roadPitch,
      x,
      z,
      heading,
      carX,
      carZ,
      carHeading,
      walking,
      speed,
      steering,
      slip,
      impact,
      ticks,
      rpm: engineRpm,
      gear: transmission,
      throttle,
      brake,
    };
    label(gear, transmission < 0 ? "R" : String(transmission));
    rpm.style.transform = "scaleX(" + Math.min(1, engineRpm / 7400) + ")";
    tach.classList.toggle("redline", engineRpm >= 6500);
    if (!boat && !flight && !transit?.active) sound.update(pose);
    schedule();
  }
  function setMode(mode) {
    if (!rig) return;
    if (["driver", "chase", "cinematic", "window"].includes(mode)) driveMode = mode;
    rig.setMode(mode);
    focus();
    schedule();
  }
  function toggleMap(open = map.getAttribute("aria-expanded") !== "true", course) {
    clock.close();
    if (open && regional && (flight || regional.outside(pose))) return regional.toggle();
    races?.board.map(open && !flight, course);
    view.classList.toggle("event-map", open && !flight);
    map.setAttribute("aria-expanded", String(open));
    label(el(".map-control"), open ? "Close" : "M");
    drawMap?.explorer?.toggle(open, !!flight);
    map.title = open ? "Close map (M)" : "Open map (M)";
    focus();
    schedule();
  }
  map.addEventListener(
    "click",
    (e) => {
      if (map.ariaExpanded === "true" && e.detail && e.target === el(".atlas canvas")) return;
      toggleMap();
    },
    { signal },
  );
  el(".sound").addEventListener(
    "click",
    () => {
      if (transit?.active) transit.toggleSound();
      else sound.toggle(boat?.pose || flight || pose);
      focus();
    },
    { signal },
  );
  el(".camera").addEventListener(
    "click",
    () => {
      if (boat) return boat.camera();
      if (!rig) return;
      if (!flight && pose?.walking) {
        roadRig.toggleWalkView();
        focus();
        schedule();
        return;
      }
      const next = { chase: "driver", driver: "cinematic", cinematic: flight ? "window" : "chase", window: "chase" };
      setMode(next[rig.mode] || driveMode);
    },
    { signal },
  );
  look.addEventListener(
    "click",
    () => {
      if (!rig) return;
      setMode(rig.mode === "tower" || rig.mode === "intro" ? driveMode : "tower");
    },
    { signal },
  );
  world.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("[data-testid=restart]")) {
        if (map.ariaExpanded === "true") toggleMap();
        rig?.reset?.();
        walkers?.reset?.();
        wildlife?.reset();
        races?.reset();
        setMode("chase");
      }
      if (e.target.closest("[data-action]")) focus();
    },
    { signal, capture: true },
  );
  world.addEventListener(
    "dblclick",
    (e) => {
      if (!boat && !transit?.active && !e.target.closest("button,a,.time-panel,.car-radio")) setMode(driveMode);
    },
    { signal },
  );
  world.addEventListener(
    "keydown",
    (e) => {
      if (boat) {
        if (e.code === "KeyQ" && !e.altKey && !e.ctrlKey && !e.metaKey) boat.rearView(true);
        return boat.key(e);
      }
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || !ready) return;
      if (launch && e.code === "KeyU") return launch(e.shiftKey ? "ferry" : "ski");
      if (["KeyM", "KeyR", "KeyV", "KeyB", "KeyO", "KeyK"].includes(e.code)) clock.close();
      if (sound.radio.key(e)) return;
      if (["KeyM", "KeyR", "KeyN", "KeyV", "KeyB", "KeyH"].includes(e.code)) sound.radio.close();
      if (map.ariaExpanded === "true" && drawMap.explorer.key(e)) return;
      if (e.code === "KeyV" && !flight) {
        garage?.toggle();
        return;
      }
      if (garage?.open) {
        garage.close();
        if (e.key === "Escape") return;
      }
      if (races.replay.active) {
        races.replay.key(e);
        return;
      }
      if (e.key === "Escape" && !el(".time-panel").hidden) {
        clock.close();
        return;
      }
      if (e.code === "KeyR" && !flight) {
        if (map.ariaExpanded === "true") toggleMap();
        clock.close();
        races.toggle();
        return;
      }
      if (races.open) {
        if (e.key === "Escape") races.toggle(false);
        return;
      }
      if (e.key === "Escape") {
        if (map.ariaExpanded === "true") toggleMap();
        else if (world.hasAttribute("data-clean")) world.removeAttribute("data-clean");
        else if (rig.mode === "free" || rig.mode === "tower") setMode(driveMode);
        else {
          e.preventDefault();
          pause();
        }
        return;
      }
      if (e.code === "Enter" && e.target === world && !flight && races.board.approachKey()) return;
      if (e.code === "KeyG" && !place.regional && place.flight && !flight && !transit.active && !pose?.room) {
        if (map.ariaExpanded === "true") toggleMap(false);
        races.navigate(null, "");
        clock.close();
        roadRig.reset();
        setMode(driveMode);
        startGrid(approaches[Number(e.shiftKey)]);
        return;
      }
      if (e.code === "KeyN" && map.ariaExpanded !== "true") clock.next();
      if (e.code === "KeyB" && !flight && place.rail) transit.toggle();
      if (e.code === "KeyT") look.click();
      if (e.code === "KeyI" && !flight && !pose.walking && !transit.active) {
        setMode(rig.mode === "driver" ? "chase" : "driver");
      }
      if (e.code === "KeyC") el(".camera").click();
      if (e.code === "KeyQ" && foot) foot.greet();
      else if (e.code === "KeyQ" && rig.rearView(true)) schedule();
      if (e.code === "KeyM") toggleMap();
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "KeyE",
          "KeyF",
          "KeyY",
          "KeyP",
          "KeyL",
          "KeyX",
          "KeyG",
          "Space",
        ].includes(e.code) ||
        e.code.startsWith("Arrow")
      ) {
        clock.close();
        if (!transit.active) sound.activate(flight || pose);
        if (map.ariaExpanded === "true") toggleMap();
      }
    },
    { signal },
  );
  function releaseGlance() {
    (boat || rig)?.rearView(false);
    schedule();
  }
  window.addEventListener(
    "keyup",
    (e) => {
      if (e.code === "KeyQ") releaseGlance();
    },
    { signal },
  );
  window.addEventListener("blur", releaseGlance, { signal });
  // a touch can grant playback at release, after the initial pointerdown.
  world.addEventListener("pointerup", (e) => {
    if (ready && e.pointerType === "touch" && e.target.closest("[data-action]") && !transit.active) {
      sound.activate(boat?.pose || flight || pose);
    }
  }, { signal });
  world.addEventListener(
    "pointerdown",
    (e) => {
      if (!ready || e.button !== 0) return;
      if (!transit.active && !e.target.closest(".sound,.car-radio,.game-pause")) sound.activate(boat?.pose || flight || pose);
      if (
        drag ||
        e.target.closest(
          "button,a,.car-radio,.map-tools,.garage,[role=slider],.event-picker,.series-panel,.event-result,.replay,.time-panel,.rail-ticket,.rail-switch",
        )
      )
        return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      world.setPointerCapture(e.pointerId);
      focus();
    },
    { signal },
  );
  world.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerId !== drag?.id) return;
      (boat || (transit.active ? transit : rig)).drag(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
      schedule();
    },
    { signal },
  );
  world.addEventListener(
    "lostpointercapture",
    (e) => {
      if (e.pointerId === drag?.id) drag = null;
    },
    { signal },
  );
  const changes = new MutationObserver(readPose);
  changes.observe(world, { subtree: true, childList: true, characterData: true });
  const size = new ResizeObserver(resize);
  size.observe(view);

  function dispose() {
    foot?.dispose();
    boat?.dispose();
    regional?.dispose();
    roadRig?.dispose();
    places?.dispose();
    weather?.dispose();
    transit?.dispose();
    walkers?.dispose();
    raccoons?.dispose();
    // include cached, detached flight objects in the final disposal pass.
    if (airspace && !airspace.parent) scene.add(airspace);
    const maps = new Set([scene.environment, scene.background]);
    scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry.dispose();
        for (const material of [obj.material].flat()) {
          for (const value of Object.values(material)) if (value?.isTexture) maps.add(value);
          material.dispose();
        }
        if (obj.isInstancedMesh) obj.dispose();
      }
      obj.shadow?.dispose();
    });
    for (const texture of maps) texture?.dispose();
    renderer?.dispose();
  }

  async function start() {
    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(mobile ? 1.25 : 1.5, devicePixelRatio));
    view.prepend(renderer.domElement);
    const [regionalAssets, asset, maps, sky, street, cars, district, activity, footways, transitAssets, pace, gt] =
      await Promise.all([
        place.regional
          ? Promise.all([import("./world.js").then(({ loadWorld }) => loadWorld(signal)), flightModels()])
          : null,
        loadScenery(new T.GLTFLoader(), hosted, signal),
        textures(),
        environment("kloofendal_48d_partly_cloudy_puresky"),
        environment("urban_street_01"),
        loadCars(),
        fetch(new URL("district.json", import.meta.url), { signal }).then((response) => response.json()),
        place.surveys
          ? fetch(new URL("activity.json", import.meta.url), { signal }).then((response) => response.json())
          : { sites: [] },
        fetch(new URL("footways.json", import.meta.url), { signal }).then((response) => response.json()),
        place.rail ? transitData(signal) : null,
        place.ghosts
          ? fetch(new URL("pace.json", import.meta.url), { signal })
              .then((response) => response.json())
              .catch(() => ({}))
          : {},
        new T.GLTFLoader().loadAsync(new URL(mobile ? "mobile/vector-gt.glb" : "vector-gt.glb", import.meta.url).href),
      ]);
    if (signal.aborted) return;
    scene.background = sky;
    scene.environment = street;
    applyMaterials(asset.scene, maps, place.citySigns);
    scene.add(asset.scene);
    stream = streamScenery(asset, mobile, view, signal, () => {
      renderer.shadowMap.needsUpdate = true;
      schedule();
    });
    if (place.flight && !place.regional) highwaySigns(scene);
    const scenery = asset.scene.getObjectByName("grass").userData;
    trees = plantTrees(scene, JSON.parse(scenery.trees), maps);
    const positions = JSON.parse(scenery.parking);
    parking = parkCars(scene, cars, positions);
    bounds = district.bounds;
    props = createProps(scene, district, parking);
    races = createRaces(view, scene, cars[0], district, {
      positions,
      pace,
      gameTime,
      focus,
      schedule,
      beep: sound.beep,
      countdown: sound.countdown,
      map: toggleMap,
      visit,
      weather: () => conditions.kind,
      resetCamera() {
        roadRig.reset();
        renderer.shadowMap.needsUpdate = true;
      },
      grid(point) {
        clock.close();
        drag = null;
        sound.activate(pose);
        roadRig.reset();
        setMode("chase");
        renderer.shadowMap.needsUpdate = true;
        startGrid(point, true);
      },
      gridError() {
        label(el(".notice"), "Grid unavailable. Choose another start.");
      },
      reset: () => world.querySelector("[data-testid=restart]").click(),
    });
    drawMap = navigation(map, district);
    let resolveStreet;
    function localArrival(point) {
      resolveStreet ??= districtArrivals(district, place.regional ? [] : carriageways);
      return resolveStreet(point);
    }
    const available = () =>
      !boat &&
      !garage?.open &&
      !transit?.active &&
      !races.closedRoad &&
      !races.replay.active &&
      !races.open &&
      !pose?.room &&
      !document.querySelector("dialog[open]");
    if (place.key === "toronto-drive") {
      let sheet;
      const canLaunch = () => ready && !signal.aborted && !flight && !pendingArrival && available() &&
        el(".timing").hidden && el(".event-result").hidden && !status.isConnected;
      function unload() {
        sheet.remove();
        sheet = null;
      }
      function leave(ashore) {
        window.dispatchEvent(new Event("blur"));
        boat.dispose();
        boat = null;
        unload();
        drag = null;
        clock.close();
        setGridHold(false);
        roadRig.reset();
        roadRig.setMode(driveMode);
        sound.update(pose);
        if (ashore) places.land();
        renderer.shadowMap.needsUpdate = true;
        focus();
        schedule();
      }
      launch = async (kind) => {
        if (sheet || !canLaunch()) return;
        const notice = document.createElement("div");
        notice.className = "notice";
        notice.setAttribute("role", "status");
        notice.style.top = "35%";
        notice.style.bottom = "auto";
        notice.textContent = "Loading Toronto Harbour…";
        world.append(notice);
        sheet = document.createElement("link");
        sheet.rel = "stylesheet";
        sheet.href = new URL("watercraft.css", import.meta.url).href;
        const styled = new Promise((resolve, reject) => {
          sheet.onload = resolve;
          sheet.onerror = reject;
          view.append(sheet);
        });
        try {
          const [{ embark }] = await Promise.all([import("./watercraft.js"), styled]);
          notice.remove();
          if (!canLaunch()) return unload();
          boat = embark(kind, {
            world, view, scene, camera, renderer, district, airfield, lighting, weather, conditions,
            stream, trees, clock, sound, pause, focus, leave, canLand: !pose.carriageway,
          });
          if (map.ariaExpanded === "true") toggleMap(false);
          clock.close();
          sound.radio.close();
          sound.leaveStreet();
          races.suspend();
          window.dispatchEvent(new Event("blur"));
          setGridHold(true);
          roadRig.park(pose);
          drag = null;
          sound.activate(boat.pose);
          focus();
          schedule();
        } catch (error) {
          if (boat) leave(false);
          else unload();
          console.error(error);
          notice.textContent = "Harbour unavailable. Try again.";
          world.append(notice);
          setTimeout(() => notice.remove(), 3000);
        }
      };
    }
    function resetTravel() {
      if (map.ariaExpanded === "true") toggleMap(false);
      clock.close();
      races.suspend();
      races.navigate(null, "");
      roadRig.reset();
      groundView = driveMode = "chase";
      roadRig.setMode(driveMode);
      renderer.shadowMap.needsUpdate = true;
    }
    roadRig = rig = createCameraRig(scene, camera, cars, district, parking, gt.scene, renderer, view);
    const hostedToronto = hosted && place.key === "toronto-drive";
    if (hostedToronto) {
      const number = document.querySelector('meta[name="six-driver-number"]')?.content;
      if (number) roadRig.setDriverNumber(Number(number));
    }
    if (place.flight) {
      function setAircraft(models, airports) {
        createAircraft = models.createAircraft;
        liveAir = models.createLiveAir(scene, signal, conditions.notify);
        instruments.setAirports(airports);
      }
      if (place.regional) {
        const [region, models] = regionalAssets;
        setAircraft(models, region.airports);
        airfield = () => {};
        regional = await region.mount({
          scene,
          view,
          signal,
          district,
          camera,
          cars,
          conditions,
          focus,
          schedule,
          read: () => ({ pose, flight }),
          available,
          localArrival,
          reset: resetTravel,
          onOpen() {
            if (map.ariaExpanded === "true") toggleMap(false);
          },
        });
      } else {
        ensureScenery = aerialScenery({
          signal,
          pause(paused) {
            world.toggleAttribute("data-preparing", paused);
            changePause(paused, "scenery");
          },
          attach(models) {
            flightRegion = models.region;
            airspace = new T.Object3D();
            setAircraft(models, flightRegion.airports);
            airfield = models.createAirfield(scene, airspace, flightRegion);
            airTraffic = models.createAirTraffic(airspace, flightRegion.airports);
          },
          releaseChart: drawMap.releaseChart,
          resume: readPose,
          leave() {
            focus();
            if (world.querySelector("[data-testid=flight]").textContent) tapKey(world, "KeyF");
            else visitRoom("street");
          },
        });
      }
    }
    function visit(site, onFoot = Boolean(site.walk)) {
      const road = localArrival(site.road);
      if (!road) return;
      if (!onFoot) return teleport(site.walk || !site.facade ? road : { ...road, site });
      const [x, z] = site.walk;
      const [tx, tz] = site.facade;
      teleport({ ...road, site, visit: { x, z, heading: Math.atan2(tx - x, z - tz) } });
    }
    function teleport(destination) {
      if (!available()) return;
      regional?.clearRoute();
      resetTravel();
      pendingArrival = destination;
      setTimeout(() => {
        if (signal.aborted || pendingArrival !== destination) return;
        pendingArrival = null;
        schedule();
        const notice = el(".notice");
        const message = destination.departure ? "Departure unavailable." : "Road blocked. Pick another spot.";
        label(notice, message);
        setTimeout(() => {
          if (notice.textContent === message) label(notice, "");
        }, 3000);
      }, 1200);
      const { departure, x, z, heading, highway, visit } = destination;
      if (departure) journey(departure);
      else if (visit) journey("visit", x, z, heading, visit.x, visit.z, visit.heading);
      else journey("drive", x, z, heading, ...(highway ? [highway] : []));
      focus();
      schedule();
    }
    drawMap.explorer = mapExplorer(view, map, {
      signal,
      schedule,
      available,
      bounds,
      region: regional?.map,
      localArrival,
      position: () => flight || pose,
      location: drawMap.location,
      select: (course) => races.board.select(course),
      route(point, name) {
        if (!available() || flight) return;
        toggleMap(false);
        regional?.clearRoute();
        if (regional?.outside(point)) {
          races.navigate(null, "");
          regional.navigate({ ...point, name }, point);
        } else races.navigate([point.x, point.z], name);
      },
      teleport,
    });
    walkers = createPedestrians(
      scene, district, renderer, crowdActivity(activity.sites), footways,
      streetClearance(district, { parking, radius: 0.28 }),
    );
    // the player belongs to one walking session. an import may finish after re-entry.
    let walking, pending;
    startWalking = () => {
      if (walking) return walking.createWalking({ scene, camera, world, view, district, parking, walkers, focus });
      pending ??= import("./walking.js").then(module => {
        walking = module;
        if (!signal.aborted) schedule();
      }).catch(error => {
        console.error("Walking view unavailable", error);
        if (!signal.aborted && pose.walking && !flight) roadRig.setMode("eyes");
      });
    };
    transit = cityTransit(view, scene, renderer, cars, district, transitAssets, {
      signals: props.signals,
      signal,
      focus,
      schedule,
      clock,
      sound,
      rig: roadRig,
      home() {
        if (map.ariaExpanded === "true") toggleMap();
        races.suspend();
        drag = null;
        driveMode = "chase";
      },
    });
    if (place.key === "toronto-drive") {
      const height = surfaceHeight(scene);
      wildlife = raccoonLife(district, footways, (x, z) => Math.max(0.01, height(x, z)),
        streetClearance(district, { parking, radius: 0.24 }));
      raccoons = createRaccoons(scene);
    }
    lighting = createTime(scene, renderer, sky, street, district);
    weather = createWeather(scene, renderer, district);
    places = createPlaces(view, scene, camera, cars, {
      signal,
      focus,
      schedule,
      map: toggleMap,
      clock,
      races,
      rig: roadRig,
      sound,
      lighting,
      weather,
      conditions,
      maps,
      airfield: (pose, dt, hour) => airfield(pose, dt, hour),
    });
    garage = createGarage(view, {
      signal,
      focus,
      schedule,
      clock,
      races,
      setMode,
      read: () => pose,
      rig: roadRig,
      closeMap: () => toggleMap(false),
    });
    // the contract can publish its first pose while the vehicle assets are still loading.
    if (pose) Object.assign(pose, garage.selection);
    if (hostedToronto && new URLSearchParams(location.search).get("online") === "1") {
      const style = document.createElement("link");
      style.rel = "stylesheet";
      style.href = "/online.css";
      view.append(style);
      const { sixOnline } = await import("/online.js");
      if (signal.aborted) return;
      online = sixOnline({
        scene, camera, renderer, cars, gt: gt.scene, view, signal, schedule,
        suggestPaint: garage.suggestPaint, setDriverNumber: roadRig.setDriverNumber,
      });
    }
    resize();
    readPose();
    ready = true;
    controllers(world, view, {
      signal,
      focus,
      read: () => ({ pose, flight, boat }),
      updateHints() {
        if (flight) instruments(flight);
      },
      activate() {
        clock.close();
        if (!transit.active) sound.activate(boat?.pose || flight || pose);
      },
      move(dx, dy) {
        (boat || (transit.active ? transit : rig)).drag(dx, dy);
        schedule();
      },
      glance(held) {
        (boat || rig).rearView(held);
        schedule();
      },
    });
    conditions.start();
    readPose();
    if (arrival?.site) initialTrip = () => visit(arrival.site);
    else if (arrival) {
      const destination = arrival.road ? localArrival(arrival.road) : arrival;
      if (destination) initialTrip = () => teleport(destination);
    }
    // startup observers may already have queued the first frame.
    schedule();
  }
  start().catch((error) => {
    if (signal.aborted) return;
    console.error(error);
    ready = false;
    status.textContent = place.city + " couldn’t load. Check WebGL and the local scene files.";
    const retry = document.createElement("button");
    retry.textContent = "Reload";
    retry.onclick = () => location.reload();
    status.append(retry);
  });
  return () => {
    ready = false;
    events.abort();
    size.disconnect();
    changes.disconnect();
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    dispose();
    view.remove();
  };
}

let current, unmount;
function sync() {
  const world = document.querySelector("[data-testid=world]");
  if (world === current) return;
  unmount?.();
  current = world;
  unmount = world ? mount(world) : undefined;
}
new MutationObserver(sync).observe(document.body, { childList: true, subtree: true });
sync();
