import { splitWheels } from "./wheels.js";
import { streetFootprints, transfer } from "./traffic-contact.js";
import { nearbyTraffic, trafficImpact } from "./drive-controls.js";
import * as T from "./three.js";
import { place } from "./location.js";
import { canvasMap } from "./surfaces.js";
import { lensGlow } from "./lenses.js";
import { sunlight } from "./time.js";
import { gardinerFlow } from "./gardiner-flow.js";
import { trafficFlow } from "./traffic-flow.js";

// the district exporter builds each lit lens from six or eight tapered quads.
// recover their centres and surface normals from this exact revision of the mesh.
export function signalHeads(position) {
  if (!position) return [];
  const heads = [];
  for (let first = 0; first < position.count; ) {
    let n = 0,
      x = 0,
      y = 0,
      z = 0,
      dx = 0,
      dz = 0;
    for (let i = first; i + 3 < position.count && n < 8; i += 4) {
      x += position.getX(i);
      y += position.getY(i);
      z += position.getZ(i);
      dx += position.getX(i) - position.getX(i + 2);
      dz += position.getZ(i) - position.getZ(i + 2);
      n++;
      if (
        n >= 6 &&
        Math.abs(position.getX(i + 1) - position.getX(first)) < 0.001 &&
        Math.abs(position.getY(i + 1) - position.getY(first)) < 0.001 &&
        Math.abs(position.getZ(i + 1) - position.getZ(first)) < 0.001
      )
        break;
    }
    const length = Math.hypot(dx, dz);
    if ((n !== 6 && n !== 8) || length < 0.02) return [];
    heads.push({ x: x / n, y: y / n, z: z / n, dx: dx / length, dz: dz / length });
    first += n * 4;
  }
  return heads;
}

function wheelSet(car, suv) {
  const wheels = splitWheels(car.geometry, suv, true);
  return { ...wheels, paint: trafficPaint(car, suv, place.taxis) };
}

