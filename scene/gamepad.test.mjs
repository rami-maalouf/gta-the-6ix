import { expect, test } from "bun:test";
import { createGamepad } from "../deck/gamepad.js";

function standardPad(index = 0) {
  return {
    id: "Controller " + index,
    index,
    mapping: "standard",
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  };
}

function setup() {
  const pad = standardPad();
  const { sample } = createGamepad(() => [pad]);
  sample("drive");
  return { pad, sample };
}

test("steering and triggers are independent, proportional and ignore drift", () => {
  const { pad, sample } = setup();
  pad.axes = [0.1, -1, 0.01, -0.09];
  pad.buttons[7].value = 0.03;
  expect(sample("drive")).toMatchObject({ x: 0, y: 0, pitch: 0, lookX: 0, lookY: 0, throttle: null });
  pad.axes = [0.57, -1, -1, 0.57];
  pad.buttons[7].value = 0.52;
  const driving = sample("drive");
  expect(driving.x).toBeCloseTo(0.5);
  expect(driving.y).toBeCloseTo(0.5);
  expect(driving.lookX).toBe(-1);
  expect(driving.lookY).toBeCloseTo(0.5);
  pad.buttons[7].value = 0;
  pad.buttons[6].value = 1;
  pad.buttons[0].pressed = true;
  pad.buttons[4].pressed = true;
  expect(sample("drive")).toMatchObject({ y: -1, brake: true, rear: true });
  expect(sample("drive")).toMatchObject({ y: -1, brake: true, rear: true });
});

test("walking uses stick up to advance, flying uses pull back to climb and triggers for power", () => {
  const { pad, sample } = setup();
  pad.axes = [-1, -1, 0, 0];
  expect(sample("walk")).toMatchObject({ x: -1, y: 1, pitch: 0 });
  pad.axes[1] = 1;
  pad.buttons[7].value = 1;
  expect(sample("walk").y).toBe(-1);
  expect(sample("fly")).toMatchObject({ x: 0, y: 0, pitch: 0 });
  pad.axes = [0, 0, 0, 0];
  pad.buttons[7].value = 0;
  sample("fly");
  pad.axes = [-1, 1, 0, 0];
  pad.buttons[7].value = 1;
  expect(sample("fly")).toMatchObject({ x: -1, y: 1, pitch: 1, throttle: null });
  pad.axes[1] = -1;
  pad.buttons[7].value = 0;
  expect(sample("fly")).toMatchObject({ y: 0, pitch: -1 });
  pad.buttons[6].value = 1;
  expect(sample("fly").y).toBe(-1);
});

test("hold A to run and tap X to greet only while someone is in reach", () => {
  const { pad, sample } = setup();
  pad.axes[1] = -1;
  pad.buttons[0].pressed = true;
  pad.buttons[2].pressed = true;
  expect(sample("walk", true, true)).toMatchObject({ y: 1, brake: true, action: "greet" });
  expect(sample("walk")).toMatchObject({ brake: true, action: undefined });
  pad.buttons[2].pressed = false;
  sample("walk");
  pad.buttons[2].pressed = true;
  expect(sample("walk").action).toBe("tower");
  expect(sample("walk", false, true)).toMatchObject({ y: 0, brake: false, action: undefined });
  expect(sample("walk", true, true)).toMatchObject({ y: 0, brake: false, action: undefined });
  pad.buttons[2].pressed = false;
  sample("drive");
  pad.buttons[2].pressed = true;
  expect(sample("drive", true, true)).toMatchObject({ brake: false, action: "tower" });
});

