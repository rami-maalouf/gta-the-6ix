// dispatch contract actions so the simulation owns both the pose and the grip.
function input(id, value) {
  const field = document.querySelector('[data-testid="' + id + '"]');
  if (typeof value === "boolean") field.checked = value;
  else field.value = value;
  field.dispatchEvent(new Event(typeof value === "boolean" ? "change" : "input", { bubbles: true }));
}

export function setRoadWeather(kind) {
  input("road-weather", kind);
}

export function setController(frame) {
  input("controller-input", frame);
}

// send a one-shot command through the same path as a physical key.
export function tapKey(world, code) {
  const key = { BracketLeft: "[", BracketRight: "]" }[code] ?? code.replace(/^(Key|Digit)/, "").toLowerCase();
  const options = { code, key, bubbles: true, cancelable: true };
  world.dispatchEvent(new KeyboardEvent("keydown", options));
  world.dispatchEvent(new KeyboardEvent("keyup", options));
}

export function startGrid(pose, hold = false) {
  const grid = pose ? [pose.x, pose.z, pose.heading].join(",") : "";
  input(hold ? "race-grid-held" : "race-grid", grid);
}

export function setGridHold(hold) {
  input("grid-hold", hold);
}

export function setPaused(paused) {
  input("game-pause", paused);
}

export function selectVehicle(model) {
  input("vehicle-input", model);
}

export function trafficImpact(contact) {
  input("traffic-input", contact);
}
let request = 0;
export function visitRoom(room) {
  input("place-input", room + "," + ++request);
}

export function journey(...args) {
  input("journey-input", [++request, ...args].join(","));
}
