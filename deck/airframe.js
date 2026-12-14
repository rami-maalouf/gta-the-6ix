import { a380Wing, a380Outline, wingMap, fenceMap } from "./a380-wing.js";
import { skin, hull, foil, add, strut, consolidate } from "./airliner-mesh.js";
import { airlineFor } from "./airlines.js";
import { aircraftShape } from "./airliner-shapes.js";
import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { shape, fuselagePaint, wingPaint, finPaint, wingletPaint, nacellePaint } from "./airliner-paint.js";

const tau = 2 * Math.PI;
const clamp = (t) => Math.min(1, Math.max(0, t));
const paint = (color, props) =>
  new T.MeshStandardMaterial({ color, metalness: 0.165, roughness: 0.34, envMapIntensity: 1.15, ...props });
const paints = new Map();
const wings = [];
function palette(profile, spec) {
  if (paints.has(profile)) return paints.get(profile);
  const { jet } = profile;
  const materials = {
    body: paint(0xffffff, { map: fuselagePaint(profile, spec) }),
    fin: paint(0xffffff, { map: finPaint(profile) }),
    tip: ["mea", "southwest", "westjet"].includes(profile.id)
      ? paint(0xffffff, { map: wingletPaint(profile.id) })
      : paint(profile.tip),
    wing: (wings[+jet] ??= paint(0xffffff, { map: wingPaint(jet) })),
    white: paint(0xf5f8fb),
    black: paint(0x12171d),
    blue: paint(0x0a1c42),
    pod:
      jet && !["mea", "emirates", "skycargo"].includes(profile.id)
        ? paint(profile.pod)
        : paint(0xffffff, { map: nacellePaint(profile) }),
    silver: paint(0xb2c3cf, { metalness: 0.64, roughness: 0.24 }),
    tyre: paint(0x10141a, { metalness: 0, roughness: 0.89 }),
    fan: paint(0x454f5a, { side: T.DoubleSide }),
  };
  if (spec.type === "A380-800") {
    materials.mainWing = paint(0xffffff, { map: wingMap(), metalness: 0.26 });
    materials.fence = paint(0xffffff, { map: fenceMap() });
  }
  paints.set(profile, materials);
  return materials;
}
// control surfaces rotate along the actual swept hinge, avoiding gaps in a turn.
function liftingSurface(model, side, tail) {
  const { spec, plane, low, controls, m, jet } = model;
  if (!tail && spec.type === "A380-800") return a380Wing(model, side);
  const [span, base, root, chord, sweep, taper, rise] = tail ? spec.tail : spec.wing;
  const point = (s, t, sign) => {
    const len = chord - taper * s;
    const lift = len * ((tail ? 0.081 : 0.118) * foil(t) * sign + 0.042 * t * (1 - t));
    return new T.Vector3(side * span * s, base + rise * s + lift, root + sweep * s + len * t);
  };
  function segment(a, b, start, end, type) {
    const pivot = type ? new T.Object3D() : plane;
    if (type) {
      pivot.position.copy(point(a, start, 0));
      plane.add(pivot);
      const axis = point(b, start, 0).sub(pivot.position).normalize().multiplyScalar(side);
      controls.push({ pivot, axis, type, side });
    }
    for (const sign of [1, -1]) {
      add(
        pivot,
        skin(
          low ? 4 : 11,
          low ? 2 : 8,
          (v, u) => {
            const s = a + u * (b - a),
              t = start + (end - start) * (0.5 - 0.5 * Math.cos(v * Math.PI));
            const p = point(s, t, sign).sub(pivot.position);
            return [p.x, p.y, p.z, s, t];
          },
          side * sign < 0,
        ),
        m.wing,
      );
    }
    if (type) consolidate(pivot);
  }
  if (low) segment(0, 1, 0, 1);
  else {
    segment(0, 1, 0, 0.741);
    if (tail) segment(0, 1, 0.743, 1, "elevator");
    else {
      segment(0, 0.67, 0.743, 1, "flap");
      segment(0.673, 1, 0.743, 1, "aileron");
      for (const s of [0.24, 0.42, 0.61]) {
        const p = point(s, 0.76, -1);
        strut(
          plane,
          [p.x, p.y, p.z - 0.27],
          [p.x, p.y - 0.06, p.z + (chord - taper * s) * 0.28],
          0.112,
          m.white,
          0.028,
        );
      }
    }
  }
  add(
    plane,
    skin(12, 1, (t, k) => [...point(1, t, 1 - 2 * k).toArray(), 1, t], side < 0),
    m.wing,
  );
  if (tail) return;
  const tip = point(1, 0, 0);
  if (jet) {
    // the 777 extends its wing outwards into a raked tip. narrowbodies turn up into winglets.
    const end = spec.winglet ?? spec.rake;
    const extent = spec.span / 2 - span;
    for (const sign of [-1, 1]) {
      add(
        plane,
        skin(
          low ? 4 : 10,
          low ? 3 : 10,
          (s, t) => {
            const len = chord - taper + (end.chord - chord + taper) * s;
            const thick = sign * (1 - s) * foil(t);
            const dx = spec.rake ? extent * s : extent * s ** end.curve + thick * 0.09;
            const dy = end.rise * s + (spec.rake ? 0.33 * thick : 0);
            return [tip.x + side * dx, tip.y + dy, tip.z + end.sweep * s + len * t, t, s];
          },
          spec.rake ? side * sign > 0 : side * sign < 0,
        ),
        spec.rake ? m.white : m.tip,
      );
    }
    if (spec.rake) tip.add(new T.Vector3(side * (extent - 0.082), end.rise, end.sweep - 0.1));
  }
  if (!low) {
    if (!jet) tip.x -= side * 0.082;
    const color = side > 0 ? 0x14f483 : 0xe90f18;
    strut(
      plane,
      tip.toArray(),
      [tip.x, tip.y, tip.z + 0.28],
      0.082,
      paint(color, { emissive: color, emissiveIntensity: 1.61 }),
    );
  }
}
function stabilizer({ plane, low, jet, m, spec }, side) {
  const [y, root, sweep, chord, tip, thickness] = spec.fin;
  const height = (jet ? spec.height : 8.17) - y;
  const shapeAt = (s, t) => {
    const z = root + sweep * s + (chord + (tip - chord) * s) * t;
    const width = thickness * (1 - 0.8 * s) * foil(t);
    const u = jet ? (z - root) / (sweep + tip) : (z - 10.37) / 6.04;
    return [side * width, y + s * height, z, jet || side < 0 ? u : 1 - u, 1 - s];
  };
  add(plane, skin(low ? 3 : 11, low ? 7 : 28, shapeAt, side < 0), m.fin);
  if (spec.dorsal) {
    // the long dorsal fillet ahead of the 737 fin curves into its leading edge.
    add(
      plane,
      skin(
        8,
        2,
        (s, t) => {
          const z = root + sweep * s * 0.26 - spec.dorsal * (1 - s) ** 2;
          return [side * 0.18 * (1 - s) * t, y + 0.68 + (height * 0.26 - 0.68) * s - t, z, 0, 0];
        },
        side < 0,
      ),
      m.white,
    );
  }
  if (side === 1) {
    add(
      plane,
      skin(16, 1, (t, k) => {
        const [x, y, z] = shapeAt(1, t);
        return [x * (2 * k - 1), y, z, 0, 0];
      }),
      jet ? m.tip : m.blue,
    );
    if (!jet) {
      add(
        plane,
        hull(
          [
            [12.35, 0.01, 8, 8.015, 7.99],
            [12.6, 0.201, 8.01, 8.237, 7.79],
            [13.17, 0.253, 8.03, 8.34, 7.69],
            [16.415, 0.096, 8.056, 8.255, 7.857],
          ],
          low ? 10 : 24,
        ),
        m.blue,
      );
      add(
        plane,
        skin(2, 1, (s, t) => [(2 * t - 1) * 0.072, 3.28 + 0.99 * s * (1 - t), 10.77 - 4.57 * t, 0, 0]),
        m.white,
      );
    }
  }
}