// preserve glass and trim on vehicles with saturated custom finishes.
export function trafficPaint(car, suv, maskSedan = false) {
  const paint = car.material.clone();
  paint.normalScale.setScalar(0.48);
  paint.roughness = 0.61;
  paint.envMapIntensity = 1.75;
  if (suv) {
    // isolate the red paint in the scanned atlas. leave lights, glass and trim untouched.
    paint.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
        #include <map_fragment>
        float redness = diffuseColor.r-max(diffuseColor.g,diffuseColor.b);
        float painted = smoothstep(.06,.22,redness);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(diffuseColor.r),painted);
      `,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
        #ifdef USE_COLOR
          diffuseColor.rgb*=mix(vec3(1.),vColor.rgb,painted);
        #endif
      `,
      );
    };
  } else if (maskSedan) {
    // bright reflections on the sedan's glass share the body atlas, but are glossier.
    paint.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
        #ifdef USE_COLOR
          float painted = smoothstep(.04,.16,min(diffuseColor.g,diffuseColor.b));
          #ifdef USE_ROUGHNESSMAP
            painted *= smoothstep(.275,.34,texture2D(roughnessMap,vRoughnessMapUv).g);
          #endif
          diffuseColor.rgb *= mix(vec3(1.),vColor.rgb,painted);
        #endif
      `,
      );
    };
  }
  return paint;
}

function lenses(suv, front) {
  const positions = [],
    ids = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      const x = front ? (suv ? 0.48 + 0.34 * t : 0.46 + 0.34 * t) : suv ? 0.46 + 0.32 * t : 0.35 + 0.365 * t;
      const y = front ? (suv ? 0.805 : 0.675) + t * 0.053 : (suv ? 1.035 : 0.923) + 0.04 * t;
      const z = front
        ? suv
          ? 1.98 - 0.09 * t - 0.106 * t * t
          : 2.207 - 0.176 * t - 0.12 * t * t
        : suv
          ? -1.958 + 0.056 * t + 0.08 * t * t
          : -2.156 + 0.04 * t + 0.08 * t * t + 0.15 * (y - 0.918);
      const r = front ? 0.016 + t * 0.013 : 0.027 + 0.014 * t;
      const k = positions.length / 3;
      positions.push(side * x, y - r, z, side * x, y + r, z);
      if (i) ids.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  return geometry.setIndex(ids);
}

// the low roof light and both front door decals share a single instanced draw.
function taxiTrim(batch) {
  const map = canvasMap(512, 256, (ctx) => {
    ctx.fillStyle = "#181b20";
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = "#fff5cd";
    ctx.fillRect(87, 9, 338, 90);
    ctx.fillStyle = "#ffbb38";
    for (const x of [11, 437]) ctx.fillRect(x, 9, 64, 90);
    ctx.fillStyle = "#10151c";
    ctx.textAlign = "center";
    ctx.font = "900 93px Arial";
    ctx.fillText("TAXI", 256, 87);
    ctx.font = "900 79px Arial";
    ctx.fillText("NYC", 203, 221);
    ctx.beginPath();
    ctx.arc(353, 192, 55, 0, Math.PI * 2);
    ctx.fill();
    ctx.clearRect(321, 159, 64, 16);
    ctx.clearRect(344, 174, 18, 52);
  });
  map.flipY = true;
  const light = new T.BoxGeometry(0.78, 0.21, 0.36);
  const { position, uv } = light.attributes;
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > 0) {
      position.setX(i, position.getX(i) * 0.85);
      position.setZ(i, position.getZ(i) * 0.62);
    }
    // only the front and rear faces carry lettering. sample black for the casing.
    if (Math.abs(light.attributes.normal.getZ(i))) uv.setY(i, 0.51 + uv.getY(i) * 0.48);
    else uv.setXY(i, 0.5, 0.55);
  }
  light.translate(0, 1.54, -0.24);
  const doors = [-1, 1].map((side) => {
    const decal = new T.PlaneGeometry(0.94, 0.235);
    const tex = decal.attributes.uv;
    for (let i = 0; i < tex.count; i++) tex.setY(i, 0.025 + tex.getY(i) * 0.45);
    return decal
      .rotateX(-0.06)
      .rotateY((side * Math.PI) / 2)
      .translate(side * 0.875, 0.63, 0.32);
  });
  return batch(
    T.mergeGeometries([light, ...doors]),
    new T.MeshBasicMaterial({ map, alphaTest: 0.5, toneMapped: false }),
  );
}

function plates() {
  const map = canvasMap(2048, 128, (ctx) => {
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.translate(i * 256, 0);
      ctx.fillStyle = "#183158";
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = "#f8f6ea";
      ctx.fillRect(5, 5, 246, 118);
      ctx.fillStyle = "#163364";
      ctx.textAlign = "center";
      ctx.font = "bold 22px Arial";
      ctx.fillText(place.plate, 128, 30);
      ctx.font = "bold 58px Arial";
      ctx.fillText(place.prefixes[i] + " " + (239 + 83 * i), 128, 95, 220);
      ctx.restore();
    }
  });
  map.flipY = true;
  const plate = new T.MeshBasicMaterial({ map });
  plate.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      "#include <uv_vertex>\nvMapUv.x=(vMapUv.x+mod(float(gl_InstanceID),8.))/8.;",
    );
  };
  return plate;
}

function pavement(shadow) {
  const map = canvasMap(96, 256, (ctx, w, h) => {
    if (shadow) {
      ctx.filter = "blur(4px)";
      ctx.fillStyle = "#000e";
      ctx.beginPath();
      ctx.roundRect(17, 33, 62, 190, 23);
      ctx.fill();
      ctx.filter = "blur(2px)";
      ctx.fillStyle = "#000e";
      for (const x of [18, 69]) for (const y of [64, 178]) ctx.fillRect(x, y, 9, 15);
    } else {
      for (const x of [35, 61]) {
        ctx.save();
        ctx.translate(x, 128);
        ctx.scale(0.33, 1);
        const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 127);
        fade.addColorStop(0, "#ffeeda43");
        fade.addColorStop(0.64, "#ffeeda17");
        fade.addColorStop(1, "#ffeeda00");
        ctx.fillStyle = fade;
        ctx.beginPath();
        ctx.moveTo(0, 210);
        ctx.lineTo(-121, -155);
        ctx.lineTo(121, -155);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  });
  map.flipY = true;
  return new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    ...(shadow ? {} : { blending: T.AdditiveBlending }),
  });
}

const paints = [0xf3f6f8, 0x355682, 0xf3f0ea, 0x273949, 0x89817c, 0xa03939, 0xabadba, 0x2c2f34].map(
  (t) => new T.Color(t),
);
const crossover = [0xc12a30, 0x9aacbc, 0x272a30, 0xecdfba, 0x1b4263, 0xa2221d].map((t) => new T.Color(t));

export function createTraffic(scene, district, cars, trafficData, services, signals) {
  let fleet = [];
  const streetCapacity = 32;
  const elevatedCapacity = place.key === "toronto-drive" ? 32 : 0;
  const expressway = elevatedCapacity && gardinerFlow(elevatedCapacity);
  const capacity = streetCapacity + elevatedCapacity;
  // regional editions can still have their signal housings in the city mesh.
  const baked = signals?.heads.length ? null : scene.getObjectByName("green");
  const heads = signals?.heads.length ? signals.heads : signalHeads(baked?.geometry?.attributes.position);
  const flow = trafficFlow(district.roads, trafficData.sites, heads, streetCapacity, services);
  const root = new T.Object3D();
  root.name = "traffic";
  const meshes = [];
  function batch(geometry, material, n = capacity) {
    const mesh = new T.InstancedMesh(geometry, material, n);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = material.isMeshStandardMaterial;
    root.add(mesh);
    meshes.push(mesh);
    return mesh;
  }
  const lensMaterial = new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false });
  const models = cars.map((car, id) => {
    const suv = id === 1;
    const model = wheelSet(car, suv);
    const wheels = car.material.clone();
    model.shapes = model.parts.map((part, k) => batch(part, k ? wheels : model.paint));
    model.front = batch(lenses(suv, true), lensMaterial);
    model.back = batch(lenses(suv, false), lensMaterial);
    return model;
  });
  const tag = batch(new T.PlaneGeometry(0.33, 0.165).rotateY(Math.PI), plates());
  const taxis = place.taxis && taxiTrim(batch);
  const yellow = taxis && new T.Color(0xffbe0a).multiplyScalar(1.22);
  const patch = batch(new T.PlaneGeometry(3.05, 6.1).rotateX(-Math.PI / 2), pavement(true));
  const spill = batch(new T.PlaneGeometry(5.7, 12).rotateX(-Math.PI / 2), pavement(false));
  const glow = batch(new T.PlaneGeometry(), lensGlow(), capacity * 4);
  const signalMesh = batch(
    new T.CylinderGeometry(0.148, 0.148, 0.014, 10).rotateX(Math.PI / 2),
    lensMaterial,
    Math.max(1, heads.length * 3),
  );
  if (baked && heads.length) baked.visible = false;
  const amber = batch(new T.BoxGeometry(0.095, 0.063, 0.039), lensMaterial);
  const amberLight = new T.Color(0xffa50d);
  const red = new T.Color(0xff2824),
    green = new T.Color(0x26ffc9),
    off = new T.Color(0x2f2924);
  const obj = new T.Object3D(),
    local = new T.Object3D(),
    matrix = new T.Matrix4(),
    shift = new T.Matrix4();
  const frontColor = new T.Color(),
    backColor = new T.Color();
  const centre = new T.Vector3();
  function add(mesh, tint, x, y, z, angle = 0, scale = 1) {
    local.position.set(x, y, z);
    local.rotation.x = angle;
    local.scale.setScalar(scale);
    local.updateMatrix();
    matrix.multiplyMatrices(obj.matrix, local.matrix);
    mesh.setMatrixAt(mesh.count, matrix);
    if (tint) mesh.setColorAt(mesh.count, tint);
    mesh.count++;
  }
  let contacts = 0, lastNearby = "";
  let seconds = 0,
    count = 0,
    lastSignal = -1,
    lastPower;
  function update(pose, dt, flight, hour, people, trams, closedRoad, camera) {
    seconds += dt;
    const streets = closedRoad ? [] : flow.update(pose, dt, flight, hour, people, trams);
    if (dt > 0)
      transfer(
        flight || pose.spectating || pose.replay ? null : pose, streets, dt,
        (hit) => trafficImpact([++contacts, ...hit.map((n) => n.toFixed(5))].join(",")),
        (hold) => trafficImpact([++contacts, ...hold.map((n) => n.toFixed(5)), "hold"].join(",")),
      );
    // Sample after recovery offsets, before camera culling. Walking must also
    // collide with cars behind the camera, including stopped traffic.
    const nearby = flight ? "" : streetFootprints(pose, streets);
    if (nearby !== lastNearby) {
      nearbyTraffic(nearby);
      lastNearby = nearby;
    }
    fleet = expressway && !closedRoad ? streets.concat(expressway(pose, dt, flight)) : streets;
    const { lights } = sunlight(hour);
    frontColor.setRGB(0.35 + 0.85 * lights, 0.4 + 0.82 * lights, 0.46 + 0.72 * lights);
    spill.material.opacity = lights;
    glow.material.uniforms.brightness.value = lights;
    tag.material.color.setScalar(0.33 - 0.18 * lights);
    for (const mesh of meshes) if (mesh !== signalMesh) mesh.count = 0;
    const signalTick = Math.floor(seconds * 10);
    if (lastSignal !== signalTick || lastPower !== signals?.revision) {
      lastSignal = signalTick;
      lastPower = signals?.revision;
      signalMesh.count = 0;
      for (const head of heads) {
        if (head.disabled) continue;
        const { x, y, z, dx, dz, color } = head;
        if ((x - (flight || pose).x) ** 2 + (z - (flight || pose).z) ** 2 > 420 * 420) continue;
        obj.position.set(x - 0.018 * dx, y, z - 0.018 * dz);
        obj.rotation.set(0, Math.atan2(dx, dz), 0);
        obj.updateMatrix();
        add(signalMesh, color === "green" ? green : off, 0, 0, 0);
        add(signalMesh, color === "amber" ? amberLight : off, 0, 0.43, 0);
        add(signalMesh, color === "red" ? red : off, 0, 0.86, 0);
      }
    }
    // the traffic batches span the city and cannot be culled as a unit. only
    // skip drawing, after movement and contacts. leave room for headlight spill.
    let width, height, marginX, marginY;
    const radius = lights > 0.01 ? 14.5 : 3.6;
    if (camera) {
      camera.updateMatrixWorld();
      width = 1 / camera.projectionMatrix.elements[0];
      height = 1 / camera.projectionMatrix.elements[5];
      marginX = radius * Math.hypot(1, width);
      marginY = radius * Math.hypot(1, height);
    }
    for (const c of fleet) {
      if (camera) {
        centre.set(c.x, (c.roadY ?? 0) + 0.8, c.z).applyMatrix4(camera.matrixWorldInverse);
        if (
          centre.z > radius ||
          Math.abs(centre.x) > marginX - centre.z * width ||
          Math.abs(centre.y) > marginY - centre.z * height
        ) continue;
      }
      const suv = c.style % 4 === 3;
      const taxi = taxis && !suv && c.style % 3 === 0;
      const m = models[Number(suv)];
      obj.position.set(c.x, (c.roadY ?? 0) + 0.018, c.z);
      obj.rotation.set(-(c.roadPitch ?? 0), Math.atan2(c.dx, c.dz), 0, "YXZ");
      obj.updateMatrix();
      add(
        m.shapes[0],
        suv ? crossover[Math.floor(c.style / 4)] : taxi ? yellow : paints[c.style % paints.length],
        0,
        m.floor,
        0,
        0,
        m.scale,
      );
      for (let i = 0; i < 2; i++) {
        local.position.set(0, m.radius, m.axles[i]);
        local.rotation.x = c.s / m.radius;
        local.scale.set(m.scale, m.scale, m.scale * m.depth);
        local.updateMatrix();
        shift.makeTranslation(0, (m.floor - m.radius) / m.scale, -m.axles[i] / m.scale);
        matrix.multiplyMatrices(obj.matrix, local.matrix).multiply(shift);
        const wheels = m.shapes[i + 1];
        wheels.setMatrixAt(wheels.count++, matrix);
      }
      add(patch, null, 0, 0.017, 0);
      if (taxi) add(taxis, null, 0, 0, 0);
      add(tag, null, 0, suv ? 0.99 : 0.59, suv ? -1.99 : -2.274);
      add(m.front, frontColor, 0, 0, 0);
      backColor.setRGB(c.braking ? 1 : 0.34 + 0.27 * lights, c.braking ? 0.027 : 0.004, 0.006);
      add(m.back, backColor, 0, 0, 0);
      if (lights > 0.01) {
        add(spill, null, 0, 0.025, 7.65);
        for (const side of [-1, 1]) {
          add(glow, frontColor, side * 0.64, suv ? 0.84 : 0.7, suv ? 2.01 : 2.22);
          add(glow, backColor, side * 0.57, suv ? 1.05 : 0.94, suv ? -2 : -2.19);
        }
      }
      if (c.indicator && seconds % 0.82 < 0.41)
        add(
          amber,
          amberLight,
          -c.indicator * (suv ? 0.775 : 0.712),
          suv ? 1.09 : 0.962,
          suv ? -1.835 : -2.047,
        );
    }
    count = fleet.length;
    for (const mesh of meshes) {
      mesh.visible = !!mesh.count;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return count > 0 || heads.length > 0;
  }
  scene.add(root);
  function dispose() {
    scene.remove(root);
    if (baked && heads.length) baked.visible = true;
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      if (mesh.material.isMeshBasicMaterial) mesh.material.map?.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
  }
  return {
    update,
    dispose,
    signal: flow.signal,
    obstacles: flow.obstacles,
    get fleet() {
      return fleet;
    },
    get count() {
      return count;
    },
  };
}
