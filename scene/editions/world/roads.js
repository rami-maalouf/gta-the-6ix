// road references stay in their source arrays. only mesh the neighbourhood
// around the camera, even when the playable region spans an entire country.
import * as T from "./three.js";
import { attachNightWindows } from "./night-windows.js";
import { place } from "./location.js";

const tile = 560;
const cell = (n) => Math.floor(n / tile);
const key = (i, j) => i * 4096 + j;
const clamp = (v) => Math.max(0, Math.min(1, v));
const palette = {
  calgary: [0x9eb4bf, 0xe3d9c7, 0x90a6ae, 0xd1b4a0, 0xb8c4cc],
  sf: [0xe6ddcc, 0xc5b7a7, 0x99adb5, 0xe9e6d9, 0x91a7ae],
  beirut: [0xd4b993, 0xe3cfac, 0xcfc9b9, 0xbeaa90, 0xe4d6c4],
  dubai: [0xd6b88a, 0x8dabb5, 0xaebfc2, 0xe6d1b4, 0xe7e2d7],
  midtown: [0x987065, 0xaa9281, 0x938379, 0xc7c5c1, 0x768995],
};

export function roadIndex(data, height) {
  const {
    roads,
    core: [north, east, south, west],
  } = data;
  const gap = (x, z) => Math.max(north - x, east - z, x - south, z - west);
  const chunks = new Map(),
    slopes = new Map();
  function add(i, j) {
    const id = key(i, j);
    if (!chunks.has(id)) chunks.set(id, { id, i, j, refs: [], blocks: [] });
    return chunks.get(id);
  }
  for (let r = 0; r < roads.length; r++) {
    const [, , layer, , p] = roads[r];
    if (layer) {
      const lengths = new Float32Array(p.length / 2);
      for (let k = 2; k < p.length; k += 2)
        lengths[k / 2] = lengths[k / 2 - 1] + Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
      slopes.set(r, lengths);
    }
    for (let k = 0; k < p.length - 2; k += 2) {
      const x = p[k],
        z = p[k + 1],
        u = p[k + 2],
        v = p[k + 3];
      if (u === x && v === z) continue;
      const steps = 2 * Math.ceil(Math.max(Math.abs(u - x), Math.abs(v - z)) / (tile * 1.2));
      let prev;
      for (let a = 0; a <= steps; a++) {
        const t = a / steps,
          i = cell(x + t * (u - x)),
          j = cell(z + t * (v - z));
        if (prev !== key(i, j)) add(i, j).refs.push(r, k);
        prev = key(i, j);
      }
    }
  }
  const runways = data.airports.flatMap((s) => s.runways);
  function airside(x, z) {
    for (const [, , a, b, c, d] of runways) {
      const dx = c - a,
        dz = d - b;
      const t = Math.max(-0.25, Math.min(1.25, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
      if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < 122 ** 2) return true;
    }
    return false;
  }
  for (const lots of [data.hills?.homes, data.eastBay?.lots, data.campus?.lots])
    for (const lot of lots ?? []) {
      const chunk = add(cell(lot[0]), cell(lot[1]));
      (chunk.homes ??= []).push(lot);
    }
  for (const b of data.buildings) {
    const [x, z] = b;
    if (gap(x, z) > 5 && !airside(x, z) && !place.customBuilding?.(b)) add(cell(x), cell(z)).blocks.push(b);
  }
  function rise(r, k, t, x, z) {
    const deck = index.highways?.rise?.(r, k, t, x, z);
    if (deck != null) return deck;
    const cum = slopes.get(r);
    if (!cum) return 0;
    const a = cum[k / 2],
      along = a + t * (cum[k / 2 + 1] - a);
    const layer = roads[r][2];
    return (
      Math.sign(layer) *
      Math.min(6.4 * Math.min(3, Math.abs(layer)), Math.min(along, cum.at(-1) - along) * 0.078)
    );
  }
  function nearest(x, z, heading) {
    let best = Infinity,
      result;
    for (let n = 0; n <= 12; n++) {
      for (let i = cell(x) - n; i <= cell(x) + n; i++)
        for (let j = cell(z) - n; j <= cell(z) + n; j++) {
          if (Math.max(Math.abs(i - cell(x)), Math.abs(j - cell(z))) !== n) continue;
          const refs = chunks.get(key(i, j))?.refs;
          if (!refs) continue;
          for (let a = 0; a < refs.length; a += 2) {
            const r = refs[a],
              k = refs[a + 1],
              [name, width, layer, , p] = roads[r];
            const dx = p[k + 2] - p[k],
              dz = p[k + 3] - p[k + 1],
              sq = dx * dx + dz * dz;
            if (!sq) continue;
            const t = clamp(((x - p[k]) * dx + (z - p[k + 1]) * dz) / sq);
            const u = p[k] + t * dx,
              v = p[k + 1] + t * dz;
            const ds = (x - u) ** 2 + (z - v) ** 2;
            if (ds >= best) continue;
            const h = Math.atan2(dx, -dz);
            const score = ds + (heading == null ? 0 : (1 - Math.abs(Math.cos(heading - h))) * width * width);
            if (score < best) {
              best = score;
              result = {
                x: u,
                z: v,
                name: name || "Local road",
                width,
                layer,
                heading: h,
                distance: Math.sqrt(ds),
                rise: rise(r, k, t, x, z),
                r,
                k,
                t,
              };
            }
          }
        }
      if (best < (n * tile) ** 2) break;
    }
    return (
      result ?? {
        x: place.start[0],
        z: place.start[1],
        name: place.city,
        heading: place.heading,
        distance: Infinity,
        width: 0,
        rise: 0,
      }
    );
  }
  function surface(x, z) {
    const h = height(x, z);
    const match = nearest(x, z);
    return h + (match.distance < match.width * 0.56 ? 0.12 + match.rise : 0);
  }
  function position(pose) {
    if (!pose || gap(pose.x, pose.z) < 0 || pose.room) return;
    const { x, z, heading } = pose;
    const point = nearest(x, z, heading);
    const paved = point.distance < point.width * 0.5 + 0.7;
    pose.street = point.name;
    // the simulation remembers the selected level through stacked crossings.
    if (pose.carriageway && pose.roadY != null) return;
    if (index.highways?.position?.(pose, point)) return;
    pose.roadY = height(x, z) + (paved ? 0.12 + point.rise : 0);
    pose.tunnel = paved && point.rise < -1;
    const dx = Math.sin(heading) * 1.8,
      dz = -Math.cos(heading) * 1.8;
    pose.roadPitch = Math.atan2(surface(x + dx, z + dz) - surface(x - dx, z - dz), 3.6);
    if (pose.walking) pose.carY = surface(pose.carX, pose.carZ);
  }
  const index = { chunks, gap, nearest, rise, position };
  return index;
}

function facade() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const c = canvas.getContext("2d");
  c.fillStyle = "#eeeae3";
  c.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++)
    for (let k = 0; k < 6; k++) {
      const x = 5 + 42 * k,
        y = 6 + 32 * r;
      c.fillStyle = "#817b72";
      c.fillRect(x, y, 32, 21);
      c.fillStyle = (k * 3 + r * 5) % 7 === 0 ? "#b9c1bf" : "#637482";
      c.fillRect(x + 1, y + 2, 30, 17);
      c.fillStyle = "#ded6cb";
      c.fillRect(x + 15, y + 1, 1, 19);
      c.fillStyle = "#a49b90";
      c.fillRect(x - 1, y + 21, 34, 2);
    }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  const mat = new T.MeshStandardMaterial({ map, roughness: 0.78 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
    vec3 dim = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    vMapUv = abs(normal.y) > .5 ? vec2(.001) : uv*max(vec2(1.),floor(vec2(abs(normal.x)>.5 ? dim.z : dim.x,dim.y)/vec2(22.,26.)+.5));`,
    );
  };
  return mat;
}

// reuse the district scan at two scales. projected uv keeps the aggregate
// continuous across road joints, with no extra texture or per-vertex buffer.
function prairiePaving(scene, asphalt) {
  const scan = scene.getObjectByName("asphalt")?.material?.map;
  if (!scan) return;
  asphalt.map = scan;
  asphalt.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
       vMapUv = position.xz * 0.145;`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `float coarse = texture2D(map, vMapUv * .29).r;
       float fine = texture2D(map, vMapUv).r;
       float aggregate = clamp(.42 + coarse * 1.55 + fine * 3.4, .52, 1.7);
       #ifdef USE_COLOR
         diffuseColor.rgb *= aggregate;
       #else
         diffuseColor.rgb *= mix(1., aggregate, .15);
       #endif`,
    );
  };
}

