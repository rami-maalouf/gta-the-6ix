import { mobile } from "./mobile.js";
import * as T from "./three.js";
import { shopfronts } from "./shopfronts.js";
import { bitondosMaterials } from "./bitondos.js";
import { destinationMaterials } from "./destinations.js";
import { skylineMaterials } from "./skyline.js";
import { unionStation } from "./union-station.js";
import { nathanPhillipsMaterials } from "./nathan-phillips.js";
import { waterfrontMaterials } from "./waterfront.js";
import { distilleryMaterials } from "./distillery.js";
import { squareScreens } from "./square-screens.js";

export function randomStream(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}

export function canvasMap(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

const signs = {
  royalyork: ["FAIRMONT  ROYAL  YORK", "#ffe9b8", "#24312d", 9],
  eaton: ["CF  Toronto Eaton Centre", "#f9fbff", "#171923", 9],
  hm: ["H&M", "#d51831", "#eeeae6", 2.25],
  retail: ["Y O N G E   +   D U N D A S", "#f3ede3", "#15171c", 6.9],
  tenor: ["THE  TENOR", "#fcf7e9", "#17202c", 5.4],
  skates: ["SKATE   RENTALS", "#fff3d2", "#222b35", 9],
  cinema: ["C I N E P L E X", "#ffd569", "#131929", 7.6],
  eatoncf: ["CF", "#ffffff", "#171a20", 1],
  eatonentry: ["ENTRANCE", "#e8f6fc", "#182029", 5],
  square: ["Sankofa Square", "#ffffff", "#1a407c", 5],
  rogers: ["ROGERS CENTRE", "#db1726", "#bdbbb1", 8],
  aquarium: ["Ripley’s   AQUARIUM OF CANADA", "#143864", "#d8e1e5", 6],
  banner: ["TORONTO", "#fafaff", "#093273", 0.4],
  parking: ["P", "#1e704e", "#fff", 0.68],
};
const streetNames = {
  bremner: ["Bremner  Blvd", "#fff", "#13558b", 4.6],
  rees: ["Rees  St", "#fff", "#13558b", 4.6],
  simcoe: ["Lower Simcoe  St", "#fff", "#13558b", 4.6],
};
for (const [name, label] of Object.entries({
  college: "College St",
  bloor: "Bloor St W",
  wellesley: "Wellesley St",
  gerrard: "Gerrard St",
  bathurst: "Bathurst St",
  parliament: "Parliament St",
  carlton: "Carlton St",
  sherbourne: "Sherbourne St",
  jarvis: "Jarvis St",
  queen: "Queen St",
  yonge: "Yonge St",
  dundas: "Dundas St",
  bay: "Bay St",
  king: "King St",
  university: "University Ave",
  richmond: "Richmond St",
  adelaide: "Adelaide St",
  church: "Church St",
  wellington: "Wellington St",
  front: "Front St W",
  spadina: "Spadina Ave",
  york: "York St",
  quay: "Queens Quay W",
  bluejays: "Blue Jays Way",
  lakeshore: "Lake Shore Blvd W",
  navywharf: "Navy Wharf Ct",
  harbour: "Harbour St",
}))
  streetNames[name] = [label, "#fff", "#13558b", 4.6];
for (let i = 5; i <= 9; i++) signs["gate" + i] = ["GATE   " + i, "#fff", "#0d326c", 4.6];

function lettering([text, ink, background, ratio], height = 256) {
  if (mobile) height = Math.round(height / 2);
  return canvasMap(Math.round(height * ratio), height, (ctx, w, h) => {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
    if (text === "TORONTO") {
      ctx.fillStyle = "#006fb2";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, h);
      ctx.lineTo(w, h * 0.65);
      ctx.fill();
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.22, w * 0.32, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = "#da2837";
      ctx.font = "bold 42px Georgia";
      ctx.fillText("T", w * 0.35, h * 0.28);
      ctx.translate(w * 0.5, h * 0.65);
      ctx.rotate(-Math.PI / 2);
      ctx.font = "bold 30px Arial";
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      ctx.fillText(text, 0, 10, h * 0.59);
      return;
    }
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.font = "bold " + (text === "ROGERS CENTRE" ? 242 : h * 0.672) + "px Arial";
    if (text.startsWith("CF  ")) {
      ctx.textAlign = "left";
      ctx.font = "bold 169px Georgia";
      ctx.fillText("CF", 91, 185, 226);
      ctx.font = "162px Arial";
      ctx.fillText(text.slice(4), 363, 183, w - 458);
      return;
    }
    if (text === "H&M") {
      ctx.font = "italic bold 219px Georgia";
      ctx.fillText(text, w / 2, h * 0.82, w * 0.88);
      return;
    }
    if (text === "CF" || text === "ENTRANCE") {
      ctx.textBaseline = "middle";
      ctx.font = (text === "CF" ? "bold 164px" : "bold 120px") + " Arial";
      ctx.letterSpacing = text === "CF" ? "-10px" : "7px";
      ctx.fillText(text, w * 0.5, h * 0.53, w * 0.91);
      return;
    }
    if (text === "ROGERS CENTRE") {
      ctx.shadowColor = "#372621";
      ctx.shadowOffsetY = 9;
      ctx.shadowOffsetX = -5;
      ctx.shadowBlur = 7;
      ctx.fillText(text, w * 0.5, h * 0.82, w * 0.96);
    } else {
      ctx.strokeStyle = ink;
      const border = h * 0.035;
      ctx.lineWidth = h * 0.02;
      ctx.strokeRect(border, border, w - 2 * border, h - 2 * border);
      ctx.fillText(text, w * 0.5, h * 0.72, w * 0.89);
    }
  });
}

