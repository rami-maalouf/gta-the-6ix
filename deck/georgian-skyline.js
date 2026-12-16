import * as T from "./three.js";

// From 2 St Clair W (43.68828, -79.39452) the CN Tower (43.64256,
// -79.38708) is 5.12 km away at bearing 173°. Southbound Yonge runs
// roughly 163° here. The panorama is viewed from inside, so west is lower U.
const radius = 270,
  height = 106,
  centre = 72,
  eye = 50,
  towerU = 0.5 - (173 - 163) / 360,
  compression = radius / 5120;

function cnTower(c, w, h) {
  const groundDrop = 70; // Approximate descent from the St Clair ridge to Bremner.
  const y = ((centre + height / 2 - eye + (eye + groundDrop) * compression) * h) / height;
  c.save();
  c.translate(w * towerU, y);
  c.scale((w * compression) / (2 * Math.PI * radius), (-h * compression) / height);
  // Heights follow scene/cn_tower.py. Broaden the deck rims for distance and
  // keep a one-texel minimum on the mast so it survives minification.
  function band(bottom, top, base, crown, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-base, bottom);
    c.lineTo(base, bottom);
    c.lineTo(crown, top);
    c.lineTo(-crown, top);
    c.closePath();
    c.fill();
  }
  const concrete = c.createLinearGradient(-12, 0, 12, 0);
  concrete.addColorStop(0, "#adb2b7");
  concrete.addColorStop(0.42, "#758193");
  concrete.addColorStop(1, "#505d72");
  band(0, 170, 28, 17, concrete);
  band(170, 330, 17, 12, concrete);
  band(322, 341, 12, 34, "#727f91");
  band(340, 355, 34, 38, "#38475e");
  band(354, 362, 38, 32, "#647285");
  band(361, 369, 32, 10, "#96a0ab");
  band(367, 442, 10, 8, "#5f6d81");
  band(438, 448, 16, 17, "#435168");
  band(447, 457, 17, 6, "#808a98");
  band(455, 553.33, 6, 4, "#606e84");
  for (const level of [459, 485, 511, 537]) band(level, level + 12, 5, 5, "#ac6666");
  c.restore();
}

// The last few kilometres read as silhouettes through the cloud. Only that
// horizon is painted. The nearby roofs, street canyon and towers have depth.
function horizon(paint, random) {
  const map = paint(4096, 256, (c, w, h) => {
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#bfcfe4");
    sky.addColorStop(0.51, "#d4dfee");
    sky.addColorStop(0.72, "#e8e8e9");
    sky.addColorStop(1, "#9099a4");
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 600; i++) {
      const x = random() * w,
        y = 55 + random() * 127;
      const r = 8 + random() * 35;
      c.save();
      c.translate(x, y);
      c.scale(3.9, 1);
      const cloud = c.createRadialGradient(0, 0, 0, 0, 0, r);
      cloud.addColorStop(0, random() > 0.48 ? "#ffffff2a" : "#74839d17");
      cloud.addColorStop(1, "#ffffff00");
      c.fillStyle = cloud;
      c.fillRect(-r, -r, r * 2, r * 2);
      c.restore();
    }
    // +Y is up. The middle of the cylinder faces south, down the avenue.
    cnTower(c, w, h);
    for (let layer = 0; layer < 3; layer++) {
      for (let x = 0; x < w; ) {
        const width = 4 + random() * 13;
        // Keep the deck clear of nearby random roofs. The lower shaft
        // fades behind all three layers of buildings.
        const nearTower = Math.exp(-Math.pow((x + width / 2 - towerU * w) / 23, 2));
        const cluster = Math.exp(-Math.pow((x - 1980) / 118, 2)) * (1 - 0.78 * nearTower);
        const top = 192 + layer * 7 - (3 + random() * 20) * (0.45 + 1.8 * cluster);
        c.fillStyle = ["#9aa3b64a", "#727f9457", "#6370856b"][layer];
        c.fillRect(x, top, width, h - top);
        c.fillRect(x + width * 0.19, top - 2, width * 0.54, 2);
        c.fillStyle = "#ffffff31";
        c.fillRect(x, top + 1, width * 0.27, h - top);
        c.fillStyle = "#f3f0ef30";
        for (let floor = top + 3; floor < Math.min(h, 213); floor += 2.5)
          c.fillRect(x + 1, floor, width - 2, 0.6);
        x += width + random() * 4;
      }
    }
    const mist = c.createLinearGradient(0, 172, 0, 233);
    mist.addColorStop(0, "#eeeef512");
    mist.addColorStop(0.7, "#c6c9d5ba");
    mist.addColorStop(1, "#b2baca");
    c.fillStyle = mist;
    c.fillRect(0, 172, w, 84);
  });
  const sky = new T.Mesh(
    new T.CylinderGeometry(radius, radius, height, 128, 1, true),
    new T.MeshBasicMaterial({ map, fog: false, side: T.BackSide, toneMapped: false }),
  );
  // The backdrop fits inside the 360 m far plane. Offset it per camera so
  // it has the parallax of downtown, including in the floor reflection.
  sky.onBeforeRender = (_renderer, _scene, camera) => {
    sky.position.setFromMatrixPosition(camera.matrixWorld);
    sky.parent.worldToLocal(sky.position);
    sky.position.y -= eye;
    sky.position.multiplyScalar(1 - compression);
    sky.position.y += centre;
    sky.updateMatrixWorld();
  };
  return sky;
}

