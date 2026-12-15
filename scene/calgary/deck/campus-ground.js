import * as T from "./three.js";
import { mobile } from "./mobile.js";

// align the texture and its triangles to the 48 metre calgary elevation grid.
const north = -3952,
  west = 5760,
  width = 1728,
  depth = 960;
const land = {
  plaza: ["#c4af98", "#565960"],
  grass: ["#819456", "#304f3e"],
  wood: ["#53754b", "#254234"],
  parking: ["#636668", "#374759"],
  water: ["#598890", "#206081"],
  field: ["#548350", "#396549"],
  soccer: ["#548350", "#396549"],
  field_hockey: ["#39765b", "#286453"],
  tennis: ["#517787", "#396175"],
};

function polygon(c, rings, fill) {
  c.beginPath();
  for (const ring of rings) {
    c.moveTo(-ring[1], ring[0]);
    for (let i = 2; i < ring.length; i += 2) c.lineTo(-ring[i + 1], ring[i]);
    c.closePath();
  }
  c.fillStyle = fill;
  c.fill("evenodd");
}

// orient pitch markings along the longest side of each mapped playing surface.
function mark(c, ring, kind) {
  let length = 0,
    angle = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    const dx = ring[j] - ring[i],
      dz = ring[i + 1] - ring[j + 1];
    if (Math.hypot(dx, dz) > length) {
      length = Math.hypot(dx, dz);
      angle = Math.atan2(dx, dz);
    }
  }
  const u = [],
    v = [];
  for (let i = 0; i < ring.length; i += 2) {
    u.push(-ring[i + 1] * Math.cos(angle) + ring[i] * Math.sin(angle));
    v.push(ring[i + 1] * Math.sin(angle) + ring[i] * Math.cos(angle));
  }
  const a = (Math.max(...u) - Math.min(...u)) / 2 - 0.6,
    b = (Math.max(...v) - Math.min(...v)) / 2 - 0.6;
  c.save();
  c.clip();
  c.rotate(angle);
  c.translate(Math.min(...u) + a + 0.6, Math.min(...v) + b + 0.6);
  c.strokeStyle = "#fff8dd";
  c.lineWidth = 0.38;
  c.strokeRect(-a, -b, 2 * a, 2 * b);
  c.beginPath();
  c.moveTo(0, -b);
  c.lineTo(0, b);
  c.stroke();
  if (kind === "soccer") {
    c.beginPath();
    c.arc(0, 0, 9.15, 0, Math.PI * 2);
    c.stroke();
    for (const side of [-1, 1]) {
      c.strokeRect(side * a, -20, -16 * side, 40);
      c.strokeRect(side * a, -9, -5.5 * side, 18);
    }
  } else if (kind === "tennis") {
    c.strokeRect(-6.4, -4.1, 12.8, 8.2);
    c.fillRect(-6.4, -0.15, 12.8, 0.3);
  }
  c.restore();
}

function paint(c, data, chart) {
  for (const [kind, colors] of Object.entries(land)) {
    for (const [type, , rings] of data.land) {
      if (kind !== type) continue;
      polygon(c, rings, colors[+chart]);
      if (!chart && type === "water") {
        c.strokeStyle = "#91877a";
        c.lineWidth = 0.65;
        c.stroke();
      }
      if (!chart && ["soccer", "field_hockey", "tennis"].includes(type)) mark(c, rings[0], type);
    }
  }
  c.lineCap = c.lineJoin = "round";
  c.strokeStyle = chart ? "#91a599" : "#c2b7a6";
  for (const [span, line] of data.paths) {
    c.lineWidth = span;
    c.beginPath();
    for (let i = 0; i < line.length; i += 2) c.lineTo(-line[i + 1], line[i]);
    c.stroke();
  }
  for (const [, , , , base, volumes] of data.buildings) {
    if (base && !chart) continue;
    for (const [, rings] of volumes) {
      if (!chart) {
        c.save();
        c.translate(2.2, 1.5);
      }
      polygon(c, rings, chart ? (base ? "#738691" : "#b49c78") : "#24252258");
      if (chart) {
        c.lineWidth = 0.9;
        c.strokeStyle = "#665d51";
        c.stroke();
      } else c.restore();
    }
  }
}

export function atlas(data) {
  return (c, x, z, w, h, scale, labels) => {
    if (scale < 0.16 || x > north + depth || z < west - width || x + h < north || z - w > west) return;
    c.save();
    c.setTransform(scale, 0, 0, scale, z * scale, -x * scale);
    paint(c, data, true);
    c.restore();
    if (scale < 0.5) return;
    for (const [name, a, b] of data.buildings) {
      if (!name || data.stops.includes(name)) continue;
      labels.push({
        name,
        x: a,
        z: b,
        angle: 0,
        length: 220,
        priority: /Library|MacKimmie|Commons|Social Sciences/.test(name) ? 5800 : 5000,
      });
    }
    for (const [name, a, b] of [
      ["Taylor Quad", -3387, 4718],
      ["Swann Mall", -3434, 4467],
      ["Varsity Courts", -3747, 5470],
    ]) {
      labels.push({ name, x: a, z: b, angle: 0, length: 180, priority: 6000 });
    }
  };
}

export function ground(data, height) {
  const canvas = document.createElement("canvas");
  const scale = mobile ? 1 : 2;
  canvas.width = width * scale;
  canvas.height = depth * scale;
  const c = canvas.getContext("2d");
  c.setTransform(scale, 0, 0, scale, west * scale, -north * scale);
  paint(c, data, false);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new T.PlaneGeometry(width, depth, width / 48, depth / 48);
  const p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = north + depth / 2 - p.getY(i),
      z = west - width / 2 - p.getX(i);
    p.setXYZ(i, x, height(x, z) - 0.12, z);
  }
  geometry.computeVertexNormals();
  // colour comes from the parcel map. lay fine paving joints in metres so
  // their edges stay crisp at walking distance without a larger texture.
  const material = new T.MeshStandardMaterial({ map, alphaTest: 0.25 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      vec2 metres = vMapUv * vec2(1728.,960.);
      float grain = fract(52.982 * fract(dot(floor(metres*19.),vec2(.06711,.00584))));
      float nearGround = 1.-smoothstep(20.,90.,length(vViewPosition));
      float pavers = smoothstep(.05,.12,diffuseColor.r-diffuseColor.b) * smoothstep(.31,.43,diffuseColor.r);
      vec2 tile = mat2(.866,.5,-.5,.866)*metres*vec2(1.5,3.);
      tile.x += .5*mod(floor(tile.y),2.);
      vec2 line = abs(fract(tile)-.5);
      float seam = smoothstep(.43,.5,max(line.x,line.y));
      diffuseColor.rgb *= .84 + nearGround*(.08*(grain-.5)-.16*pavers*seam);
    `,
    );
  };
  const mesh = new T.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}