export function streetNameMap(name) {
  const map = lettering(streetNames[name]);
  map.flipY = true;
  return map;
}

// a warm, lit display behind the mall's dark curtain wall.
function displayWindow() {
  return canvasMap(960, 576, (ctx, w, h) => {
    const glow = ctx.createLinearGradient(0, 0, 0, h);
    glow.addColorStop(0, "#423130");
    glow.addColorStop(0.22, "#bb9a73");
    glow.addColorStop(0.79, "#e3c398");
    glow.addColorStop(1, "#704b38");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    for (const x of [50, 368, 681]) {
      ctx.fillStyle = "#473634";
      ctx.fillRect(x, 138, 228, 320);
      ctx.fillStyle = "#a27a5d";
      ctx.fillRect(x + 12, 150, 204, 305);
      for (let row = 0; row < 4; row++) {
        let y = 208 + row * 69;
        ctx.fillStyle = "#312b27";
        ctx.fillRect(x + 8, y, 212, 8);
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = ["#f1dbc2", "#8f493b", "#4f5b61", "#503633"][(i + row) % 4];
          ctx.fillRect(x + 21 + i * 47, y - 28, 37, 28);
        }
        ctx.fillStyle = "#ffe4b3";
        ctx.fillRect(x + 10, y + 8, 208, 2);
      }
      const beam = ctx.createRadialGradient(x + 110, 86, 0, x + 110, 86, 232);
      beam.addColorStop(0, "#fff8e1b5");
      beam.addColorStop(1, "#ffcd8100");
      ctx.fillStyle = beam;
      ctx.fillRect(x - 80, 70, 400, 260);
      ctx.fillStyle = "#fff9df";
      ctx.fillRect(x + 86, 67, 51, 8);
    }
    for (const [x, y, width] of [
      [256, 426, 166],
      [570, 406, 196],
      [434, 470, 212],
    ]) {
      ctx.fillStyle = "#d9c4af";
      ctx.fillRect(x - width * 0.5, y, width, 528 - y);
      ctx.fillStyle = "#f8edd9";
      ctx.fillRect(x - width * 0.5, y, width, 11);
      ctx.fillStyle = "#2b3137";
      ctx.fillRect(x - 46, y - 60, 92, 60);
      ctx.strokeStyle = "#3a3228";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(x, y - 58, 24, Math.PI, 2 * Math.PI);
      ctx.stroke();
    }
    const glass = ctx.createLinearGradient(0, 0, w, h);
    glass.addColorStop(0.15, "#2936435a");
    glass.addColorStop(0.46, "#b2d1e060");
    glass.addColorStop(0.48, "#3444533b");
    glass.addColorStop(1, "#16253273");
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, w, h);
    for (const x of [0, 316, 634, 952]) {
      ctx.fillStyle = "#232c30";
      ctx.fillRect(x, 0, 9, h);
    }
  });
}