function rotor(model, x, y, z, pod) {
  const { low, jet, m, plane, rotors } = model;
  const blades = low ? plane : new T.Object3D();
  if (!low) {
    blades.position.set(x, y, z);
    if (jet) blades.scale.setScalar(pod.radius / 1.335);
    plane.add(blades);
    rotors.push(blades);
  }
  if (low && jet) return;
  const n = jet ? (pod.blades ?? 20) : 6;
  for (let i = 0; i < n; i++) {
    const angle = (tau * i) / n;
    function blade(start, end, finish) {
      const geom = skin(low ? 3 : 9, low ? 2 : 5, (v, t) => {
        const r = start + v * (end - start);
        const chord = jet ? 0.16 * r + 0.032 : 0.172 - 0.101 * r * r;
        const dx = (jet ? 0.17 : 0.23) * r * r + chord * (2 * t - 1),
          dy = r * (jet ? 1.04 : 2.047);
        return [
          dx * Math.cos(angle) - dy * Math.sin(angle),
          dx * Math.sin(angle) + dy * Math.cos(angle),
          chord * (jet ? 1 : 0.64) * (t - 0.5) + 0.025 * Math.sin(Math.PI * t),
          r,
          t,
        ];
      });
      add(blades, geom, finish, low ? x : 0, low ? y : 0, low ? z : 0);
    }
    if (jet) blade(0.19, 1, m.fan);
    else {
      blade(0.134, 0.935, m.fan);
      blade(0.935, 1, model.tipPaint);
    }
  }
  if (!low) consolidate(blades);
}

