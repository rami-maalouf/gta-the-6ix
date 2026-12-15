import { connect } from "./link.js";

const $ = (selector) => document.querySelector(selector);
const clamp = (n, low = -1) => Math.max(low, Math.min(1, n));
const neutral = () => ({
  x: 0,
  y: 0,
  pitch: 0,
  lookX: 0,
  lookY: 0,
  brake: false,
  rear: false,
  throttle: null,
});
const pointers = new Map();
let state,
  connected = false,
  controls = neutral(),
  timer,
  noticeTimer,
  tilt,
  tiltTimer;
// the standalone lan controller has no access to the hosted artwork.
if (location.pathname === "/controller/") $("#pair").classList.add("hosted");
const link = connect({ onStatus, onState });

function send(action) {
  if (connected) link.send({ ...controls, action });
}

function onStatus(status, message) {
  const [title, hint] = {
    pair: ["Connect to Mac", "Press K in the game, choose Connect phone and enter the six digits here."],
    connecting: ["Connecting…", "Leave the code open on your Mac."],
    connected: ["Connected", "Bring the game to the front on your Mac."],
    expired: ["Code expired", "Press K on your Mac and scan the current QR code."],
    unavailable: [
      "Couldn’t pair",
      location.pathname === "/controller/"
        ? "Press K in the game and scan a fresh code. Keep the game open until your phone connects."
        : "Check that both devices are on the same Wi-Fi. Press K on your Mac and leave Connect phone open while you enter the current code.",
    ],
    disconnected: ["Disconnected", "Press K in the game and scan the new code or enter its six digits."],
  }[status];
  stopInput();
  connected = status === "connected";
  state = null;
  for (const img of document.images) {
    img.removeAttribute("src");
    img.hidden = true;
  }
  $("dialog[open]")?.close();
  $("#pair").hidden = false;
  $("#panel").hidden = true;
  $("#manual").hidden = status === "connecting" || connected;
  $("#pair-title").textContent = title;
  $("#pair-hint").textContent = message || hint;
  $("#code").value = "";
}

// the mac displays two groups of three digits. accept that text from paste and autofill.
$("#code").oninput = ({ target }) => {
  const digits = target.value.replace(/\s/g, "");
  if (digits !== target.value) target.value = digits;
};
$("#pair-form").onsubmit = (event) => {
  event.preventDefault();
  link.pair($("#code").value);
};
$("#disconnect").onclick = () => {
  stopInput();
  link.disconnect();
};

function notice(message) {
  clearTimeout(noticeTimer);
  $("#notice").textContent = message;
  $("#notice").hidden = false;
  noticeTimer = setTimeout(() => ($("#notice").hidden = true), 2600);
}

function showMap(show) {
  $("#chart").hidden = !show;
  $("#instruments").hidden = show;
  $("#toggle-map").setAttribute("aria-pressed", String(show));
}

function openDialog(dialog) {
  stopInput();
  $("dialog[open]")?.close();
  dialog.showModal();
}

$("#options").onclick = () => openDialog($("#settings"));
$("#toggle-map").onclick = () => {
  if (state.mode === "walk") openDialog($("#map-view"));
  else showMap($("#chart").hidden);
};
$("#chart").onclick = () => openDialog($("#map-view"));
for (const button of document.querySelectorAll("[data-close]"))
  button.onclick = () => button.closest("dialog").close();
$("#mac-menu").oncancel = (event) => {
  event.preventDefault();
  send("back");
};
// a second thumb gets no native click while the first holds a pedal or the yoke.
for (const group of ["#flight-rate", "#steering", "#interact", "#greet"]) {
  $(group).onpointerdown = (event) => {
    if (group === "#interact" && !state?.watercraft) return;
    if (event.pointerType === "touch" && !event.isPrimary) event.target.closest("button")?.click();
  };
}
for (const button of document.querySelectorAll("[data-action]")) {
  button.onclick = () => {
    const action = button.dataset.action;
    const dialog = button.closest("dialog");
    if (dialog && dialog !== $("#mac-menu")) dialog.close();
    if (action === "interact" && !state.near)
      return notice(state.mode === "drive" ? "Slow to 5 km/h first" : "Walk closer to your car");
    if (action === "gear" && state.grounded && state.gearDown) return notice("Climb to 15 m to retract");
    if (action === "tower" && state.mode === "fly" && state.speed > 0)
      return notice("Stop first for terminal view");
    if (["plane", "bishop", "pearson", "approach", "reset", "interact"].includes(action)) stopInput();
    send(action);
  };
}