function mallScreen() {
  const random = randomStream(301);
  return canvasMap(1536, 864, (c, w, h) => {
    c.fillStyle = "#102357";
    c.fillRect(0, 0, w, h);
    const panels = ["#143c88", "#0b2b69", "#0c5eb1", "#087abe", "#333177", "#1c2767", "#00589b"];
    for (let y = -1; y < 10; y++) {
      for (let x = -1; x < 16; x++) {
        c.fillStyle = panels[Math.floor(random() * panels.length)];
        c.save();
        c.translate(x * 112 + (y % 2) * 56, y * 94);
        c.transform(1, -0.32, -0.56, 1, 0, 0);
        c.fillRect(0, 0, 113, 114);
        c.restore();
      }
    }
    const shadow = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, 680);
    shadow.addColorStop(0, "#071338db");
    shadow.addColorStop(1, "#09164400");
    c.fillStyle = shadow;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#ffffff";
    c.font = "bold 109px Georgia";
    c.fillText("CF", 347, 461);
    c.font = "82px Arial";
    c.fillText("Toronto Eaton", 539, 434);
    c.fillText("Centre", 539, 522);
    c.fillStyle = "#0002";
    for (let i = 0; i < h; i += 3) c.fillRect(0, i, w, 1);
  });
}

function billboard(portrait) {
  return canvasMap(portrait ? 576 : 1024, portrait ? 1024 : 576, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, portrait ? "#ff593d" : "#14104f");
    gradient.addColorStop(1, portrait ? "#791443" : "#0070c8");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w * 0.78, h * 0.45);
    ctx.rotate(-0.42);
    for (let i = 0; i < 17; i++) {
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.ellipse(0, i * 13, 44 + 17 * i, 205 + i * 8, 0, 0, Math.PI * 2);
      ctx.strokeStyle = portrait ? "#ffca76" : "#67fff0";
      ctx.stroke();
    }
    ctx.restore();
    ctx.shadowColor = "#0a081d70";
    ctx.shadowBlur = 15;
    ctx.fillStyle = "#fff";
    ctx.font = "bold 34px Arial";
    ctx.fillText(portrait ? "TORONTO" : "416  /  SOUND", 42, 65);
    ctx.font = portrait ? "bold 134px Arial" : "italic bold 154px Arial";
    if (portrait) {
      ctx.fillText("ALL", 34, 746);
      ctx.fillText("NIGHT", 34, 868, 504);
      ctx.font = "bold 36px Arial";
      ctx.fillText("YONGE  +  DUNDAS", 38, 970);
    } else {
      ctx.fillText("PULSE", 41, 362, 700);
      ctx.font = "bold 51px Arial";
      ctx.fillText("LIVE IN THE CITY", 56, 458);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#0002";
    for (let i = 0; i < h; i += 4) ctx.fillRect(0, i, w, 1);
  });
}

