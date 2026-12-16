import * as T from "./three.js";

// Madalin’s fitted measurements in millimetres and scale factors.
const profile = {
  height: 239,
  width: 0.99,
  jaw: 0.99,
  eye: 30.4,
  bridge: 15.5,
  tip: 26.7,
  chin: 2.6,
  lips: 3,
  crease: 1559.2,
  lipDepth: 97,
  smile: 3,
  cheekWidth: 0.062,
  lid: 0.11,
  noseDrop: 10.1,
};

// Match the bake to the opponent's tip and base, in fractions of head height.
export const opponentNoseOffset = profile.noseDrop / profile.height;

// The pool portrait has a longer lower face, a high exposed forehead
// and very short hair. The bake uses the same surface as the player.
export const davidFit = {
  height: 241,
  width: 0.995,
  jaw: 0.99,
  eye: 31.8,
  noseDrop: 3.65,
  bridge: 15,
  tip: 21.3,
  chin: 3.8,
  poolPortrait: true,
  cheekWidth: 0.088,
  smile: 4.7,
  lid: 0.12,
  hairVolume: 0,
};

// The shirt and the head share this open ring, in unposed metres.
export const neckSection = { radius: 0.0555, depth: 0.049, z: -0.01, y: 1.495 };

const levels = [0, 0.4, 0.48, 0.615, 0.666, 0.773, 0.868, 1];
const mix = (a, b, u) => a + (b - a) * u;
const gauss = (x, r) => Math.exp(-((x / r) ** 2));
const ramp = (a, b, x) => {
  const f = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return f * f * (3 - 2 * f);
};

// A single repeating, linear intensity map per renderer. Strokes run along
// +Y in texture space and wrap over each edge so the scalp has no seam.
// Creating it at shader compilation keeps it off the city start-up path.
const strandMaps = new WeakMap();
function strandMap(renderer) {
  if (strandMaps.has(renderer)) return strandMaps.get(renderer);
  const surface = document.createElement("canvas");
  const size = 512;
  surface.width = surface.height = size;
  const c = surface.getContext("2d");
  c.fillStyle = "#808080";
  c.fillRect(0, 0, size, size);
  let seed = 739;
  const sample = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Layer fine filaments of varying brightness on gently curving locks.
  for (let lock = 0; lock < 250; lock++) {
    const root = sample() * size,
      start = sample() * size;
    const bend = (sample() - 0.5) * 28,
      length = 48 + sample() * 185;
    const tone = sample() - 0.5;
    for (let hair = 0; hair < 11; hair++) {
      const x = root + sample() * 18,
        y = start + sample() * 28;
      const drift = (sample() - 0.5) * 16;
      const span = length * (0.72 + 0.35 * sample());
      const light = tone + (sample() - 0.5) * 1.75;
      c.strokeStyle = light > 0 ? "white" : "black";
      c.globalAlpha = 0.12 + 0.62 * Math.abs(light);
      c.lineWidth = 0.55 + sample() * 1.65;
      for (const dx of [0, x > size / 2 ? -size : size]) {
        if (x + dx < -40 || x + dx > size + 40) continue;
        for (let cy = y; cy + span > 0; cy -= size) {
          c.beginPath();
          c.moveTo(x + dx, cy);
          c.quadraticCurveTo(x + dx + bend, cy + 0.55 * span, x + dx + drift, cy + span);
          c.stroke();
        }
      }
    }
  }
  const texture = new T.CanvasTexture(surface);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  strandMaps.set(renderer, texture);
  return texture;
}

