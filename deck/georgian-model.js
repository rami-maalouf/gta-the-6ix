// Observed furnishings and finishes, with an original playable layout.
// Coordinates are metres, with one local origin per floor.
import * as T from "./three.js";
import { buildSkyline } from "./georgian-skyline.js";
import { roomLighting } from "./georgian-light.js";
import { createFurniture } from "./georgian-furniture.js";
import { lowerWing } from "./georgian-arcade.js";
import { officeBounds, poolTable } from "./georgian-layout.js";
import { upperWing } from "./georgian-lounge.js";
import { kitchen, gamesRoom } from "./georgian-kitchen.js";
import { createPool } from "./georgian-pool.js";
import { createEvent } from "./georgian-event.js";
import { drawPortfolio, loadPortfolioAtlas } from "./georgian-portfolio.js";

const pi = Math.PI;
const wall = 0xf6f4ef,
  ink = 0x202126,
  oak = 0xc59562;
function paint(w, h, draw) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  draw(el.getContext("2d"), w, h);
  const map = new T.CanvasTexture(el);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
const lit = (p) => new T.MeshStandardMaterial(p);
const flat = (p) => new T.MeshBasicMaterial({ toneMapped: false, ...p });

export function georgianModel(scene, invalidate = () => {}) {
  let seed = 1729;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const floors = [0, 1, 2].map(() => ({ group: new T.Group(), obstacles: [] }));
  const slabs = [];
  const palette = new Map(),
    batches = new Map();
  const cube = new T.BoxGeometry(),
    round = new T.CylinderGeometry(0.5, 0.5, 1, 24),
    orb = new T.SphereGeometry(0.5, 16, 12);
  const plane = new T.PlaneGeometry();

  const brass = lit({ color: 0xe1b064, metalness: 0.72, roughness: 0.31 });
  const silver = lit({ color: 0xd8dad9, metalness: 0.65, roughness: 0.27 });
  const glass = lit({
    color: 0xc3e2ee,
    metalness: 0.55,
    roughness: 0.085,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const globe = flat({ color: 0xfff6de });
  const black = lit({ color: 0x15151a, metalness: 0.38, roughness: 0.34 });
  let floor;
  // Batch repeated fittings, plant leaves, balusters and chairs by geometry and finish.
  const item = new T.Object3D();
  function put(geo, m, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0, shadow = true) {
    if (typeof m === "number") {
      if (!palette.has(m)) palette.set(m, lit({ color: m }));
      m = palette.get(m);
    }
    const key = geo.id + "/" + m.id + "/" + shadow;
    if (!batches.has(key)) batches.set(key, { geo, m, shadow, transforms: [] });
    item.position.set(x, y, z);
    item.rotation.set(rx, ry, rz, "YXZ");
    item.scale.set(w, h, d);
    item.updateMatrix();
    batches.get(key).transforms.push(item.matrix.clone());
  }
  function finish() {
    for (const { geo, m, transforms, shadow } of batches.values()) {
      const obj = new T.InstancedMesh(geo, m, transforms.length);
      transforms.forEach((mat, i) => obj.setMatrixAt(i, mat));
      obj.castShadow = shadow && !m.transparent && !m.isMeshBasicMaterial;
      obj.receiveShadow = !m.transparent;
      if (m === concrete) slabs.push(obj);
      floor.group.add(obj);
    }
    batches.clear();
    scene.add(floor.group);
  }
  const box = (...v) => put(cube, ...v);
  const cyl = (m, x, y, z, r, h) => put(round, m, x, y, z, 2 * r, h, 2 * r);
  const stop = (x, z, w, d) => floor.obstacles.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
  function panel(map, x, y, z, w, h, rot = 0, alpha = false) {
    put(plane, flat({ map, transparent: alpha, depthWrite: !alpha }), x, y, z, w, h, 1, rot);
  }
  function sign(label, x, y, z, w, h, bg = "#161c23", fg = "white", rot = 0) {
    panel(
      paint(1024, Math.ceil((1024 * h) / w), (c, W, H) => {
        c.fillStyle = bg;
        c.fillRect(0, 0, W, H);
        c.fillStyle = fg;
        c.font = "600 " + H * 0.53 + "px Arial";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(label, W / 2, H * 0.52, W * 0.92);
      }),
      x,
      y,
      z,
      w,
      h,
      rot,
    );
  }
  const shade = flat({
    map: paint(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 2, 64, 64, 64);
      g.addColorStop(0, "#140d08aa");
      g.addColorStop(0.55, "#140d085a");
      g.addColorStop(1, "#140d0800");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }),
    transparent: true,
    depthWrite: false,
  });
  const shadow = (x, z, w, d) => put(plane, shade, x, 0.009, z, w, d, 1, 0, -pi / 2);
  const timber = lit({
    map: paint(256, 1024, (c) => {
      c.fillStyle = "#674832";
      c.fillRect(0, 0, 256, 1024);
      for (let i = 0; i < 1700; i++) {
        c.strokeStyle = random() < 0.5 ? "#29160540" : "#e5bc8120";
        c.beginPath();
        const x = random() * 256,
          y = random() * 1300 - 360;
        c.moveTo(x, y);
        c.bezierCurveTo(x + 12, y + 140, x - 10, y + 220, x, y + 500);
        c.stroke();
      }
    }),
  });
  const cypress = [0x958c90, 0x837b78, 0xaea59e, 0x968e8e].map((color) =>
    lit({
      color,
      map: timber.map,
      bumpMap: timber.map,
      bumpScale: 0.0016,
      roughness: 0.51,
    }),
  );
  const textures = new T.TextureLoader();
  function tile(name, n, scaleZ, data = false) {
    const map = textures.load(new URL("materials/" + name + ".jpg", import.meta.url).href, invalidate);
    if (!data) map.colorSpace = T.SRGBColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(n, n * scaleZ);
    map.anisotropy = 4;
    return map;
  }
  function surface(name, n, color, roughness, relief = 0, scaleZ = 0.65) {
    const map = tile(name + "_Diffuse", n, scaleZ);
    const m = lit({ map, color, roughness });
    if (relief) {
      m.normalMap = tile(name + "_nor_gl", n, scaleZ, true);
      m.normalScale.set(relief, relief);
    }
    return m;
  }
  // Desaturate the game's brick scan in linear light to retain mortar and relief.
  const brick = surface("red_brick_03", 3.65, 0xffffff, 0.92, 0.48, 0.74);
  brick.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      float gray = dot(diffuseColor.rgb,vec3(.21,.72,.07));
      diffuseColor.rgb = vec3(1.0,.97,.95)*(.031 + gray*.86);
    `,
    );
  };
  const plaster = surface("concrete_wall_004", 3, 0xffffff, 0.97, 0.15);
  plaster.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      diffuseColor.rgb = vec3(.55) + diffuseColor.rgb * .98;
    `,
    );
  };
  const concrete = surface("concrete_wall_004", 2.8, 0xf7f0ed, 0.39, 0.21);
  // Planar reflection in the polished concrete. The low resolution spreads
  // highlights like a satin finish. No reflected frame is needed during pool.
  const reflection = new T.WebGLRenderTarget(512, 288);
  const mirror = new T.PerspectiveCamera();
  const viewport = new T.Vector2();
  const strength = { value: 0 };
  concrete.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      mirrorMap: { value: reflection.texture },
      viewport: { value: viewport },
      strength,
    });
    shader.fragmentShader =
      "uniform sampler2D mirrorMap; uniform vec2 viewport; uniform float strength;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      vec2 uvFloor=gl_FragCoord.xy/viewport;
      uvFloor.y=1.-uvFloor.y;
      vec2 blur = vec2(.002,.005);
      uvFloor += (normal.xy - (viewMatrix * vec4(0.,1.,0.,0.)).xy) * .055;
      vec3 refl = texture2D(mirrorMap,uvFloor).rgb * .4 +
        (texture2D(mirrorMap,uvFloor+blur).rgb + texture2D(mirrorMap,uvFloor-blur).rgb +
         texture2D(mirrorMap,uvFloor+vec2(-blur.x,blur.y)).rgb + texture2D(mirrorMap,uvFloor+vec2(blur.x,-blur.y)).rgb)*.15;
      float grazing=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.);
      outgoingLight=mix(outgoingLight,refl,strength*(.047+.26*grazing));
      #include <opaque_fragment>`,
      );
  };
  function reflect(renderer, camera, active) {
    illumination.begin(currentFloor);
    strength.value = active ? 1 : 0;
    if (!active) return;
    renderer.getDrawingBufferSize(viewport);
    mirror.copy(camera);
    mirror.position.y = -camera.position.y;
    mirror.rotation.set(-camera.rotation.x, camera.rotation.y, 0, "YXZ");
    for (const slab of slabs) slab.visible = false;
    renderer.setRenderTarget(reflection);
    renderer.render(scene, mirror);
    renderer.setRenderTarget(null);
    for (const slab of slabs) slab.visible = true;
    illumination.prepare(renderer, camera);
  }
  const paving = surface("concrete_pavement_02", 6, 0xf0eae4, 0.72);
  // Curve each leaf across the centre vein and sag towards the tip.
  const frond = new T.PlaneGeometry(1, 1, 6, 12);
  const pos = frond.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      t = pos.getY(i) + 0.5;
    const edge = Math.pow(Math.sin(pi * t), 0.66);
    pos.setXYZ(i, x * edge, 0.26 * Math.sin(pi * t) - 0.19 * t + 0.27 * Math.abs(x) * edge, t);
  }
  frond.computeVertexNormals();
  const vein = paint(128, 256, (c, w, h) => {
    c.fillStyle = "#eaeee1";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#86946666";
    for (let i = 0; i < 22; i++) {
      for (const dir of [-1, 1]) {
        c.beginPath();
        c.moveTo(64, i * 13);
        c.quadraticCurveTo(64 + 28 * dir, i * 13 - 18, 64 + 64 * dir, i * 13 - 48);
        c.stroke();
      }
    }
    c.fillStyle = "#ffffb8";
    c.fillRect(63, 0, 2, h);
  });
  const leaves = [0x385828, 0x709041, 0x416628, 0x214822].map((color) =>
    lit({
      color,
      map: vein,
      side: T.DoubleSide,
      roughness: 0.42,
    }),
  );
  const vessel = new T.CylinderGeometry(0.235, 0.185, 0.51, 48);
  function planter(x, z, h = 1.4) {
    put(vessel, wall, x, 0.26, z, 1, 1, 1);
    cyl(0x372c19, x, 0.515, z, 0.22, 0.012);
    shadow(x, z, 0.95, 0.95);
    for (let i = 0; i < 32; i++) {
      const a = i * 2.399,
        t = (i + 1) / 32;
      const r = 0.14 + 0.25 * (1 - t),
        y = 0.54 + (h - 0.61) * (0.22 + 0.78 * t);
      const X = Math.sin(a) * r,
        Z = Math.cos(a) * r;
      put(
        round,
        0x385327,
        x + X * 0.5,
        0.5 + (y - 0.5) * 0.5,
        z + Z * 0.5,
        0.009,
        Math.hypot(r, y - 0.5),
        0.009,
        a,
        Math.atan2(r, y - 0.5),
      );
      const len = 0.23 + random() * 0.21;
      put(frond, leaves[i % 4], x + X, y, z + Z, len * 0.51, len, len, a, 0.32 - t * 0.94, random() - 0.5);
    }
    stop(x, z, 0.54, 0.54);
  }
  const smoke = lit({
    color: 0xffda8c,
    metalness: 0.52,
    roughness: 0.085,
    envMapIntensity: 2.2,
    transparent: true,
    depthWrite: false,
    opacity: 0.49,
    side: T.DoubleSide,
  });
  const bulb = flat({ color: 0xfff7d6 });
  const halo = flat({
    map: paint(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 1, 64, 64, 64);
      g.addColorStop(0, "#fff6b8fc");
      g.addColorStop(0.14, "#ffcd69b0");
      g.addColorStop(0.42, "#ffc16426");
      g.addColorStop(1, "#ffab2400");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }),
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
  function lamp(x, z, y = 2.26, r = 0.14, metal = false) {
    cyl(metal ? silver : black, x, (3.35 + y) / 2, z, 0.003, 3.35 - y);
    cyl(metal ? wall : black, x, 3.327, z, 0.048, 0.044);
    cyl(brass, x, y + r, z, 0.028, 0.09);
    put(orb, metal ? smoke : globe, x, y, z, r * 2, r * 2, r * 2);
    if (metal) {
      cyl(brass, x, y + r * 0.54, z, 0.021, r * 0.76);
      put(orb, bulb, x, y, z, 0.072, 0.089, 0.072);
      put(plane, halo, x, y, z + 0.044, 0.61, 0.61, 1);
    }
  }
  const { seat, sofa, receptionLounge, upstairsLounge } = createFurniture({
    put,
    stop,
    brass,
    black,
    timber,
    silver,
  });
  // Outside glazing is a single pane. The two-sided box used for internal
  // partitions doubled reflections and obscured the view from the upper floors.
  const pane = glass.clone();
  pane.side = T.FrontSide;
  pane.opacity = 0.115;
  // Reflect the line of ceiling downlights in the glazing by intersecting
  // the reflected camera ray with the soffit. No second room render.
  pane.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
      vec3 eye = normalize(vViewPosition);
      vec3 ray = inverseTransformDirection(reflect(-eye,normal),viewMatrix);
      vec3 point = cameraPosition - inverseTransformDirection(eye,viewMatrix) * length(vViewPosition);
      float t = (3.0-point.y)/max(.001,ray.y);
      vec2 ceiling = point.xz + ray.xz*t;
      vec2 cell = mod(ceiling+vec2(1.5,2.15),vec2(3.,4.3))-vec2(1.5,2.15);
      float r2 = dot(cell,cell);
      float glint = (.65*exp(-r2*165.)+.11*exp(-r2*6.))*(1.-smoothstep(6.,9.,abs(ceiling.y)));
      outgoingLight += glint*vec3(1.,.94,.79);
      diffuseColor.a += glint;
      #include <opaque_fragment>`,
    );
  };
  const vent = flat({
    map: paint(256, 32, (c) => {
      c.fillStyle = "#aaa59d";
      c.fillRect(0, 0, 256, 32);
      for (let x = 2; x < 256; x += 5) {
        c.fillStyle = "#6f695d";
        c.fillRect(x, 0, 2, 32);
        c.fillStyle = "#ded9ca";
        c.fillRect(x + 2, 0, 1, 32);
      }
    }),
  });
  function windows(left, top, w, d) {
    for (const z of [top, 6.5]) {
      const x = left + w / 2;
      const inward = z === top ? 1 : -1;
      put(plane, pane, x, 1.7, z, w, 3.32, 1, inward > 0 ? 0 : pi, 0, 0, false);
      box(wall, x, 0.32, z, w, 0.52, 0.31);
      box(ink, x, 0.03, z, w, 0.06, 0.18);
      box(wall, x, 0.593, z, w, 0.026, 0.33);
      box(black, x, 0.616, z, w, 0.019, 0.047);
      box(wall, x, 3.125, z, w, 0.45, 0.29);
      for (let i = 10; i > left; i -= 2) {
        box(black, i, 1.76, z, 0.079, 2.29, 0.084);
        box(silver, i, 1.76, z + inward * 0.046, 0.044, 2.29, 0.024);
        if (i - 1.8 > left)
          put(plane, vent, i - 1, 0.607, z + inward * 0.095, 1.49, 0.066, 1, 0, -pi / 2, 0, false);
      }
    }
    for (const x of [left, 10]) {
      const z = top + d / 2;
      const inward = x === left ? 1 : -1;
      put(plane, pane, x, 1.65, z, d, 3.3, 1, (inward * pi) / 2, 0, 0, false);
      box(wall, x, 0.32, z, 0.31, 0.52, d);
      box(ink, x, 0.03, z, 0.18, 0.06, d);
      box(wall, x, 0.593, z, 0.33, 0.026, d);
      box(black, x, 0.616, z, 0.047, 0.019, d);
      box(wall, x, 3.125, z, 0.29, 0.45, d);
      for (let i = 6.5; i > top; i -= 1.625) {
        box(black, x, 1.76, i, 0.084, 2.29, 0.079);
        box(silver, x + inward * 0.046, 1.76, i, 0.024, 2.29, 0.044);
        if (i - 1.5 > top)
          put(plane, vent, x + inward * 0.095, 0.607, i - 0.81, 1.18, 0.066, 1, pi / 2, -pi / 2, 0, false);
      }
      if (left > -18 && x === left) box(0xd1cbbd, x + 0.097, 2.39, -4.87, 0.014, 1.57, 3.22);
      // Fabric roller shades hang just inside the lounge glazing.
      if (left < -18 && x === left) {
        for (let edge = 6.5; edge > top + 1.4; edge -= 1.625) {
          const h = edge > 0 ? 0.81 : 1.09;
          box(0xbdb9af, x + 0.096, 3.31 - h * 0.5, edge - 0.817, 0.012, h, 1.602);
          box(silver, x + 0.095, 3.31 - h, edge - 0.817, 0.028, 0.022, 1.608);
        }
      }
    }
  }
  const well = { x: -0.65, z: 1.05, radius: 1.22, height: 3.5 };
  function shell(upper) {
    // The lower ceiling and upper floor share a circular opening. Preserve
    // the full slab UVs so the polished surface has no seams at the rim.
    const ceiling = upper ? 0x454441 : plaster;
    const [limitX, limitZ] = officeBounds[upper ? 2 : 1];
    const left = limitX - 0.4,
      top = limitZ - 0.41;
    const w = 10 - left,
      d = 6.5 - top,
      midX = left + w / 2,
      midZ = top + d / 2;
    const outline = [
      new T.Vector2(left, top),
      new T.Vector2(10, top),
      new T.Vector2(10, 6.5),
      new T.Vector2(left, 6.5),
    ];
    const hole = Array.from({ length: 96 }, (_, i) => {
      const a = (2 * pi * i) / 96;
      return new T.Vector2(well.x + well.radius * Math.sin(a), well.z + well.radius * Math.cos(a));
    });
    const open = new T.BufferGeometry();
    const vertices = outline.concat(hole);
    open.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        vertices.flatMap((v) => [v.x, 0, v.y]),
        3,
      ),
    );
    open.setAttribute(
      "uv",
      new T.Float32BufferAttribute(
        vertices.flatMap((v) => [0.5 + v.x / 20, 0.5 - v.y / 13]),
        2,
      ),
    );
    const indices = T.ShapeUtils.triangulateShape(outline, [hole]).flat();
    open.setIndex(upper ? indices.reverse() : indices);
    open.computeVertexNormals();
    if (upper) {
      put(open, concrete, 0, 0, 0, 1, 1, 1);
      put(cube, ceiling, midX, 3.43, midZ, w, 0.16, d, 0, 0, 0, false);
    } else {
      box(concrete, midX, -0.075, midZ, w, 0.15, d);
      put(open, ceiling, 0, 3.35, 0, 1, 1, 1, 0, 0, 0, false);
    }
    for (let x = 9; x > left; x -= 3) {
      const split = x === 0;
      // Terminate the beam and services either side of the opening.
      const spans = split
        ? [
            [top, well.z - well.radius],
            [well.z + well.radius, 6.5],
          ]
        : [[top, 6.5]];
      for (const [start, end] of spans) {
        const z = (start + end) / 2;
        box(ceiling, x, 3.255, z, 0.23, 0.19, end - start);
        for (let i = 0; i < 3; i++)
          put(round, upper ? ink : wall, x + 0.22 + i * 0.06, 3.265, z, 0.04, end - start, 0.04, 0, pi / 2);
      }
      for (const z of upper ? [-9.6, -6.2, -3.2, 0, 4.3] : [-4.3, 0, 4.3]) {
        if (split && z === 0) continue;
        cyl(ink, x, 3.086, z, 0.061, 0.16);
        cyl(globe, x, 3, z, 0.058, 0.01);
      }
    }
    for (const z of [-4.85, 4.85]) {
      box(ceiling, midX, 3.17, z, w, 0.13, 0.16);
      for (const x of [left + 0.36, 9.56]) {
        box(wall, x, 1.6, z, 0.38, 3.2, 0.38);
        stop(x, z, 0.38, 0.38);
      }
    }
    for (const z of [-2.4, 2.55]) {
      put(round, upper ? ink : wall, midX, 3.11, z, 0.068, w, 0.068, 0, 0, pi / 2);
      for (let i = -8; i <= 8; i += 4) {
        cyl(silver, i, 3.23, z, 0.007, 0.24);
        put(round, silver, i, 3.11, z, 0.081, 0.058, 0.081, 0, 0, pi / 2);
      }
    }
    windows(left, top, w, d);
    // Warm pin lights on the dark exposed services over the games aisle.
    if (upper) {
      for (const x of [-18.13, -14.34]) {
        box(black, x, 2.988, -4.91, 0.043, 0.042, 12.3);
        for (let i = 0; i < 6; i++) {
          const z = 0.45 - 2.14 * i;
          cyl(black, x, 2.925, z, 0.061, 0.12);
          cyl(globe, x, 2.862, z, 0.052, 0.015);
          put(plane, halo, x, 2.838, z, 0.64, 0.64, 1, pi / 2, 0, 0, false);
          put(plane, halo, x, 2.838, z, 0.64, 0.64, 1, 0, 0, 0, false);
        }
      }
    }
  }
  function staircase(upper) {
    const { x, z, radius, height } = well;
    const base = upper ? -height : 0;
    const steps = 17,
      rise = height / (steps + 1);
    const landing = pi / 4,
      sweep = 2 * pi - landing,
      turn = sweep / steps;
    const entry = landing / 2,
      outer = radius - 0.016;
    stop(x, z, 2.44, 2.44);

    // Bend a segmented box into a solid annular sector. The same machining
    // gives the treads, landing, fascia and top guard continuous outer arcs.
    function sector(angle, inside, outside) {
      const geo = new T.BoxGeometry(1, 1, 1, Math.ceil(angle * 16));
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = p.getX(i) * angle;
        const r = inside + (p.getZ(i) + 0.5) * (outside - inside);
        p.setX(i, r * Math.sin(a));
        p.setZ(i, r * Math.cos(a));
      }
      geo.computeVertexNormals();
      return geo;
    }

    // Keep the downstairs view out of the upstairs mirror. Its virtual
    // camera is below the floor and would otherwise reflect the stairwell.
    if (upper) finish();
    const start = floor.group.children.length;
    if (upper) {
      // A small portion of the reception lobby seen through the open risers.
      const stone = lit({ map: concrete.map, color: 0xf7efe3, roughness: 0.53 });
      box(stone, 0, base - 0.075, 0, 20, 0.15, 13);
      for (const edge of [-1, 1]) {
        box(wall, 0, base + 0.27, 6.5 * edge, 20, 0.54, 0.27);
        for (let i = -8; i <= 8; i += 2) box(silver, i, base + 1.7, 6.5 * edge, 0.052, 3.35, 0.15);
      }
      box(ink, 3.35, base + 0.067, 1.04, 3.18, 0.13, 0.85);
      box(brass, 3.35, base + 0.63, 1.04, 3.32, 1.04, 0.96);
      box(brick, 3.39, base + 1.67, -0.57, 4.6, 3.34, 0.24);
    } else {
      shadow(x, z, 3.6, 3.6);
      put(cube, 0x383736, 0, 6.89, 0, 20, 0.1, 13, 0, 0, 0, false);
    }

    const tread = sector(turn, 0.083, outer);
    const stud = new T.CylinderGeometry(0.5, 0.5, 1, 10);
    const steel = lit({ color: 0x25242a, metalness: 0.35, roughness: 0.51 });
    const inlay = lit({ color: 0xf1c780, metalness: 0.49, roughness: 0.29 });
    cyl(black, x, base + height / 2, z, 0.092, height);
    cyl(black, x, base + 0.019, z, 0.174, 0.038);
    for (let j = 0; j < 8; j++) {
      const a = (j * pi) / 4;
      cyl(black, x + 0.139 * Math.sin(a), base + 0.044, z + 0.139 * Math.cos(a), 0.013, 0.012);
    }
    for (let i = 0; i <= steps; i++) {
      const a = entry + i * turn;
      const y = base + (i + 1) * rise;
      const plate = i < steps ? tread : sector(landing, 0.083, radius + 0.006);
      put(plate, steel, x, y - 0.023, z, 1, 0.046, 1, i < steps ? a + turn / 2 : 0);
      // Brass anti-slip studs run radially along the leading edge.
      const s = Math.sin(a),
        c = Math.cos(a);
      for (let j = 0; j < 15; j++) {
        const r = 0.18 + j * 0.068;
        put(stud, inlay, x + s * r + 0.028 * c, y + 0.002, z + c * r - 0.028 * s, 0.027, 0.005, 0.027);
      }
      // Polished wear line and folded lip below the leading edge.
      box(silver, x + s * 0.646 + c * 0.005, y, z + c * 0.646 - s * 0.005, 0.005, 0.002, 1.098, a);
      box(black, x + s * 0.65, y - 0.057, z + c * 0.65, 0.026, 0.028, 1.11, a);
      if (i === steps) break;
      for (let k = 0; k < 2; k++) {
        const b = a + (k * turn) / 2;
        const high = base + height;
        box(
          black,
          x + Math.sin(b) * outer,
          (y + high) / 2 - 0.03,
          z + Math.cos(b) * outer,
          0.036,
          high - y + 0.06,
          0.061,
          b,
        );
      }
    }

    // Continuous round handrail swept to the same pitch as the steps.
    const rail = new T.CylinderGeometry(0.024, 0.024, 1, 10, steps * 6);
    const p = rail.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) + 0.5,
        a = entry + t * sweep;
      const r = 1.114 + p.getX(i);
      p.setXYZ(i, r * Math.sin(a), 0.96 + (0.5 + t * steps) * rise + p.getZ(i), r * Math.cos(a));
    }
    rail.computeVertexNormals();
    put(rail, black, x, base, z, 1, 1, 1);
    for (let j = 0; j <= steps; j++) {
      const a = entry + j * turn;
      box(
        black,
        x + 1.158 * Math.sin(a),
        base + 0.96 + (0.5 + j) * rise,
        z + 1.158 * Math.cos(a),
        0.019,
        0.019,
        0.092,
        a,
      );
    }
    put(sector(2 * pi, 1.168, 1.246), black, x, base + height - 0.078, z, 1, 0.173, 1);
    if (upper) {
      finish();
      slabs.push(...floor.group.children.slice(start));
    }
    const top = base + height;
    cyl(black, x, top + 0.535, z, 0.092, 1.07);
    for (let i = 0; i <= 2 * steps; i++) {
      const a = entry + (i * turn) / 2;
      box(black, x + outer * Math.sin(a), top + 0.52, z + outer * Math.cos(a), 0.036, 1.04, 0.061, a);
    }
    put(sector(sweep, 1.168, 1.24), black, x, top + 1.035, z, 1, 0.046, 1, pi);
  }
  function entrance() {
    floor = floors[0];
    box(paving, 0, -0.1, 5, 32, 0.2, 10);
    box(concrete, 0, -0.075, -3, 26, 0.15, 6);
    box(0x474747, 0, -0.15, 14.5, 60, 0.25, 9);
    for (let i = -18; i < 20; i += 5) box(0xf8f0cf, i, -0.018, 14, 2.6, 0.012, 0.1);
    for (let i = -14; i < 15; i += 2) {
      if (i !== 0) box(0x83939b, i, 3.9, 0, 0.076, 7.8, 0.165);
      box(0x627789, i, 16, -0.45, 1.97, 16, 0.08);
      box(ink, i, 16, -0.34, 0.14, 16, 0.1);
    }
    for (let i = 8; i < 25; i += 2.8) box(ink, 0, i, -0.25, 30, 0.2, 0.12);
    box(ink, 0, 8.4, -3, 30, 0.8, 6);
    for (const x of [-7.8, 7.8]) {
      box(glass, x, 3.9, 0, 11.6, 7.8, 0.04);
      stop(x, 0, 11.6, 0.1);
      for (const y of [3.2, 5.6, 7.72]) box(silver, x, y, 0.02, 11.6, 0.075, 0.1);
      cyl(wall, x / 3, 4, 0.14, 0.32, 8);
      box(timber, x, 2.4, -5.85, 10.5, 4.8, 0.24);
      for (let i = 0; i < 3; i++) planter(x + 1.05 * i - 1, 1.2, 1.58);
    }
    box(glass, 0, 5.55, 0, 4, 4.5, 0.05);
    box(ink, 0, 3.16, 1.04, 5.72, 0.2, 2.58);
    sign("2   ST CLAIR AV W", 0, 3.475, 2.32, 4.85, 0.53, "#272729");
    for (const x of [-1.9, 1.9]) {
      box(silver, x, 1.5, 0, 0.09, 3, 0.15);
      box(glass, x * 0.81, 1.5, 0, 0.75, 3, 0.055);
      box(silver, x * 0.64, 1.5, 0.06, 0.047, 3, 0.08);
      box(silver, x * 0.68, 1.24, 0.13, 0.038, 0.76, 0.05);
      stop(x * 0.82, 0, 0.78, 0.15);
      for (const z of [-1.7, -4]) box(globe, x, 3.29, z, 2.8, 0.035, 0.055);
    }
    box(0x413d38, 0, 2.1, -5.9, 6, 4.2, 0.2);
    box(ink, 0, 1.32, -5.81, 2.32, 2.64, 0.09);
    for (const x of [-3.1, 3.1]) {
      for (let i = 0; i < 19; i++) box(oak, x * 1.63 + i * 0.173 - 1.6, 1.66, -5.68, 0.07, 3.32, 0.22);
      box(silver, x, 1.6, -4.2, 0.06, 3.2, 2.86);
      stop(x, -4.2, 0.06, 2.86);
    }
    box(wall, 0, 3.43, -3.1, 24, 0.18, 6);
    for (const x of [-0.55, 0.55]) box(silver, x, 1.28, -5.74, 1.085, 2.56, 0.1);
    sign("↑   14    Georgian", 0, 2.83, -5.76, 2.52, 0.37);
    sign("14", 1.37, 1.32, -5.68, 0.32, 0.42);
    for (let i = 0; i < 44; i++) box(oak, (i - 22) * 0.4, 3.23, -2.83, 0.056, 0.19, 5.55);
    box(0x363533, 0, 0.005, -0.55, 3, 0.008, 1.8);
    for (let x of [-4.3, 4.3]) planter(x, -4.45, 2.38);
    box(ink, -4.2, 1, 2.7, 0.091, 2, 0.11);
    sign("St Clair Av W", -4.2, 2.11, 2.71, 2.07, 0.34, "#144979");
    stop(-4.2, 2.7, 0.25, 0.25);
    finish();
  }
  function reception() {
    floor = floors[1];
    shell(false);
    staircase(false);
    // Reception and the current backlit, single-line blue wordmark.
    box(brick, 3.39, 1.67, -0.57, 4.6, 3.34, 0.24);
    stop(3.39, -0.57, 4.6, 0.24);
    panel(
      paint(1024, 280, (c) => {
        c.font = "bold 212px Avenir Next, Arial";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.shadowBlur = 39;
        c.shadowColor = "white";
        for (let i = 0; i < 8; i++) {
          c.fillStyle = "#fff";
          c.fillText("Georgian", 512, 138);
        }
        c.shadowBlur = 0;
        for (let i = 7; i >= 0; i--) {
          c.fillStyle = i ? "#112960" : "#2746da";
          c.fillText("Georgian", 512 + i, 138 + i);
        }
      }),
      3.39,
      2.02,
      -0.44,
      2.37,
      0.65,
      0,
      true,
    );
    box(ink, 3.35, 0.067, 1.04, 3.18, 0.13, 0.85);
    box(brass, 3.35, 0.63, 1.04, 3.32, 1.04, 0.96);
    const brushed = paint(1024, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, h);
      ["#8e5e26", "#edce8c", "#c29a54", "#9b6737", "#e7bd77"].forEach((color, i) =>
        g.addColorStop(i / 4, color),
      );
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 1800; i++) {
        c.fillStyle = random() < 0.5 ? "#4d2b110b" : "#fff6c10d";
        c.fillRect(random() * w, random() * h, 170, 1);
      }
    });
    const metal = lit({ map: brushed, roughness: 0.45, metalness: 0.31 });
    put(plane, metal, 3.35, 0.63, 1.524, 3.31, 1.03, 1);
    stop(3.35, 1.04, 3.32, 0.96);
    shadow(3.35, 1.04, 5.1, 2);
    // Countertop details give the metal a visible scale and bevel.
    box(brass, 3.35, 1.155, 1.04, 3.335, 0.018, 0.973);
    for (const x of [2.02, 4.68]) box(0x997445, x, 0.635, 1.526, 0.004, 1.034, 0.004);
    box(silver, 3.8, 1.178, 0.82, 0.355, 0.022, 0.229);
    box(black, 3.8, 1.284, 0.924, 0.35, 0.233, 0.012, 0, 0.205);
    box(silver, 3.8, 1.287, 0.931, 0.342, 0.224, 0.004, 0, 0.205);
    put(orb, wall, 3.8, 1.292, 0.936, 0.024, 0.025, 0.006);
    for (const x of [2.66, 2.91]) {
      box(black, x, 1.173, 1.22, 0.215, 0.012, 0.277);
      box(wall, x, 1.181, 1.22, 0.205, 0.006, 0.262);
      box(black, x, 1.186, 1.27, 0.132, 0.005, 0.007, 0.23);
    }
    cyl(0xe7dfd0, 4.158, 1.224, 1.12, 0.052, 0.122);
    cyl(0x432f21, 4.158, 1.286, 1.12, 0.045, 0.004);
    put(new T.TorusGeometry(0.034, 0.007, 8, 20), wall, 4.21, 1.23, 1.12, 1, 1, 1);
    for (let i = 0; i < 9; i++)
      lamp(2.196 + i * 0.283, 0.76 + (i % 2) * 0.51, 2.64 + Math.sin(i * 2) * 0.134, 0.144, true);
    planter(5.36, 0.58);
    receptionLounge();
    // Glazed meeting room with bent cypress ends and an open side door.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 36; i++) {
        const angle = (i / 35 - 0.5) * pi;
        box(
          cypress[Math.floor(random() * 4)],
          -6 + side * (1.54 + Math.cos(angle) * 1.67),
          1.66,
          -3.03 + Math.sin(angle) * 1.67,
          0.12,
          3.32,
          0.151,
          -angle * side,
        );
      }
      const z = -3.03 + side * 1.67;
      for (let i = 0; i < 20; i++) box(cypress[i % 4], -7.44 + i * 0.151, 2.94, z, 0.15, 0.78, 0.144);
      box(glass, -6.57, 1.28, z, 1.95, 2.56, 0.026);
      box(silver, -5.59, 1.28, z, 0.04, 2.56, 0.045);
      stop(-6.57, z, 1.95, 0.05);
    }
    stop(-8.25, -3.03, 1.86, 3.37);
    stop(-3.75, -3.03, 1.86, 3.37);
    box(oak, -6, 0.74, -3.03, 3.09, 0.1, 1.18);
    stop(-6, -3.03, 3.18, 2.45);
    for (const side of [-1, 1]) {
      box(ink, -6 + side * 0.96, 0.35, -3.03, 0.1, 0.7, 0.81);
      for (let i = -1; i < 2; i++) seat(-6 + 0.82 * i, -3.03 + side * 0.93, side > 0 ? pi : 0);
    }
    for (const x of [1, 4, 7]) {
      box(wall, x, 1.6, -4.35, 0.1, 3.2, 4.28);
      stop(x, -4.35, 0.1, 4.28);
      box(glass, x + 1, 1.61, -2.24, 1.97, 3.22, 0.031);
      stop(x + 1, -2.24, 1.97, 0.04);
      box(wall, x + 1.4, 0.74, -4.86, 2.2, 0.09, 0.9);
      stop(x + 1.4, -4.55, 2.23, 1.6);
      for (let i of [-1, 1]) box(ink, x + 1.4 + i * 0.87, 0.34, -4.86, 0.045, 0.7, 0.77);
      seat(x + 1.4, -4.04, pi);
      box(ink, x + 1.4, 1.22, -5, 0.83, 0.45, 0.046);
      box(silver, x + 1.4, 0.9, -5, 0.07, 0.29, 0.07);
    }
    // Timber fins behind the two stage displays filter direct daylight.
    for (let i = 0; i < 50; i++) box(timber, -9.83 + 0.156 * i, 1.65, 6.34, 0.113, 3.3, 0.118, 0.27);
    for (let x of [-8.35, -3.65]) {
      box(glass, x, 1.6, 0.36, 3.29, 3.2, 0.022);
      stop(x, 0.36, 3.29, 0.05);
      for (let dx of [-1.64, 1.64]) box(ink, x + dx, 1.6, 0.36, 0.05, 3.2, 0.05);
    }
    sign("Compute Rush    /    Play here", -6, 2.75, 0.305, 3.4, 0.36, "#161c23", "white", pi);
    // Side door facing the landing. Keep a clear path to the centre aisle.
    for (const [from, to] of [
      [0.36, 2.43],
      [4.16, 6.32],
    ]) {
      box(glass, -2.02, 1.6, (from + to) / 2, 0.035, 3.2, to - from);
      stop(-2.02, (from + to) / 2, 0.035, to - from);
    }
    for (const z of [2.43, 4.16]) box(ink, -2.02, 1.6, z, 0.047, 3.2, 0.047);
    sign("Compute Rush", -1.987, 2.648, 3.295, 1.76, 0.308, "#203dcc", "white", pi / 2);
    lowerWing(fittings());
    finish();
  }
  function fittings() {
    return {
      box,
      cyl,
      put,
      wall,
      ink,
      oak,
      black,
      brass,
      silver,
      glass,
      timber,
      globe,
      paint,
      sign,
      seat,
      sofa,
      planter,
      shadow,
      stop,
      random,
      panel,
      directory,
      lamp,
    };
  }
  const directory = paint(2816, 928, (c) => drawPortfolio(c));
  let disposed = false;
  loadPortfolioAtlas()
    .then((atlas) => {
      if (disposed) return;
      drawPortfolio(directory.image.getContext("2d"), 0, 0, 2816, 928, atlas);
      directory.needsUpdate = true;
      invalidate();
    })
    .catch(() => {}); // Names remain readable if the atlas is unavailable.
  function clubhouse() {
    floor = floors[2];
    shell(true);
    staircase(true);
    box(0x242525, 3.7, 1.67, -6.2, 10.9, 3.34, 0.22);
    box(oak, 3.7, 1.51, -6.035, 7.9, 2.68, 0.11);
    panel(directory, 3.7, 1.51, -5.97, 7.7, 2.54);
    sign("G E O R G I A N      /      P O R T F O L I O", 3.7, 3, -6.07, 3.9, 0.26, "#242525");
    stop(3.7, -6.15, 10.9, 0.4);
    planter(-0.92, -5.47, 2.22);
    planter(8.4, -5.44, 2.07);
    // A reading nook between the directory and the coffee counter.
    upstairsLounge(7.32, -3.22);
    shadow(poolTable.x, poolTable.z, 4.85, 2.83);
    stop(poolTable.x, poolTable.z, 2.84, 1.57);
    // Suspended sign at the turn from the stairs toward the games room.
    for (const z of [2.76, 4.48]) cyl(0x282832, -4.32, 2.97, z, 0.004, 0.75);
    box(0x18213a, -4.32, 2.47, 3.62, 0.04, 0.26, 2.07);
    sign("Table tennis   ·   Pool   ↑", -4.298, 2.47, 3.62, 2.06, 0.25, "#18213a", "white", pi / 2);
    sign("Stairs   ·   Portfolio   ↑", -4.342, 2.47, 3.62, 2.06, 0.25, "#18213a", "white", -pi / 2);
    const kit = fittings();
    gamesRoom(kit);
    upperWing(kit);
    // The counter runs along the east wall. Keep all cabinetry on a
    // single local axis so both visual batches and blockers rotate together.
    finish();
    const first = floor.group.children.length;
    const blockers = floor.obstacles.length;
    kitchen(kit);
    finish();
    const offsetX = 3.5,
      offsetZ = 8.625;
    for (const item of floor.group.children.slice(first)) {
      item.rotation.y = -pi / 2;
      item.position.set(offsetX, 0, offsetZ);
    }
    for (let i = blockers; i < floor.obstacles.length; i++) {
      const [left, top, right, bottom] = floor.obstacles[i];
      floor.obstacles[i] = [offsetX - bottom, offsetZ + left, offsetX - top, offsetZ + right];
    }
  }
  entrance();
  reception();
  clubhouse();
  const pool = createPool(),
    event = createEvent();
  pool.group.position.set(poolTable.x, 0, poolTable.z);
  pool.aim(null);
  floors[2].group.add(pool.group);
  event.group.rotation.y = pi;
  event.group.position.set(-6, 0, 3.39);
  floors[1].group.add(event.group);
  for (const [x, z, u, v] of event.obstacles) floors[1].obstacles.push([-u - 6, 3.39 - v, -x - 6, 3.39 - z]);
  const skyline = buildSkyline(paint, random);
  scene.add(skyline.group);
  const hemi = new T.HemisphereLight(0xfcfcff, 0xdfd8d4, 1.93);
  const sun = new T.DirectionalLight(0xfff6ea, 1.8);
  sun.position.set(-11, 5, -8);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 15, bottom: -15, near: 0.2, far: 51 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.01;
  sun.shadow.bias = -0.00015;
  scene.add(hemi, sun);
  scene.background = new T.Color(0xbfcfe4);
  scene.fog = new T.FogExp2(0xf2f6ff, 0.0123);
  const hdr = new T.HDRLoader().load(
    new URL("materials/urban_street_01_hdri.hdr", import.meta.url).href,
    (map) => {
      if (disposed) {
        map.dispose();
        return;
      }
      map.mapping = T.EquirectangularReflectionMapping;
      scene.environment = map;
      scene.environmentIntensity = 0.55;
      invalidate();
    },
  );
  const illumination = roomLighting(scene, floors);
  let currentFloor = 0;
  function show(i) {
    currentFloor = i;
    skyline.show(i);
    floors.forEach(({ group }, j) => (group.visible = i === j));
    sun.intensity = i ? 0.68 : 1.8;
    sun.position.set(-24, 10.91, i ? -17.45 : 19.64);
    sun.shadow.needsUpdate = true;
  }
  function dispose() {
    disposed = true;
    reflection.dispose();
    illumination.dispose();
    event.dispose();
    sun.shadow.dispose();
    const resources = new Set([hdr]);
    scene.traverse((o) => {
      if (o.isInstancedMesh) resources.add(o);
      if (o.geometry) resources.add(o.geometry);
      for (const m of [o.material].flat())
        if (m) {
          resources.add(m);
          for (const tex of Object.values(m)) if (tex?.isTexture) resources.add(tex);
        }
    });
    for (const r of resources) r.dispose();
    scene.clear();
  }
  return { floors, show, dispose, pool, directory, reflect };
}