// original ballpark pennants for the south approach along bremner
function pennant() {
  return canvasMap(384, 1088, (ctx, w, h) => {
    ctx.fillStyle = "#063478";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#0873b9";
    ctx.beginPath();
    ctx.moveTo(w, 0);
    ctx.lineTo(w, h * 0.8);
    ctx.lineTo(0, h);
    ctx.lineTo(0, h * 0.42);
    ctx.fill();
    ctx.fillStyle = "#eef6fa";
    ctx.fillRect(0, h - 60, w, 12);
    ctx.fillStyle = "#e12c39";
    ctx.fillRect(0, h - 44, w, 44);

    ctx.save();
    ctx.translate(w / 2, 216);
    ctx.rotate(-0.35);
    ctx.beginPath();
    ctx.arc(0, 0, 143, 0, Math.PI * 2);
    ctx.fillStyle = "#fffef6";
    ctx.fill();
    ctx.clip();
    for (const side of [-1, 1]) {
      ctx.strokeStyle = "#d6273a";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(side * 214, 0, 155, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 22;
      ctx.setLineDash([5, 12]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    ctx.translate(w / 2, 697);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    ctx.font = '900 150px "Arial Black", Arial';
    ctx.fillText("TORONTO", 0, 55, 544);
  });
}

// a repeating eight-bay stone façade for the early downtown high-rises.
function masonry() {
  const random = randomStream(437);
  return canvasMap(768, 896, (c) => {
    for (let y = 0; y < 896; y += 112) {
      for (let x = 0; x < 768; x += 96) {
        c.fillStyle = "#a29984";
        c.fillRect(x, y, 96, 112);
        for (let j = 0; j < 4; j++) {
          c.fillStyle = ["#cfbfa7", "#c5b59e", "#d1c4aa"][Math.floor(random() * 3)];
          c.fillRect(x, y + j * 28, 95, 27);
        }
        c.fillStyle = "#615949";
        c.fillRect(x + 22, y + 13, 52, 83);
        const pane = c.createLinearGradient(0, y + 18, 0, y + 92);
        pane.addColorStop(0, "#1e2429");
        pane.addColorStop(0.38, random() < 0.14 ? "#b89c72" : "#4a5a67");
        pane.addColorStop(1, "#263039");
        c.fillStyle = pane;
        c.fillRect(x + 26, y + 18, 44, 74);
        c.fillStyle = "#c8bcab";
        c.fillRect(x + 47, y + 18, 2, 74);
        c.fillRect(x + 26, y + 52, 44, 3);
        c.fillStyle = "#827868";
        c.fillRect(x + 17, y + 96, 62, 7);
        c.fillStyle = "#e4dbc6";
        c.fillRect(x + 17, y + 94, 62, 4);
      }
    }
  });
}

function windows(name) {
  const random = randomStream(758);
  const large = ["stadiumglass", "entryglass", "door"].includes(name);
  const cols = large ? 4 : 16,
    rows = large ? 2 : 9;
  const wall =
    { sand: "#bbb2a2", balcony: "#adc0c8", slate: "#485960", facade: "#8e999b" }[name] ?? "#82959e";
  return canvasMap(cols * 64, rows * 96, (ctx, w, h) => {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64)
      for (let y = 0; y < h; y += 96) {
        const gap = large ? 3 : name === "sand" ? 11 : 5;
        const frame = large ? 5 : name === "balcony" ? 23 : 14;
        const grey = random() * 25;
        const gradient = ctx.createLinearGradient(0, y, 0, y + 96);
        gradient.addColorStop(0, "rgb(" + (22 + grey) + " " + (43 + grey) + " " + (54 + grey) + ")");
        gradient.addColorStop(1, "rgb(" + (63 + grey) + " " + (92 + grey) + " " + (107 + grey) + ")");
        ctx.fillStyle = gradient;
        ctx.fillRect(x + gap, y + frame, 64 - gap - 2, 96 - frame - 2);
        if (!large && random() < 0.36) {
          ctx.fillStyle = random() < 0.86 ? "#bdc1bc85" : "#ffc477a0";
          ctx.fillRect(x + gap, y + frame, 62 - gap, random() * (94 - frame));
        }
        ctx.fillStyle = "#101e2c9c";
        ctx.fillRect(x, y, 64, 4);
        ctx.fillRect(x + gap, y + frame, 62 - gap, large ? 3 : 10);
        if (name === "balcony") {
          ctx.fillStyle = "#95afb999";
          ctx.fillRect(x, y + 68, 64, 29);
          ctx.fillStyle = "#273647";
          ctx.fillRect(x, y + 65, 64, 3);
          ctx.fillStyle = "#cfd2cc";
          ctx.fillRect(x, y, 64, 6);
        }
      }
  });
}

export async function textures() {
  const loader = new T.TextureLoader();
  const entries = {};
  const pending = [];
  function add(name, file, colour) {
    pending.push(
      loader.loadAsync(new URL(`materials/${mobile ? "mobile/" : ""}${file}.jpg`, import.meta.url).href).then((map) => {
        map.wrapS = map.wrapT = T.RepeatWrapping;
        map.flipY = false;
        map.anisotropy = 8;
        if (colour) map.colorSpace = T.SRGBColorSpace;
        entries[name] = map;
      }),
    );
  }
  for (const [key, name] of Object.entries({
    road: "asphalt_02",
    paving: "concrete_pavement_02",
    concrete: "concrete_wall_004",
    brick: "red_brick_03",
    grass: "grass_path_2",
  })) {
    add(key, name + "_Diffuse", true);
    if (key !== "grass") add(key + "Normal", name + "_nor_gl", false);
  }
  add("leaves", "tree_small_02_leaves_diff", true);
  add("opacity", "tree_small_02_leaves_alpha", false);
  add("bark", "tree_small_02_branch_diff", true);
  await Promise.all(pending);
  return entries;
}

export function applyMaterials(model, maps, citySigns) {
  function surface(map, colour, amount = 0.55) {
    return {
      color: colour,
      map: maps[map],
      normalMap: maps[map + "Normal"],
      normalScale: new T.Vector2(amount, amount),
    };
  }
  const settings = {
    bronze: { color: 0xbd7258, metalness: 0.76, roughness: 0.26, envMapIntensity: 1.7 },
    skylight: {
      color: 0x71b1c5,
      metalness: 0.6,
      roughness: 0.16,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      envMapIntensity: 1.55,
    },
    asphalt: { ...surface("road", 0x92989d, 0.5), roughness: 0.63 },
    white: surface("road", 0xffffff, 0.2),
    yellow: surface("road", 0xffae18, 0.2),
    gutter: surface("concrete", 0x999694),
    stone: surface("concrete", 0xc3c0bb),
    concrete: surface("concrete", 0xe7dfd1),
    cnTower: { color: 0xffffff },
    tower: surface("concrete", 0xe9e4da, 0.16),
    path: surface("paving", 0xe7e2dc),
    brick: surface("brick", 0xffffff),
    lake: { color: 0x195667, roughness: 0.25, metalness: 0.31, envMapIntensity: 1.3 },
    grass: { map: maps.grass, color: 0x92ab6f },
    roof: { color: 0xedeff0, roughness: 0.6, metalness: 0.16 },
    steel: { color: 0x9ba3a7, metalness: 0.64, roughness: 0.36 },
    seam: { color: 0x575451 },
    roofedge: { color: 0xbdc4c7, metalness: 0.5 },
    rim: { color: 0xd5d8d8, metalness: 0.33, roughness: 0.38 },
    dark: { color: 0x22262b },
    lift: { color: 0x28343a, metalness: 0.5 },
    glass: { color: 0x20303d, metalness: 0.61, roughness: 0.14 },
    navy: { color: 0x1b3345 },
    cladding: { color: 0x80909b, metalness: 0.63, roughness: 0.48 },
    wood: { map: maps.bark, color: 0xb47d5c },
    hedge: { map: maps.grass, color: 0x759755 },
    drain: { color: 0x292b29 },
    vent: { color: 0x41474b },
    red: { color: 0xc92e2c },
    beacon: { color: 0xef3019, emissive: 0xff240e },
    green: { color: 0x07e581, emissive: 0x02f964, emissiveIntensity: 2 },
    amber: { color: 0xffae08 },
    ivory: { color: 0xf6f5e9 },
  };
  for (const key of ["white", "yellow"]) {
    // paint follows the aggregate roughness but stays visible against dark pavement
    settings[key].color = new T.Color(settings[key].color).multiplyScalar(4.8);
  }
  // the generic wall tiles combine masonry and glass. reserve the sharpest
  // reflections for uninterrupted glazing and polished entry doors.
  for (const [key, metalness, roughness] of [
    ["entryglass", .52, .14], ["stadiumglass", .52, .14], ["door", .45, .18],
    ["balcony", .19, .43], ["facade", .32, .3], ["sand", .08, .61], ["slate", .23, .39],
  ]) {
    settings[key] = { map: windows(key), metalness, roughness, envMapIntensity: 1.15 };
  }
  const sprayTime = { value: 0 };
  if (citySigns) citySigns(settings);
  else {
    Object.assign(settings, nathanPhillipsMaterials(model));
    Object.assign(settings, waterfrontMaterials(canvasMap, randomStream));
    Object.assign(settings, distilleryMaterials(canvasMap, randomStream, surface));
    Object.assign(settings, bitondosMaterials(canvasMap, randomStream));
    Object.assign(settings, destinationMaterials(canvasMap, randomStream));
    Object.assign(settings, skylineMaterials(canvasMap, randomStream));
    settings.granite = surface("paving", 0x858489, 0.28);
    settings.sankofalight = { color: 0xfff8d9, emissive: 0xffecb2, emissiveIntensity: 1.8 };
    settings.sankofawater = {
      color: 0xbce4ec,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      roughness: 0.23,
      emissive: 0x709fb7,
      onBeforeCompile(shader) {
        shader.uniforms.sprayTime = sprayTime;
        shader.vertexShader =
          "uniform float sprayTime;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
          float phase = dot(position.xz, vec2(0.78, 0.54));
          float lift = .75 + .24 * sin(phase + 2.35 * sprayTime) + .07 * sin(phase * 2. + 9. * sprayTime);
          float rise = max(0., position.y - .23);
          transformed.y = .23 + lift * rise;
          transformed.xz += vec2(sin(phase + 2. * sprayTime), cos(phase + sprayTime)) * .08 * rise * rise;`,
          );
      },
    };
    settings.rotunda = {
      map: windows("entryglass"),
      color: 0xbffaff,
      metalness: 0.61,
      roughness: 0.09,
      envMapIntensity: 2.3,
    };
    settings.mintglass = { color: 0xa9d7d5, roughness: 0.21, metalness: 0.25 };
    for (const [key, map] of [
      ["squarescreens", squareScreens(canvasMap)],
      ["mallled", mallScreen()],
    ])
      settings[key] = { map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 1.06, roughness: 0.48 };
    settings.patina = { color: 0x527f76, metalness: 0.34, roughness: 0.56 };
    settings.buffstone = { ...surface("concrete", 0xe0c99f), emissive: 0x302613 };
    settings.limestone = { ...surface("concrete", 0xfff3e1, 0.32), emissive: 0x393327 };
    settings.masonry = { map: masonry(), roughness: 0.74 };
    const station = unionStation(canvasMap);
    settings.union = {
      map: station,
      alphaTest: 0.26,
      emissiveMap: station,
      emissive: 0xfff5e5,
      emissiveIntensity: 0.21,
    };
    const shops = shopfronts(canvasMap);
    settings.shopfront = {
      map: shops,
      emissiveMap: shops,
      emissive: 0xfff4e8,
      emissiveIntensity: 0.52,
      metalness: 0.14,
      roughness: 0.29,
    };
    for (const [key, design] of Object.entries(signs)) settings[key] = { map: lettering(design) };
    for (const key of [
      "eaton",
      "eatoncf",
      "eatonentry",
      "square",
      "royalyork",
      "hm",
      "retail",
      "cinema",
      "tenor",
      "skates",
    ]) {
      const map = settings[key].map;
      Object.assign(settings[key], { emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.65 });
    }
    settings.pennant = { map: pennant(), roughness: 0.95 };
    const band = lettering(["ROGERS CENTRE", "#ffffff", "#c91731", 6]);
    settings.stadiumstrip = { map: band, emissiveMap: band, emissive: 0xffffff, emissiveIntensity: 0.46 };
    const display = displayWindow();
    settings.mallwindow = {
      map: display,
      emissiveMap: display,
      emissive: 0xffeee0,
      emissiveIntensity: 0.52,
      roughness: 0.24,
      metalness: 0.18,
    };
    for (const key of ["led", "ledportrait"]) {
      const map = billboard(key === "ledportrait");
      settings[key] = { map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 1.35 };
    }
  }
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const name = mesh.material.name;
    if (streetNames[name] && !settings[name]) settings[name] = { map: lettering(streetNames[name]) };
    if (name.startsWith("nyroad_")) {
      const label = name
        .slice(7)
        .replace(/^West /, "W ")
        .replace(/^East /, "E ")
        .replace("Street", "St")
        .replace("Avenue", "Av")
        .replace(/(\d+)(th|rd|nd|st) /, "$1 ");
      settings[name] = { map: lettering([label, "#fff", "#006344", 4.6], 96) };
    }
    if (!settings[name]) throw new Error("Missing surface " + name);
    mesh.material.dispose();
    mesh.material = new T.MeshStandardMaterial({
      name,
      roughness: 0.81,
      side: T.DoubleSide,
      ...settings[name],
    });
    if (name === "sankofawater")
      mesh.material.onBeforeRender = () => {
        sprayTime.value = performance.now() / 1000;
      };
    if (["rogers", "parking", "aquarium", "banner"].includes(name)) mesh.material.side = 0;
    mesh.castShadow = ![
      "asphalt",
      "white",
      "yellow",
      "grass",
      "path",
      "gutter",
      "lake",
      "boatShadow",
    ].includes(name);
    mesh.receiveShadow = true;
  });
}