// One atlas for four observed building types. Vary the blinds, transoms,
// reflections and interior lighting by bay. Leave a white gutter for flat trim.
function cladding(paint, random) {
  return paint(1024, 1152, (c, size) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, size, 1152);
    c.fillStyle = "#b61633";
    c.fillRect(0, 1024, 128, 128);
    c.fillStyle = "white";
    c.font = "italic bold 115px Arial";
    c.textAlign = "center";
    c.fillText("S", 62, 1136);
    // Gravel, service runs and contact shadows along the roof edges.
    c.fillStyle = "#c8cacf";
    c.fillRect(160, 1024, 128, 128);
    for (let i = 0; i < 1800; i++) {
      c.fillStyle = random() > 0.5 ? "#ffffff39" : "#131c2a30";
      c.fillRect(160 + random() * 128, 1024 + random() * 128, 1 + random() * 6, 1);
    }
    for (let i = 0; i < 8; i++) {
      c.strokeStyle = "#080f1f21";
      c.strokeRect(160 + i, 1024 + i, 128 - 2 * i, 128 - 2 * i);
    }
    for (let type = 0; type < 4; type++) {
      c.save();
      c.translate((type % 2) * 512, Math.floor(type / 2) * 512);
      c.fillStyle = ["#c4c4c0", "#f4f4ef", "#e1e5e8", "#68737e"][type];
      c.fillRect(0, 0, 500, 500);
      const w = [18, 20, 25, 20][type],
        h = [40, 40, 20, 20][type];
      for (let y = 0; y < 500; y += h)
        for (let x = 0; x < 500; x += w) {
          const grey = Math.floor(random() * 8);
          c.fillStyle = ["#161a1f", "#586269", "#283140", "#212934"][type];
          const top = type === 1 ? 7 : 1;
          const pane = [37, 23, 17, 18][type];
          c.beginPath();
          c.roundRect(x + 1, y + top, w - 2, pane, type === 0 ? 3 : 0);
          c.fill();
          c.fillStyle = "rgba(198,214,224," + (grey * 0.021 + y * 0.00012) + ")";
          c.fillRect(x + 2, y + top + 1, w - 4, pane - 2);
          c.fillStyle = random() < 0.045 ? "#fff2b9a8" : "#e3e6e862";
          c.fillRect(x + 2, y + top + 1, w - 4, random() ** 5 * (pane - 3));
          if (type === 1 || type === 3) {
            c.fillStyle = "#090a181e";
            c.fillRect(x + 1, y + top, w - 2, 1 + random() * 4);
            c.fillRect(x + random() * w * 0.7, y + top + pane * 0.55, w * 0.3, pane * 0.43);
            c.fillStyle = "#ffffff40";
            c.fillRect(x + 1, y + top, 1, pane);
          }
          c.fillStyle = "#ffffff4a";
          c.fillRect(x + 1, y + top + pane - 2, w - 2, 1);
          if (type === 2 || type === 3) {
            c.fillStyle = type === 2 ? "#dce3eb" : "#c7cdd544";
            c.fillRect(x + w * (y % 60 === 0 ? 0.34 : 0.66), y + 1, 1.6, pane);
            c.fillStyle = "#1d263740";
            c.fillRect(x + 2, y + pane - 2, w - 4, 3);
          }
        }
      c.restore();
    }
  });
}

