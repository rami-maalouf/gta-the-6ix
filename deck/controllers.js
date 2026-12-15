import { createGamepad } from "./gamepad.js";
import { controllerPanel } from "./controller-panel.js";
import { setController, tapKey } from "./drive-controls.js";
import { place } from "./location.js";

const keys = {
  interact: "KeyE",
  plane: "KeyF",
  bishop: "KeyY",
  pearson: "KeyP",
  gear: "KeyG",
  faster: "BracketRight",
  slower: "BracketLeft",
  normal: "Digit0",
  approach: "KeyL",
  reset: "KeyX",
  camera: "KeyC",
  tower: "KeyT",
  map: "KeyM",
  events: "KeyR",
  transit: "KeyB",
};

function snapshot(pose, flight, boat, mode, world, view) {
  const p = boat?.pose || flight || pose;
  return {
    mode,
    x: p.x,
    z: p.z,
    speed: Math.abs(p.speed) * 3.6,
    ...(boat ? {
      watercraft: p.kind,
      gear: p.speed < -0.14 ? "R" : p.speed > 0.14 ? "F" : "N",
      cruise: p.cruise,
      near: p.docked,
      location: boat.name,
    } : {
      gear: pose.gear < 0 ? "R" : String(pose.gear),
      RPM: pose.rpm,
      near: world.dataset.near === "true",
      location: view.querySelector(".street").textContent,
    }),
    heading: ((((p.heading * 180) / Math.PI + 90) % 360) + 360) % 360,
    altitude: flight?.y || 0,
    flightRate: flight?.rate ?? 1,
    canFastForward: Boolean(flight?.canFastForward),
    pitch: flight?.pitch || 0,
    bank: flight?.bank || 0,
    gearDown: flight?.gear >= 0.5,
    grounded: !flight || flight.y < 15,
    crashed: flight?.state === 5,
    verticalSpeed: flight?.verticalSpeed || 0,
    throttle: p.throttle,
    aircraft: flight?.airline.model ?? "",
    airport: world.dataset.airport || (flight?.runway >= 2 ? "YYZ" : "YTZ"),
    flightEnabled: place.flight,
    railEnabled: !boat && Boolean(place.rail || place.regional),
    hud: !world.hasAttribute("data-clean"),
  };
}