function engine(model, side, pod) {
  const { jet, plane, m, low, spec } = model;
  const x = side * (jet ? pod.x : spec.track);
  const y = jet ? pod.y : 3.044;
  // the inlet, fan, exhaust and pylon share a local coordinate system based on the a220 nacelle.
  const radial = jet ? pod.radius / 1.335 : 1;
  function along(z) {
    if (!jet) return z;
    // on the gp7200 the cowl extends further aft relative to the exhaust plug.
    if (!pod.cowlLength) return pod.front + ((z + 5.95) * pod.length) / 6.43;
    if (z <= -1.595) return pod.front + ((z + 5.95) * pod.cowlLength) / 4.355;
    return pod.front + pod.length - ((0.48 - z) * (pod.length - pod.cowlLength)) / 2.075;
  }
  const vertical = pod?.height ? pod.height / 2.67 : radial;
  function ring(mat, ...rings) {
    add(
      plane,
      hull(
        rings.map(([z, r, dh = 0]) => [
          along(z),
          r * radial,
          y + dh,
          y + dh + r * vertical,
          y + dh - r * vertical,
        ]),
        low ? 12 : 36,
        pod?.clearance,
      ),
      mat,
      x,
    );
  }
  if (jet) {
    // rolled inlet lip, recessed fan and spinner, bypass duct and tapered exhaust cone.
    ring(
      m.pod,
      [-5.752, 1.228],
      [-5.21, 1.292],
      [-4.024, 1.335],
      [-2.723, 1.226],
      [-1.66, 1.052],
      [-1.595, 1.01],
    );
    ring(m.silver, [-5.738, 1.048], [-5.92, 1.079], [-5.95, 1.147], [-5.889, 1.203], [-5.751, 1.228]);
    ring(m.tyre, [-5.187, 0.01], [-5.187, 1.079], [-5.738, 1.048]);
    ring(m.black, [-5.78, 0.01], [-5.59, 0.183], [-5.212, 0.269], [-5.17, 0.32]);
    ring(m.tyre, [-1.595, 1.01], [-1.598, 0.014]);
    ring(m.fan, [-1.705, 0.79], [-0.79, 0.692], [-0.19, 0.48], [-0.19, 0.002]);
    ring(m.silver, [-0.32, 0.345], [0.48, 0.108], [0.48, 0.002]);
    const [span, base, , , , , rise] = spec.wing;
    const mount = pod.mount ?? base + (rise * pod.x) / span;
    // the long a380 pylons bridge from the fan case to behind the swept leading edge.
    const pylon = pod.mount
      ? [
          [pod.front + 1.55, 0.045, y + 1.74, y + 1.87, y + 1.5],
          [pod.front + 2.55, 0.223, y + 1.85, y + 2.12, y + 1.37],
          [pod.front + 5.62, 0.39, mount - 0.21, mount + 0.19, y + 1.01],
          [pod.front + 6.79, 0.38, mount - 0.32, mount + 0.14, y + 0.86],
          [pod.front + 8.63, 0.24, mount - 0.29, mount + 0.06, mount - 0.67],
          [pod.front + 10.28, 0.07, mount - 0.11, mount + 0.02, mount - 0.24],
        ]
      : [
          [-4.4, 0.022, 3.01, 3.11, 2.91],
          [-3.65, 0.175, 3.102, 3.41, 2.78],
          [-1.42, 0.271, 2.7, 3.28, 2.18],
          [0.91, 0.101, 2.55, 2.67, 2.43],
        ].map(([z, radius, ...heights], i) => {
          const anchor = i === 3 ? mount : y + radial * (heights[0] - 1.865);
          return [along(z), radius * radial, ...heights.map((h) => anchor + radial * (h - heights[0]))];
        });
    add(plane, hull(pylon, low ? 8 : 20), m.white, x);
    rotor(model, x, y, along(-5.361), pod);
  } else {
    ring(m.black, [-5.497, 0.01], [-5.358, 0.226], [-5.115, 0.366], [-4.69, 0.408]);
    add(
      plane,
      hull(
        [
          [-4.73, 0.436, 3.044, 3.5, 2.614],
          [-4.06, 0.556, 2.914, 3.538, 2.173],
          [-2.79, 0.619, 2.884, 3.568, 2.088],
          [0.92, 0.64, 2.876, 3.524, 2.113],
          [2.48, 0.527, 2.91, 3.439, 2.287],
          [3.39, 0.24, 2.774, 3.041, 2.536],
          [3.56, 0.014, 2.79, 2.81, 2.768],
        ],
        low ? 12 : 32,
      ),
      m.pod,
      x,
    );
    ring(m.tyre, [-4.495, 0.013, -0.423], [-4.391, 0.273, -0.49], [-3.882, 0.27, -0.514]);
    for (const k of [-1, 1])
      strut(plane, [x + 0.481 * k, 3.04, -2.72], [x + 0.702 * k, 3.045, -2.13], 0.176, m.fan, 0.154);
    rotor(model, x, y, -4.754);
    if (!low) {
      const disc = add(plane, new T.PlaneGeometry(4.12, 4.12), model.blur, x, y, -4.758);
      model.discs.push(disc);
    }
  }
}
function gearLeg(model, x, z, r, bogie = [0], bodyGear = false) {
  const { gear, legs, low, m, jet, spec } = model;
  const [span, base, , , , , rise] = spec.wing;
  const noseMount = jet ? spec.center - spec.fuselageRadius + 0.274 : 1.128;
  const mainMount = jet ? base + (rise * spec.track) / span : 2.591;
  const high = x === 0 || bodyGear ? noseMount : mainMount;
  const leg = low ? gear : new T.Object3D();
  if (!low) {
    leg.position.set(x, high, z);
    gear.add(leg);
  }
  const at = (dx, y, dz) => (low ? [x + dx, y, z + dz] : [dx, y - high, dz]);
  strut(leg, at(0, r, 0), at(0, high, 0), r * 0.22, m.silver, r * 0.31);
  if (!low) strut(leg, at(0, r + 0.25, 0), at(0, high, 0.51), r * 0.107, m.silver);
  if (bogie.length > 1) strut(leg, at(0, r, bogie[0]), at(0, r, bogie.at(-1)), r * 0.235, m.silver);
  const [inner, outer] = (x ? spec.mainTyre : spec.noseTyre) ?? [r * 0.17, r * 0.789];
  const axles = [];
  for (const offset of bogie) {
    strut(leg, at(-inner, r, offset), at(inner, r, offset), r * 0.17, m.silver);
    const axle = low ? gear : new T.Object3D();
    if (!low) {
      axle.position.set(0, r - high, offset);
      leg.add(axle);
      axles.push(axle);
    }
    for (const side of [-1, 1]) {
      const edge = (dx, dy = 0) => (low ? at(dx * side, r + dy, offset) : [dx * side, dy, 0]);
      strut(axle, edge(inner), edge(outer), r, m.tyre);
      strut(axle, edge(inner - r * 0.009), edge(outer + r * 0.014), r * 0.544, m.silver);
      if (!low) {
        const hub = outer + r * 0.006;
        strut(axle, edge(hub), edge(hub + r * 0.035), r * 0.295, m.black);
        strut(axle, edge(hub, r * 0.365), edge(hub + r * 0.025, r * 0.365), r * 0.086, m.black);
      }
    }
    if (!low) consolidate(axle);
  }
  if (!low) {
    consolidate(leg);
    legs.push({ leg, axles, x, r, bodyGear });
  }
}