export function buildSkyline(paint, random) {
  const group = new T.Group();
  group.add(horizon(paint, random));
  // Static geometry shares a single draw. Keep the floor spacing and bay
  // pitch in metres even on narrow side walls, and never tile glass on roofs.
  const cube = new T.BoxGeometry();
  const { position, normal, uv } = cube.attributes;
  const positions = [],
    colors = [],
    coords = [],
    indices = [];
  const shade = new T.Color();
  function block(x, bottom, z, w, h, d, color, type = -1) {
    const start = positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      const nx = normal.getX(i),
        ny = normal.getY(i);
      positions.push(
        x + w * position.getX(i),
        bottom + h * (0.5 + position.getY(i)),
        z + d * position.getZ(i),
      );
      const face = type >= 0 && !ny;
      const top = type >= 0 && ny > 0;
      shade.setHex(top ? 0xabaeb2 : color);
      shade.multiplyScalar(
        (nx < 0 ? 0.71 : nx > 0 ? 0.86 : 1) * (ny > 0 ? 1.12 : position.getY(i) < 0 && face ? 0.6 : 1),
      );
      colors.push(shade.r, shade.g, shade.b);
      if (face) {
        const step = [18, 20, 25, 20][type];
        const bays = Math.min(
          Math.floor(500 / step),
          Math.max(1, Math.round((nx ? d : w) / [1.4, 1.76, 2.8, 2.55][type])),
        );
        const level = type < 2 ? 40 : 20;
        const floors = Math.min(Math.floor(500 / level), Math.round(h / 3.48));
        coords.push(
          ((type % 2) * 512 + 1 + uv.getX(i) * (step * bays - 2)) / 1024,
          1 - (Math.floor(type / 2) * 512 + 1 + (1 - uv.getY(i)) * (level * floors - 2)) / 1152,
        );
      } else if (type === -2) coords.push((1 + uv.getX(i) * 126) / 1024, (1 + uv.getY(i) * 126) / 1152);
      else if (top) coords.push((161 + uv.getX(i) * 126) / 1024, (1 + uv.getY(i) * 126) / 1152);
      else coords.push(0.5, 0.05);
    }
    for (const i of cube.index.array) indices.push(start + i);
  }
  const building = (x, z, w, d, h, type, color = 0xffffff) => block(x, 0, z, w, h, d, color, type);
  const cream = 0xdedbd2,
    grey = 0x989899,
    charcoal = 0x50555c;
  // The close fluted façade and setback mechanical penthouse by the Fiix pier.
  building(11, -77, 35, 25, 41, 0);
  block(11, 41, -77, 35.3, 0.65, 25.3, cream);
  block(11, 41.65, -77, 34, 0.5, 24, 0x697078);
  block(11, 42.15, -77, 32, 4.75, 20, 0x958f80);
  block(11, 45.32, -77, 32.1, 1.7, 20.1, 0xb3ab96);
  block(11, 47.02, -77, 32.15, 0.22, 20.15, cream);
  block(12, 47.24, -77, 4.1, 0.95, 4, grey);
  block(12, 48.19, -77, 4.4, 0.22, 4.3, charcoal);
  block(23, 42.16, -66.86, 1, 2.6, 0.21, cream);
  for (let i = 0; i < 4; i++) {
    block(4 + i * 1.5, 42.15, -66.83, 0.87, 3.34, 0.53, grey);
    block(4 + i * 1.5, 45.48, -66.83, 1, 0.15, 0.64, charcoal);
    const x = 15.6 + i * 1.65;
    block(x, 42.4, -66.78, 1.19, 1.21, 0.5, cream);
    block(x, 42.64, -66.48, 0.72, 0.78, 0.15, charcoal);
  }
  // Bank across the avenue, with balcony slabs and the white grid tower
  // stepping back to the left. Recesses break up the glass curtain walls.
  building(-45, -60, 33, 28, 39, 3);
  block(-45, 39, -60, 33.1, 3.8, 28.1, charcoal);
  block(-45, 42.8, -60, 33.3, 0.25, 28.3, 0x91959a);
  block(-47, 43.05, -60, 13, 1.13, 12, grey);
  for (const z of [-57, -60, -63]) block(-39, 43.05, z, 1.4, 1.25, 1.9, cream);
  for (const x of [-34, -41]) block(x, 39.48, -45.88, 2.9, 2.9, 0.25, 0xffffff, -2);
  building(-91, -102, 16, 23, 71, 2);
  block(-87, 0, -101, 6, 75, 26, 0xd5d6d2);
  building(-87, -87.8, 3.3, 0.6, 71, 1);
  block(-87, 75, -93, 6.5, 0.5, 11, cream);
  building(-108, -149, 19, 19, 59, 2, 0xc6c5b8);
  block(-102, 0, -149, 9, 59.4, 20, 0xcbc5b7);
  for (let i = 0; i < 21; i++) {
    block(-94.3, 2 + i * 3.41, -90.3, 10.3, 0.29, 2.7, cream);
    block(-82.6, 2 + i * 3.41, -103, 2.5, 0.29, 16, cream);
  }
  building(-75, -148, 17, 23, 71, 2);
  building(-76, -146, 12, 23, 73, 2);
  block(-77, 73, -139, 6, 1.8, 7, cream);
  for (let x = -82; x < -69; x += 3) block(x, 0, -134.42, 0.42, 73, 0.39, 0xe6e8e6);
  building(-62, -173, 15, 20, 55, 3, 0xcfcbc6);
  for (const x of [-68.5, -55.5]) block(x, 0, -172, 2.3, 55.5, 21, 0xcac1b1);
  block(-62, 54, -173, 15.5, 1, 20.5, cream);
  building(-34, -207, 21, 22, 57, 3, 0xaeaeb7);
  block(-34, 57, -207, 12, 1.4, 10, charcoal);
  for (let i = 0; i < 21; i++) block(-69, i * 3.32 + 1, -134.8, 4.7, 0.33, 3.3, cream);
  // Neighbouring white ribbon windows at the dining table and the glazed
  // office opposite the games lounge.
  building(-47, 2, 21, 41, 65, 1);
  for (let i = 0; i < 12; i++) block(-36.37, 3.15 + i * 5.42, 2, 0.38, 2.11, 41, 0xf5f6f6);
  for (let i = 0; i < 5; i++) block(-36.23, 0, -15 + i * 8, 0.43, 65, 0.87, 0xfafaf9);
  building(-53, 34, 31, 20, 51, 3);
  building(32, 1, 19, 39, 61, 3, 0xc3ceda);
  for (let i = 0; i < 6; i++) block(22.5, 0, -17 + i * 6.8, 0.46, 61, 1.07, cream);
  block(22.5, 0, 7, 0.85, 61, 5.4, cream);
  // Terraced low roofs with parapets, service shafts and rooftop units.
  function terrace(x, z, w, d, h) {
    building(x, z, w, d, h, random() < 0.33 ? 3 : 1, random() < 0.5 ? 0xe2d9ce : 0xc5c8c9);
    for (const s of [-1, 1]) {
      block(x, h, z + s * d * 0.5, w, 0.57, 0.27, cream);
      block(x + s * w * 0.5, h, z, 0.27, 0.57, d, cream);
    }
    block(x - w * 0.19, h, z, w * 0.27, 2.9, d * 0.45, grey);
    for (let j = 0; j < 3; j++) {
      const u = x + w * 0.15,
        v = z - d * 0.25 + j * 2.3;
      block(u, h, v, 2.6, 0.99, 1.59, cream);
      block(u, h + 0.99, v, 1.28, 0.18, 1.26, charcoal);
    }
  }
  for (let i = 0; i < 6; i++) {
    terrace(-35, -88 - i * 20, 19 + 2 * random(), 18, [14, 17, 10, 15, 23, 27][i]);
    terrace(8, -104 - i * 21, 25, 19, 11 + random() * 19);
  }
  terrace(-33, -30, 19, 14, 16);
  terrace(-59, -92, 22, 29, 26);
  terrace(-65, -119, 31, 20, 13);
  terrace(-49, -150, 8, 30, 21);
  terrace(-18, -228, 24, 11, 23);
  block(-32, 10.1, -128, 12, 0.09, 15, 0x79758c);
  for (const z of [-30, -50, -70, -101, -126]) block(-25.8, 0, z, 3, 4, 4, 0x746853);
  terrace(5, -42, 20, 21, 14);
  terrace(37, -43, 33, 29, 27);
  for (let i = -2; i <= 2; i++) terrace(i * 24, 64, 22, 24, 14 + random() * 19);
  // Streets and traffic, visible when looking down beside the planters.
  block(0, -1, 0, 550, 1, 550, 0x969497);
  block(-15, 0, -130, 15, 0.05, 220, 0x646974);
  block(0, 0, -15, 215, 0.08, 14, 0x737781);
  block(-15, 0.05, -126, 0.12, 0.03, 204, 0xd9b768);
  for (const x of [-23.5, -6.5]) {
    block(x, 0.02, -128, 1.9, 0.09, 212, 0xc6c4c3);
    for (let i = 0; i < 12; i++) {
      const z = -27 - i * 12;
      block(x, 0.12, z, 0.2, 7, 0.2, charcoal);
      block(x + (x < -15 ? 1 : -1), 7, z, 2.1, 0.15, 0.29, 0x7c7d79);
    }
  }
  for (let i = 0; i < 23; i++) {
    for (const x of [-18.6, -11.4]) block(x, 0.05, -30 - i * 9, 0.16, 0.03, 3.3, cream);
    const x = -20.4 + 3.6 * Math.floor(random() * 4),
      z = -27 - i * 8;
    const paintwork = [0x353f4b, 0x943538, 0xdfe3e9, 0x8b8d8b, 0x303134][Math.floor(random() * 5)];
    block(x, 0.09, z, 2.2, 0.05, 4.3, 0x3d4048);
    block(x, 0.14, z, 1.86, 0.71, 4, paintwork);
    block(x, 0.85, z, 1.63, 0.58, 2.5, 0x67707b);
    block(x, 1.43, z, 1.56, 0.12, 1.72, paintwork);
  }
  // Mid-rise blocks behind the road, with a denser low roof line immediately
  // below downtown. Stagger the gaps to avoid an empty band at the horizon.
  for (let i = -7; i <= 7; i++) {
    building(i * 24, -232, 22, 19, 18 + random() * 22, i % 2 === 0 ? 1 : 3);
    building(i * 24 + 11, -252, 23, 19, 20 + random() * 25, 2);
  }
  for (let i = 0; i < 8; i++) {
    building(42, -78 - i * 19, 29, 17, 13 + random() * 24, i % 4);
    building(73, -75 - i * 19, 27, 17, 13 + random() * 24, (i + 1) % 4);
    building(107, -50 - i * 19, 23, 17, 23 + random() * 19, i % 4);
  }
  for (let i = 0; i < 110; i++) {
    const angle = i * 2.4,
      radius = 123 + random() * 111;
    const x = Math.sin(angle) * radius,
      z = Math.cos(angle) * radius;
    if (z < 0 && Math.abs(x) < 130) continue;
    building(x, z, 14 + random() * 15, 17, 14 + random() * 43, i % 4);
  }
  cube.dispose();
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(coords, 2));
  geometry.setIndex(indices);
  const material = new T.MeshBasicMaterial({
    map: cladding(paint, random),
    vertexColors: true,
    toneMapped: false,
  });
  // The interior fog would obscure everything across the street.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <fog_fragment>",
      `
      float mist = 1.0 - exp(-vFogDepth * vFogDepth * .000018);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.855,.878,.918), mist);
    `,
    );
  };
  group.add(new T.Mesh(geometry, material));
  // The two local playable plans face opposite directions. The south windows
  // are at -Z by the planters on 14 and +Z by the bistro tables on 15.
  function show(floor) {
    const upper = floor === 2;
    group.rotation.y = upper ? Math.PI : 0;
    group.position.set(upper ? -12 : 0, floor === 0 ? -0.21 : upper ? -51.5 : -48, 0);
  }
  return { group, show };
}
