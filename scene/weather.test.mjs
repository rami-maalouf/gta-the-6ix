import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { snowTracks, wheelPaths } from "../deck/snow-tracks.js";
import { place } from "../deck/location.js";
import { createWeather } from "../deck/weather.js";

const road = {
  points: [
    [0, -40],
    [0, 0],
    [40, 0],
  ],
  one: false,
  width: 14.4,
};

test("snow grooves follow the lane count, curve and tyre spacing", () => {
  const tracks = wheelPaths(road);
  expect(tracks).toHaveLength(8);
  for (let i = 0; i < tracks.length; i += 2) {
    const [left, right] = tracks.slice(i, i + 2);
    for (let j = 0; j < 3; j++) {
      expect(Math.hypot(left[j][0] - right[j][0], left[j][1] - right[j][1])).toBeCloseTo(1.58);
      const [x, z] = road.points[j];
      expect(Math.hypot(left[j][0] - x, left[j][1] - z)).toBeLessThan(road.width / 2);
    }
    expect(left[2][1]).toBeCloseTo(-left[0][0]);
  }
  expect(wheelPaths({ ...road, one: true, width: 3.6 })).toHaveLength(2);
  expect(wheelPaths({ ...road, one: true, width: 10.8 })).toHaveLength(6);
  expect(wheelPaths({ ...road, width: 9 })).toHaveLength(4);
});

