const axes = ["x", "y", "pitch", "lookX", "lookY"];
const keys = new Set([...axes, "brake", "rear", "throttle", "action"]);
const actions = new Set([
  "interact",
  "greet",
  "plane",
  "bishop",
  "pearson",
  "gear",
  "reset",
  "approach",
  "faster",
  "slower",
  "normal",
  "camera",
  "map",
  "events",
  "tower",
  "transit",
  "hud",
  "prev",
  "next",
  "select",
  "back",
]);

export function validFrame(frame) {
  return (
    frame &&
    Object.keys(frame).every((key) => keys.has(key)) &&
    axes.every((key) => Number.isFinite(frame[key]) && Math.abs(frame[key]) <= 1) &&
    typeof frame.brake === "boolean" &&
    typeof frame.rear === "boolean" &&
    (frame.throttle == null ||
      (Number.isFinite(frame.throttle) && frame.throttle >= 0 && frame.throttle <= 1)) &&
    (frame.action == null || actions.has(frame.action))
  );
}
