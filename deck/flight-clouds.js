import * as T from "./three.js";
import { mobile } from "./mobile.js";
import { skyName, smooth } from "./time.js";
import { cloudBase as base, cloudTop as top } from "./weather.js";

// measure actual frame delivery, including the city, before reserving any gpu memory.
// one bad frame (loading, a camera switch) should not change the weather.
export function cloudBudget(compact) {
  let tier = compact ? 1 : 2, frames = 0, late = 0, elapsed = 0;
  let limit = 0.021, settled = false;
  return dt => {
    if (!tier) return 0;
    elapsed += dt;
    if (dt > limit) late++;
    if (++frames === 45) {
      // protect the initial cadence on high-refresh displays too.
      if (!settled) limit = Math.min(limit, elapsed / frames * 1.35);
      if (late >= 8) tier = settled ? Math.max(0, tier - 1) : 0;
      frames = late = elapsed = 0;
      settled = true;
    }
    return settled ? tier : null;
  };
}

export function cloudSize(width, height, tier) {
  const pixels = tier === 1 ? 320 * 180 : 640 * 360;
  const scale = Math.min(0.5, Math.sqrt(pixels / (width * height)));
  return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))];
}

async function loadVolume(signal) {
  const response = await fetch(new URL("materials/flight-clouds.bin.gz", import.meta.url), { signal });
  if (!response.ok) throw Error("cloud texture unavailable");
  const file = await response.blob();
  const header = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const raw = header[0] === 31 && header[1] === 139
    ? new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))) : file;
  const data = new Uint8Array(await raw.arrayBuffer());
  signal.throwIfAborted();
  if (data.length !== 128 * 128 * 16 * 2) throw Error("invalid cloud texture");
  const texture = new T.Data3DTexture(data, 128, 128, 16);
  texture.format = T.RGFormat;
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

const vertexShader = `
  varying vec3 ray;
  void main() {
    vec2 slope = position.xy / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
    ray = vec3(slope, -1.) * mat3(viewMatrix);
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

// integrate only the section of the view ray inside the cloud bank. the second
// texture channel holds skylight so we never trace another ray toward the sun.
const march = `
  varying vec3 ray;
  uniform highp sampler3D field;
  uniform vec2 drift;
  uniform vec3 sunDirection;
  uniform int steps;
  uniform float clearance;
  uniform float thickness;
  void main() {
    vec3 dir = normalize(ray);
    float vy = abs(dir.y) < .0001 ? .0001 : dir.y;
    vec2 limits = (vec2(${base}., ${top}.) - cameraPosition.y) / vy;
    float start = max(clearance, min(limits.x, limits.y));
    float range = 4300. + max(0., cameraPosition.y - 550.) * 2.;
    float end = min(range, max(limits.x, limits.y));
    if (end <= start) { gl_FragColor = vec4(0.); return; }
    float stride = (end - start) / float(steps);
    float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    float distanceM = start + stride * (.15 + .7 * jitter);
    float light = 0., depth = 0., remaining = 1.;
    for (int i = 0; i < 24; i++) {
      if (i >= steps || remaining < .015) break;
      vec3 p = cameraPosition + dir * distanceM;
      vec3 uvw = vec3(p.xz / 1600. + drift, (p.y - ${base}.) / ${top - base}.);
      vec2 cloud = texture(field, uvw).rg;
      float amount = remaining * (1. - exp(-cloud.r * stride * thickness));
      light += amount * (.76 * cloud.g + .24 * uvw.z);
      depth += amount * distanceM;
      remaining -= amount;
      distanceM += stride;
    }
    float alpha = 1. - remaining;
    // a low sun brightens translucent edges facing the light. reuse the
    // integrated opacity rather than tracing a second ray through the field.
    float facing = max(0., dot(dir, sunDirection));
    light = mix(light, alpha, facing * facing * facing * (1. - .65 * alpha) * smoothstep(-.08, .06, sunDirection.y));
    float d = depth / max(alpha, .001);
    float fade = 1. - smoothstep(range * .40, range, d);
    gl_FragColor = vec4(light, alpha * d / (d + 600.), 0., alpha) * fade;
  }