function build(profile, low) {
  const { jet } = profile;
  const plane = new T.Object3D(),
    gear = new T.Object3D();
  const spec = aircraftShape(profile.type),
    m = palette(profile, spec);
  const model = { plane, gear, spec, jet, profile, m, low, controls: [], rotors: [], discs: [], legs: [] };
  plane.name = profile.name + " " + profile.model;
  gear.name = "gear";
  plane.add(gear);
  if (!jet) {
    model.tipPaint = paint(0xf7f8ef, { side: T.DoubleSide });
    if (!low) {
      model.blur = new T.MeshBasicMaterial({
        map: canvasMap(256, 256, (c) => {
          const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
          for (const [k, color] of [
            [0, "#13213100"],
            [0.19, "#14203999"],
            [0.58, "#1a24323c"],
            [0.936, "#121c2e26"],
            [0.94, "#edf3ff36"],
            [0.99, "#fafbff20"],
            [1, "#ffffff00"],
          ])
            g.addColorStop(k, color);
          c.fillStyle = g;
          c.fillRect(0, 0, 256, 256);
        }),
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
      });
    }
  }
  model.body = add(plane, hull(spec.body, low ? 16 : 56), m.body);
  for (const side of [-1, 1]) {
    liftingSurface(model, side, false);
    liftingSurface(model, side, true);
    stabilizer(model, side);
    for (const pod of spec.engines ?? [spec.engine]) engine(model, side, pod);
    gearLeg(model, spec.track * side, spec.axle, spec.radius, spec.bogie);
    if (spec.bodyGear) {
      const { track, axle, bogie } = spec.bodyGear;
      gearLeg(model, track * side, axle, spec.radius, bogie, true);
    }
  }
  gearLeg(model, 0, spec.nose, spec.noseRadius ?? (jet ? 0.357 : 0.286));
  const [, r, y] = spec.body.at(-1),
    end = spec.body.at(-1)[0];
  strut(plane, [0, y, end - 0.056], [0, y, end], r, m.black);
  if (!low) {
    model.beacon = paint(0xbc1218, { emissive: 0xff1404 });
    const roof = Math.max(...spec.body.map((station) => station[3]));
    const scale = jet ? spec.length / 38.7 : 1;
    const z = -3.32 * scale;
    strut(plane, [0, roof - 0.02, z], [0, roof + 0.11, z], 0.101, model.beacon, 0.071);
    if (spec.bellyBeacon) {
      const [bottom, at] = spec.bellyBeacon;
      strut(plane, [0, bottom + 0.02, at], [0, bottom - 0.11, at], 0.101, model.beacon, 0.071);
    }
    for (const at of [-6.81 * scale, 4.42 * scale]) {
      strut(plane, [0, roof - 0.03, at], [0, roof + (jet ? 0.362 : 0.324), at + 0.147], 0.076, m.white, 0.04);
    }
  }

  if (low) {
    // a single vertex colour batch carries all solid details on traffic clones.
    const finish = paint(0xffffff, { vertexColors: true, side: T.DoubleSide });
    for (const node of [plane, gear]) {
      for (const part of node.children) {
        if (!part.isMesh || part.material.map) continue;
        const n = part.geometry.attributes.position.count;
        const rgb = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) part.material.color.toArray(rgb, 3 * i);
        part.geometry.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
        part.material = finish;
      }
    }
  }
  consolidate(plane);
  consolidate(gear);
  return model;
}

