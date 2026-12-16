import * as T from "./three.js";

// Use a reduced-resolution camera depth pass for short-range contact shadows.
// Packing linear metres over two channels keeps millimetre-scale precision
// around chair legs. The panorama and glass never occlude the room.
const depthVertex = `
void main(){
  vec4 v = vec4(position, 1.);
  #ifdef USE_INSTANCING
    v = instanceMatrix * v;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * v;
}`;
const depthFragment = `
void main(){
  float d = min(1., 1. / (32. * gl_FragCoord.w)) * 255.;
  gl_FragColor = vec4(floor(d)/255., fract(d), 0., 1.);
}`;

const lighting = `
uniform sampler2D officeDepth;
uniform vec2 officeResolution;
uniform vec2 officeLens;
uniform bool contact;
uniform int level;

float visibility(vec3 p, vec3 n) {
  vec2 uv = gl_FragCoord.xy / officeResolution;
  // Sample in a spiral of increasing radii in view space. Vary the
  // orientation with a stable screen-space dither to break up banding.
  float angle = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584)))) * 6.283;
  vec2 delta = vec2(cos(angle), sin(angle));
  float blocked = 0.;
  for (int i = 0; i < 12; i++) {
    float t = (float(i)+.5)/12.;
    vec2 q = uv + delta * (.017 + .365*t*t) / (-p.z * officeLens);
    vec2 depth = texture2D(officeDepth, q).rg;
    float d = dot(depth, vec2(32., 32./255.));
    vec3 ray = vec3((q-.5)*officeLens, -1.) * d - p;
    float r = max(length(ray), .001);
    blocked += max(0., (dot(n,ray)-.004)/r-.04) * (1.-smoothstep(.13,.64,r));
    delta = mat2(-.737,.676,-.676,-.737) * delta;
  }
  return max(.29, 1.-blocked*.148);
}

float lamp(vec3 offset, vec3 n) {
  float r2 = dot(offset,offset);
  return max(0.,dot(offset,n)) * inversesqrt(.06+r2) / (.22+r2);
}

vec3 interior(vec3 c, vec3 base, vec3 p, vec3 n) {
  vec3 pos = cameraPosition + (vec4(p,0.) * viewMatrix).xyz;
  vec3 N = inverseTransformDirection(n, viewMatrix);
  float daylight = smoothstep(2.,6.6,abs(pos.z)) + .72*smoothstep(5.,10.,abs(pos.x));
  float warm = 0.;
  if(level == 1) {
    warm = lamp(vec3(3.35,2.49,.91)-pos,N)*1.6
          + lamp(vec3(7.24,.79,1.34)-pos,N)*.31
          + lamp(vec3(7.24,.79,4.42)-pos,N)*.31;
    vec3 track=vec3(clamp(pos.x,-15.5,-2.),2.87,-5.56);
    warm+=lamp(track-pos,N)*.94+lamp(vec3(-13.28,2.19,-4.1)-pos,N)*1.19
         +lamp(vec3(-13.35,1.81,-.46)-pos,N)*.46;
    // The broad opening beside reception fills the sign wall from the left.
    daylight += 1.3*lamp(vec3(.2,2.45,1.5)-pos,N);
  } else {
    daylight = smoothstep(1.8,6.5,pos.z) + .72*smoothstep(15.,19.5,-pos.x)
             + .6*smoothstep(6.,11.,-pos.z);
    vec3 pendant=vec3(clamp(round((pos.x+3.8)/2.55),-3.,0.)*2.55-3.8,2.35,5.29);
    warm = lamp(vec3(-16.5,2.82,-6.)-pos,N)*1.14
          + lamp(vec3(6.92,2.27,2.88)-pos,N)*1.26
          + lamp(pendant-pos,N)*1.15 + lamp(vec3(-16.4,2.65,2.08)-pos,N)*1.15;
  }
  if (level == 2 && pos.x < -13. && pos.z < 1.5) {
    // Nearest luminaire on each of the two game room tracks.
    float z=clamp(round((pos.z-.45)/2.14),-5.,0.)*2.14+.45;
    warm+=lamp(vec3(-18.13,2.84,z)-pos,N)*1.24
         +lamp(vec3(-14.34,2.84,z)-pos,N)*1.24;
  }
  c *= vec3(.94,.91,.84);
  c += base * (vec3(.53,.55,.55)*daylight + vec3(1.,.75,.38)*warm);
  c *= contact ? visibility(p,n) : 1.;
  // Roll off highlights on the white walls while keeping brass warm.
  vec3 h = max(c - .54, vec3(0.));
  return min(c,vec3(.54)) + h / (1.+h*2.1);
}`;

export function roomLighting(scene, rooms) {
  const depth = new T.WebGLRenderTarget(1, 1);
  const packed = new T.ShaderMaterial({ vertexShader: depthVertex, fragmentShader: depthFragment });
  const glass = [],
    finishes = new Set();
  const uniforms = {
    officeDepth: { value: depth.texture },
    officeResolution: { value: new T.Vector2() },
    officeLens: { value: new T.Vector2() },
    contact: { value: false },
    level: { value: 0 },
  };
  for (const { group } of rooms)
    group.traverse((o) => {
      const m = o.material;
      if (!m) return;
      if (m.transparent) glass.push(o);
      else if (m.isMeshStandardMaterial) finishes.add(m);
    });
  for (const m of finishes) {
    const compile = m.onBeforeCompile,
      key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => "room:" + key;
    m.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", lighting + "\nvoid main() {")
        .replace(
          "#include <opaque_fragment>",
          `
          if (level > 0) outgoingLight = interior(outgoingLight, diffuseColor.rgb, -vViewPosition, normal);
          #include <opaque_fragment>`,
        );
      Object.assign(shader.uniforms, uniforms);
    };
  }
  function begin(i) {
    uniforms.level.value = i;
    uniforms.contact.value = false;
  }
  function prepare(renderer, camera) {
    const size = renderer.getDrawingBufferSize(uniforms.officeResolution.value);
    const lens = camera.projectionMatrix.elements;
    uniforms.officeLens.value.set(2 / lens[0], 2 / lens[5]);
    const scale = Math.min(0.65, 960 / size.x);
    depth.setSize(Math.max(1, Math.round(size.x * scale)), Math.max(1, Math.round(size.y * scale)));
    const hidden = glass.filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    scene.overrideMaterial = packed;
    renderer.setRenderTarget(depth);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = null;
    for (const o of hidden) o.visible = true;
    uniforms.contact.value = true;
  }
  function dispose() {
    depth.dispose();
    packed.dispose();
  }
  return { begin, prepare, dispose };
}
