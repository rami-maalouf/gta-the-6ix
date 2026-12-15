import * as T from "./three.js";
import { canvasMap, randomStream } from "./surfaces.js";
import { horizon } from "./horizon.js";
import { sunlight } from "./time.js";
import { axis, equipment, layer } from "./airport-geometry.js";
import { buildTerminals } from "./airport-terminals.js";
import { mobile } from "./mobile.js";

function markingAtlas(names) {
  const random = randomStream(61);
  const map = canvasMap(1024, 1024, (ctx) => {
    names.forEach((name, i) => {
      ctx.save();
      ctx.translate((i % 4) * 256 + 128, Math.floor(i / 4) * 256);
      ctx.fillStyle = "#f1eee3";
      ctx.font = "bold 188px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.scale(1, 1.51);
      ctx.fillText(name, 0, 90, 234);
      ctx.restore();
    });
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#0004";
    for (let i = 0; i < 9000; i++)
      ctx.fillRect(random() * 1024, random() * 1024, 1 + random() * 3, 1 + random() * 3);
  });
  return (group) => {
    const material = new T.MeshStandardMaterial({
      map,
      side: T.DoubleSide,
      alphaTest: 0.32,
      polygonOffset: true,
      polygonOffsetUnits: -7,
    });
    const labels = layer(group, material, 0.112);
    return {
      label(name, line, s, w, length) {
        const index = names.indexOf(name),
          x = (index % 4) / 4,
          y = Math.floor(index / 4) / 4;
        labels.strip(line, s, 0, length, w, [
          [x, y + 0.25],
          [x, y],
          [x + 0.25, y],
          [x + 0.25, y + 0.25],
        ]);
      },
      finish: labels.finish,
    };
  };
}

