import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { createVehicle } from "./vehicle.js";
import { drivers, rivalField, tierFor } from "./rival-drivers.js";

export { drivers };

// the sedan shares one texture for paint, glass, trim and lamps. keep the dark
// parts of the atlas and run two stripes over the light sheet metal.
function livery(material, driver, number) {
  material.color.setHex(0xffffff);
  material.roughness = 0.45;
  material.envMapIntensity = 1.55;
  material.customProgramCacheKey = () => "rival-livery";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bodyColour = { value: new T.Color(driver.color) };
    shader.uniforms.stripeCentre = { value: [-0.32, 0, 0.32][number] };
    shader.vertexShader =
      "varying vec3 panel;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\npanel=position * 2.39;",
      );
    shader.fragmentShader =
      `
      varying vec3 panel;
      uniform vec3 bodyColour;
      uniform float stripeCentre;
    ` +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      #include <map_fragment>
      float mask=smoothstep(0.055,0.32,min(diffuseColor.g,diffuseColor.b));
      float along=abs(panel.x-stripeCentre);
      float edge=max(fwidth(along),.002);
      float band=1.-smoothstep(.049-edge,.049+edge,abs(along-.086));
      float trim=1.-smoothstep(.024,.036,abs(panel.y+.346));
      vec3 finish=mix(bodyColour*1.14,vec3(.039,.046,.056),max(band,trim));
      diffuseColor.rgb*=mix(vec3(1.),finish,mask);
    `,
      );
  };
}

function aero(index) {
  const span = [1.51, 1.75, 1.67][index],
    lift = [0.105, 0.27, 0.195][index];
  const y = 1.06 + lift;
  const pieces = [new T.BoxGeometry(span, 0.034, 0.19).rotateX(-0.12).translate(0, y, -1.95)];
  for (const sign of [-1, 1]) {
    pieces.push(
      new T.BoxGeometry(0.045, lift + 0.074, 0.088)
        .rotateX(-0.19)
        .translate(sign * 0.499, y - lift / 2 - 0.045, -1.925),
    );
    if (index !== 0)
      pieces.push(new T.BoxGeometry(0.02, 0.103, 0.234).translate((sign * span) / 2, y, -1.96));
  }
  return new T.Mesh(
    T.mergeGeometries(pieces),
    new T.MeshStandardMaterial({ color: 0x212328, roughness: 0.37, metalness: 0.47 }),
  );
}

// one camera-facing, depth-tested label per car. cap its projected width at
// close range, and let buildings hide the label as the car turns a corner.
function badge(driver) {
  const map = canvasMap(384, 144, (ctx, w) => {
    ctx.fillStyle = "#091322ed";
    ctx.beginPath();
    ctx.roundRect(14, 4, w - 28, 102, 32);
    ctx.fill();
    ctx.fillStyle = driver.color;
    ctx.beginPath();
    ctx.arc(67, 55, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w / 2 - 21, 114);
    ctx.lineTo(w / 2, 138);
    ctx.lineTo(w / 2 + 21, 114);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 68px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(driver.name.toUpperCase(), 218, 59, 230);
  });
  map.flipY = true;
  const mat = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const lift = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.labelLift = lift;
    shader.vertexShader =
      "uniform float labelLift;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `
      vec4 mvPosition = modelViewMatrix*vec4(0.,0.,0.,1.);
      float size = clamp(-mvPosition.z/projectionMatrix[1][1]*.175, .62, 5.0);
      mvPosition.xy += position.xy*size;
      gl_Position = projectionMatrix*mvPosition;
      gl_Position.y += labelLift*gl_Position.w;
    `,
      );
  };
  const label = new T.Mesh(new T.PlaneGeometry(1, 0.375), mat);
  label.position.y = 2.62;
  label.renderOrder = 16;
  label.userData.lift = lift;
  return label;
}

// stack the farther labels when drivers overlap in the chase or cockpit camera.
function labels(models) {
  const points = models.map(({ label }) => ({ p: new T.Vector3(), label }));
  let frame = -1;
  function layout(renderer, scene, camera) {
    if (frame === renderer.info.render.frame) return;
    frame = renderer.info.render.frame;
    for (const { p, label } of points) {
      p.setFromMatrixPosition(label.matrixWorld).project(camera);
      label.userData.lift.value = 0;
    }
    points.sort((a, b) => a.p.z - b.p.z);
    const width = 0.175 / camera.aspect;
    for (let i = 1; i < points.length; i++) {
      const { p, label: current } = points[i];
      for (let j = 0; j < i; j++) {
        const { p: other, label } = points[j];
        if (!label.visible || !label.parent.visible || other.z > 1 || Math.abs(other.x - p.x) > width)
          continue;
        if (Math.abs(other.y - p.y) < 0.069) {
          const offset = other.y + 0.069 - p.y;
          current.userData.lift.value += offset;
          p.y += offset;
        }
      }
    }
  }
  for (const { label } of models) label.onBeforeRender = layout;
  return models;
}

function model(scene, sedan, driver, index) {
  const vehicle = createVehicle(scene, [sedan]);
  const { body, root } = vehicle;
  root.name = "rival-" + driver.name.toLowerCase();
  livery(body.children[0].material, driver, index);
  const plate = body.children.find(
    (mesh) => mesh.material.map?.isCanvasTexture && !mesh.material.emissiveMap,
  );
  if (plate) {
    const map = plate.material.map,
      ctx = map.image.getContext("2d");
    ctx.fillStyle = "#f5f7ee";
    ctx.fillRect(16, 63, 480, 137);
    ctx.fillStyle = "#143362";
    ctx.font = "bold 113px Arial";
    ctx.fillText(driver.name.toUpperCase(), 256, 173, 415);
    map.needsUpdate = true;
  }
  body.add(aero(index));
  const label = badge(driver);
  root.add(label);
  root.visible = false;
  return {
    label,
    reset() {
      root.visible = false;
      vehicle.reset();
    },
    drive(car, dt, pose) {
      const distance = Math.hypot(car.x - pose.x, car.z - pose.z);
      if (car.finishTicks !== null || distance > 420) {
        root.visible = false;
        return;
      }
      label.visible = distance < 110;
      label.material.opacity = Math.max(0, Math.min(1, (110 - distance) / 34));
      vehicle.update(
        {
          carX: car.x,
          carZ: car.z,
          carHeading: car.heading,
          speed: car.speed,
          steering: car.steering,
          brake: car.brakeLight ? 1 : 0,
          slip: 0,
          impact: 0,
        },
        dt,
        true,
      );
    },
  };
}

export function createRivals(scene, car, district, parking) {
  let models,
    field,
    previous = 0;
  function clear() {
    if (models) for (const item of models) item.reset();
    field = null;
    previous = 0;
  }
  return {
    replay(shot, elapsed) {
      for (const [i, car] of shot.rivals.entries()) models[i].drive(car, Math.min(0.08, elapsed), shot.pose);
    },
    start(course, tier = tierFor(course), selection = {}) {
      clear();
      models ??= labels(drivers.map((driver, i) => model(scene, car, driver, i)));
      field = rivalField(course, district, parking, tier, selection);
      return field.state;
    },
    update(pose, elapsedTicks, along, phase, weather) {
      if (!field) return null;
      const state = field.update(pose, elapsedTicks, along, phase, weather);
      const dt = Math.min(0.08, Math.max(0, elapsedTicks - previous) / 60);
      previous = elapsedTicks;
      for (const [i, car] of state.rivals.entries()) {
        if (phase === "complete") models[i].reset();
        else models[i].drive(car, dt, pose);
      }
      return state;
    },
    clear,
  };
}