// The vertex colours hold the skin and hair tones. Add finer detail in head space.
export function portraitMaterial() {
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.81 });
  material.onBeforeCompile = (shader, renderer) => {
    shader.uniforms.fixation = { value: material.gaze ?? new T.Vector3(0, 77, 2000) };
    if (material.expression) {
      shader.uniforms.expression = { value: material.expression };
    } else {
      material.strands = strandMap(renderer);
      shader.uniforms.strands = { value: material.strands };
    }
    const optical = `varying float vEye; varying vec3 vSculpt; varying vec3 vLocalNormal;
      uniform vec3 fixation;
      varying vec3 vEyeView;
      // Distances in head-local mm. The dome is part of the moving globe.
      const float corneaRadius = 7.9;
      #ifdef POOL_PORTRAIT
        uniform vec2 expression;
        varying float vEnamel;
        varying float vDown;
        // Centre of the fitted sclera in head-local millimetres. Both
        // stages have to aim from the same point for the lid to follow.
        vec3 eyeCentre(float side) { return vec3(sign(side)*32.12,78.26,70.87); }
        const float corneaOffset = 5.64;
      #else
        vec3 eyeCentre(float side) { return vec3(sign(side)*30.74,76.85,71.39); }
        const float corneaOffset = 5.15;
      #endif
    `;
    shader.vertexShader =
      optical +
      `#ifdef POOL_PORTRAIT
        attribute vec4 focusPose;
      #endif
      ` +
      "attribute float eye;\n" +
      shader.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>
        vec3 dome = vec3(0.);
        if (eye > .5) {
          vec3 centre = eyeCentre(position.x);
          vec3 axis = normalize(fixation-centre);
          vec3 p = position*1000.-centre;
          float z = dot(p,axis);
          float r = length(p-z*axis);
          float blend = smoothstep(5.,8.,z) * (1.-smoothstep(4.95,6.45,r));
          float cap = sqrt(max(0.,corneaRadius*corneaRadius-r*r));
          dome = axis * blend * (corneaOffset+cap-z);
          objectNormal = normalize(mix(objectNormal,(p+axis*(cap-z))/corneaRadius,blend));
        }
        #ifdef POOL_PORTRAIT
          // As the lid sweeps over the eye, its normal turns with the
          // eyeball. Otherwise the upturned lash rim stays brightly lit.
          vec3 atEye = position*1000.-eyeCentre(position.x);
          float closed = expression.x * (1.-eye) * smoothstep(0.,7.,atEye.z)
                       * (1.-smoothstep(7.,13.,abs(atEye.x))) * (1.-smoothstep(4.,10.,abs(atEye.y)));
          objectNormal = normalize(mix(objectNormal,normalize(vec3(atEye.x,.85,13.6)),closed));
        #endif`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
        vEye = eye; vSculpt = position*1000.; vLocalNormal = objectNormal;
        vEyeView = vec3(0.);
        if (eye > .5) {
          transformed += .001*dome;
          vSculpt += dome;
          // Transform the view ray back into the rotating head frame.
          vEyeView = -(modelViewMatrix * vec4(transformed,1.)).xyz * mat3(modelViewMatrix);
        }
        #ifdef POOL_PORTRAIT
        // Close the lids around the cornea during the approach. Keep the
        // eye, brow and lash pigment attached to their own surfaces.
        float cheek = abs(vSculpt.x);
        float depth = vSculpt.z;
        float blink = 0.;
        float down = 78.32 - vSculpt.y;
        if (eye < .5 && depth > 65.) {
          float dx = cheek - 32.;
          float lid = (1.-smoothstep(6.,16.,abs(dx))) * (1.-smoothstep(3.,11.,abs(down))) * smoothstep(65.,72.,depth);
          // Both margins meet on the same arc. A uniform displacement
          // makes the shorter outer lid fold over itself at full closure.
          blink = expression.x * (1.-smoothstep(10.8,15.,abs(dx))) *
                        (1.-smoothstep(3.8,10.,abs(down))) * smoothstep(66.,73.,depth);
          float seam = 2.56 - .011 * dx * dx;
          float sweep = seam - down + .22 * (1. - 2. * smoothstep(-.2,1.8,down));
          float lookDown = max(0.,-normalize(fixation-eyeCentre(vSculpt.x)).y);
          float upper = 1.-smoothstep(-.5,1.3,down);
          float follow = mix(2.5,5.,upper)*lookDown + .93*upper*expression.y;
          transformed.y -= .001 * (sweep * blink + follow*lid*(1.-blink));
          // Wrap the upper lid onto the globe instead of stretching a
          // ridge from the brow over the cornea.
          float arc = sqrt(max(0.,13.9*13.9-dx*dx-pow(abs(78.32-transformed.y*1000.),2.)));
          float wrap = blink*smoothstep(73.,81.,depth)*(1.-smoothstep(8.,13.,abs(dx)));
          transformed.z = mix(transformed.z+.0014*blink,.001*(71.2+arc),wrap);

        }
        // The cheek fold relaxes and the recessed lip margins roll back
        // into view as the lower incisors travel up with the chin.
        transformed += focusPose.xyz * vec3(1.,1.-blink,1.) * expression.y;
        float roll = max(0.,-focusPose.w)*float(focusPose.w >= -1.);
        vDown = 78.32 - transformed.y*1000.;
        vEnamel = float(focusPose.w < -2.5);
        if(focusPose.w < -1.5) {
          // Shade the inside as the lips cut off the light.
          vColor.rgb *= 1. - .74 * smoothstep(.46,.95,expression.y);
          // At the gumline the tissue turns underneath the upper lip.
          if (vEnamel < .5) vColor.rgb *= .57+.43*smoothstep(62.,69.,vDown);
        } else {
          vColor.rgb *= 1. - .33 * max(0.,focusPose.w) * (1. - expression.y);
          vColor.rgb = mix(vColor.rgb,vec3(.026,.005,.004),roll*(1.-smoothstep(.73,.98,expression.y)));
        }
        #else
        if(eye < .5 && vSculpt.z>64.) {
          vec3 centre = eyeCentre(vSculpt.x);
          float dx = vSculpt.x-centre.x;
          float dy = vSculpt.y-centre.y;
          float lid = (1.-smoothstep(6.,14.,abs(dx)))*(1.-smoothstep(4.,10.,abs(dy)))*smoothstep(65.,76.,vSculpt.z);
          float follow = normalize(fixation-centre).y;
          float upper = smoothstep(-1.8,1.8,dy);
          transformed.y += .001*lid*mix(.37+3.8*follow,-.71+6.7*follow,upper);
          transformed.z += .00028*lid;
        }
        #endif`,
        );
    shader.fragmentShader =
      optical +
      `
      uniform sampler2D strands;
      // Smoothed random cells. The first coordinate runs across the strands,
      // the second along them, both in the head's own frame.
      float hairNoise(vec2 uv) {
        vec2 cell = floor(uv), w = fract(uv);
        w *= w * (3. - 2.*w);
        vec4 ix = cell.x + vec4(0.,1.,0.,1.);
        vec4 iy = cell.y + vec4(0.,0.,1.,1.);
        vec4 n = fract(ix*.1031+iy*.0797);
        n *= n + 33.33;
        n = fract(n*(n+iy+2.*ix))-.5;
        return mix(mix(n.x,n.y,w.x),mix(n.z,n.w,w.x),w.y);
      }
      float sweptHair(vec2 strand, float lengthScale, float detail) {
        float lock = hairNoise(strand * vec2(.16,.034));
        strand.x += 3.65*lock;
        strand.y /= lengthScale;
        float tuft = hairNoise(strand * vec2(.67,.082));
        strand.x += .86*tuft;
        float fine = texture2D(strands,strand/vec2(87.,148.)).r-.5;
        float flyaway = hairNoise((strand+vec2(.13*strand.y,26.)) * vec2(3.9,.2));
        return .88*lock + .78*tuft + detail * (2.25*fine+.62*flyaway);
      }
      // De-correlate adjacent samples to avoid visible bands in short hair.
      float portraitHash(vec3 p) {
        vec3 f = fract(p*vec3(.1031,.1030,.0973));
        f += dot(f, f.yxz+33.33);
        return fract((f.x+f.y)*f.z);
      }
      ` +
      shader.fragmentShader
        .replace(
          "#include <opaque_fragment>",
          `
      // Warm indirect fill in the skin at grazing angles. Keep the cornea
      // clear so the actual window reflection can follow the viewer.
      float rim = 1. - max(0.,dot(normal,normalize(vViewPosition)));
      outgoingLight += faceWeight * (1.-vEye) * vec3(.108,.046,.024) * rim * diffuseColor.rgb;
      #ifdef POOL_PORTRAIT
        // Balance the contact shadows already present in the reference
        // against the indirect light at the pool table.
        float fill = smoothstep(-34.,31.,vSculpt.y)*(1.-smoothstep(104.,163.,vSculpt.y));
        outgoingLight += (1.-vEye)*vec3(.16,.135,.10)*fill*diffuseColor.rgb;
        // At each corner the lip rolls underneath the cheek pad. Both
        // reflected light and diffuse light fall off inside this fold.
        float cornerX = abs(vSculpt.x);
        float foldShade = smoothstep(16.,23.,cornerX)*(1.-smoothstep(26.,31.,cornerX)) *
                          (1.-smoothstep(.55,3.8,abs(vDown-63.65)))*smoothstep(69.,81.,vSculpt.z);
        outgoingLight *= 1.-.52*foldShade*(1.-expression.y);
      #endif
      #include <opaque_fragment>`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
      #include <roughnessmap_fragment>
      #ifndef POOL_PORTRAIT
      // A swept quiff and silver temples share the same directional
      // texture, but the shorter hairs have their own path and scale.
      vec3 p = vSculpt - vec3(0.,80.,0.);
      float fringe = smoothstep(-54.,-8.,p.y)*(1.-smoothstep(.065,.19,diffuseColor.r));
      float front = smoothstep(25.,66.,p.z) * smoothstep(26.,68.,p.y);
      float taper = smoothstep(-8.,75.,p.y-.25*p.z);
      float dx = p.z-23.;
      vec2 sideFlow = vec2(p.y+.003*dx*dx-.18*p.z+.12*p.x,p.z-.37*p.y);
      vec2 crest = vec2(p.x-.48*p.y+.26*p.z+3.5*sin(p.x*.07),p.z-.64*p.y);
      float focus = 1.-smoothstep(.97,3.1,length(fwidth(p)));
      float wisps = mix(sweptHair(sideFlow,.35+.55*taper,focus),sweptHair(crest,1.,focus),front);
      float silver = smoothstep(54.,76.,abs(p.x))*(1.-taper)*smoothstep(.28,.96,wisps);
      diffuseColor.rgb = mix(diffuseColor.rgb*exp2(wisps*1.25),vec3(.42,.39,.37),.29*silver)*fringe
                        + diffuseColor.rgb*(1.-fringe);
      #endif
      // Keep short-range shadows under the jaw and between ear folds.
      vec3 nLocal=normalize(vLocalNormal);
      float upLight = smoothstep(-.67,.65,nLocal.y+.16*nLocal.x);
      // The player rotates around the upper neck.
      float faceWeight = smoothstep(-42.,8.,vSculpt.y);
      float occluded = mix(1.,.89+.20*upLight,faceWeight);
      diffuseColor.rgb *= mix(vec3(occluded+.045*faceWeight,occluded,occluded),vec3(1.),vEye);
      float clarity=1.-smoothstep(.84,2.7,length(fwidth(vSculpt)));
      // Blend two smooth projections to avoid square cells at close range.
      float grain = .5 + mix(hairNoise(vSculpt.zy*3.23),hairNoise(vSculpt.xy*3.37),
                             smoothstep(.2,.85,abs(nLocal.z)));
      diffuseColor.rgb *= 1.+.126*faceWeight*clarity*(grain-.5);
      #ifdef POOL_PORTRAIT
      if (vEnamel > .0) {
        // Simulate the shadow cast by the lips as they draw together.
        float x = abs(vSculpt.x);
        float upper = 64.4-.001*x*x;
        float lower = 79.35-.016*x*x;
        float gap = min(vDown - mix(upper,69.,expression.y),mix(lower,69.,expression.y) - vDown);
        float light = smoothstep(-1.1,4.55,gap)*(1.-smoothstep(15.1,25.,x));
        float edge = smoothstep(.15,.95,nLocal.z);
        roughnessFactor = mix(.75,.34,vEnamel);
        vec3 shadow = mix(vec3(.29,.107,.082),vec3(1.),light)*(.86+.14*edge);
        diffuseColor.rgb *= mix(vec3(1.),shadow,vEnamel);
      } else
      #endif
      if (vEye > .5) {
        vec3 centre = eyeCentre(vSculpt.x);
        vec3 axis = normalize(fixation-centre);
        vec3 pEye = vSculpt-centre;
        vec3 view = normalize(vEyeView);
        vec3 capNormal = normalize(pEye-corneaOffset*axis);
        // Trace the ray through the clear dome to the concave iris, in
        // the same frame as the eyeball. z = apex - 3.15 + k * r².
        vec3 ray = refract(-view,capNormal,1./1.336);
        float z = dot(pEye,axis);
        float vz = dot(ray,axis);
        vec3 radial = pEye-z*axis;
        vec3 across = ray-vz*axis;
        const float k = .014;
        float a = k*dot(across,across);
        float b = 2.*k*dot(radial,across)-vz;
        float c = corneaOffset+corneaRadius-3.15+k*dot(radial,radial)-z;
        float travel = clamp(-2.*c/max(.001,b+sqrt(max(0.,b*b-4.*a*c))),0.,7.);
        vec3 hit = radial + travel*across;
        float d = length(hit);
        vec3 tangent = normalize(cross(vec3(0.,1.,0.),axis));
        vec2 optical = vec2(dot(hit,tangent),dot(hit,cross(axis,tangent)));
        float spoke = hairNoise(optical * (25. / max(.5,d)));
        #ifdef POOL_PORTRAIT
        vec3 iris = mix(vec3(.018,.021,.027),vec3(.119,.167,.198),1.-smoothstep(3.85,5.5,d));
        #else
        vec3 iris = mix(vec3(.018,.009,.006),vec3(.097,.039,.017),1.-smoothstep(3.85,5.5,d));
        #endif
        // The dark pupil is an opening through the thickness of the iris.
        float pupil = max(d,length(hit+.36*across));
        iris *= (.06 + .94*smoothstep(1.83,2.36,pupil))*(1.+clarity*(.32*(grain-.5)+.66*spoke));
        // Shadow from the upper lid and a small window reflection on the cornea.
        float dx = vSculpt.x-centre.x;
        float corner = smoothstep(5.8,12.,abs(dx));
        float lidDistance = centre.y + 3.45 - .024*dx*dx - vSculpt.y;
        #ifdef POOL_PORTRAIT
          lidDistance -= .85*expression.y;
        #endif
        float shade = (.145+.855*smoothstep(-.15,4.2,lidDistance)) *
                      (.65+.35*smoothstep(-4.,-1.5,vSculpt.y-centre.y-.009*dx*dx));
        vec3 whites = .85*mix(vec3(.67,.603,.56),vec3(.29,.112,.081),corner);
        #ifndef POOL_PORTRAIT
          whites*=vec3(.69,.63,.61);
          d*=.94;
        #endif
        float limbus = max(1.045*d,length(radial)-.36);
        diffuseColor.rgb = mix(iris,whites,smoothstep(5.09,5.93,limbus))*shade;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.30,.112,.089),.68*smoothstep(8.4,12.5,abs(dx)));
        // Window highlights stay on the corneal surface as the iris
        // moves behind it. The upper lid occludes the catchlight too.
        vec3 reflected = reflect(-view,capNormal);
        float reflection = length((reflected-vec3(-.37,.16,.915))*vec3(.84,1.15,1.));
        float gloss = (1.-smoothstep(5.1,6.2,length(radial)))*smoothstep(-.8,1.,lidDistance);
        float pane = 1.32*(1.-smoothstep(.067,.167,reflection))+.08*(1.-smoothstep(.14,.62,reflection));
        float strip = 1.-smoothstep(.028,.122,length(reflected-vec3(.24,.25,.938)));
        diffuseColor.rgb += gloss*(pane+.37*strip);
      }
      #ifdef POOL_PORTRAIT
      else {
        // Very short, sparse hair. Fade the individual follicles when
        // the camera pulls back, keeping the temple colour from the bake.
        float hair = 1.-smoothstep(10.,60.,vSculpt.z);
        float buzz = smoothstep(58.,104.,vSculpt.y)*hair;
        buzz = max(buzz, smoothstep(156.,196.,vSculpt.y));
        float follicle = portraitHash(floor(vSculpt*vec3(2.1,1.22,2.1)));
        diffuseColor.rgb *= 1. - buzz*(.105+.58*clarity*(follicle-.5));
        // Match the lash line to the upper lid, including its outside fold.
        float dx = abs(vSculpt.x)-32.;
        float lid = (1.-smoothstep(11.,17.,abs(dx))) * smoothstep(68.,76.,vSculpt.z);
        float lash = 1.-smoothstep(.65,2.54,abs(vSculpt.y-82.92+.027*dx*dx+.05*dx));
        float arc = vDown-2.56+.011*dx*dx;
        float closedLash = 1.-smoothstep(.24,1.19,abs(arc));
        // The rim normally lit by the window tucks under the lid.
        // It now receives the diffuse colour of the outer eyelid.
        float fold = (1.-smoothstep(1.85,6.,abs(arc)))*lid*smoothstep(.54,.98,expression.x);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.409,.160,.107),.87*fold);
        lash = mix(lash,closedLash,smoothstep(.61,.97,expression.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.046,.018,.014),.77*lash*lid);
        float canthus = smoothstep(5.,11.,abs(dx))*(1.-smoothstep(.9,4.9,abs(vSculpt.y-78.3)));
        diffuseColor.rgb *= 1.-.48*canthus*lid;
        // Sparse, short beard growth on the cheeks and along the jaw.
        float beard = smoothstep(-3.,46.,vSculpt.z) * (1.-smoothstep(12.,39.,vSculpt.y));
        beard *= smoothstep(24.,48.,abs(vSculpt.x)) * smoothstep(-42.,-22.,vSculpt.y);
        diffuseColor.rgb *= 1.-beard*(.055+clarity*.32*(grain-.5));
      }
      #endif
      // A thin film catches indirect light on the upturned lid margin.
      vec3 margin = vSculpt-eyeCentre(vSculpt.x);
      float wet = (1.-vEye) * smoothstep(.53,.97,nLocal.y) * smoothstep(6.,10.,margin.z)
                * (1.-smoothstep(9.,13.,abs(margin.x))) * (1.-smoothstep(3.,5.4,abs(margin.y+1.)));
      roughnessFactor = mix(roughnessFactor, .26, vEye + .47*wet);
      diffuseColor.rgb += vec3(.03,.021,.018)*wet;
    `,
        );
  };
  return material;
}

// In head-local millimetres, v is the height above the mouth crease.
// Keep the curl of the lip independent of the texture and the smile angle.
function restingLips(x, v, z, lipDepth) {
  const edgeDistance = Math.abs(x);
  const turn = ramp(2, 26, edgeDistance);
  const arc = lipDepth - 0.014 * x * x;
  const envelope = ramp(34, 16, edgeDistance) * ramp(20, 8, Math.abs(v)) * ramp(arc - 13, arc - 5, z);
  const round = 2.35 * gauss(v - 5.65, 4.3) + 2.14 * gauss(v + 5.8, 5.3);
  z += 0.68 * envelope * (arc + round * (1 - turn) - 1.35 * ramp(-6, -12, v) - z);
  // At contact the upper lip rolls inward and the lower lip meets it.
  const contact = envelope * (1 - turn);
  z += contact * (0.64 * gauss(v + 2.15, 2.45) + (arc - 0.53 - z) * 0.83 * gauss(v, 1.25));
  return { z, drop: 0.52 * contact * v * gauss(v, 1.95) };
}

// Millimetres in head space. Each row gives the projected width, bite
// level below the eyes and slope of a tooth from the centre outwards.
// Incisors have broad cutting edges, canines a cusp, premolars a shorter crown.
const upperTeeth = [
  [8.28, 73.57, -0.21],
  [5.61, 72.93, -0.24],
  [5.88, 72.89, -0.52],
  [4.62, 71.04, -0.54],
  [4.26, 70.04, -0.49],
];
const lowerTeeth = [
  [5.34, 76.34, -0.08],
  [5.74, 76.16, -0.18],
  [6.34, 75.78, -0.24],
  [5.46, 75.32, -0.33],
  [4.85, 74.46, -0.24],
];
// Sections from cutting edge to gum line, in millimetres. The last
// two rings roll over the neck of the tooth to form its gingival cuff.
const crown = [
  [0, 0.58, 0.2, 0.85],
  [0.25, 0.76, 0.34, 0.51],
  [0.76, 0.932, 0.53, 0.27],
  [1.55, 0.986, 0.71, 0.11],
  [3.46, 1, 0.94, 0],
  [6.35, 0.979, 1, 0.18],
  [8.25, 0.926, 1, 0.39],
  [9.56, 0.843, 0.98, 0.59],
  [10, 0.847, 0.98, 0.62],
  [10.29, 0.93, 1, 0.37],
  [10.95, 0.997, 1, 0.25],
];

// Hollow oral vault. Each station gives distance forward, half-width,
// roof and floor below the eye line in mm. The winding faces inward.
function oralVault(mesh, vertex, triangles, next) {
  const sections = [
    [16, 8, 56, 78],
    [21, 13, 51, 82],
    [28, 19, 45, 85],
    [37, 23, 43, 88],
    [48, 26, 43, 90],
    [58, 27, 44, 91],
    [65, 28, 46, 91],
    [72, 28, 49, 90],
    [79, 26, 54, 88],
  ];
  // A separate rounded tongue with a raised tip and median groove.
  // Its base stays in the floor of the mouth as the jaw pivots.
  const tongue = [
    [22, 4, 72, 80],
    [28, 12, 67, 84],
    [37, 18, 64, 86],
    [49, 20, 65, 87],
    [57, 20.5, 67, 87],
    [63, 20, 69.4, 86.8],
    [69, 18.3, 71.7, 85.8],
    [74, 16.1, 73.9, 84],
    [78, 12.3, 75, 82.7],
    [80.6, 8.1, 75.6, 81],
    [81.8, 4, 76.6, 79.6],
  ];
  function loft(rows, inner) {
    const count = 40;
    const start = next();
    function face(a, b, c) {
      if (inner) triangles.push(a, c, b);
      else triangles.push(a, b, c);
    }
    for (const [z, width, roof, floor] of rows) {
      const first = next();
      for (let j = 0; j < count; j++) {
        const theta = (j * 2 * Math.PI) / count;
        const u = Math.cos(theta),
          v = Math.sin(theta);
        const x = u * width;
        let down = mix(floor, roof, (v + 1) * 0.5);
        if (inner) {
          // The vault falls towards the molars. The cheeks fold
          // forward and narrow near the mouth corners.
          const cheek = ramp(30, 72, z) * u * u;
          const depth = z - 10.65 * cheek;
          const light = 0.12 + 0.88 * ramp(14, 80, depth);
          vertex(
            x - 1.3 * u * cheek * gauss(down - 69, 5),
            down,
            depth,
            0.038 * light,
            0.005 * light,
            0.004 * light,
          );
        } else {
          const top = Math.max(0, v);
          down += top * (0.73 * gauss(x, 2.6) - 0.52 * gauss(Math.abs(x) - 6, 4.3)) * ramp(29, 66, z);
          const light = 0.038 + 0.962 * ramp(58, 82, z) * (0.36 + 0.64 * top) * ramp(20, 7, Math.abs(x));
          vertex(x, down + 0.72 * top, z - 1.2, 0.155 * light, 0.035 * light, 0.032 * light);
        }
      }
      if (first === start) continue;
      for (let j = 0; j < count; j++) {
        const a = first + j,
          b = first + ((j + 1) % count);
        face(a - count, b - count, b);
        face(a - count, b, a);
      }
    }
    const last = next() - count;
    const back = vertex(0, 68, inner ? 12 : 19, 0.008, 0.002, 0.002);
    const tip = inner ? null : vertex(0, 78.2, 81, 0.069, 0.014, 0.013);
    for (let j = 0; j < count; j++) {
      const k = (j + 1) % count;
      face(back, start + k, start + j);
      if (!inner) face(tip, last + j, last + k);
    }
  }
  mesh.userData.dentalStart = next();
  loft(sections, true);
  mesh.userData.tongueStart = next();
  loft(tongue, false);
}

function dentalArch(mesh, points, colors, eyes, triangles) {
  const eyeLine = 1505 + davidFit.height * 0.52;
  const tissues = [];
  function vertex(x, down, z, r, g, b, enamel = false) {
    points.push(0.001 * x, 0.001 * (eyeLine - down), 0.001 * z);
    colors.push(r, g, b);
    tissues.push(enamel ? -3 : -2);
    return eyes.push(0) - 1;
  }
  oralVault(mesh, vertex, triangles, () => eyes.length);
  const segments = 20;
  // Build each arch from left to right. Adjacent sockets share the
  // three vertices on either side of the ridge. No buried end caps
  // or floating crowns, even when the jaw moves.
  function row(teeth, lower) {
    const sign = lower ? -1 : 1;
    const radius = lower ? 87.86 : 89.59;
    const curve = (x) => radius - 0.0172 * x * x - 3.4 * ramp(16, 30, Math.abs(x));
    function triangle(a, b, c) {
      if (lower) triangles.push(a, c, b);
      else triangles.push(a, b, c);
    }
    function join(a, b) {
      for (let j = 0; j < segments; j++) {
        const k = (j + 1) % segments;
        triangle(a[j], a[k], b[k]);
        triangle(a[j], b[k], b[j]);
      }
    }
    let left = -teeth.reduce((sum, t) => sum + t[0], 0);
    let prior, socket;
    const count = teeth.length * 2;
    for (let n = 0; n < count; n++) {
      const side = n < teeth.length ? -1 : 1;
      const kind = side < 0 ? teeth.length - n - 1 : n - teeth.length;
      const [width, edge, slope] = teeth[kind];
      const centre = left + width * 0.5;
      const cusp = [0.33, 0.62, 1.28, 0.86, 0.72][kind];
      const thickness = kind >= 2 ? 3.35 : lower ? 2.46 : 2.88;
      const bite = edge + side * (kind === 1 ? 0.21 : -0.085);
      const shade = (lower ? 0.69 : 0.91) * (1 - 0.69 * ramp(12, 28, Math.abs(centre)));
      const turn = 0.06 + side * [0.07, -0.19, -0.22, -0.27, -0.31][kind];
      let last;
      for (const [h, scale, depth, inset] of crown) {
        const ring = [];
        const cuff = h === 10.95;
        const root = ramp(6.6, 10.4, h);
        for (let j = 0; j < segments; j++) {
          // Sink the papilla between the crowns. Neighbours share a
          // front, centre and rear vertex right at the root junction.
          if (cuff && socket && j >= 14 && j <= 16) {
            ring.push(socket[20 - j]);
            continue;
          }
          if (cuff && n < count - 1 && j >= 4 && j <= 6) {
            const edgeX = left + width;
            const down = (lower ? 81.7 : 67.64) - (lower ? 0.003 : 0.005) * edgeX * edgeX;
            const d = j === 4 ? (lower ? 1.28 : 0.98) : j === 5 ? 3 : 4.96;
            ring.push(vertex(edgeX, down, curve(edgeX) - d, 0.501 * shade, 0.166 * shade, 0.135 * shade));
            continue;
          }
          const angle = (2 * Math.PI * j) / segments;
          const sin = Math.sin(angle),
            cos = Math.cos(angle);
          const u = Math.sign(sin) * Math.abs(sin) ** 0.69;
          const v = Math.sign(cos) * Math.abs(cos) ** 0.69;
          const x = centre + u * scale * 0.5 * width;
          const length = lower ? 0.83 : [1, 0.904, 0.956, 0.88, 0.83][kind];
          // The gum reaches farther down between neighbouring crowns.
          const height = h * length + u * u * (cusp * ramp(3, 0, h) - 1.91 * root);
          const down = bite - sign * height + side * slope * u;
          const z = curve(x) - inset - thickness * depth * (1 - v) + turn * u;
          const light = shade * (0.82 + 0.18 * ramp(0.11, 1, v)) * (1 - 0.18 * ramp(14, 27, Math.abs(x)));
          if (h > 10) {
            ring.push(vertex(x, down, z, 0.54 * shade, 0.175 * shade, 0.147 * shade));
          } else {
            const ivory = light * (1 - 0.19 * root) * (0.81 + 0.19 * ramp(0, 1.39, h));
            ring.push(
              vertex(x, down, z, ivory, ivory * (0.932 - 0.23 * root), ivory * (0.809 - 0.25 * root), true),
            );
          }
        }
        if (last) join(last, ring);
        else for (let j = 1; j < segments - 1; j++) triangle(ring[0], ring[j + 1], ring[j]);
        last = ring;
      }
      socket = last;
      // Continue the cuff into a single curved gum on the jaw. The
      // front and rear runs each have eight edges and meet at the ends.
      const ridge = [];
      for (let j = 0; j < segments; j++) {
        if ((j === 5 && n < count - 1) || (j === 15 && prior)) {
          ridge.push(last[j]);
          continue;
        }
        if (prior && j >= 14 && j <= 16) {
          ridge.push(prior[20 - j]);
          continue;
        }
        const t = Math.min(j, 20 - j);
        const end = (j === 5 && n === count - 1) || (j === 15 && !n);
        const x =
          centre + (width * 0.5 + (end ? 0.76 : 0)) * Math.min(1, t / 4, (10 - t) / 4) * (j < 10 ? 1 : -1);
        const depth = j === 5 || j === 15 ? 3 : t <= 4 ? 0.35 : 6.2;
        const down = (lower ? 87 : 59.2) - 0.005 * x * x;
        ridge.push(vertex(x, down, curve(x) - depth, 0.35 * shade, 0.095 * shade, 0.075 * shade));
      }
      // Only the exposed part of the ring continues upwards. The
      // adjoining sockets already meet on the two internal edges.
      for (let j = 0; j < segments; j++) {
        if ((n > 0 && (j === 14 || j === 15)) || (n < count - 1 && (j === 4 || j === 5))) continue;
        const k = (j + 1) % segments;
        triangle(last[j], last[k], ridge[k]);
        triangle(last[j], ridge[k], ridge[j]);
      }
      for (let j = 0; j < 8; j++) {
        const a = ridge[(16 + j) % 20],
          b = ridge[(17 + j) % 20];
        triangle(a, b, ridge[13 - j]);
        triangle(a, ridge[13 - j], ridge[14 - j]);
      }
      if (n === 0) triangle(ridge[14], ridge[15], ridge[16]);
      if (n === count - 1) triangle(ridge[4], ridge[5], ridge[6]);
      prior = ridge;
      left += width;
    }
  }
  mesh.userData.toothStart = eyes.length;
  row(upperTeeth, false);
  mesh.userData.lowerStart = eyes.length;
  row(lowerTeeth, true);
  return tissues;
}

// The Blender mesh has a real lip margin on each side of the mouth.
// Their centres almost touch, so height alone cannot tell them apart.
// Walk the two surfaces from the vermilion into the mouth, stopping
// short of the corners where they connect. Subdivision blends the masks.
function lipSurfaces(points, triangles) {
  const edges = new Map();
  const labels = new Array(points.length / 3).fill(0);
  for (let i = 0; i < labels.length; i++) {
    const x = points[3 * i],
      y = points[3 * i + 1],
      z = points[3 * i + 2];
    if (Math.abs(x) < 0.0215 && Math.abs(y - 1.56) < 0.019 && z > 0.066) edges.set(i, []);
  }
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t],
      b = triangles[t + 1],
      c = triangles[t + 2];
    edges.get(a)?.push(b);
    edges.get(b)?.push(c);
    edges.get(c)?.push(a);
  }
  // Central upper and lower lip landmarks in georgian-head.bin.
  for (const [seed, sign] of [
    [3370, -1],
    [1486, 1],
  ]) {
    const visit = [seed];
    while (visit.length) {
      const i = visit.pop();
      if (labels[i] || !edges.has(i)) continue;
      labels[i] = sign;
      visit.push(...edges.get(i));
    }
  }
  return labels;
}

// The upper and lower lips meet at the last few loops. Relax only
// adjacent skin there, never the opposite side across the opening.
// Subtract the same displacement from the morph to preserve the seal.
function roundLipCorners(mesh, focus, corners) {
  const { position } = mesh.attributes;
  const index = mesh.index.array;
  for (let k = 0; k < mesh.userData.closeCount; k += 3) {
    const a = index[k],
      b = index[k + 1],
      c = index[k + 2];
    corners.get(a)?.edges.push(b);
    corners.get(b)?.edges.push(c);
    corners.get(c)?.edges.push(a);
  }
  const point = new T.Vector3();
  for (let pass = 0; pass < 7; pass++) {
    for (const [i, { weight, edges, step }] of corners) {
      step.set(0, 0, 0);
      for (const j of edges) step.add(point.fromBufferAttribute(position, j));
      step
        .divideScalar(edges.length)
        .sub(point.fromBufferAttribute(position, i))
        .multiplyScalar(0.58 * weight);
    }
    for (const [i, { step }] of corners) {
      point.fromBufferAttribute(position, i).add(step);
      position.setXYZ(i, point.x, point.y, point.z);
      point.fromBufferAttribute(focus, i).sub(step);
      focus.setXYZ(i, point.x, point.y, point.z);
    }
  }
}

function shapeSmile(mesh, eyeLine, { lips, tissues }) {
  const corners = new Map();
  const { position, eye } = mesh.attributes;
  const focus = new T.Float32BufferAttribute(position.count * 4, 4);
  for (let i = 0; i < mesh.userData.dentalStart; i++) {
    const lateral = position.getX(i) * 1000;
    const x = Math.abs(lateral);
    const down = eyeLine - position.getY(i) * 1000;
    const z = position.getZ(i) * 1000;
    if (eye.getX(i) || x > 69 || down < 1 || down > 122 || z < 38) continue;
    const face = ramp(56, 33, x) * ramp(52, 75, z);
    const side = Math.sign(lateral);
    const region = lips[i];
    const reach = ramp(21.5, 16, x) * Math.abs(region);
    // Respect the rolled edge of the base mesh, including its inward
    // turn behind the lips. Carry the same join through both expressions.
    const contact = 70.75 - 2.97 * ramp(0, 21, x);
    const distance = down - contact;
    const centre = ramp(33, 14, x);
    const arch = 94.85 - 0.017 * x * x;
    const inner = ramp(arch + 2.8, arch - 1.75, z);
    const margin = ramp(11, 3, Math.abs(distance)) * reach;
    const tuck = -0.23 * region * gauss(distance, 1.34) * margin;
    const y =
      down - (1.08 + 2.55 * ramp(73, 87, down)) * face * ramp(48, 68, down) * ramp(122, 113, down) + tuck;
    const outer = ramp(arch - 1.2, arch + 4.7, z) * centre * ramp(16, 8, Math.abs(distance));
    const roll =
      97.58 - 0.012 * x * x + 1.53 * gauss(distance + 3.3, 4.3) + 2.08 * gauss(distance - 4.85, 5.2);
    const depth =
      mix(z, roll, 0.83 * outer) -
      1.39 * inner * centre * ramp(12, 5, Math.abs(distance)) -
      1.68 * ramp(78, 102, down) * face;
    const mouth = ramp(47, 66, y) * ramp(92, 75, y) * face;
    const corner = ramp(0, 28, x) * mouth;
    const cheek = ramp(18, 32, x) * ramp(67, 44, x) * ramp(41, 74, z) * gauss(y - 31, 24) * ramp(1, 12, y);
    const lid = ramp(1, 4, y) * ramp(10, 5, y) * gauss(x - 36, 12) * ramp(68, 78, z);
    const fold =
      gauss(x - (22 + 0.58 * (y - 42)), 3.9) *
      gauss(y - 55, 14) *
      ramp(71, 87, z) *
      ramp(18, 23, x) *
      ramp(69, 58, x);
    const lift = (5.08 * corner + 4.59 * cheek + 2.36 * lid) * (1 - 0.085 * side);
    // The lips wrap into the cheek at the modiolus. The small
    // cushion outside the corner takes up some of the lateral pull.
    const join = gauss(x - 21.8, 5.8) * gauss(distance, 5.1) * face;
    const pad = gauss(x - 27.8, 6.5) * gauss(distance - 1.8, 7.8) * face;
    const widen = (4.62 * ramp(0, 22, x) * mouth + 1.65 * cheek - 1.53 * join) * side;
    const lateralLip = gauss(distance + 2.45, 2.86) * gauss(x - 14, 9.4) * face;
    const round = 2.91 * cheek - 2.76 * corner - 1.21 * fold - 2.28 * join + 0.6 * pad + 0.89 * lateralLip;
    // Open the actual lip loops. The lower lip follows the chin and
    // the upper lip rises with the cheek, keeping the corners pinned.
    const jaw = 3.08 * ramp(62, 82, y) * face * ramp(122, 111, down);
    // Follow a rounded arc into the corner. The lower margin travels
    // farther as the jaw opens.
    const arc = Math.sqrt(Math.max(0, 1 - (x / 21.5) ** 2));
    const aperture = region < 0 ? (0.66 + 0.34 * arc) * ramp(21.5, 11.2, x) : arc * ramp(21.5, 16, x);
    const pull = region < 0 ? 6.34 * ramp(52, 71, down) : 8.66 * ramp(89, 71, down);
    // The middle of the upper lip rises a little at the cupid's bow.
    const bow = gauss(x - 5.1, 5.7) * gauss(distance + 1.2, 4.1) * face;
    const opening = jaw + region * aperture * pull + 1.53 * lateralLip + 0.74 * join - 0.58 * bow;
    const weight = gauss(x - 19.7, 7.7) * gauss(distance, 6.6) * face;
    if (weight > 0.02) corners.set(i, { weight, edges: [], step: new T.Vector3() });
    const recess = 0.3 * jaw + margin * (0.7 + 0.8 * inner);
    const lining = inner * ramp(10, 2.9, Math.abs(distance)) * ramp(26, 19, x) * face;
    const inside = Math.max(
      lining,
      gauss(distance, 3.7) * ramp(10, 18.5, x) * ramp(26.8, 18.9, x) * face * 0.86,
    );
    // Roll the lower margin down to the chin. Stretching the upper
    // part of the lip alone leaves a pointed ridge beneath the smile.
    const along = y - lift + opening;
    const lowerLip =
      gauss(x, 13) *
      ramp(88 - 0.015 * x * x, 93.5 - 0.015 * x * x, z) *
      ramp(77, 83, along) *
      ramp(94, 88, along);
    const curved = 92.27 - 0.015 * x * x + 4.23 * gauss(along - 82.6, 5.2);
    const smileDepth = mix(depth + round - recess, curved, 0.89 * lowerLip);
    position.setXYZ(i, (lateral + widen) * 0.001, (eyeLine - y + lift - opening) * 0.001, smileDepth * 0.001);
    focus.setXYZW(i, -widen * 0.001, (opening - lift) * 0.001, (depth - smileDepth) * 0.001, fold - inside);
  }
  roundLipCorners(mesh, focus, corners);
  // W distinguishes soft tissue [-1,1], the cavity and enamel. The
  // lower row comes up and forward with the jaw as the smile closes.
  for (let i = mesh.userData.dentalStart; i < position.count; i++) {
    // Rotate the teeth and their sockets as one about the jaw joint,
    // with the same travel at the front as the lower lip.
    const lower = i >= mesh.userData.lowerStart;
    const tongue = i >= mesh.userData.tongueStart && i < mesh.userData.toothStart;
    const angle = lower ? 0.028 : tongue ? 0.028 * ramp(0.027, 0.083, position.getZ(i)) : 0;
    const dy = position.getY(i) - (eyeLine - 21) * 0.001;
    const dz = position.getZ(i) + 0.006;
    focus.setXYZW(
      i,
      0,
      dy * (Math.cos(angle) - 1) + dz * Math.sin(angle),
      dz * (Math.cos(angle) - 1) - dy * Math.sin(angle),
      tissues[i - mesh.userData.dentalStart],
    );
  }
  mesh.setAttribute("focusPose", focus);
}

// Profile fit in millimetres. Each row records the distance below the eyes,
// centreline depth on the uncorrected rig and depth in the side reference.
// The registration removes the small pitch difference at brow and lip level.
// Smooth the *residual* so the original cartilage and lip folds survive.
const nasalFit = [
  [-22, 95, 95],
  [-12, 94, 93],
  [-4, 93, 93],
  [4, 97, 98.8],
  [12, 103, 103.8],
  [20, 109, 109.4],
  [28, 112, 114.3],
  [34, 113, 116],
  [38, 113, 115.4],
  [42, 112, 112.5],
  [46, 108, 104.5],
  [48, 102, 97.9],
  [52, 98, 98.1],
  [55, 98, 98],
];

function profileDelta(y) {
  let k = 1;
  while (y > nasalFit[k][0]) k++;
  const left = nasalFit[k - 1],
    right = nasalFit[k];
  const delta = (row) => row[2] - row[1];
  const width = right[0] - left[0];
  const slope = (a, b) => ((delta(b) - delta(a)) * width) / (b[0] - a[0]);
  const t = (y - left[0]) / width;
  return (
    mix(delta(left), delta(right), t * t * (3 - 2 * t)) +
    t *
      (1 - t) *
      ((1 - t) * slope(nasalFit[k - 2] ?? left, right) - t * slope(left, nasalFit[k + 1] ?? right))
  );
}

function fitPoolPortrait(mesh, eyeLine) {
  const { position, focusPose, eye } = mesh.attributes;
  for (let i = 0; i < mesh.userData.dentalStart; i++) {
    if (eye.getX(i)) continue;
    // Measure on the resting face, then apply the displacement to both
    // endpoints. The smile, bite and gaze remain independent of the fit.
    const x = 1000 * (position.getX(i) + focusPose.getX(i));
    const u = Math.abs(x);
    const y = eyeLine - 1000 * (position.getY(i) + focusPose.getY(i));
    if (y >= 126) continue; // Leave the shared collar ring completely untouched.
    const z = 1000 * (position.getZ(i) + focusPose.getZ(i));
    const face = ramp(40, 80, z);
    let dz = 0;
    if (y > -22 && y < 55 && u < 26 && z > 70) {
      // The profile constrains the ridge. The other two angles constrain
      // the taper into the cheeks and how far the wings sit behind the tip.
      const extent = ramp(26, 19, u) * ramp(78, 91, z);
      const wing = gauss(u - 14, 7.5) * gauss(y - 38, 10);
      dz +=
        extent *
        (profileDelta(y) * gauss(u, 8.8) -
          4.6 * wing -
          1.9 * gauss(u - 10.8, 3.7) * gauss(y - 39, 6.4) -
          1.8 * gauss(u - 9, 5.5) * gauss(y - 25, 12));
    }
    // The frontal image has fuller temples and a broader jaw angle. Widen
    // the sides without scaling the distance between the two eyes.
    const side = ramp(38, 69, u) * ramp(-53, 16, z);
    const cheek = gauss(y - 38, 37);
    const jaw = gauss(y - 86, 27) * ramp(12, 56, z);
    const width = side * (2.4 * gauss(y + 39, 46) + 1.5 * cheek) + 6.7 * jaw * ramp(13, 46, u);
    // Recess the projecting mouth as a unit, then carry the lower jaw
    // down to the chin contour without stretching the neck or the collar.
    dz -= 1.85 * gauss(y - 68, 14) * gauss(u, 32) * face * ramp(49, 58, y);
    dz += 2.3 * gauss(y - 101, 12) * gauss(u, 28) * face;
    const tip = gauss(u, 7.8) * gauss(y - 40, 12) * ramp(91, 111, z);
    const ala = gauss(u - 16, 6.9) * gauss(y - 42, 9) * ramp(87, 99, z);
    const ear = ramp(65, 78, u) * ramp(14, 0, z) * ramp(-38, -20, z) * ramp(-23, -6, y) * ramp(71, 49, y);
    const brow = gauss(y + 14, 8) * gauss(u - 23, 17) * face;
    const drop =
      -2.89 * brow +
      ear * (2.6 + 0.11 * (y - 20)) +
      6.8 * ramp(74, 108, y) * ramp(14, 61, z) * ramp(126, 108, y) +
      0.42 * tip -
      1.3 * ala;
    position.setXYZ(
      i,
      position.getX(i) + Math.sign(x) * (width * ramp(126, 103, y) + 2.3 * ear) * 0.001,
      position.getY(i) - drop * 0.001,
      position.getZ(i) + dz * 0.001,
    );
  }
}

// Keep the smaller forms on the same skin as the cheeks and jaw. Work
// after refinement so the rims, folds and grooves have enough samples.
// Use the neutral pose to keep these landmarks attached in a smile.
function sculptFeatures(mesh, p) {
  const { position, eye, focusPose } = mesh.attributes;
  const eyeLine = 1505 + 0.52 * p.height;
  const end = mesh.userData.dentalStart ?? position.count;
  for (let i = 0; i < end; i++) {
    if (eye.getX(i)) continue;
    const x = 1000 * (position.getX(i) + (focusPose?.getX(i) ?? 0));
    const u = Math.abs(x);
    const y = eyeLine - 1000 * (position.getY(i) + (focusPose?.getY(i) ?? 0));
    const z = 1000 * (position.getZ(i) + (focusPose?.getZ(i) ?? 0));
    if (y < -46 || y > 131) continue;
    // Round the turn from the underside of the mandible onto the
    // anterior neck. Leave the collar boundary fixed in both poses.
    if (y > 78 && z > 17 && z < 65) {
      // In a diagonal section the front of the throat and the underside
      // of the jaw are the two asymptotes of a rounded corner. Preserve
      // the position along this section as it turns onto the neck.
      const front = z - 39,
        below = y - (p.poolPortrait ? 103.8 : 100.4);
      const along = front - below;
      const arc = 0.68 * along + Math.hypot(1.58 * along, 12.1);
      const weight =
        gauss(u, 30) *
        ramp(90, 101, y) *
        ramp(131, 117, y) *
        ramp(23, 36, z) *
        ramp(65, 54, z) *
        ramp(27, 14, Math.abs(along));
      const fill = 0.0005 * weight * (arc - (front + below));
      position.setZ(i, position.getZ(i) + fill);
      position.setY(i, position.getY(i) - fill);
    }
    if (u > 64 && z < 13 && z > -39) {
      // Turn the fleshy outer helix away from the inner bowl. The
      // tragus projects forward where the ear meets the cheek.
      const mask = ramp(64, 74, u) * ramp(13, 3, z) * ramp(-39, -27, z) * ramp(-22, -6, y) * ramp(56, 41, y);
      const r = Math.hypot((z + 9) / 15, (y - 14) / 25);
      const rim = 1.35 * gauss(r - 0.81, 0.19) - 1.2 * gauss(r, 0.42);
      const tragus = 1.61 * gauss(z - 1, 4.5) * gauss(y - 17, 6.5);
      position.setX(i, position.getX(i) + Math.sign(x) * 0.001 * mask * (rim + tragus));
    }
    if (z < 45 || u > 66) continue;
    const dx = u - p.eye;
    const orbit = ramp(58, 78, z) * gauss(dx, 18);
    // A fuller lower lid and raised upper margin frame the iris.
    const margin = ramp(67, 80, z) * gauss(dx, 9.6);
    const lidRaise = (p.poolPortrait ? 0.66 : 0.24) * gauss(y + 3.6, 2.8);
    const shelf = (p.poolPortrait ? 0.36 : 0.14) * gauss(y - 6, 3.8);
    position.setY(i, position.getY(i) + 0.001 * margin * (lidRaise + shelf));
    const brow = 1.94 * gauss(y + 14.2 - 0.011 * dx * dx, 6.8);
    const crease = 0.85 * gauss(y + 7.4 - 0.017 * dx * dx, 2.25);
    const lower =
      (p.poolPortrait ? 1.36 : 1.01) * gauss(y - 8.2 + 0.013 * dx * dx, p.poolPortrait ? 3.7 : 3.1) -
      0.57 * gauss(y - 12.7, 3.35);
    let relief = (brow - crease + lower) * orbit * ramp(3.25, 6.8, Math.abs(y));
    // The wings curve into a shallow groove at the base of the nose.
    const nose = y - (p.poolPortrait ? 40 : 45);
    const alar = gauss(u - 15.4, 5.1) - 0.84 * gauss(u - 20.7, 2.9);
    relief += 0.99 * alar * gauss(nose, 6.7) * ramp(83, 96, z);
    const philtrum = gauss(u - 4, 2.32) - 0.81 * gauss(u, 2.68);
    relief += 0.59 * philtrum * gauss(nose - 14.2, 6.5) * ramp(87, 96, z);
    // Frame the chin with the fold under the lower lip and soften the
    // plane change where the cheekbone gives way to the temple.
    relief += (0.91 * gauss(y - 98, 10) - 0.8 * gauss(y - 85.7, 4.6)) * gauss(u, 18) * ramp(74, 91, z);
    relief += gauss(u - 48, 12) * ramp(45, 72, z) * (1.58 * gauss(y - 24, 15) - 1.03 * gauss(y + 14, 16));
    position.setZ(i, position.getZ(i) + 0.001 * relief);
  }
}

// The export stores positions in tenths of a millimetre, then triangle
// indices and ambient visibility. The sclerae follow the skin vertices.
export function headGeometry(anatomy, fit) {
  if (!anatomy) return new T.SphereGeometry(1, 24, 16).scale(0.08, 0.12, 0.105).translate(0, 1.62, 0);
  const [count, skin] = new Uint16Array(anatomy, 0, 2);
  const source = new Int16Array(anatomy, 8, count * 3);
  const triangles = new Uint16Array(anatomy, 8 + source.byteLength, new DataView(anatomy).getUint32(4, true));
  const ambient = new Uint8Array(anatomy, anatomy.byteLength - count);
  const p = fit ? { ...profile, ...fit } : profile,
    rim = neckSection;
  const vertices = [],
    colors = [],
    eyes = [];
  const pigment = new T.Color(),
    hairColor = new T.Color(0x312c2b);
  // Measured landmark heights of the neutral mesh, relative to eye level.
  const landmarks = [113.4, 19, 0, -35, -49, -74, -92, -118];
  for (let i = 0; i < count; i++) {
    const sx = source[3 * i] / 10,
      sy = source[3 * i + 1] / 10,
      sz = source[3 * i + 2] / 10;
    let k = 1;
    while (k < landmarks.length - 1 && sy < landmarks[k]) k++;
    const t = mix(levels[k - 1], levels[k], (sy - landmarks[k - 1]) / (landmarks[k] - landmarks[k - 1]));
    const depth = ramp(15, 72, sz);
    const ax = Math.abs(sx);
    const eyeFit = depth * gauss(sy, 26);
    // Fit the outer cheek and mandible without scaling the lips or eye sockets.
    const cheek = ramp(28, 63, ax) * gauss(sy + 42, 35);
    const jaw = ramp(-32, -79, sy) * ramp(16, 47, ax);
    const width = p.width * mix(1, p.jaw, jaw) * (1 - 0.048 * cheek);
    let x = sx * mix(width, p.eye / 32, eyeFit);
    let y = p.height * t;
    let z = sz * 1.035 - 8;
    // Raise lip corners with the cheeks. Keep the mouth seam attached to
    // the chin and the inner eyelids aligned with the eyeballs.
    const lift = depth * ramp(3, 32, ax) * gauss(ax - 30, 26) * gauss(sy + 70, 25);
    y -= p.smile * lift;
    // A little width at the angle of the jaw prevents the cheeks from
    // collapsing toward the smile when setting the eyes closer together.
    x += x * p.cheekWidth * ramp(28, 55, ax) * gauss(sy + 58, 29) * ramp(-7, 24, sz);
    // Move the nasal tip and base together, leaving the smile in place.
    // The measured offset fades out across the cheeks and toward the eyes.
    const nose = ramp(0, -35, sy) * ramp(-74, -49, sy);
    y += p.noseDrop * nose * depth * gauss(ax, 36);
    // The lateral cartilages end just above the septum. Carry the
    // downward turn across both wings without pinching the nostrils.
    const wing = depth * gauss(ax - 14, 10) * gauss(sy + 42, 11);
    x += 0.1 * x * wing;
    y += 1.7 * wing;
    z += (p.poolPortrait ? 1.3 : 2.5) * wing + 1.8 * depth * gauss(ax, 8) * gauss(sy + 45, 7);
    y += 1.45 * depth * gauss(ax, 32) * gauss(sy + 72, 16);
    // Hood the upper lids in the same coordinate frame as the eyeballs.
    const orbital = depth * gauss(ax - 31, 20);
    const lid = sy * gauss(sy, 9);
    y += orbital * (p.lid * lid);
    if (p.poolPortrait && i < skin) {
      // The cheek pushes the lower lid up against the iris during a smile.
      const squint = gauss(ax - 42, 6);
      y +=
        orbital *
        ((-0.58 + 2.15 * squint) * gauss(sy - 4, 3.1) - (1.55 + 1.86 * squint) * gauss(sy + 5, 6.8));
      y += 1.12 * gauss(ax - 44, 7) * gauss(sy, 8) * depth;
      z += 4.5 * gauss(sy + 29, 21) * gauss(ax - 44, 19) * depth;
      z += 1.8 * gauss(sy + 59, 26) * gauss(ax - 37, 16) * depth;
    }
    z +=
      depth *
      ((p.bridge - 12) * gauss(sx, 12) * gauss(sy + 16, 20) +
        (p.tip - 25) * gauss(sx, 15) * gauss(sy + 37, 13) +
        (p.lips - 4) * gauss(sx, 25) * gauss(sy + 74, 14) +
        p.chin * gauss(sx, 29) * gauss(sy + 103, 17) +
        p.smile * 0.42 * lift);
    // Ease into the shared 48-point neck section below the jaw.
    const seam = i >= skin - 48 && i < skin;
    const neck = ramp(-56, -116, sy) * ramp(81, 50, sz);
    const angle = seam ? (2 * Math.PI * (i - skin + 48)) / 48 : Math.atan2(sx, sz + 9);
    const seamHeight = 1.508 + 0.00097 * (sy + 124);
    const collarX = Math.sin(angle),
      collarZ = Math.cos(angle);
    const throat = ramp(-53, -117, sy) * ramp(95, 46, sz);
    const taper = 3.8 * gauss(sy + 102, 23);
    const radius = rim.radius * 1000 - taper;
    const depthRadius = rim.depth * 1000 - taper - 2.6 * gauss(sy + 95, 16);
    const centerZ = rim.z * 1000 - 3 * gauss(sy + 89, 21);
    x = mix(x, radius * collarX, neck);
    z = mix(z, depthRadius * collarZ + centerZ, neck);
    y = mix(y, p.height + (1.505 - seamHeight) * 1000, neck);
    // Relative cheekbone, brow, muzzle and occiput proportions.
    z +=
      depth *
      (2 * gauss(sy - 17, 12) * gauss(ax - 22, 24) +
        2.6 * gauss(ax - 42, 17) * gauss(sy + 24, 24) -
        2 * gauss(sy + 73, 23) * gauss(ax, 35));
    z += 8 * ramp(-43, -103, sz) * (1 - neck);
    const ao = ambient[i] / 255;
    const a = Math.atan2(x, z + 14),
      c = Math.cos(a);
    const ear =
      ramp(67, 78, ax) * ramp(24, 3, sz) * ramp(-32, -14, sz) * ramp(19, 4, sy) * ramp(-58, -36, sy);
    // Flare the outer helix out of the temporal bone. Preserve the concha
    // in relief so that the ear reads both head-on and in a grazing view.
    x += Math.sign(x) * ear * (1.4 - 0.115 * sz - 4 * ramp(-17, 8, sy));
    x -= Math.sign(x) * ear * 1.25;
    const chin = gauss(sy + 107, 16) * ramp(25, 73, sz);
    x += 0.15 * x * chin;
    y -= 5.2 * ramp(-82, -117, sy) * ramp(44, 74, sz);
    // The underside of the jaw climbs from the chin to the hyoid before
    // turning down into the throat. Preserve the front of the chin and the
    // open ring where the collar starts, even as the jawline slopes up.
    const underJaw = gauss(sz - 55, 21) * ramp(-80, -117, sy) * ramp(-124, -118, sy);
    y -= 15.5 * underJaw;
    if (p.poolPortrait) {
      x += x * 0.026 * gauss(sy + 92, 21) * ramp(26, 75, sz);
      y -= 1.8 * gauss(sz - 62, 16) * gauss(sy + 115, 10);
      y -= 2.2 * ramp(12, 39, ax) * gauss(sy + 108, 14) * ramp(16, 69, sz);
    }
    // Ease the change in tangent at the throat and the back of the collar.
    z += 3.1 * gauss(sz - 51, 12) * gauss(sy + 118, 5);
    z -= 4.5 * ramp(-20, -63, sz) * gauss(sy + 116, 20);
    // The paired neck muscles run diagonally from just behind the ears.
    const line = Math.abs(angle) - (0.95 + 0.011 * (sy + 140));
    const muscle = gauss(sy + 97, 28) * ramp(-140, -115, sy);
    const relief = muscle * (2.2 * gauss(line, 0.27) - 1.1 * gauss(line + 0.38, 0.23));
    x += relief * collarX;
    z += relief * collarZ;
    // Recess the soft tissue below the cheekbone and behind the jaw angle.
    x *= 1 - 0.052 * gauss(sy + 78, 24) * gauss(sz - 34, 29) * ramp(26, 58, ax);
    z += 4 * ramp(-18, -66, sz) * gauss(sy + 74, 25);
    z += ear * 3.5;
    y += ear * (y - 0.55 * p.height) * 0.08;
    if (p.poolPortrait) {
      y += ear * (3.1 + 0.047 * (y - 0.55 * p.height));
      x += ear * Math.sign(x) * ramp(0.47, 0.66, ao) * 0.85;
    }
    const hairline =
      mix(0.412, 0.746, ramp(0.39, -0.33, c)) + 0.1 * gauss(c - 0.23, 0.084) + 0.022 * Math.sin(5 * a);
    const hair = ramp(hairline + 0.04, hairline - 0.045, t) * (1 - ear);
    const volume = p.hairVolume ?? 1;
    const fullness = volume * 8 * ramp(0.5, 0.2, t);
    y -= fullness * ramp(0.31, 0, t);
    // Part on the left, with a lifted forelock and shorter temple hair.
    const sweep = gauss(x + 15, 61) * gauss(z - 36, 38) * ramp(0.237, 0.04, t);
    const sides = gauss(sy - 88, 31) * ramp(10, 62, ax);
    const part = gauss(x + 42, 6) * ramp(6, 46, z) * ramp(0.23, 0.035, t);
    y -= volume * (13 * sweep + 10 * sides - 5.5 * part + 4 * gauss(sy - 110, 14));
    x += volume * Math.sign(x) * sides * 9.8;
    z += volume * (8.5 * sweep + 4 * sides - 4 * part);
    // Taper the back of the crown into the occiput.
    z += 9 * ramp(-36, -89, sz) * ramp(49, 102, sy);
    y += 4.2 * ramp(-16, -68, sz) * ramp(46, 94, sy);
    x += fullness * Math.sin(a) * 0.6;
    x += 0.029 * x * gauss(t - 0.195, 0.141);
    z += fullness * c * 0.55;
    if (!p.poolPortrait && ax < 36 && sz > 56 && Math.abs(sy + 73) < 24) {
      const v = 1505 + p.height - y - p.crease - p.smile * lift;
      const lips = restingLips(x, v, z, p.lipDepth);
      z = lips.z + 0.38 * gauss(v, 2.1) * gauss(x, 16);
      y += lips.drop;
    }
    if (seam) vertices.push(rim.radius * collarX, rim.y, rim.depth * collarZ + rim.z);
    else vertices.push(0.001 * x, 1.505 + 0.001 * (p.height - y), 0.001 * z);
    eyes.push(i >= skin ? 1 : 0);
    const aoWeight = i >= skin ? 0.11 : mix(0.225, 0.84, ear);
    const shade = (1 - 0.21 * throat) * (1 - 0.13 * ear) * (1 - aoWeight * (1 - ao));
    const neckLight =
      (0.73 - 0.17 * Math.max(0, collarZ) ** 2) *
      (seam
        ? 1
        : 1 -
          0.34 * gauss(sy + 96, 18) * ramp(-0.4, 0.3, collarZ) +
          muscle * (0.1 * gauss(line, 0.23) - 0.12 * gauss(line + 0.34, 0.28)));
    const toBody = seam ? 1 : ramp(-51, -114, sy) * ramp(78, 50, sz);
    pigment.set(p.poolPortrait ? 0xd39679 : 0xc48668).lerp(hairColor, hair * volume);
    const tone = mix(shade, neckLight, toBody);
    colors.push(tone * pigment.r, tone * pigment.g, tone * pigment.b);
  }
  const mesh = new T.BufferGeometry();
  mesh.setIndex(Array.from(triangles));
  mesh.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  mesh.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  mesh.setAttribute("eye", new T.Float32BufferAttribute(eyes, 1));
  const mouth = refinePortrait(mesh, p.poolPortrait);
  if (p.poolPortrait) {
    const eyeLine = 1505 + p.height * 0.52;
    shapeSmile(mesh, eyeLine, mouth);
    fitPoolPortrait(mesh, eyeLine);
  }
  sculptFeatures(mesh, p);
  mesh.userData.neckStart = skin - 48;
  // The fallback list repeats the base vertices. Including it a second
  // time biases the normals around the eyelids, nostrils and ears.
  const allIndices = mesh.index.count;
  mesh.index.count = mesh.userData.closeCount;
  mesh.computeVertexNormals();
  mesh.index.count = allIndices;
  const { normal } = mesh.attributes;
  const surface = new T.Vector3();
  const archNormal = new T.Vector3();
  // Ease lighting at the lip corners into the cheek. A closed mouth also
  // needs a little fill at the fold where its two normals point apart.
  const pos = mesh.attributes.position;
  const crease = p.poolPortrait ? 1560.5 : p.crease;
  for (let i = 0; i < (mesh.userData.dentalStart ?? pos.count); i++) {
    const y = pos.getY(i) * 1000;
    if (Math.abs(y - crease) > (p.poolPortrait ? 22 : 19) || pos.getZ(i) < 0.069) continue;
    const x = pos.getX(i) * 1000,
      ax = Math.abs(x);
    if (ax >= 35) continue;
    const edge = ramp(11, 23, ax) * ramp(35, 26, ax);
    const h = y - crease - p.smile * ramp(3, 32, ax);
    const corner = 0.78 * edge * ramp(10, 2, Math.abs(h));
    const fold = 0.6 * ramp(23, 10, ax) * gauss(h, 1.42);
    // Keep the lip normals continuous as the smile fades.
    const weight =
      (p.poolPortrait ? 0.74 * ramp(35, 24, ax) * ramp(15, 9, Math.abs(h)) : Math.max(corner, fold)) *
      ramp(69, 83, pos.getZ(i) * 1000);
    if (weight > 0) {
      archNormal.set(0.024 * x, 0, 1).normalize();
      surface.fromBufferAttribute(normal, i);
      if (surface.dot(archNormal) < 0) continue;
      surface.lerp(archNormal, weight).normalize();
      normal.setXYZ(i, surface.x, surface.y, surface.z);
    }
  }
  for (let j = 0; j < 48; j++) {
    const a = (2 * Math.PI * j) / 48,
      n = Math.hypot(1, 0.16);
    mesh.attributes.normal.setXYZ(skin - 48 + j, Math.sin(a) / n, 0.16 / n, Math.cos(a) / n);
  }
  return mesh;
}

// The opponent's close-up uses vertex colors. Sample the same surface
// more densely near the eyes and mouth without subdividing the whole bust.
// Split shared edges on both sides so no cracks open around the refinement.
function refinePortrait(mesh, poolPortrait) {
  const { position, color, eye } = mesh.attributes;
  let triangles = mesh.index.array;
  const points = Array.from(position.array),
    colors = Array.from(color.array),
    eyes = Array.from(eye.array);
  const lips = poolPortrait ? lipSurfaces(points, triangles) : null;
  for (const threshold of poolPortrait ? [3, 1.55, 0.8] : [3, 1.55]) {
    const mids = new Map(),
      next = [],
      pointsAtStart = eyes.length;
    function split(a, b) {
      const left = 3 * a,
        right = 3 * b;
      // Leave the moving neck on the base mesh at both distances.
      // Height, width and depth are twice the edge midpoint coordinates.
      const height = points[left + 1] + points[right + 1];
      const width = Math.abs(points[left] + points[right]);
      const depth = points[left + 2] + points[right + 2];
      const ear =
        poolPortrait && width > 0.13 && height > 3.15 && height < 3.29 && depth > -0.068 && depth < 0.02;
      if (!ear && (points[left + 2] < 0.042 || points[right + 2] < 0.042)) return -1;
      if (threshold < 1) {
        // Only the eyelids and lips need sub-millimetre edges.
        const x = width * 500;
        const y = height * 500;
        if (eyes[a] || !((x > 11 && y > 1619 && y < 1652) || (x < 37 && y > 1544 && y < 1578))) return -1;
      }
      if (height < 3.13 && Math.min(points[left + 2], points[right + 2]) < 0.066) return -1;
      if (
        height < (poolPortrait ? 3.026 : 3.06) ||
        (height > 3.328 && height < 3.373) ||
        (threshold < 2 && !ear && (width > 0.105 || height < (poolPortrait ? 3.052 : 3.088)))
      )
        return -1;
      const key = Math.min(a, b) * pointsAtStart + Math.max(a, b);
      if (mids.has(key)) return mids.get(key);
      const d =
        (points[left] - points[right]) ** 2 +
        (points[left + 1] - points[right + 1]) ** 2 +
        (points[left + 2] - points[right + 2]) ** 2;
      if (d < ((ear ? 2.55 : threshold) * 0.001) ** 2) return -1;
      const n = eyes.length;
      mids.set(key, n);
      eyes.push(eyes[a]);
      if (lips) lips.push(0.5 * (lips[a] + lips[b]));
      for (let i = 0; i < 3; i++) {
        points.push(0.5 * (points[left + i] + points[right + i]));
        colors.push(0.5 * (colors[left + i] + colors[right + i]));
      }
      return n;
    }
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i],
        b = triangles[i + 1],
        c = triangles[i + 2];
      const ab = split(a, b),
        bc = split(b, c),
        ca = split(c, a);
      if (ab >= 0 && bc >= 0 && ca >= 0) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (ab >= 0 && bc >= 0) next.push(a, ab, c, ab, b, bc, ab, bc, c);
      else if (bc >= 0 && ca >= 0) next.push(b, bc, a, bc, c, ca, bc, ca, a);
      else if (ca >= 0 && ab >= 0) next.push(c, ca, b, ca, a, ab, ca, ab, b);
      else if (ab >= 0) next.push(a, ab, c, ab, b, c);
      else if (bc >= 0) next.push(b, bc, a, bc, c, a);
      else if (ca >= 0) next.push(c, ca, b, ca, a, b);
      else next.push(a, b, c);
    }
    triangles = next;
  }
  const tissues = poolPortrait && dentalArch(mesh, points, colors, eyes, triangles);
  // The base vertices retain their original indices. Once the camera has
  // pulled back we can use the coarse triangle list with the same colors.
  mesh.userData.closeCount = triangles.length;
  mesh.setIndex(triangles.concat(Array.from(mesh.index.array)));
  mesh.setDrawRange(0, triangles.length);
  mesh.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  mesh.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  mesh.setAttribute("eye", new T.Float32BufferAttribute(eyes, 1));
  return { lips, tissues };
}