const traffic = new Map();
export function createTrafficAircraft(jet, airport) {
  const profile = airlineFor(airport, jet);
  if (!traffic.has(profile)) traffic.set(profile, build(profile, true).plane);
  return traffic.get(profile).clone();
}

function ground(model) {
  const { spec, jet } = model;
  const size = Math.max(spec.length, spec.span) + 4;
  const plane = new T.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
  function patch(draw) {
    const map = canvasMap(768, 768, (c, w, h) => {
      c.translate(w / 2, h / 2);
      c.scale(w / size, h / size);
      draw(c);
    });
    map.flipY = true;
    const mesh = new T.Mesh(
      plane,
      new T.MeshBasicMaterial({
        map,
        depthWrite: false,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      }),
    );
    mesh.visible = false;
    return mesh;
  }
  model.contact = patch((c) => {
    for (const { leg, axles, r } of model.legs) {
      const x = leg.position.x;
      for (const axle of axles) {
        const z = leg.position.z + axle.position.z;
        const g = c.createRadialGradient(x, z, 0, x, z, r * 2.4);
        g.addColorStop(0, "#000f");
        g.addColorStop(0.35, "#000a");
        g.addColorStop(1, "#0000");
        c.fillStyle = g;
        c.fillRect(x - 2, z - 2, 4, 4);
      }
    }
  });
  model.shadow = patch((c) => {
    c.filter = "blur(5px)";
    const profile = spec.body.map(([z, r]) => [r, z]);
    shape(c, "black", [...profile, ...profile.reverse().map(([r, z]) => [-r, z])]);
    for (const side of [-1, 1]) {
      const doubleDeck = spec.type === "A380-800";
      if (doubleDeck) shape(c, "black", a380Outline(spec, side));
      for (const [span, , root, chord, sweep, taper] of doubleDeck ? [spec.tail] : [spec.wing, spec.tail]) {
        shape(c, "black", [
          [0, root],
          [span * side, root + sweep],
          [span * side, root + sweep + chord - taper],
          [0, root + chord],
        ]);
      }
      if (jet && !doubleDeck) {
        const [span, , root, chord, sweep, taper] = spec.wing;
        const end = spec.winglet ?? spec.rake;
        const tipZ = root + sweep + end.sweep;
        shape(c, "black", [
          [span * side, root + sweep],
          [(spec.span / 2) * side, tipZ],
          [(spec.span / 2) * side, tipZ + end.chord],
          [span * side, root + sweep + chord - taper],
        ]);
      }
      for (const pod of spec.engines ?? [spec.engine]) {
        c.beginPath();
        if (pod) c.ellipse(pod.x * side, pod.front + pod.length / 2, pod.radius, pod.length / 2, 0, 0, tau);
        else c.ellipse(spec.track * side, -1, 0.65, 4.49, 0, 0, tau);
        c.fill();
      }
    }
  });
}