test("menus capture d-pad, stick, select and back without driving or leaking a button on exit", () => {
  const { pad, sample } = setup();
  pad.axes = [1, -0.8, 1, 1];
  pad.buttons[7].value = 1;
  expect(sample("menu")).toMatchObject({ x: 0, y: 0, lookX: 0, lookY: 0, action: "prev" });
  for (const vertical of [-0.55, -0.68, -0.42, 0]) {
    pad.axes[1] = vertical;
    expect(sample("menu").action).toBeUndefined();
  }
  pad.axes[1] = 0.75;
  expect(sample("menu").action).toBe("next");
  pad.axes[1] = 0;
  for (const [index, action] of [
    [12, "prev"],
    [14, "prev"],
    [13, "next"],
    [15, "next"],
    [0, "select"],
    [8, "back"],
    [9, "back"],
  ]) {
    pad.buttons[index].pressed = true;
    expect(sample("menu").action).toBe(action);
    expect(sample("menu").action).toBeUndefined();
    pad.buttons[index].pressed = false;
    sample("menu");
  }
  pad.buttons[1].pressed = true;
  expect(sample("menu").action).toBe("back");
  const resumed = sample("fly");
  expect(resumed).toMatchObject({ x: 0, y: 0, lookX: 0, lookY: 0, brake: false });
  expect(resumed.action).toBeUndefined();
  pad.buttons[6].value = 1;
  expect(sample("fly").y).toBe(-1);
});

test("one shot controls fire only on press, including across mode transitions", () => {
  const { pad, sample } = setup();
  pad.buttons[1].pressed = true;
  expect(sample("drive").action).toBe("plane");
  expect(sample("drive").action).toBeUndefined();
  expect(sample("fly").brake).toBe(false);
  pad.buttons[1].pressed = false;
  sample("fly");
  pad.buttons[1].pressed = true;
  expect(sample("fly").brake).toBe(true);
  expect(sample("fly").brake).toBe(true);
  pad.buttons[1].pressed = false;
  pad.buttons[0].pressed = true;
  expect(sample("fly").action).toBe("gear");
  expect(sample("fly").action).toBeUndefined();
  expect(sample("drive").brake).toBe(false);
});

test("camera, airport and navigation shortcuts match the help layout", () => {
  const { pad, sample } = setup();
  for (const [mode, index, action] of [
    ["drive", 2, "tower"],
    ["walk", 3, "interact"],
    ["drive", 3, "interact"],
    ["drive", 9, "events"],
    ["walk", 10, "transit"],
    ["drive", 14, "bishop"],
    ["fly", 15, "pearson"],
    ["fly", 5, "camera"],
    ["fly", 8, "map"],
    ["fly", 9, "faster"],
    ["fly", 10, "normal"],
    ["fly", 11, "hud"],
    ["fly", 12, "approach"],
    ["fly", 13, "reset"],
    ["fly", 3, "plane"],
  ]) {
    pad.buttons[index].pressed = true;
    expect(sample(mode).action).toBe(action);
    expect(sample(mode).action).toBeUndefined();
    pad.buttons[index].pressed = false;
    expect(sample(mode).action).toBeUndefined();
  }
});

test("loss of focus releases controls and resuming requires held controls to be released", () => {
  const { pad, sample } = setup();
  pad.axes[0] = 1;
  pad.buttons[7].value = 1;
  pad.buttons[0].pressed = true;
  pad.buttons[5].pressed = true;
  const idle = sample("drive", false);
  expect(idle).toMatchObject({ x: 0, y: 0, brake: false });
  expect(idle.action).toBeUndefined();
  expect(sample("drive")).toEqual(idle);
  pad.axes[0] = 0;
  pad.buttons[7].value = 0;
  pad.buttons[0].pressed = false;
  pad.buttons[5].pressed = false;
  expect(sample("drive")).toEqual(idle);
  pad.buttons[7].value = 1;
  pad.buttons[5].pressed = true;
  expect(sample("drive")).toMatchObject({ y: 1, action: "camera" });
});

test("polling handles empty slots, denied permissions, disconnect and replacement without phantom actions", () => {
  const pads = [null, { ...standardPad(1), mapping: "" }];
  let denied = true;
  const { sample } = createGamepad(() => {
    if (denied) throw new DOMException("blocked", "SecurityError");
    return pads;
  });
  expect(sample("drive")).toBeNull();
  denied = false;
  expect(sample("drive")).toBeNull();
  pads[2] = standardPad(2);
  pads[2].buttons[13].pressed = true;
  expect(sample("drive").action).toBeUndefined();
  pads[0] = standardPad();
  expect(sample("drive").name).toBe("Controller 2");
  pads[2].connected = false;
  expect(sample("drive").name).toBe("Controller 0");
  pads[0] = null;
  expect(sample("drive")).toBeNull();
});
