import * as T from "./three.js";
import { skyName } from "./time.js";
import { mobile } from "./mobile.js";

// the distant skyline moves slowly across the water. capture only the tall
// facades into a north-facing strip, reusing their geometry and night lights.
function skyline(scene, renderer) {
  const city = new T.Scene();
  city.environment = scene.environment;
  city.fog = scene.fog;
  const light = new T.HemisphereLight(0xe0edff, 0x958e7f);
  city.add(light);
  for (const name of ["facade", "tower", "cnTower", "firstCanadian", "scotiaPlaza", "tdCentre", "glass"]) {
    const source = scene.getObjectByName(name);
    if (!source?.isMesh) continue;
    source.updateWorldMatrix(true, false);
    const mirror = new T.Mesh(source.geometry, source.material);
    mirror.applyMatrix4(source.matrixWorld);
    city.add(mirror);
  }
  const size = mobile ? 80 : 144;
  const target = new T.WebGLRenderTarget(size * 4, size);
  const eye = new T.PerspectiveCamera(53.13, 4, 1, 5000);
  eye.rotation.y = Math.PI / 2;
  let lastHour;
  return {
    texture: target.texture,
    update(position, hour) {
      const { x, y, z } = position;
      const height = -2.44 - y;
      if (Math.abs(hour - lastHour) < 0.12 && Math.abs(eye.position.y - height) < 2 &&
        Math.hypot(x - eye.position.x, z - eye.position.z) < (mobile ? 18 : 9)) return;
      lastHour = hour;
      eye.position.set(x, height, z);
      city.environmentIntensity = scene.environmentIntensity;
      light.intensity = scene.environmentIntensity * 2;
      const prior = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
      const shadows = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;
      try {
        renderer.setRenderTarget(target);
        renderer.setClearAlpha(0);
        renderer.render(city, eye);
      } finally {
        renderer.setRenderTarget(prior);
        renderer.setClearAlpha(alpha);
        renderer.shadowMap.needsUpdate = shadows;
      }
    },
    dispose: () => target.dispose(),
  };
}

// the airborne lake is drawn at sky depth. at the helm we need a true
// waterline to occlude submerged hulls, with ripples measured in metres.
export function harbourWater(scene, renderer) {
  const sky = scene.getObjectByName(skyName).material.uniforms;
  const reflection = skyline(scene, renderer);
  const uniforms = {
    city: { value: reflection.texture },
    clouds: sky.clouds, sunDirection: sky.sunDirection, daylight: sky.daylight, twilight: sky.twilight,
    waves: { value: scene.getObjectByName("lake").material.normalMap },
    seconds: { value: 0 }, rough: { value: 0 }, haze: { value: scene.fog.color },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 surface;
      void main() {
        surface = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(surface, 1.);
      }`,
    fragmentShader: `
      #include <common>
      uniform sampler2D waves, clouds, city;
      uniform vec3 sunDirection, haze;
      uniform float seconds, rough, daylight, twilight;
      varying vec3 surface;
      void main() {
        vec2 p = surface.xz;
        vec3 delta = cameraPosition - surface;
        float dist = length(delta);
        vec3 eye = delta / dist;
        vec2 flow = vec2(.024, -.037) * seconds;
        vec2 a = texture2D(waves, p * vec2(.054, .038) + flow).rg - .5;
        vec2 b = texture2D(waves, p.yx * vec2(.019, .015) - flow.yx * .53).gr - .5;
        vec2 c = texture2D(waves, p * .0056 + flow * .26).rg - .5;
        vec2 tilt = (.72 * a + .51 * b + .33 * c) * (1. + rough * .6);
        vec3 n = normalize(vec3(tilt.x, 1., tilt.y));
        vec3 ray = reflect(-eye, n);
        float fresnel = pow(1. - clamp(dot(eye, n), .0, 1.), 4.);
        float day = daylight * (1. - rough * .38);
        vec3 sky = min(texture2D(clouds, equirectUv(vec3(ray.x, abs(ray.y), ray.z))).rgb, vec3(1.6));
        float sun = max(0., dot(ray, sunDirection));
        vec3 reflected = mix(vec3(.014, .032, .064), sky * 1.28, day);
        reflected = mix(reflected, vec3(.43,.19,.115) + vec3(.92,.36,.09) * pow(sun, 8.), twilight * .83);
        // the reflection camera covers +/-2 horizontally, +/-0.5 vertically at unit depth.
        vec2 uv = .5 + (vec2(.25 * eye.z, eye.y) + vec2(.05 * tilt.y, .57 * tilt.x)) / max(.02, eye.x);
        if (eye.x > .0 && all(lessThan(abs(uv - .5), vec2(.5)))) {
          vec4 towers = texture2D(city, uv);
          reflected = mix(reflected, towers.rgb, .9 * towers.a);
        }
        vec3 water = mix(vec3(.002,.009,.019), vec3(.009,.119,.157), day);
        water *= .9 + .33 * dot(n, sunDirection) + .34 * b.y;
        vec3 colour = mix(water, reflected, .12 + .59 * fresnel);
        vec3 fire = mix(vec3(1.,.34,.078), vec3(1.,.9,.69), daylight);
        float sparkle = pow(sun, 620.) * 6. + .54 * pow(sun, 58.);
        colour += fire * sparkle * smoothstep(-.08,.06,sunDirection.y) * (1. - .93 * rough);
        colour = mix(colour, haze, .78 * smoothstep(450., 2900., dist));
        gl_FragColor = vec4(colour, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const plane = new T.PlaneGeometry(8400, 8400, 32, 32).rotateX(-Math.PI / 2);
  const lake = new T.Mesh(plane, material);
  lake.position.set(740, -1.22, -1500);
  lake.userData.update = (time, kind, position, hour) => {
    reflection.update(position, hour);
    uniforms.seconds.value = time;
    uniforms.rough.value = kind === "clear" ? 0 : kind === "overcast" ? 0.46 : 1;
  };
  lake.userData.dispose = () => {
    reflection.dispose();
    plane.dispose();
    material.dispose();
  };
  return lake;
}