export function makeAirframe(scene) {
  const models = new Map(),
    plane = new T.Object3D();
  scene.add(plane);
  const offset = new T.Vector3();
  const sun = scene.children.find((light) => light.isDirectionalLight);
  let active,
    time = 0,
    extension = 1;
  function hide() {
    if (active) active.plane.visible = active.shadow.visible = active.contact.visible = false;
    active = null;
    plane.visible = false;
  }
  function update(pose, dt, inside) {
    const { x, y, z, heading, bank, pitch, state, speed, throttle } = pose;
    const { jet, airline: profile } = pose;
    const target = pose.gear == null ? clamp((65 - y) / 24) : clamp(+pose.gear);
    if (active?.profile !== profile) {
      hide();
      if (!models.has(profile)) {
        const model = build(profile, false);
        ground(model);
        plane.add(model.plane);
        scene.add(model.contact, model.shadow);
        models.set(profile, model);
      }
      active = models.get(profile);
      extension = target;
    }
    const { spec, body, rotors, discs, beacon, controls, gear, legs, shadow, contact } = active;
    time += dt;
    plane.visible = active.plane.visible = true;
    // only the radome lies ahead of the captain's windshield.
    body.geometry.setDrawRange(0, inside ? 4 * 56 * 6 : Infinity);
    plane.rotation.set(pitch, -heading, -bank, "YXZ");
    offset.set(0, spec.center, 0).applyQuaternion(plane.quaternion);
    // The impact solver already accounts for gear compression in altitude.
    if (state === 5) extension = target;
    else extension += Math.max(-dt * 0.44, Math.min(dt * 0.52, target - extension));
    plane.position.set(x, y + spec.center, z).sub(offset);
    gear.visible = extension > 0.08;
    if (active.flex) {
      const lift = clamp((speed - 32) / 45) * (0.45 + 0.45 * clamp(y / 12) + 0.1 * Math.abs(bank));
      for (const influence of active.flex) influence[0] = lift;
    }
    for (const { leg, axles, r, x, bodyGear } of legs) {
      for (const axle of axles) axle.rotation.x = (axle.rotation.x - (dt * speed) / r / (1 + Math.max(0, y) * 0.5)) % tau;
      if (jet && x && !bodyGear) leg.rotation.z = -Math.sign(x) * (1 - extension) * 1.57;
      else leg.rotation.x = (x && !bodyGear ? -1 : 1) * (1 - extension) * 1.57;
    }
    for (const { axis, pivot, type, side } of controls) {
      const angle =
        type === "aileron"
          ? -side * bank * 0.31
          : type === "elevator"
            ? -pitch * 0.69
            : extension * (0.21 + 0.26 * clamp(-pose.verticalSpeed * 0.24));
      pivot.quaternion.setFromAxisAngle(axis, angle);
    }
    beacon.emissiveIntensity = time % 1.1 < 0.125 ? 5 : 0.1;
    const running = state !== 5;
    for (const rotor of rotors) {
      if (running)
        rotor.rotation.z = (rotor.rotation.z + dt * (jet ? 7 + throttle * 54 : 4 + throttle * 89)) % tau;
      rotor.visible = jet || !running || throttle < 0.21;
    }
    for (const disc of discs) disc.visible = !rotors[0].visible;
    contact.visible = y < 0.92;
    shadow.visible = y < 48;
    if (contact.visible) {
      contact.position.set(x, 0.119, z);
      contact.rotation.y = -heading;
      contact.material.opacity = 0.96 * clamp(1 - y / 0.92);
    }
    if (shadow.visible) {
      shadow.rotation.y = -heading;
      if (sun) offset.subVectors(sun.position, sun.target.position).normalize();
      else offset.set(1.39, 1, -0.41);
      const scale = (spec.center + y) / Math.max(0.23, offset.y);
      shadow.position.set(x - scale * offset.x, 0.116, z - scale * offset.z);
      shadow.material.opacity = 0.49 * clamp(1 - y / 48) * clamp((sun?.intensity ?? 4) / 3);
    }
    return spec;
  }
  return { plane, update, hide };
}