function setText(selector, value) {
  const el = $(selector);
  if (el.textContent !== String(value)) el.textContent = value;
}

function power(fraction) {
  const percent = Math.round(fraction * 100);
  $("#lever").style.setProperty("--power", percent + "%");
  $("#lever").setAttribute("aria-valuenow", percent);
  setText("#power", percent + "%");
}

// the helm shares the drive wheel and pedals. change the displayed actions
// when docking and restore the street controls even if the mode stays "drive".
function helm(sailing, docked) {
  const cruise = sailing && !docked;
  $("#interact").dataset.action = cruise ? "events" : "interact";
  $("#interact use").setAttribute("href", cruise ? "#icon-touch" : "#icon-door");
  if (sailing) setText("#interact span", cruise ? "Cruise" : "Ashore");
  if (!cruise) $("#interact").removeAttribute("aria-pressed");
  $(".plane-switch.street").lastChild.textContent = sailing ? "Street" : "Fly";
  $(".plane-switch.street use").setAttribute("href", sailing ? "#icon-car" : "#icon-plane");
  $("#handbrake").lastChild.textContent = sailing ? "Stop" : "Handbrake";
  $("#gas").lastChild.textContent = sailing ? "Power" : "Gas";
  for (const name of ["bishop", "pearson", "map"])
    $('[data-action="' + name + '"]').hidden = sailing;
  $('#settings [data-action="events"]').hidden = sailing;
  $('[data-action="tower"]').hidden = cruise;
  setText('[data-action="tower"] .street', sailing ? "Sail back" : "Tower view");
  setText('#settings [data-action="reset"]', sailing ? "Reset at dock" : "Restart");
}

