// one program per facade layout. position, not instance id, keeps the same
// rooms lit when a streamed block is evicted and later rebuilt in another order.
const varyings = `
  varying vec2 vRoomGrid;
  varying vec4 vBuilding;
`;

function buildingVertex(style) {
  if (style === "gulfglass" || style === "bayglass" || style === "pyramidglass") {
    // these landmarks are static walls. keep suites level across setbacks,
    // even where the survey restarts the wall texture on each floor.
    const gulf = style === "gulfglass";
    const storey = style === "bayglass" ? "5." : "4.";
    return `
      float axis = abs(normal.x) > abs(normal.z) ? position.z : position.x;
      float face = floor(atan(normal.z,normal.x)*6. + .5);
      float wall = floor(dot(position.xz,normal.xz) * .1);
      float seed = fract(sin(wall + face * 11.) * 1241.622);
      vBuilding = vec4(1450.5 + floor(seed * 2400.), .63, face + 31., 1.);
      float column = ${gulf ? "uv.x * 8." : "axis / 2.25"};
      vRoomGrid = vec2(column, -position.y / ${storey});
    `;
  }
  const toronto = style === "toronto";
  return `
    vec3 dims = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vec3 seed = fract(instanceMatrix[3].xzx * vec3(.03167, .05913, .07189));
    seed += dot(seed, seed.yzx + 17.17);
    seed = fract((seed.xxy + seed.yzz) * seed.zyx);
    float face = dot(normal.xz, vec2(1., 2.));
    float office = step(.94 - .42 * smoothstep(12., 62., dims.y), seed.z);
    vBuilding = vec4(floor(seed.x * 4096.) + .5, seed.y, face, office);
    ${
      toronto
        ? `
    // use physical storeys in daylight too. darken the base where adjacent
    // buildings block skylight, without darkening the rooms' own light.
    float wall = abs(normal.x) > .5 ? dims.z : dims.x;
    vec2 count = max(vec2(1.), floor(vec2(wall / 2.6, dims.y / 3.35) + .5));
    vRoomGrid = vec2(uv.x, 1. - uv.y) * count;
    #ifdef USE_INSTANCING_COLOR
      if (abs(face) < .5) vColor.rgb = vec3(1., .97, .92) * (.1 + .24 * seed.y);
      else vColor.rgb *= mix(.66, 1., uv.y);
    #endif
    `
        : `
    // use the existing repeated six-by-eight window texture, flipped vertically.
    vRoomGrid = vec2(vMapUv.x, 1. - vMapUv.y) * vec2(6., 8.);
    `
    }
  `;
}

const windows = `
  uniform float windowNight;
  vec3 roomNoise(vec2 cell) {
    vec3 p = fract(cell.xyx * vec3(.1031, .1030, .0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yzz) * p.zyx);
  }
  // integrate a strip over one pixel rather than sampling at a single point.
  float strip(float p, float a, float b, float pixel) {
    return clamp((p-a)/pixel + .5, 0., 1.) - clamp((p-b)/pixel + .5, 0., 1.);
  }
  vec3 roomLight() {
    vec2 pixel = max(fwidth(vRoomGrid), vec2(.0001));
    if (abs(vBuilding.z) < .5) return vec3(0.);
    float office = step(.5, vBuilding.w);
    float population = smoothstep(.06, .9, vBuilding.x / 4096.);
    vec3 warm = vec3(1., .51, .205);
    vec3 white = vec3(.83, .91, 1.);
    float tint = .37 * vBuilding.y + .44 * office;
    // as individual panes become subpixel, retain only a faint diffuse glow.
    vec3 distant = mix(warm, white, tint) * (.004 + .029 * population);
    float farMix = smoothstep(.32, 1.6, max(pixel.x, pixel.y));
    if (farMix >= 1.) return distant;

    vec2 room = floor(vRoomGrid);
    float seed = floor(vBuilding.x);
    vec3 floorPlan = roomNoise(vec2(seed, room.y));
    float column = room.x + 317. * floor(vBuilding.z + .5);
    vec3 suite = roomNoise(vec2(seed + floor(column / mix(2., 5., office)), room.y));
    vec3 pane = roomNoise(vec2(column, seed + room.y));
    // a few offices stay on across a whole floor. apartments are smaller
    // clusters of adjoining rooms with the same colour temperature.
    float livedIn = (.14 + .38 * population) * step(.10, floorPlan.x);
    float occupied = mix(livedIn, mix(.049, .85, step(.75, floorPlan.x)), office);
    vec3 light = vec3(0.);
    if (suite.x < occupied && pane.y > .11) {
      vec2 p = fract(vRoomGrid);
      #ifdef REGIONAL_PANES
        // the last four pixels of the tile are padding, not an extra column.
        p.x = (p.x * 256. + mod(room.x, 6.) * 4.) / 252.;
        float width = strip(p.x, 6./42., 36./42., pixel.x) - .94 * strip(p.x, 20./42., 21./42., pixel.x);
        float height = strip(p.y, 8./32., 25./32., pixel.y);
      #else
        float width = strip(p.x, .10, .95, pixel.x) - .85 * strip(p.x, .50, .54, pixel.x);
        float height = strip(p.y, .24, .94, pixel.y);
      #endif
      float shade = .67 * strip(p.y, .0, .62 * pane.z, pixel.y) + .58 * strip(p.x, .0, .52 * pane.x, pixel.x);
      float ceiling = 1. - .78 * smoothstep(.23, .85, p.y);
      float intensity = (.47 + .91 * suite.z) * (.68 + .52 * pane.x);
      vec3 color = mix(warm, white, smoothstep(.32, .97, suite.y + office*.39));
      light = color * intensity * ceiling * (1. - min(.92, shade)) * width * height;
    }
    return mix(light, distant, farMix);
  }
`;

export function attachNightWindows(material, style = "regional") {
  const toronto = style === "toronto";
  if (toronto) {
    // the horizon clone inherits downtown's repeating emissive map.
    material.name = "horizon-windows";
    material.emissiveMap = null;
    material.emissive.setHex(0);
  }
  const night = { value: 0 };
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey() + "/windows/" + style;
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.windowNight = night;
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" + buildingVertex(style),
      );
    // the wall atlas and the night lights share one grid. the horizontal
    // faces use matte concrete instead of another instanced roof mesh.
    if (toronto) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
          if (abs(vBuilding.z) < .5) diffuseColor.rgb *= 1. - .7 * windowNight;
          else diffuseColor *= texture2D(map, vRoomGrid / vec2(16., 9.));
        #endif`,
      ).replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        if (abs(vBuilding.z) < .5) { roughnessFactor = .88; metalnessFactor = 0.; }`,
      );
    }
    shader.fragmentShader =
      (style === "regional" ? "#define REGIONAL_PANES\n" : "") +
      varyings +
      windows +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\nif (windowNight > .0) totalEmissiveRadiance += windowNight * roomLight();",
      );
  };
  return night;
}
