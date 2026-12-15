import * as T from "./three.js";
import { mobile } from "./mobile.js";
import { canvasMap, randomStream } from "./surfaces.js";

const level = -1.22;

function contactShadow(ferry) {
  const geometry = new T.PlaneGeometry(ferry ? 17 : 2.35, ferry ? 48 : 4.7).rotateX(-Math.PI / 2);
  const map = canvasMap(64, 128, (ctx, w, h) => {
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) * 2 / w - 1, v = (y + 0.5) * 2 / h - 1;
        const d = ferry ? u ** 4 + v ** 6 : u * u + v * v;
        image.data[(y * w + x) * 4 + 3] = 195 * Math.max(0, 1 - d) ** 2;
      }
    }
    ctx.putImageData(image, 0, 0);
  });
  return new T.Mesh(geometry, new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
}

// three ribbons share one draw. each sample remains in lake coordinates as
// the two bow waves diverge and the turbulent water behind the stern spreads.
function trail(ferry, tint) {
  const rows = mobile ? 48 : 76;
  const life = ferry ? 11 : 3.8;
  const history = Array.from({ length: rows }, () => ({}));
  const geometry = new T.BufferGeometry();
  const position = new T.Float32BufferAttribute((rows + 1) * 18, 3);
  const uv = new T.Float32BufferAttribute((rows + 1) * 12, 2);
  const triangles = [];
  for (let i = 0; i < rows * 6; i += 2) triangles.push(i, i + 1, i + 6, i + 6, i + 1, i + 7);
  geometry.setIndex(triangles);
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", uv);
  const grain = canvasMap(64, 64, (ctx, w, h) => {
    const image = ctx.createImageData(w, h);
    const random = randomStream(722);
    for (let i = 0; i < image.data.length; i++) image.data[i] = i % 4 === 3 ? 255 : random() * 255;
    ctx.putImageData(image, 0, 0);
  });
  grain.colorSpace = "";
  grain.anisotropy = 1;
  const clock = { value: 0 };
  const foam = new T.Mesh(geometry, new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    uniforms: { grain: { value: grain }, clock, tint },
    vertexShader: `
      varying vec2 field, strip;
      void main() {
        field = position.xz * ${ferry ? "0.46" : "1.0"};
        strip = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 field, strip;
      uniform sampler2D grain;
      uniform float clock;
      uniform vec3 tint;
      void main() {
        vec2 drift = clock * vec2(.002, .004);
        vec2 swell = texture2D(grain, field * .021 + drift).rg - .5;
        vec2 chop = texture2D(grain, field * .084 + .068 * swell - drift).gb;
        float fizz = texture2D(grain, field * .36 + .05 * chop).r;
        float rim = abs(strip.x + .44 * swell.x + .24 * (chop.x - .5));
        float mask = (1. - smoothstep(.05, 1., rim)) * strip.y;
        float bubbles = smoothstep(.34, .78, .56 * chop.y + .44 * fizz + .36 * swell.y + .14 * mask);
        gl_FragColor = vec4(tint * mix(vec3(.58, .89, .94), vec3(1.), bubbles),
                            min(.95, mask * (.15 + bubbles)));
      }
    `,
  }));
  foam.frustumCulled = false;
  foam.renderOrder = 2;
  let count = 0, head = 0;
  function reset() {
    count = 0;
    foam.visible = false;
  }
  function update(p) {
    const moving = Math.abs(p.speed) > 0.3;
    if (!count && !moving) return;
    if (moving && count && p.speed * history[head].speed < 0) reset();
    if (moving && (!count || p.time - history[head].time >= life / rows)) {
      head = (head + 1) % rows;
      const { x, z, time, heading, speed, pace, steer } = p;
      Object.assign(history[head], { x, z, time, heading, speed, pace, steer });
      count = Math.min(count + 1, rows);
    }
    clock.value = p.time;
    let vertex = 0;
    for (let i = moving ? -1 : 0; i < count; i++) {
      const q = i < 0 ? p : history[(head - i + rows) % rows];
      const age = p.time - q.time, t = age / life;
      if (t >= 1) {
        count = i;
        break;
      }
      const s = Math.sin(q.heading), c = Math.cos(q.heading);
      const power = Math.sqrt(q.pace);
      const spread = (ferry ? 3.1 : 5.8) * age * power * (1 - 0.27 * t);
      const strength = power * (1 - t) ** 1.55;
      for (let side = -1; side <= 1; side++) {
        const along = Math.sign(q.speed) * (side ? (ferry ? 16 : 0.75) : (ferry ? -18 : -1.43));
        const across = side * ((ferry ? 4.6 : 0.39) + spread);
        const width = side ? (ferry ? 1.42 : 0.34) + spread * 0.23 : (ferry ? 3.7 : 0.47) + spread * 0.62;
        const crest = Math.min(1, age * (ferry ? 3.6 : 21)) * (1 - side * q.steer * 0.32);
        for (let edge = -1; edge <= 1; edge += 2) {
          const offset = across + edge * width;
          position.setXYZ(vertex, q.x + s * along + c * offset, level + 0.042, q.z - c * along + s * offset);
          uv.setXY(vertex++, edge, strength * (side ? crest : 1.18));
        }
      }
    }
    foam.visible = vertex >= 12;
    if (!foam.visible) return;
    geometry.setDrawRange(0, (vertex / 6 - 1) * 18);
    position.needsUpdate = uv.needsUpdate = true;
  }
  return { foam, update, reset, grain };
}