function onState(next) {
  if (!connected) return;
  const { mode, menu } = next;
  const sailing = !!next.watercraft;
  const changed = state?.mode !== mode || state?.watercraft !== next.watercraft;
  if (changed || (sailing && state.near !== next.near)) {
    stopInput();
    helm(sailing, next.near);
  }
  if (changed) {
    if (state?.watercraft !== next.watercraft) {
      for (const img of document.images) img.hidden = true;
    }
    $("#pair").hidden = true;
    $("#panel").hidden = false;
    document.body.dataset.mode = mode;
    document.body.dataset.flight = next.flightEnabled;
    document.body.dataset.rail = next.railEnabled;
    if (!sailing) setText("#interact span", mode === "walk" ? "Get in" : "Get out");
    showSteeringMode();
    setText(
      "#help",
      sailing ? "Steer with the wheel or Tilt. Tap Cruise to hold power. Hold Brake to reverse. When docked, tap Ashore or choose Sail back here." : {
        drive: "Drag the wheel sideways or hold your phone steady and tap Tilt to steer. Hold Brake to reverse. Hold Handbrake to slide.",
        walk: "Push the left stick forward and hold Run to speed up. Use the right stick to look around. Tap Say hello near a pedestrian or Get in beside the car.",
        fly: "Slide the throttle up for takeoff. Pull the stick down to climb. Use + and − to change flight time and tap the multiplier for 1×. Hold Brake on final approach through touchdown.",
      }[mode],
    );
    showMap(mode === "walk");
  }
  if (next.crashed && !state?.crashed) {
    stopInput();
    notice("Flight ended. Tap Reset to fly again.");
  }
  if (menu && !state?.menu) openDialog($("#mac-menu"));
  if (menu) setText("#selected", menu);
  else if (state?.menu) $("#mac-menu").close();
  state = next;
  if (mode === "walk") $("#greet").toggleAttribute("hidden", !state.greet);
  const speed = Math.round(state.speed);
  const heading = String(Math.round(state.heading) % 360).padStart(3, "0") + "°";
  setText(
    "#mode",
    sailing ? (state.near ? "Docked" : "At the helm") :
      mode === "fly" ? state.aircraft + " · " + state.airport : mode === "walk" ? "On foot" : "Driving",
  );
  setText("#place", state.crashed ? "Flight ended" : state.location || "Connected");
  setText("#hud", state.hud ? "Hide Mac HUD" : "Show Mac HUD");
  setText(
    "#map-caption",
    heading + " · " + speed + " km/h" + (mode === "fly" ? " · " + Math.round(state.altitude) + " m" : ""),
  );
  if (state.map) {
    for (const img of document.images) {
      img.src = state.map;
      img.hidden = false;
    }
  }
  if (mode === "drive") {
    setText("#speed", speed);
    setText("#drive-gear", sailing || state.gear === "R" ? state.gear : "D" + state.gear);
    setText("#rpm", sailing ? Math.round(state.throttle * 100) + "% power" : Math.round(state.RPM / 10) * 10 + " RPM");
    $("#rev").style.strokeDashoffset = 100 - 100 * clamp(sailing ? state.throttle : state.RPM / 7400, 0);
    if (sailing && !state.near) $("#interact").ariaPressed = String(state.cruise);
  } else if (mode === "fly") {
    setText("#heading", heading);
    setText("#climb", (state.verticalSpeed > 0.05 ? "+" : "") + state.verticalSpeed.toFixed(1) + " m/s");
    setText("#altitude", Math.round(state.altitude));
    setText("#airspeed", speed);
    setText("#gear", state.gearDown ? "Gear down" : "Gear up");
    const rate = state.flightRate || 1;
    setText("#rate", rate + "×");
    setText("#flight-rate small", rate === 1 ? "Time" : "Tap for 1×");
    $('[data-action="normal"]').disabled = rate === 1;
    $('[data-action="slower"]').disabled = rate === 1;
    $('[data-action="faster"]').disabled = !state.canFastForward || rate >= 20;
    $("#bank").style.transform = "rotate(" + -state.bank + "rad)";
    $("#pitch").style.transform = "translateY(" + state.pitch * 50 + "%)";
    if (controls.throttle == null) power(state.throttle);
  }
}

// independent pointer capture lets either thumb change controls without interrupting the other.
function hold(selector, update) {
  const element = $(selector);
  element.onpointerdown = (event) => {
    if (event.button !== 0 || [...pointers.values()].some((p) => p.element === element)) return;
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { element, start: event });
    element.classList.add("active");
    update(event, event);
    repeat();
    send();
  };
  element.onpointermove = (event) => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    update(event, pointer.start);
    send();
  };
  element.onpointerup =
    element.onpointercancel =
    element.onlostpointercapture =
      (event) => {
        if (!pointers.delete(event.pointerId)) return;
        element.classList.remove("active");
        update(null);
        repeat();
        send();
      };
}

function repeat() {
  if (pointers.size || tilt) timer ??= setInterval(send, 50);
  else {
    clearInterval(timer);
    timer = null;
  }
}

function drawStick(selector, x, y) {
  const scale = 69 / Math.max(1, Math.hypot(x, y));
  $(selector).style.transform = "translate(" + x * scale + "%," + y * scale + "%)";
}

function steer(x, y = 0) {
  controls.x = x;
  if (state?.mode === "walk") controls.y = y;
  if (state?.mode === "fly") controls.pitch = -y;
  $("#wheel svg").style.transform = "rotate(" + x * 117 + "deg)";
  $("#wheel").setAttribute("aria-valuenow", Math.round(x * 100));
  drawStick("#stick b", x, -y);
}

function stopInput() {
  for (const { element } of pointers.values()) element.classList.remove("active");
  pointers.clear();
  controls = neutral();
  $("#look b").style.transform = "";
  disableTilt();
}

hold("#wheel", (event, start) => {
  if (tilt) disableTilt();
  steer(event ? clamp((event.clientX - start.clientX) / ($("#wheel").clientWidth * 0.4)) : 0);
});

