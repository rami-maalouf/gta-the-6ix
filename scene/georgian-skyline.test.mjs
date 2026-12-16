import { test, expect } from "bun:test";
import * as T from "../deck/three.js";
import { buildSkyline } from "../deck/georgian-skyline.js";

test("the CN Tower keeps its downtown bearing as you walk between the two south windows", () => {
  // Record the altitude and panorama UV of each band in the tower silhouette.
  const bands = new Map();
  let roof = 0;
  const gradient = () => ({ addColorStop() {} });
  const city = buildSkyline(
    (w, h, draw) => {
      if (w < h) return null; // Skip the nearby building atlas.
      const c = {
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        save() {},
        restore() {},
        fillRect(x, y, width) {
          if (bands.size && x <= this.x && this.x <= x + width) roof = Math.max(roof, 1 - y / h);
        },
        beginPath() {},
        closePath() {},
        fill() {},
        translate(x, y) {
          this.x = x;
          this.y = y;
        },
        scale(_x, y) {
          this.dy = y;
        },
        moveTo() {},
        lineTo(_x, level) {
          bands.set(level, [this.x / w, 1 - (this.y + level * this.dy) / h]);
        },
      };
      draw(c, w, h);
      return null;
    },
    () => 0.999,
  );
  // Even the tallest generated rooftops leave space beneath the main pod.
  expect(roof).toBeLessThan(bands.get(322)[1] - 0.02);
  const sky = city.group.children.find((mesh) => mesh.geometry.type === "CylinderGeometry");
  const { radiusTop, height } = sky.geometry.parameters;
  const camera = new T.PerspectiveCamera();
  for (const [floor, x, z] of [
    [1, -6.8, -5.3],
    [2, 3.3, 5.1],
    [2, -5, 4.4],
  ]) {
    city.show(floor);
    camera.position.set(x, 1.58, z);
    camera.updateMatrixWorld();
    sky.onBeforeRender(null, null, camera);
    for (const level of [355, 448, 553.33]) {
      const [u, v] = bands.get(level);
      const theta = u * Math.PI * 2;
      const point = new T.Vector3(
        radiusTop * Math.sin(theta),
        (v - 0.5) * height,
        radiusTop * Math.cos(theta),
      );
      const ray = sky.localToWorld(point).sub(camera.position);
      const south = floor === 1 ? 1 : -1;
      const bearing = Math.atan2(south * ray.x, -south * ray.z);
      expect(Math.abs((bearing * 180) / Math.PI - 10)).toBeLessThan(0.2);
      const rise = (ray.y * 5120) / Math.hypot(ray.x, ray.z);
      expect(Math.abs(rise - (level - 70 - (floor === 1 ? 49.58 : 53.08)))).toBeLessThan(1);
    }
  }
});

test("the same rooftop faces both window walks one storey apart", () => {
  // Exercise the actual meshes without creating the two browser canvases.
  const city = buildSkyline(
    () => null,
    () => 0.5,
  );
  const street = city.group.children.find((mesh) => mesh.geometry.attributes.color);
  const { position, uv } = street.geometry.attributes;
  expect(uv.count).toBe(position.count);
  expect(uv.array.every((n) => n >= 0 && n <= 1)).toBe(true);

  // Find the near edge of the roof across the avenue. Both floor plans use
  // a local eye height of 1.58 m but the cafe windows face the opposite way.
  const roof = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    if (
      position.getZ(i) < -60 &&
      position.getZ(i) > -90 &&
      position.getX(i) > 0 &&
      position.getX(i) < 24 &&
      position.getY(i) > roof.y
    )
      roof.fromBufferAttribute(position, i);
  }
  city.show(1);
  const fromPlants = city.group.localToWorld(roof.clone());
  expect(fromPlants.z).toBeLessThan(-6.5);
  expect(fromPlants.y).toBeLessThan(1.58);
  city.show(2);
  const fromCafe = city.group.localToWorld(roof.clone());
  expect(fromCafe.z).toBeGreaterThan(6.5);
  expect(fromPlants.y - fromCafe.y).toBeCloseTo(3.5);
  city.show(0);
  expect(city.group.localToWorld(roof.clone()).y).toBeGreaterThan(40);
  city.show(1);
  expect(city.group.localToWorld(roof.clone()).distanceTo(fromPlants)).toBeCloseTo(0);
});