// droplets leave the hull with some of its velocity, then fall independently.
function spray(ferry, tint) {
  const random = randomStream(375);
  const size = mobile ? 104 : 208;
  const drops = Array.from({ length: size }, () => ({ life: 0 }));
  const geometry = new T.BufferGeometry();
  const position = new T.Float32BufferAttribute(size * 3, 3);
  const uv = new T.Float32BufferAttribute(size * 2, 2);
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", uv);
  const height = { value: 0 };
  const mist = new T.Points(geometry, new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { tint, height },
    vertexShader: `
      varying float alpha;
      uniform float height;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        alpha = uv.y * smoothstep(.45, 1.5, -eye.z);
        gl_PointSize = clamp(height * uv.x * projectionMatrix[1][1] / max(.1, -eye.z), 1., 64.);
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      varying float alpha;
      uniform vec3 tint;
      void main() {
        vec2 d = gl_PointCoord * 2. - 1.;
        gl_FragColor = vec4(tint, alpha * (1. - smoothstep(.02, 1., dot(d, d))));
      }
    `,
  }));
  mist.onBeforeRender = renderer => { height.value = renderer.domElement.height; };
  mist.frustumCulled = false;
  mist.renderOrder = 3;
  let cursor = 0, carry = 0;
  function reset() {
    for (const d of drops) d.life = 0;
    carry = 0;
    mist.visible = false;
  }
  function update(p, dt) {
    if (p.pace < 0.07 && !mist.visible) return;
    const s = Math.sin(p.heading), c = Math.cos(p.heading);
    carry += dt * size * 1.56 * Math.max(0, p.pace - 0.07);
    while (carry >= 1) {
      carry--;
      const d = drops[cursor];
      cursor = (cursor + 1) % size;
      const jet = !ferry && random() < 0.24;
      const side = random() < 0.5 ? 1 : -1;
      const power = Math.sqrt(p.pace) * (1 - side * p.steer * 0.24);
      const lag = random() * dt;
      const along = Math.sign(p.speed) * (jet ? -1.59 : ferry ? 16 : 0.36) - lag * p.speed;
      const cross = jet ? 0 : side * (ferry ? 4.9 : 0.46);
      const out = side * power * (jet ? random() : (ferry ? 2 : 3.4) + random() * 4.2);
      const flow = p.speed * (jet ? -0.14 : 0.26 + random() * 0.45);
      d.x = p.x + s * along + c * cross;
      d.z = p.z - c * along + s * cross;
      d.vx = s * flow + c * out;
      d.vz = -c * flow + s * out;
      d.vy = power * ((jet ? 2.4 : 1) + random() * 2.6);
      d.life = d.vy / 4.905;
      d.born = p.time - lag;
      d.radius = (0.017 + random() ** 3 * 0.135) * (ferry ? 2.7 : 1);
      d.alpha = power * (0.28 + random() * 0.57);
    }
    let n = 0;
    for (const d of drops) {
      const age = p.time - d.born;
      if (!d.life || age >= d.life) continue;
      position.setXYZ(n, d.x + age * d.vx, level + 0.06 + age * (d.vy - 4.905 * age), d.z + age * d.vz);
      uv.setXY(n++, d.radius, d.alpha * (1 - (age / d.life) ** 2));
    }
    mist.visible = n > 0;
    if (!mist.visible) return;
    geometry.setDrawRange(0, n);
    position.needsUpdate = uv.needsUpdate = true;
  }
  return { mist, reset, update };
}

export function createWake(kind) {
  const group = new T.Group();
  group.name = "wake";
  const ferry = kind === "ferry";
  const tint = { value: new T.Color() };
  const shadow = contactShadow(ferry);
  const wash = trail(ferry, tint);
  const drops = spray(ferry, tint);
  group.add(shadow, wash.foam, drops.mist);
  group.userData.reset = () => {
    wash.reset();
    drops.reset();
  };
  group.userData.reset();
  group.userData.update = (p, dt, darkness) => {
    shadow.position.set(p.x, level + 0.034, p.z);
    shadow.rotation.y = -p.heading;
    tint.value.setRGB(0.94 - 0.71 * darkness, 0.99 - 0.68 * darkness, 1 - 0.62 * darkness);
    wash.update(p);
    drops.update(p, dt);
  };
  group.userData.dispose = () => {
    group.removeFromParent();
    for (const child of group.children) {
      child.geometry.dispose();
      child.material.dispose();
    }
    shadow.material.map.dispose();
    wash.grain.dispose();
  };
  return group;
}
