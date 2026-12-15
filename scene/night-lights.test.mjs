import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { attachTowerLighting } from "../deck/cn-tower.js";
import { skyName, sunlight } from "../deck/time.js";
import { horizon } from "../deck/horizon.js";
import { createAerialLights } from "../deck/aerial-lights.js";
import { attachNightWindows } from "../deck/night-windows.js";
import { flightSurvey } from "./editions/world/lamp-layout.js";

test("the aerial light cache loads only on night flights and can cross the country and return", () => {
  const scene = new T.Scene();
  let loads = 0;
  const lights = createAerialLights(scene, (register) => {
    loads++;
    for (const x of [0, -60367]) register(x, 0, (emit) => emit(x, 14, 0, 2));
  });
  const group = scene.getObjectByName("flight lights");
  const beirut = { x: 0, z: 0 };
  lights.update(beirut, 0);
  lights.update(null, 1);
  expect(loads).toBe(0);
  expect(group.visible).toBeFalse();
  lights.update(beirut, 1);
  expect(group.children.length).toBe(1);
  const first = group.children[0];
  expect(first.isPoints).toBeTrue();
  let disposed = false;
  first.geometry.addEventListener("dispose", () => (disposed = true));
  lights.update({ x: -60367, z: 0 }, 0.4);
  expect(disposed).toBeTrue();
  expect(group.children.length).toBe(1);
  expect(group.children[0].geometry.attributes.position.getX(0)).toBe(-60367);
  expect(group.children[0].material.uniforms.night.value).toBe(0.4);
  lights.update(beirut, 1);
  expect(group.children[0].geometry.attributes.radiance.array).toEqual(
    first.geometry.attributes.radiance.array,
  );
  expect(loads).toBe(1);
  lights.update(null, 1);
  expect(group.visible).toBeFalse();
  lights.dispose();
  expect(scene.children.length).toBe(0);
});

test("the flight layer reschedules when a deferred survey arrives without moving the plane", async () => {
  const scene = new T.Scene();
  const pose = { x: 200, z: 1500 };
  const lights = createAerialLights(scene, async (register) => {
    await Promise.resolve();
    register(200, 1500, (emit) => emit(200, 9, 1500, 1));
  });
  lights.update(pose, 1);
  expect(scene.children[0].children.length).toBe(0);
  await Bun.sleep(0);
  lights.update(pose, 1);
  expect(scene.children[0].children.length).toBe(1);
  lights.dispose();
});

test("flight lights follow elevated roads and avoid tunnels, dark lanes and the detailed core", () => {
  const roads = [
    ["Bridge", 12, 1, false, [0, 0, 380, 0]],
    ["Tunnel", 12, -1, false, [0, 30, 380, 30]],
    ["Lane", 5.6, 0, false, [0, 60, 380, 60]],
  ];
  const chunk = { i: 0, j: 0, refs: [0, 0, 1, 0, 2, 0], blocks: [[190, 103, 18, 10, 50, 0]] };
  const index = { chunks: new Map([[0, chunk]]), gap: (x) => x - 76, rise: () => 6 };
  const points = [];
  flightSurvey(
    { roads },
    index,
    (x) => 100 + x / 20,
    (x, z, load) => {
      load((...args) => points.push(args));
    },
  );
  expect(points.length).toBe(9);
  for (const [x, y, z, type, ground] of points.slice(0, -1)) {
    expect(ground).toBeCloseTo(100 + x / 20);
    expect(x).toBeGreaterThan(76);
    expect(y).toBeCloseTo(100 + x / 20 + 6 + 9);
    expect(z).toBe(0);
    expect(type).toBeLessThan(4);
  }
  const [, floor, z, type, ground] = points.at(-1);
  expect(ground).toBeCloseTo(109.5);
  expect(type).toBeGreaterThanOrEqual(4);
  expect(z).toBe(103);
  expect(floor).toBeCloseTo(109.5 + 50 * 0.68);
});

test("street-facing windows follow the slope while tall towers retain their ground elevation", () => {
  const scene = new T.Scene();
  const chunk = {
    i: 0,
    j: 0,
    refs: [],
    blocks: [[0, 0, 24, 16, 480, 0]],
    homes: [[320, 100, 10, 12, 10, Math.PI / 2]],
  };
  const roads = { chunks: new Map([[0, chunk]]) };
  const lights = createAerialLights(scene, (register) => flightSurvey({}, roads, (x) => x, register));
  lights.update({ x: 0, z: 0 }, 1);
  const { position, radiance } = scene.getObjectByName("flight lights").children[0].geometry.attributes;
  expect(position.count).toBe(2);
  expect(radiance.getW(0)).toBe(0);
  expect(position.getY(0)).toBeCloseTo(480 * 0.68);
  expect(position.getX(1)).toBeCloseTo(313.75);
  expect(position.getZ(1)).toBeCloseTo(100);
  expect(radiance.getW(1)).toBeCloseTo(313.75);
  expect(position.getY(1)).toBeCloseTo(313.75 + 6.8);
  lights.dispose();
});