export function createRoads(scene, data, height, index) {
  const { chunks, gap, rise } = index;
  const colors = palette[place.key.split("-")[0]];
  const block = new T.BoxGeometry(1, 1, 1),
    cladding = facade();
  const windows = attachNightWindows(cladding);
  const asphalt = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.91 });
  const calgary = place.key === "calgary-drive";
  if (calgary) prairiePaving(scene, asphalt);
  const paint = new T.MeshBasicMaterial({
    color: 0x47ede4,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const buildings = new Map(),
    streets = new Map();
  const dummy = new T.Object3D(),
    tint = new T.Color();
  let route;
  function skyline(chunk) {
    const mesh = new T.InstancedMesh(block, cladding, chunk.blocks.length);
    chunk.blocks.forEach(([x, z, w, d, h, angle], i) => {
      const floor = height(x, z);
      const base = Math.max(2, 0.1 * Math.max(w, d));
      dummy.position.set(x, floor + (h - base) * 0.5, z);
      dummy.scale.set(w, h + base, d);
      dummy.rotation.y = -angle;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.set(colors[i % colors.length]));
    });
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  function ribbons(chunk, trail) {
    const refs = chunk?.refs;
    const points = [],
      shades = [];
    const tone = (hex) => new T.Color(hex).toArray();
    const black = tone(calgary ? 0x383d40 : 0x494d51),
      grey = tone(0x999790),
      gold = tone(0xf7c951),
      white = tone(0xd5d6d0),
      wall = tone(0x76787c);
    const gravel = tone(0x756d5e),
      shoulder = tone(0x454647),
      seam = tone(0x2f3436),
      steel = tone(0x899093),
      underside = tone(0x474e52);
    function segment(r, k, p, width, layer, one) {
      const x = p[k],
        z = p[k + 1],
        dx = p[k + 2] - x,
        dz = p[k + 3] - z,
        length = Math.hypot(dx, dz);
      if (length < 0.02) return;
      const sx = -dz / length,
        sz = dx / length;
      const name = !trail && calgary && data.roads[r][0];
      const ramp = name === "Interchange";
      const freeway =
        name &&
        one &&
        layer >= 0 &&
        /^(Trans-Canada Highway|Highway \d|Bow Valley Trail|Stoney Trail|Deerfoot Trail|Crowchild Trail)/.test(
          name,
        );
      const count = Math.ceil(length / (freeway ? 12 : 10));
      // leave the intersection open between the residential crosswalks.
      const inset = !trail && !layer && index.neighborhoods?.markingInset;
      const paintStart = inset ? inset(x, z) / length : 0;
      const paintEnd = inset ? 1 - inset(p[k + 2], p[k + 3]) / length : 1;
      function edge(t, q, y) {
        const a = x + t * dx + q * sx,
          b = z + t * dz + q * sz;
        return [a, height(a, b) + (trail ? 0 : rise(r, k, clamp(t), a, b)) + y, b];
      }
      for (let m = 0; m < count; m++) {
        let t = m / count,
          u = (m + 1) / count;
        if (!trail && gap(x + (dx * (t + u)) / 2, z + (dz * (t + u)) / 2) < -1) continue;
        function strip(a, b, y, c, top = y, extend = 0, end = u, start = t) {
          const A = edge(start - extend, a, y),
            B = edge(start - extend, b, top),
            C = edge(end + extend, b, top),
            D = edge(end + extend, a, y);
          points.push(...A, ...B, ...C, ...A, ...C, ...D);
          if (!trail) for (let i = 0; i < 6; i++) shades.push(...c);
        }
        const w = width * 0.5;
        if (trail) {
          const over = gap(x + t * dx, z + t * dz) < 0 ? 0.26 : 0.32;
          strip(-w, w, over);
          continue;
        }
        const ext = m === 0 || m === count - 1 ? Math.min(0.12, 0.38 / length) : 0;
        const apron = t < paintStart || u > paintEnd ? w + 0.68 : w;
        strip(-apron, apron, 0.12, black, 0.12, ext);
        // ramp splays share pavement with the mainline until the fork.
        // a second pair of shoulders here would paint over the through lane.
        if (ramp && !layer) continue;
        if (freeway) {
          const lanes = Math.max(1, Math.round((width - 1.8) / 3.5));
          const lane = Math.min(3.6, (width - 0.45) / lanes);
          const paved = lanes * lane * 0.5;
          for (const side of [-1, 1]) {
            strip(side * paved, side * w, 0.126, shoulder);
            strip(side * w, side * (w + 0.64), 0.122, gravel, 0.034);
            strip(side * (paved - 0.065), side * (paved + 0.065), 0.15, side < 0 ? gold : white);
            if (layer) strip(side * w, side * w, 0.12, wall, -0.62);
          }
          for (let i = 1; i < lanes; i++) {
            const at = -paved + i * lane;
            strip(at - 0.055, at + 0.055, 0.151, white, 0.151, 0, t + (u - t) * 0.29);
          }
          for (let i = 0; i < lanes; i++) {
            const center = -paved + (i + 0.5) * lane;
            for (const side of [-1, 1]) strip(center + side * 0.58, center + side * 0.97, 0.127, seam);
          }
          // folded steel median barrier on longer uninterrupted stretches.
          if (length > 220 && (name === "Trans-Canada Highway" || name === "Highway 1A")) {
            const rail = -w - 0.32;
            strip(rail, rail + 0.1, 0.53, underside, 0.65);
            strip(rail + 0.1, rail, 0.65, steel, 0.73);
            strip(rail, rail + 0.1, 0.73, wall, 0.84);
            strip(rail + 0.1, rail - 0.1, 0.84, steel);
            for (let i = 0; i < 3; i++) {
              const post = t + ((u - t) * i) / 3;
              strip(rail, rail, 0, underside, 0.76, 0, post + 0.15 / length, post);
              const a = edge(post, rail - 0.13, 0),
                b = edge(post, rail, 0),
                c = edge(post, rail, 0.74),
                d = edge(post, rail - 0.13, 0.74);
              points.push(...a, ...b, ...c, ...a, ...c, ...d);
              for (let j = 0; j < 6; j++) shades.push(...wall);
            }
            if (m % 3 === 0) strip(rail + 0.11, rail + 0.11, 0.65, gold, 0.77, 0, t + 0.14 / length);
          }
          continue;
        }
        t = Math.max(t, paintStart);
        u = Math.min(u, paintEnd);
        if (t >= u) continue;
        for (const side of [-1, 1]) {
          strip(side * w, side * (w + 0.68), 0.13, grey);
          if (width > 6) strip(side * (w - 0.39), side * (w - 0.25), 0.145, white);
          if (layer > 0) strip(side * w, side * w, 0.12, wall, -0.62);
          if (layer < 0) strip(side * (w + 0.6), side * (w + 0.6), 0.1, wall, 5.6);
        }
        if (layer < 0 && rise(r, k, t) < -4.8) strip(-w - 0.6, w + 0.6, 5.55, wall);
        if (width >= 6.6)
          strip(-0.065, 0.065, 0.16, one ? white : gold, 0.16, 0, one ? t + (u - t) * 0.51 : u);
        if (width > 13)
          for (const side of [-1, 1])
            strip(side * w * 0.5 - 0.07, side * w * 0.5 + 0.07, 0.16, white, 0.16, 0, t + (u - t) * 0.45);
      }
    }
    if (trail) {
      const p = trail.flat();
      for (let k = 0; k < p.length - 2; k += 2) segment(0, k, p, 0.58, 0, 0);
    } else
      for (let a = 0; a < refs.length; a += 2) {
        const r = refs[a],
          k = refs[a + 1],
          [, width, layer, one, p] = data.roads[r];
        if (cell((p[k] + p[k + 2]) * 0.5) !== chunk.i || cell((p[k + 1] + p[k + 3]) * 0.5) !== chunk.j)
          continue;
        if (!index.highways?.replaces?.(r, k) && !index.neighborhoods?.replaces(r, k))
          segment(r, k, p, width, layer, one);
      }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    if (!trail) geo.setAttribute("color", new T.Float32BufferAttribute(shades, 3));
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, trail ? paint : asphalt);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  function onRoute(points) {
    if (route) {
      route.removeFromParent();
      route.geometry.dispose();
      route = null;
    }
    if (points?.length > 1) route = ribbons(null, points);
  }
  function update(p, flight, weather) {
    const snow =
      weather === "snow" || (place.city === "Beirut" && height(p.x, p.z) > 1880 && weather === "overcast");
    asphalt.vertexColors = !snow;
    if (asphalt.userData.snow !== snow) {
      asphalt.userData.snow = snow;
      asphalt.color.setHex(snow ? 0xc5cdd3 : 0xffffff);
      asphalt.needsUpdate = true;
    }
    asphalt.roughness = weather === "rain" ? 0.43 : 0.91;
    const i = cell(p.x),
      j = cell(p.z);
    const high = flight && flight.y - height(p.x, p.z) > 850;
    const radius = high ? 10 : flight ? 6 : 3,
      roadRange = high ? -1 : flight ? 1 : 2;
    for (const [cache, limit] of [
      [buildings, radius + 1],
      [streets, roadRange + 1],
    ])
      for (const [id, mesh] of cache) {
        const chunk = chunks.get(id);
        if (Math.max(Math.abs(chunk.i - i), Math.abs(chunk.j - j)) > limit) {
          mesh.removeFromParent();
          if (cache === buildings) mesh.dispose();
          else mesh.geometry.dispose();
          cache.delete(id);
        }
      }
    const deadline = performance.now() + 3;
    for (let n = 0; n <= radius; n++)
      for (let a = i - n; a <= i + n; a++)
        for (let b = j - n; b <= j + n; b++) {
          if (Math.max(Math.abs(a - i), Math.abs(b - j)) !== n) continue;
          const id = key(a, b),
            chunk = chunks.get(id);
          if (!chunk) continue;
          if (n <= roadRange && !streets.has(id) && chunk.refs.length) {
            streets.set(id, ribbons(chunk));
          }
          if (chunk.blocks.length && !buildings.has(id)) buildings.set(id, skyline(chunk));
          if (n > 0 && performance.now() > deadline) return;
        }
  }
  return { update, onRoute, windows, asphalt };
}