// record the actual paths passed to the browser without a graphics context.
function withCanvas(run) {
  const previous = globalThis.document;
  const ctx = {
    line: [],
    setTransform() {},
    fillRect() {},
    beginPath() {
      this.line = [];
    },
    moveTo(x, z) {
      this.line.push(["move", x, z]);
    },
    lineTo(x, z) {
      this.line.push(["line", x, z]);
    },
    stroke() {},
  };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  try {
    run(ctx);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

test("snow tiles retain lanes crossing a boundary and clear on distant roads", () => {
  withCanvas((ctx) => {
    const streets = [
      { ...road, points: [[-150, -20], [300, -20]] },
      // Its centreline sits beyond the tile. The tyres on the near side
      // extend back into the padded area used by the first cell.
      { ...road, points: [[146, 0], [146, 20]] },
    ];
    const tile = snowTracks(streets, 512);
    const camera = new T.PerspectiveCamera();
    let submitted;
    ctx.stroke = function () {
      if (this.strokeStyle === "#290000") submitted = this.line;
    };
    for (const x of [0, 64, -0.5, 1000, 0]) {
      camera.position.x = x;
      tile.reset();
      tile.update(camera, null, 1 / 60);
      const left = Math.floor(x / 64) * 64;
      const expected = streets.flatMap(wheelPaths)
        .filter(([[a], [b]]) => Math.max(a, b) >= left - 80 && Math.min(a, b) < left + 144)
        .flatMap(([start, end]) => [["move", ...start], ["line", ...end]]);
      expect(submitted).toEqual(expected);
    }
    tile.map.dispose();
  });
});

test("fresh tracks stop at teleports, stay put at rest and disappear after thaw", () => {
  withCanvas((ctx) => {
    const tile = snowTracks([road], 512);
    const camera = new T.PerspectiveCamera();
    const drive = (z) => tile.update(camera, { carX: 3, carZ: z, carHeading: 0 }, 0.1);
    drive(-2);
    drive(-3);
    const version = tile.map.version;
    for (let i = 0; i < 10; i++) drive(-3);
    expect(tile.map.version).toBe(version);
    expect(ctx.line.map((p) => p[0])).toEqual(["move", "line", "move", "line"]);
    expect(ctx.line[0][1]).toBeCloseTo(2.2);
    expect(ctx.line[2][1]).toBeCloseTo(3.8);
    drive(52);
    expect(ctx.line.map((p) => p[0])).toEqual(["move", "line", "move", "move", "line", "move"]);
    tile.reset();
    tile.update(camera, { spectating: true }, 0.1);
    expect(ctx.line).toEqual([]);
    tile.map.dispose();
  });
});

test("night flights climb out of storms and descend back into them even without 3d clouds", () => {
  withCanvas(() => {
    const scene = new T.Scene();
    scene.add(new T.DirectionalLight(), new T.HemisphereLight());
    scene.fog = new T.FogExp2(0x1d2c47, 0.00018);
    const camera = new T.PerspectiveCamera();
    const weather = createWeather(scene, { domElement: { clientWidth: 390 } }, { roads: [] });
    const precipitation = scene.getObjectByName("precipitation");
    const density = (y, kind = "clear") => {
      camera.position.y = y;
      weather.update(camera, 1 / 60, kind, 23, { y }, null);
      return scene.fog.density;
    };
    const original = place.regional;
    try {
      place.regional = true;
      const runway = density(0);
      const coast = density(510);
      expect(coast).toBeLessThan(runway);
      const cruise = density(2500);
      expect(cruise).toBeLessThan(coast);
      for (const storm of ["overcast", "rain", "snow"]) {
        const below = density(0, storm);
        expect(below).toBeGreaterThan(runway);
        expect(precipitation.visible).toBe(storm !== "overcast");
        const inside = density(285, storm);
        expect(inside).toBeLessThan(below);
        expect(inside).toBeGreaterThan(coast);
        expect(density(2500, storm)).toBeCloseTo(cruise, 10);
        expect(precipitation.visible).toBeFalse();
        expect(density(0, storm)).toBe(below);
        expect(precipitation.visible).toBe(storm !== "overcast");
        expect(density(510)).toBe(coast);
      }
      expect(density(0)).toBe(runway);
    } finally {
      if (original === undefined) delete place.regional;
      else place.regional = original;
      weather.dispose();
    }
  });
});

test("changing weather respects the clock's lighting, composes with streetlamps and releases resources", () => {
  withCanvas(() => {
    const scene = new T.Scene();
    const sun = new T.DirectionalLight(0xffe8c7, 4.2);
    const ambient = new T.HemisphereLight(0xcce0ff, 0xb3a798, 0.43);
    scene.fog = new T.FogExp2(0xc5d7e8, 0.00115);
    scene.environmentIntensity = 0.48;
    const road = new T.MeshStandardMaterial({ name: "asphalt" });
    const lamp = (shader) => {
      shader.uniforms.lamp = { value: 1 };
    };
    road.onBeforeCompile = lamp;
    const street = new T.Mesh(new T.PlaneGeometry(3, 30), road);
    scene.add(sun, ambient, street);
    const weather = createWeather(scene, { domElement: { clientWidth: 390 } }, { roads: [] });
    const precipitation = scene.getObjectByName("precipitation");
    const shader = {
      uniforms: {},
      vertexShader: "#include <project_vertex>",
      fragmentShader: "#include <normal_fragment_maps>",
    };
    road.onBeforeCompile(shader);
    expect(shader.uniforms.lamp.value).toBe(1);
    const camera = new T.PerspectiveCamera();
    const change = (kind, hour = 15) => weather.update(camera, 1 / 60, kind, hour, null, null);
    expect(change("snow")).toBe(true);
    const winterSun = sun.intensity;
    expect(winterSun).toBeLessThan(4.2);
    expect(shader.uniforms.snow.value).toBe(1);
    expect(precipitation.visible).toBe(true);
    for (let i = 0; i < 120; i++) change("snow");
    expect(sun.intensity).toBe(winterSun);
    expect(change("rain")).toBe(true);
    expect(shader.uniforms.snow.value).toBe(0);
    expect(shader.uniforms.rain.value).toBe(1);
    expect(change("overcast")).toBe(false);
    expect(precipitation.visible).toBe(false);
    expect(change("clear")).toBe(false);
    expect([sun.intensity, ambient.intensity, scene.fog.density, scene.environmentIntensity]).toEqual([
      4.2, 0.43, 0.00115, 0.48,
    ]);
    expect(scene.fog.color.getHex()).toBe(0xc5d7e8);
    sun.intensity = 0;
    scene.environmentIntensity = 0.073;
    change("snow", 23);
    expect(sun.intensity).toBe(0);
    weather.dispose();
    expect(scene.environmentIntensity).toBe(0.073);
    expect(scene.getObjectByName("precipitation")).toBeUndefined();
    expect(road.onBeforeCompile).toBe(lamp);
    road.dispose();
    street.geometry.dispose();
  });
});

test("a climb clears precipitation without drying the roads and descending restores the storm", async () => {
  const scene = new T.Scene();
  const sun = new T.DirectionalLight(0xffffff, 4);
  const sky = new T.Mesh(new T.BoxGeometry(), new T.ShaderMaterial({
    uniforms: { daylight: { value: 1 }, twilight: { value: 0 }, sunDirection: { value: new T.Vector3(0, 1, 0) } },
  }));
  sky.name = place.key + "-sky";
  scene.add(sun, new T.HemisphereLight(), sky);
  scene.fog = new T.FogExp2(0xc5d7e8, 0.00018);
  const camera = new T.PerspectiveCamera();
  let target = null, draws = 0, weather;
  const renderer = {
    isWebGLRenderer: true,
    domElement: { clientWidth: 390, width: 390, height: 844 },
    getRenderTarget: () => target,
    setRenderTarget: t => { target = t; },
    compile() {},
    render() { draws++; },
  };
  withCanvas(() => { weather = createWeather(scene, renderer, { roads: [] }); });
  const rain = scene.getObjectByName("precipitation");
  const frame = (y, kind = "rain") => {
    camera.position.y = y;
    weather.update(camera, 1 / 60, kind, 14, { x: 0, y, z: 0 }, null);
  };
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = () => {
    requests++;
    return Promise.resolve(new Response(Bun.file(new URL("../deck/materials/flight-clouds.bin.gz", import.meta.url))));
  };
  try {
    for (let i = 0; i < 60; i++) frame(400, "clear");
    expect(requests).toBe(0);
    frame(0);
    const wet = sun.intensity;
    const count = rain.count;
    for (let i = 0; i < 100 && !scene.getObjectByName("flight-clouds"); i++) {
      for (let j = 0; j < 10; j++) frame(0);
      await Bun.sleep(1);
    }
    const clouds = scene.getObjectByName("flight-clouds");
    expect(clouds).toBeDefined();
    expect(requests).toBe(1);
    expect(draws).toBe(0);
    for (let i = 0; i < 60; i++) frame(420);
    expect(clouds.visible).toBe(true);
    expect(target).toBeNull();
    expect(rain.visible).toBe(false);
    expect(rain.material.uniforms.rain.value).toBe(1);
    expect(sun.intensity).toBe(4);
    frame(285);
    expect(rain.count).toBeGreaterThan(0);
    expect(rain.count).toBeLessThan(count);
    frame(50);
    expect(clouds.visible).toBe(false);
    expect(sun.intensity).toBe(wet);
    expect(rain.count).toBe(count);
    let disposed = false;
    clouds.material.addEventListener("dispose", () => { disposed = true; });
    weather.update(camera, 1 / 60, "rain", 14, null, null);
    expect(disposed).toBe(true);
    expect(scene.getObjectByName("flight-clouds")).toBeUndefined();
  } finally {
    globalThis.fetch = originalFetch;
    weather.dispose();
    sky.material.dispose();
    sky.geometry.dispose();
  }
});