`;

// resolve the soft cloud image against the scene's existing depth buffer. store
// the average distance in green so aircraft and nearby towers stay in front.
const composite = `
  varying vec3 ray;
  uniform sampler2D cloudMap;
  uniform vec2 screen;
  uniform vec3 shade, sunlit;
  uniform float strength;
  uniform mat4 projectionMatrix;
  void main() {
    vec2 uv = gl_FragCoord.xy / screen;
    vec2 gap = .55 / vec2(textureSize(cloudMap, 0));
    vec4 fog = (texture2D(cloudMap, uv + gap) + texture2D(cloudMap, uv - gap)
      + texture2D(cloudMap, uv + vec2(gap.x, -gap.y)) + texture2D(cloudMap, uv + vec2(-gap.x, gap.y))) * .25;
    if (fog.a < .012) discard;
    float distanceM = 600. * fog.g / max(.001, fog.a - fog.g);
    float eye = distanceM / length(ray);
    gl_FragDepth = .5 * (1. - projectionMatrix[2][2] + projectionMatrix[3][2] / max(1., eye));
    gl_FragColor = vec4(mix(shade, sunlit, fog.r / fog.a), fog.a * strength);
  }
`;

function makeLayer(scene, renderer, field, camera) {
  const sky = scene.getObjectByName(skyName).material.uniforms;
  const target = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  const geometry = new T.PlaneGeometry(2, 2);
  const uniforms = {
    field: { value: field }, drift: { value: new T.Vector2(0.28, 0.235) },
    sunDirection: sky.sunDirection,
    steps: { value: 0 }, clearance: { value: 0 }, thickness: { value: 0 },
  };
  const lighting = {
    cloudMap: { value: target.texture }, screen: { value: new T.Vector2() },
    shade: { value: new T.Color() }, sunlit: { value: new T.Color() }, strength: { value: 0 },
  };
  const quad = (fragmentShader, uniforms, transparent) => {
    const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, transparent, depthTest: transparent, depthWrite: false, toneMapped: false,
    }));
    mesh.frustumCulled = false;
    return mesh;
  };
  const pass = new T.Scene();
  const volume = quad(march, uniforms, false);
  const overlay = quad(composite, lighting, true);
  overlay.name = "flight-clouds";
  overlay.renderOrder = 1;
  // queue shader compilation during the runway roll, before the first cloud draw.
  pass.add(volume, overlay);
  renderer.compile(pass, camera);
  overlay.visible = false;
  scene.add(overlay);
  let quality;
  function draw(camera, flight, dt, kind, tier, strength, wind) {
    overlay.visible = strength > 0;
    if (!overlay.visible) return;
    const { width, height } = renderer.domElement;
    const screen = lighting.screen.value;
    if (tier !== quality || width !== screen.x || height !== screen.y) {
      target.setSize(...cloudSize(width, height, tier));
      screen.set(width, height);
      quality = tier;
    }
    uniforms.steps.value = tier === 1 ? 12 : 24;
    uniforms.thickness.value = kind === "overcast" ? 0.035 : 0.054;
    uniforms.clearance.value = Math.max(35, camera.position.distanceTo(flight) + 28);
    const drift = uniforms.drift.value;
    drift.x -= dt * (wind?.x ?? 1.8) / 1600;
    drift.y -= dt * (wind?.z ?? 0.7) / 1600;
    const day = sky.daylight.value, dusk = sky.twilight.value;
    lighting.shade.value.setRGB(.09 + .34 * day + .19 * dusk, .12 + .39 * day + .13 * dusk, .19 + .44 * day + .1 * dusk);
    lighting.sunlit.value.setRGB(.24 + .70 * day + .46 * dusk, .29 + .67 * day + .26 * dusk, .37 + .61 * day + .11 * dusk);
    lighting.strength.value = strength;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try {
      renderer.render(pass, camera);
    } finally {
      renderer.setRenderTarget(previous);
    }
  }
  function dispose() {
    scene.remove(overlay);
    field.dispose();
    target.dispose();
    geometry.dispose();
    volume.material.dispose();
    overlay.material.dispose();
  }
  return { draw, dispose };
}

export function createFlightClouds(scene, renderer, signal) {
  const budget = cloudBudget(mobile || navigator.deviceMemory <= 4);
  let requested = false, layer, strength = 0;
  signal.addEventListener("abort", () => layer?.dispose(), { once: true });
  return (camera, flight, dt, kind, wind) => {
    const tier = budget(dt);
    if (tier && !requested) {
      requested = true;
      loadVolume(signal).then(field => {
        if (signal.aborted) field.dispose();
        else layer = makeLayer(scene, renderer, field, camera);
      }).catch(() => { /* the existing sky also works offline */ });
    }
    if (!layer) return;
    if (!tier) {
      layer.dispose();
      layer = null;
      return;
    }
    strength = Math.min(1, strength + dt * 1.8);
    const amount = strength * smooth(120, 195, flight.y);
    layer.draw(camera, flight, dt, kind, tier, amount, wind);
  };
}