function pavement(group, scene, airport, parts, label) {
  const { box, light } = parts;
  const random = randomStream(781);
  const layers = [];
  function ground(name, y, repeat, color, units) {
    const material = scene.getObjectByName(name).material.clone();
    material.color.setHex(color);
    material.polygonOffset = true;
    material.polygonOffsetUnits = -units;
    const part = layer(group, material, y, repeat);
    layers.push(part);
    return part;
  }
  const grass = ground("grass", 0.006, 48, 0x8fae7c, 1);

  // blend three differently scaled passes so a single photographed grass patch
  // never resolves into a repeating grid on approach.
  grass.material.customProgramCacheKey = () => "airport-grass";
  grass.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
     vec2 uv = vMapUv;
     vec2 wide = mat2(.36,-.23,.23,.36)*uv;
     vec4 base = texture2D(map,uv);
     vec4 mid = texture2D(map,wide);
     vec4 farGrass = texture2D(map,mat2(.067,.074,-.074,.067)*uv);
     float weight = smoothstep(1.,5.,length(fwidth(uv))*42.);
     diffuseColor *= mix(.6*base+.26*mid+.14*farGrass,.16*base+.39*mid+.45*farGrass,weight);
   `,
    );
  };
  const shore = ground("concrete", 0, 6, 0x7c7971, 0);
  const apron = ground("concrete", 0.03, 20, 0xd8d7cd, 2);
  const taxi = ground("asphalt", 0.045, 14, 0xb5b6b6, 3);
  const gold = ground("yellow", 0.058, 10, 0xffcb24, 4);
  const shoulder = ground("asphalt", 0.064, 18, 0x8d8d89, 5);
  const runway = ground("asphalt", 0.077, 12, 0x969ba3, 6);
  const white = ground("white", 0.093, 12, 0xffffff, 7);

  // retain the asphalt grain under the brighter, faded paint.
  white.material.color.multiplyScalar(2.65);
  gold.material.color.multiplyScalar(2.2);
  const rubber = layer(
    group,
    new T.MeshBasicMaterial({
      color: 0x151416,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetUnits: -8,
    }),
    0.105,
  );
  layers.push(rubber);
  grass.polygon(airport.outline);
  if (airport.code === "YTZ") {
    const p = airport.outline;

    // overlap the raster shore at the island's southern park boundary.
    const edge = ground("grass", -0.046, 42, 0x9eb781, 0);
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      shore.wall(a, b, -2, 0.01, axis(a, b).length / 4);
      if (a[0] > 1340 && a[1] < 880) {
        const l = axis(a, b);
        edge.strip(l, -4, 7, l.length + 8, 17);
      }
    });
    apron.polygon([
      [1099, 173],
      [1196, 459],
      [1151, 469],
      [1052, 181],
    ]);
    apron.polygon([
      [1035, 205],
      [1109, 390],
      [1064, 419],
      [977, 231],
    ]);
  }

  for (const points of airport.aprons) apron.polygon(points);
  // bridge the gap between mapped stand centrelines and the apron perimeter.
  for (const { points } of airport.parking) {
    for (let i = 1; i < points.length; i++) {
      const line = axis(points[i - 1], points[i]);
      apron.strip(line, 0, 0, line.length, airport.code === "YYZ" ? 15 : 10);
    }
  }
  for (const { points, kind } of airport.buildings) {
    if (kind !== "terminal") continue;
    for (let i = 1; i < points.length; i++) {
      const line = axis(points[i - 1], points[i]);
      apron.strip(line, -2, 0, line.length + 4, 18);
    }
  }
  for (const { width, points } of airport.taxiways) {
    const w = width || (airport.code === "YTZ" ? 16 : 23);
    let spacing = 19;
    for (let i = 1; i < points.length; i++) {
      const line = axis(points[i - 1], points[i]);
      if (line.length < 0.01) continue;
      const { point, length } = line;
      taxi.strip(line, 0, 0, length, w);
      gold.strip(line, 0, 0, length, 0.25);
      if (i > 1) {
        // rounded fillets cover the wedges between adjacent segments at bends.
        taxi.polygon(
          Array.from({ length: 12 }, (_, j) =>
            point((Math.cos((j * Math.PI) / 6) * w) / 2, (Math.sin((j * Math.PI) / 6) * w) / 2),
          ),
        );
      }
      for (; spacing < length; spacing += 45) {
        for (const side of [-1, 1]) light(point(spacing, side * (w / 2 + 0.45)), 0.27, 0x3475ff, 0.26);
      }
      spacing -= length;
    }
  }
  const windPoints = [];
  const distanceSigns = canvasMap(512, 64, (ctx) => {
    ctx.fillStyle = "#15181b";
    ctx.fillRect(0, 0, 512, 64);
    ctx.fillStyle = "#faf6df";
    ctx.font = "bold 59px Arial";
    ctx.textAlign = "center";
    for (let i = 0; i < 8; i++) ctx.fillText(i + 1, i * 64 + 32, 53);
  });
  const sign = layer(
    group,
    new T.MeshStandardMaterial({
      map: distanceSigns,
      emissiveMap: distanceSigns,
      emissive: 0xffffff,
      emissiveIntensity: 0.37,
    }),
    0,
  );
  layers.push(sign);
  for (const { name, width, points } of airport.runways) {
    const [a, b] = [points[0], points.at(-1)];
    const line = axis(a, b);
    const w = width || 45;
    const length = line.length;
    const long = length > 2000;
    const names = name.split("/");
    // align each painted designator with the end it describes, irrespective of osm way order.
    const bearing = Math.atan2(-line.dz, -line.dx);
    if (Math.cos(bearing - (parseInt(names[0], 10) * Math.PI) / 18) < 0) names.reverse();
    shoulder.strip(line, 0, 0, length, w + (long ? 10 : 3.4));
    runway.strip(line, 0, 0, length, w);
    for (const side of [-1, 1]) {
      white.strip(line, 4, side * (w / 2 - 0.78), length - 8, 0.43);
      const count = Math.round(length / (long ? 45 : 30));
      for (let i = 0; i <= count; i++) {
        const p = line.point((i * length) / count, side * (w / 2 + 1.2));
        box(p, 0.19, 0.39, 0.31, 0.39, 0x444548);
        light(p, 0.43, 0xfff8db, 0.51);
      }
    }
    const start = names.some((n) => /[LR]$/.test(n)) ? 118 : 94;
    const n = Math.floor((length - 2 * start) / 51);
    for (let i = 0; i < n; i++) {
      const s = start + ((length - 2 * start) * (i + 0.5)) / n;
      white.strip(line, s - 15, 0, 30, 0.62);
      if (long) light(line.point(s, 0.48), 0.14, 0xfff9de, 0.25);
    }
    for (const [i, end] of [line, axis(b, a)].entries()) {
      const { point, angle } = end;
      const id = names[i];
      for (let d = 1; d <= 8; d++) {
        const s = length - d * 304.8;
        if (s < 95 || s > length - 95) continue;
        const v = -w / 2 - 6.4;
        box(point(s, v), 1.11, 1.97, 1.96, 0.27, 0x1a1c1e, angle);
        box(point(s, v), 0.14, 2.25, 0.28, 0.72, 0x515351, angle);
        sign.wall(point(s - 0.15, v - 0.92), point(s - 0.15, v + 0.92), 0.2, 2, 1 / 8, 1, (d - 1) / 8);
      }
      label(id.slice(0, 2), end, 50, Math.min(20, w * 0.68), 32);
      if (id.length > 2) label(id[2], end, 87, 11, 24);
      white.strip(end, 3, 0, 1.8, w - 0.8);
      const count = w >= 55 ? 8 : w >= 40 ? 6 : 4;
      const key = (w / 2 - 1) / (count + 0.5);
      const distance = long ? 305 : Math.min(215, length * 0.24);
      for (const side of [-1, 1]) {
        for (let k = 0; k < count; k++) white.strip(end, 10, side * (k + 1) * key, 30, key * 0.55);
        const offset = Math.min(10.2, w * 0.235);
        white.strip(end, distance, side * offset, long ? 46 : 32, Math.min(5.8, w * 0.14));
        for (const [s, bars] of long
          ? [
              [154, 3],
              [465, 2],
              [615, 2],
              [765, 1],
              [915, 1],
            ]
          : [[distance + 132, 2]]) {
          if (s + 30 > length / 2) continue;
          for (let j = 0; j < bars; j++) white.strip(end, s, side * (offset - 1 + j * 2.6), 23, 1.46);
        }
        // rubber and tyre tracks concentrate around the touchdown zones.
        for (let j = 0; j < (long ? 320 : 135); j++) {
          const v = side * (0.6 + random() ** 1.55 * (long ? 5 : 2.8));
          rubber.strip(
            end,
            71 + random() * Math.min(length * 0.37, 660),
            v,
            2 + random() * 42,
            0.04 + random() * 0.21,
          );
        }
        for (let j = 0; j < 9; j++) light(point(1, (side * (j + 1) * w) / 18), 0.26, 0x27ffa4, 0.51);
      }
      for (let j = 1; j <= (long ? 15 : 3); j++) {
        const s = -j * (long ? 31 : 9);
        const span = j === 5 || j === 10 ? 6 : 1;
        box(point(s), 0.14, span * 3 + 0.8, 0.18, 0.41, 0x747471, angle);
        for (let k = -span; k <= span; k++) light(point(s, k * 1.5), 0.37, 0xffe6aa, 0.57);
      }
      if (length > 1150) {
        windPoints.push(point(distance * 0.67, w / 2 + 31));
        for (let k = 0; k < 4; k++) {
          const p = point(distance, -w / 2 - 11 - k * 4);
          box(p, 0.41, 1.5, 0.77, 1, 0xddd4bc, angle);
          light(p, 0.89, k < 2 ? 0xff311a : 0xfff7dc, 0.86);
        }
      }
    }
  }
  return { windPoints, gold, finish: () => layers.forEach((l) => l.finish()) };
}
function wind(group, { box }, points) {
  const map = canvasMap(16, 160, (ctx) => {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? "#f9f6e5" : "#e5431e";
      ctx.fillRect(0, i * 32, 16, 32);
    }
  });
  const cloth = new T.MeshStandardMaterial({ map, side: T.DoubleSide });
  const tube = new T.CylinderGeometry(0.255, 0.66, 4.35, 16, 1, true);
  tube.rotateZ(-Math.PI / 2).translate(2.175, 0, 0);
  const socks = new T.InstancedMesh(tube, cloth, points.length);
  socks.castShadow = true;
  group.add(socks);
  for (const point of points) {
    box(point, 0.31, 2, 0.68, 2, 0x454c51);
    for (let i = 0; i < 6; i++) box(point, i + 1, 0.17, 1, 0.17, i % 2 ? 0xec4c28 : 0xecece8);
  }
  const temp = new T.Object3D();
  let time = 0;
  return (dt) => {
    time += dt;
    points.forEach(([x, z], i) => {
      temp.position.set(x, 6.43, z);
      temp.rotation.set(
        0,
        -0.84 + Math.sin(time * 1.23 + i) * 0.08,
        -0.16 + Math.sin(time * 3 + i) * 0.049,
        "YXZ",
      );
      temp.updateMatrix();
      socks.setMatrixAt(i, temp.matrix);
    });
    socks.instanceMatrix.needsUpdate = true;
  };
}

function buildAirport(group, scene, airport, makeLabels) {
  const parts = equipment(group);
  const labels = makeLabels(group);
  const ground = pavement(group, scene, airport, parts, labels.label);
  const windows = buildTerminals(group, scene, airport, parts, ground.gold);
  const flutter = wind(group, parts, ground.windPoints);
  labels.finish();
  ground.finish();
  const beacons = parts.finish();
  return (dt, dark) => {
    flutter(dt);
    windows(dark);
    beacons(dark);
  };
}

function airportScene(parent, scene, airport, makeLabels) {
  const group = new T.Object3D();
  group.name = airport.code;
  parent.add(group);
  const center = airport.tower;
  const radius = Math.max(...airport.outline.map(([x, z]) => Math.hypot(x - center[0], z - center[1])));
  // on phones, defer the distant airport until the same approach distance used for visibility.
  const build = () => buildAirport(group, scene, airport, makeLabels);
  let animate = mobile ? null : build();
  return (p, dt, dark) => {
    group.visible = Math.hypot(p.x - center[0], p.z - center[1]) < radius + 7800;
    if (!group.visible) return;
    animate ??= build();
    animate(dt, dark);
  };
}

export function createAirfield(scene, group, region) {
  const lake = scene.getObjectByName("lake");
  const { airports } = region;
  group.name = "Airports";
  let animate;
  return (pose, dt, hour = 13) => {
    lake.visible = !pose;
    // hidden children still update their world matrices every driving frame.
    if (!pose) return group.removeFromParent();
    if (!group.parent) scene.add(group);
    if (!animate) {
      const ids = new Set(["L", "R"]);
      for (const airport of airports) {
        for (const runway of airport.runways)
          for (const end of runway.name.split("/")) ids.add(end.slice(0, 2));
      }
      const labels = markingAtlas([...ids]);
      const fields = airports.map((airport) => airportScene(group, scene, airport, labels));
      const updateHorizon = horizon(group, scene, { region });
      animate = (p, t, clock) => {
        const dark = sunlight(clock).lights;
        for (const update of fields) update(p, t, dark);
        updateHorizon(dark, p);
      };
    }
    animate(pose, dt, hour);
  };
}