function stick(selector, move) {
  hold(selector, (event, start) => {
    if (!event) return move(0, 0);
    const radius = Math.min(68, $(selector).clientWidth * 0.29);
    move(clamp((event.clientX - start.clientX) / radius), clamp((event.clientY - start.clientY) / radius));
  });
}
stick("#stick", (x, y) => {
  if (tilt) disableTilt();
  steer(x, -y);
});
for (const id of ["#instruments", "#look"]) {
  stick(id, (x, y) => {
    controls.lookX = x;
    controls.lookY = y;
    drawStick("#look b", x, y);
  });
}
for (const id of ["#gas", "#reverse"]) {
  hold(id, () => {
    controls.y = $("#reverse").classList.contains("active") ? -1 : +$("#gas").classList.contains("active");
  });
}
hold("#rear-view", (event) => (controls.rear = !!event));
for (const id of ["#handbrake", "#landing-brake", "#run"])
  hold(id, (event) => (controls.brake = !!event));
hold("#lever", (event) => {
  if (!event) {
    controls.throttle = null;
    return;
  }
  const rect = $(".track").getBoundingClientRect();
  controls.throttle = clamp((rect.bottom - event.clientY) / rect.height, 0);
  power(controls.throttle);
});

function showSteeringMode() {
  const flying = document.body.dataset.mode === "fly";
  $("#touch").setAttribute("aria-pressed", String(!tilt));
  $("#tilt").setAttribute("aria-pressed", String(!!tilt));
  let hint = flying ? "Pull to climb" : "Drag to steer";
  if (tilt) hint = tilt.x == null ? "Hold steady…" : flying ? "Tilt to fly" : "Tilt to steer";
  setText("#steering-hint", hint);
}

function disableTilt() {
  tilt = null;
  clearTimeout(tiltTimer);
  window.removeEventListener("deviceorientation", orientation);
  $("#notice").hidden = true;
  showSteeringMode();
  steer(0);
  repeat();
  send();
}
$("#touch").onclick = () => {
  if (tilt) disableTilt();
};
$("#tilt").onclick = async () => {
  if (tilt) return;
  if ($("#wheel.active, #stick.active")) return notice("Lift your steering thumb to switch to tilt.");
  if (!window.isSecureContext) return notice("Tilt needs HTTPS. Touch controls are still available.");
  if (!window.DeviceOrientationEvent) return notice("This browser can’t read motion. Use Touch instead.");
  $("#notice").hidden = true;
  const calibration = {};
  tilt = calibration;
  showSteeringMode();
  try {
    const permission = await DeviceOrientationEvent.requestPermission?.();
    if (tilt !== calibration) return;
    if (permission && permission !== "granted") {
      disableTilt();
      return notice("Allow motion access to use Tilt. Touch is still on.");
    }
  } catch {
    if (tilt !== calibration) return;
    disableTilt();
    return notice("Motion access unavailable. Touch is still on.");
  }
  window.addEventListener("deviceorientation", orientation);
  tiltTimer = setTimeout(() => {
    disableTilt();
    notice("No motion detected. Switched back to Touch.");
  }, 3000);
};

// project gravity onto screen axes so calibration works in either landscape orientation.
function orientation(event) {
  if (!tilt || event.beta == null || event.gamma == null) return;
  const rad = Math.PI / 180;
  const angle = (screen.orientation?.angle ?? window.orientation ?? 0) * rad;
  const across = Math.sin(event.gamma * rad) * Math.cos(event.beta * rad);
  const along = Math.sin(event.beta * rad);
  const x = across * Math.cos(angle) + along * Math.sin(angle);
  const y = along * Math.cos(angle) - across * Math.sin(angle);
  if (tilt.x == null) {
    clearTimeout(tiltTimer);
    tilt = { x, y };
    showSteeringMode();
    repeat();
  }
  const range = state.mode === "drive" ? 0.42 : 0.37;
  const axis = (delta) => Math.sign(delta) * clamp((Math.abs(delta) - 0.04) / range, 0);
  steer(axis(x - tilt.x), -axis(y - tilt.y));
  send();
}
for (const event of ["pagehide", "blur", "orientationchange"]) window.addEventListener(event, stopInput);
document.addEventListener("visibilitychange", stopInput);