// use the same route, chart and event markers as the main display. encode
// on a separate cadence so telemetry never waits for the image.
function phoneChart(view) {
  const atlas = view.querySelector(".atlas canvas");
  const thumbnail = document.createElement("canvas");
  const context = thumbnail.getContext("2d");
  let last = -Infinity,
    busy = false,
    next;
  return (now, sailing) => {
    const source = sailing ? view.querySelector(".harbour-chart canvas") : atlas;
    if (now - last >= 800 && !busy && source?.width && source.height) {
      last = now;
      busy = true;
      thumbnail.width = 360;
      thumbnail.height = Math.min(360, Math.round((360 * source.height) / source.width));
      context.drawImage(source, 0, 0, thumbnail.width, thumbnail.height);
      thumbnail.toBlob(
        (blob) => {
          if (!blob || blob.size > 90000) {
            busy = false;
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => {
            next = { sailing, image: reader.result };
            busy = false;
          };
          reader.readAsDataURL(blob);
        },
        "image/webp",
        0.8,
      );
    }
    const result = next?.sailing === sailing ? next.image : undefined;
    next = undefined;
    return result;
  };
}

// let each menu keep its own actions and focus order. re-read its buttons
// after a click because the event picker replaces the entire detail pane.
function menuControls(view) {
  let item;
  function select(button) {
    if (button === item) return;
    item?.removeAttribute("data-pad-focus");
    item = button;
    if (!item) return;
    item.setAttribute("data-pad-focus", "");
    item.scrollIntoView({ block: "nearest" });
  }
  return (action) => {
    const panel = view.querySelector(
      ".replay:not([hidden]), .event-result:not([hidden]), .event-picker:not([hidden]), .series-panel:not([hidden]), .rail-view:not([hidden])",
    );
    const map = view.querySelector('.atlas[aria-expanded="true"]');
    if (!panel && !map) {
      select();
      return null;
    }
    if (action === "back" || action === "map" || action === "events" || action === "transit") {
      const back = panel?.querySelector(
        ".all-events, .end-replay, .leave-event, .event-header button, .back-street",
      );
      (back && !back.closest("[hidden]") ? back : panel?.querySelector(".series-close") || map)?.click();
      select();
      return null;
    }
    if (!item?.isConnected || item.closest("[hidden]") || action) {
      const items = panel
        ? Array.from(panel.querySelectorAll("button:enabled")).filter(
            (b) => !b.closest("[hidden]") && b.getClientRects().length,
          )
        : [map];
      if (!items.includes(item))
        select(
          items.find((b) => b.matches(".open-series, .play-event, .route-event, [data-event]")) || items[0],
        );
      if (action === "next" || action === "prev") {
        const direction = action === "next" ? 1 : -1;
        select(items[(items.indexOf(item) + direction + items.length) % items.length]);
      } else if (action === "select") {
        item?.click();
        select();
      }
    }
    return item === map
      ? "Close chart"
      : item?.querySelector("strong")?.textContent || item?.ariaLabel || item?.textContent.trim() || "Menu";
  };
}

export function controllers(world, view, { signal, focus, read, move, glance, activate, updateHints }) {
  const pad = createGamepad();
  const chart = phoneChart(view);
  const menu = menuControls(view);
  let phone,
    lastInput,
    lastSend = -Infinity,
    lastDraw,
    frameId;
  let rear = false,
    last = "",
    padName = "",
    menuLabel = null;
  const panel = controllerPanel(view, {
    signal,
    focus,
    onFrame(frame) {
      if (!enabled()) return;
      phone = frame;
      lastInput = performance.now();
      if (frame.action) act(frame.action);
    },
    release() {
      phone = null;
      lastSend = -Infinity;
      clear();
    },
  });

  function enabled() {
    return !world.hasAttribute("data-paused") && !panel.open && !document.hidden && document.hasFocus();
  }
  function apply(value, glanceBack) {
    if (value !== last) {
      if (!last && value) activate();
      last = value;
      setController(value);
    }
    if (rear !== glanceBack) {
      rear = glanceBack;
      glance(rear);
    }
  }
  function clear() {
    phone = null;
    read().boat?.pad(0, 0, false);
    apply("", false);
    world.removeAttribute("data-clean");
    view.querySelector("[data-pad-focus]")?.removeAttribute("data-pad-focus");
  }
  function act(action) {
    if (action === "hud") {
      world.toggleAttribute("data-clean");
      return;
    }
    if (menuLabel) {
      menu(action);
      return;
    }
    const { boat, flight, pose } = read();
    if (action === "greet") {
      // a phone tap can arrive after the person has walked away.
      if (!boat && !flight && pose?.walking && world.hasAttribute("data-greet")) tapKey(world, "KeyQ");
      return;
    }
    if (boat) {
      // keep cruise and sail back distinct if a phone tap arrives just after docking.
      if (action === "tower" && boat.pose.docked) return view.querySelector(".roundtrip").click();
      const code = { reset: "KeyX", camera: "KeyC", plane: "KeyU", interact: "KeyE", events: "KeyR" }[action];
      if (code) tapKey(world, code);
      return;
    }
    if (action === "reset" && !flight) {
      world.querySelector("[data-testid=restart]").click();
      return;
    }
    const code = keys[action];
    if (code) tapKey(world, code);
  }
  function tick(now) {
    if (signal.aborted) return;
    frameId = requestAnimationFrame(tick);
    const { pose, flight, boat } = read();
    if (!pose) return;
    const mode = flight ? "fly" : boat || !pose.walking ? "drive" : "walk";
    const canGreet = mode === "walk" && world.hasAttribute("data-greet");
    const active = enabled();
    menuLabel = (padName || panel.connected) && active ? menu() : null;
    const padFrame = pad.sample(menuLabel ? "menu" : mode, active, canGreet);
    if (padName !== (padFrame?.name || "")) {
      padName = padFrame?.name || "";
      panel.gamepad(padName);
      if (!padName && !panel.connected) clear();
    }
    const device = panel.connected ? "phone" : padName ? "pad" : "";
    if ((view.dataset.controls || "") !== device) {
      if (device) view.dataset.controls = device;
      else delete view.dataset.controls;
      updateHints();
    }
    const dt = Math.min(0.05, Math.max(0, (now - lastDraw) / 1000)) || 0;
    lastDraw = now;
    if (now - lastInput > 350 || !active) phone = null;
    if (padFrame?.action && active) {
      act(padFrame.action);
      if (boat && !read().boat) return;
    }
    if (active && !menuLabel && (padFrame || phone)) {
      const x = phone?.x || padFrame?.x || 0;
      const y = phone?.y || padFrame?.y || 0;
      const pitch = flight ? phone?.pitch || padFrame?.pitch || 0 : 0;
      const brake = !!(phone?.brake || padFrame?.brake);
      const throttle = flight ? phone?.throttle : null;
      const input =
        !boat && (x || y || pitch || brake || throttle != null)
          ? [x.toFixed(3), y.toFixed(3), pitch.toFixed(3), +brake, throttle?.toFixed(3)].join(",")
          : "";
      if (boat) boat.pad(x, y, brake);
      apply(input, !!(phone?.rear || padFrame?.rear));
      const dx = phone?.lookX || padFrame?.lookX || 0;
      const dy = phone?.lookY || padFrame?.lookY || 0;
      if (dx || dy) move(dx * dt * 680, dy * dt * 480);
    } else {
      boat?.pad(0, 0, false);
      apply("", false);
    }
    if (panel.connected && now - lastSend >= 50) {
      lastSend = now;
      const state = snapshot(pose, flight, boat, mode, world, view);
      if (mode === "walk") state.greet = canGreet;
      state.map = chart(now, !!boat);
      state.menu = world.hasAttribute("data-paused") ? "Paused" : menuLabel;
      panel.send(state);
    }
  }

  window.addEventListener(
    "keydown",
    (event) => {
      if (event.repeat || event.metaKey || event.altKey || event.ctrlKey || world.hasAttribute("data-paused")) return;
      if (event.code === "KeyK") panel.toggle();
      else if (event.code === "KeyH" && !panel.open) act("hud");
      else if (event.key === "Escape") world.removeAttribute("data-clean");
    },
    { signal },
  );
  function loseFocus() {
    pad.sample("menu", false);
    clear();
  }
  window.addEventListener("blur", loseFocus, { signal });
  document.addEventListener("visibilitychange", loseFocus, { signal });
  frameId = requestAnimationFrame(tick);
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frameId);
  });
}