test("the toronto survey uses five-byte records and leaves the playable core to the breakable lamps", async () => {
  const view = new DataView(
    await Bun.file(new URL("../deck/toronto-lamps.bin", import.meta.url)).arrayBuffer(),
  );
  expect(view.byteLength % 5).toBe(0);
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < view.byteLength; i += 5) {
    const x = view.getInt16(i, true),
      z = view.getInt16(i + 2, true),
      type = view.getUint8(i + 4);
    if (x >= -3630 && x <= 380 && z >= -3000 && z <= 1800) throw Error("overlapping lamp at " + [x, z]);
    if (type > 3) throw Error("unknown lamp type " + type);
    counts[type]++;
  }
  for (const count of counts) expect(count).toBeGreaterThan(1000);
});

test("toronto flight reuses the harbour ripples and draws roofs in the same batch as walls", () => {
  const scene = new T.Scene(), group = new T.Group();
  const lake = new T.Mesh(new T.PlaneGeometry(), new T.MeshStandardMaterial({ normalMap: new T.CanvasTexture({}) }));
  lake.name = "lake";
  lake.material.onBeforeRender = () => {};
  const facade = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
  facade.name = "facade";
  const sky = new T.Object3D();
  sky.name = skyName;
  scene.add(lake, sky, facade);
  horizon(group, scene, { region: {
    north: 0, west: 0, step: 8, width: 1, height: 1, tiles: [new T.CanvasTexture({})],
    buildings: [[1, 1, 20, 40, 15, 0], [3, 1, 13, 20, 10, 0]],
  } });
  const water = group.children.find(o => o.material?.name === "open-lake").material;
  expect(water).not.toBe(lake.material);
  expect(water.normalMap).toBe(lake.material.normalMap);
  expect(water.onBeforeRender).toBe(lake.material.onBeforeRender);
  expect(water.depthWrite).toBeFalse();
  expect(lake.material.depthWrite).toBeTrue();
  const batches = group.children.filter(o => o.isInstancedMesh);
  expect(batches).toHaveLength(1);
  expect(batches[0].count).toBe(2);
  const { index, attributes } = batches[0].geometry;
  expect(index.count).toBe(30);
  const normals = Array.from(index.array, i => attributes.normal.getY(i));
  expect(normals.filter(y => y === 1)).toHaveLength(6);
  expect(normals).not.toContain(-1);
});

test("facade lighting composes with the original uv layout and stays off in daylight", () => {
  const keys = new Set();
  for (const style of ["regional", "toronto", "gulfglass", "bayglass", "pyramidglass"]) {
    const material = new T.MeshStandardMaterial();
    let original = false;
    material.onBeforeCompile = () => (original = true);
    const night = attachNightWindows(material, style);
    const shader = {
      uniforms: {},
      vertexShader: "#include <begin_vertex>",
      fragmentShader: "#include <map_fragment>\n#include <metalnessmap_fragment>\n#include <emissivemap_fragment>",
    };
    material.onBeforeCompile(shader);
    expect(original).toBeTrue();
    expect(shader.uniforms.windowNight.value).toBe(0);
    night.value = 0.5;
    expect(shader.uniforms.windowNight.value).toBe(0.5);
    expect(shader.vertexShader.includes("instanceMatrix")).toBe(style === "regional" || style === "toronto");
    if (style === "toronto") {
      expect(shader.fragmentShader.match(/texture2D\(map,/g)).toHaveLength(1);
      expect(shader.fragmentShader).toContain("texture2D(map, vRoomGrid");
      expect(shader.fragmentShader).toContain("metalnessFactor = 0.");
    }
    keys.add(material.customProgramCacheKey());
    material.dispose();
  }
  expect(keys.size).toBe(5);
});

test("the CN Tower and its tip track the same daylight fade without rebuilding their materials", () => {
  const tower = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
  const night = { value: sunlight(12).lights };
  attachTowerLighting(tower, night);
  const shader = {
    uniforms: {},
    vertexShader: "#include <begin_vertex>",
    fragmentShader: "#include <emissivemap_fragment>",
  };
  tower.material.onBeforeCompile(shader);
  const tip = tower.getObjectByName("cnTowerBeacon");
  expect(tip.position.y).toBeCloseTo(553);
  expect(tip.material.depthWrite).toBeFalse();
  expect(tip.material.depthTest).toBeTrue();
  expect(shader.uniforms.towerNight.value).toBe(0);
  for (const hour of [20.75, 23, 5.75, 12]) {
    night.value = sunlight(hour).lights;
    expect(tip.material.uniforms.towerNight.value).toBe(night.value);
    expect(shader.uniforms.towerNight.value).toBe(night.value);
  }
  for (const mesh of [tower, tip]) {
    mesh.material.dispose();
    mesh.geometry.dispose();
  }
});
