// the browser's standard layout, named by xbox button position.
const common = {
  x: "tower",
  rb: "camera",
  view: "map",
  rs: "hud",
  down: "reset",
  left: "bishop",
  right: "pearson",
};
const street = { ...common, b: "plane", y: "interact", menu: "events", ls: "transit" };
const greeting = { ...street, x: "greet" };
const flight = { ...common, a: "gear", y: "plane", up: "approach", menu: "faster", ls: "normal" };
const menu = {
  a: "select",
  b: "back",
  view: "back",
  menu: "back",
  up: "prev",
  down: "next",
  left: "prev",
  right: "next",
  stickUp: "prev",
  stickDown: "next",
};

function axis(value, deadZone = 0.14) {
  if (!Number.isFinite(value) || Math.abs(value) <= deadZone) return 0;
  const travel = (Math.min(1, Math.abs(value)) - deadZone) / (1 - deadZone);
  return Math.sign(value) * travel;
}

function trigger(button) {
  return axis(button?.value ?? (button?.pressed ? 1 : 0), 0.04);
}

function snapshot({ buttons, axes }, previous) {
  const pressed = (i) => !!buttons[i]?.pressed;
  return {
    a: pressed(0),
    b: pressed(1),
    x: pressed(2),
    y: pressed(3),
    lb: pressed(4),
    rb: pressed(5),
    lt: trigger(buttons[6]),
    rt: trigger(buttons[7]),
    view: pressed(8),
    menu: pressed(9),
    ls: pressed(10),
    rs: pressed(11),
    up: pressed(12),
    down: pressed(13),
    left: pressed(14),
    right: pressed(15),
    horizontal: axis(axes[0]),
    vertical: axis(axes[1]),
    lookX: axis(axes[2]),
    lookY: axis(axes[3]),
    // a deliberate tilt moves once, even if the stick trembles at the threshold.
    stickUp: axes[1] < (previous.stickUp ? -0.3 : -0.6),
    stickDown: axes[1] > (previous.stickDown ? 0.3 : 0.6),
  };
}

function standard(pad) {
  return pad?.connected && pad.mapping === "standard";
}

export function createGamepad(read = () => navigator.getGamepads?.()) {
  let current = null;
  let previousMode;
  const previous = {};
  const blocked = new Set();

  function sample(mode, enabled = true, canGreet = false) {
    let pads;
    try {
      pads = read();
    } catch {
      // embedded pages can be denied access to the gamepad api.
    }
    const active = pads?.[current?.index];
    const pad = standard(active) ? active : pads?.find(standard);
    if (!pad) {
      current = null;
      return null;
    }

    const fresh = pad.index !== current?.index || pad.id !== current?.id;
    if (fresh) blocked.clear();
    const input = snapshot(pad, previous);
    const flying = mode === "fly";
    const navigating = mode === "menu";
    const actions = navigating ? menu : flying ? flight : mode === "walk" && canGreet ? greeting : street;
    let action;
    for (const key in input) {
      const value = input[key];
      const held = !fresh && previous[key];
      // never reuse a wake-up press, a modal input or a held control in a new mode.
      if (!value) blocked.delete(key);
      else if (!enabled || (fresh && typeof value === "boolean") || (held && mode !== previousMode)) {
        blocked.add(key);
      }
      previous[key] = value;
      if (blocked.has(key)) input[key] = 0;
      else if (value && !held) action ??= actions[key];
    }
    previousMode = mode;
    current = pad;

    const forward = mode === "walk" ? -input.vertical || 0 : input.rt - input.lt;
    return {
      name: pad.id || "Gamepad",
      x: navigating ? 0 : input.horizontal,
      y: navigating ? 0 : forward,
      pitch: flying ? input.vertical : 0,
      lookX: navigating ? 0 : input.lookX,
      lookY: navigating ? 0 : input.lookY,
      brake: !navigating && !!(flying ? input.b : input.a),
      rear: !navigating && !!input.lb,
      throttle: null,
      action,
    };
  }

  return { sample };
}
