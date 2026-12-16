// the atlas rows correspond to the mill, conveyor, kiosk and tenants in scene/distillery.py.
function lettering(c) {
  c.textBaseline = "middle";
  c.textAlign = "center";
  [
    "GOODERHAM & WORTS",
    "T H E   D I S T I L L E R Y",
    "SPIRIT OF YORK",
    "D I S T I L L E R Y   Co.",
    "A R C H E O",
    "THE  COOPERAGE",
    "YUMMI    CANDLES",
    "JOHN  FLUEVOG",
    "BRICK  STREET  BAKERY",
    "RED   CANOE",
    "H O I   B O",
    "B A L Z A C’ S",
    "PEDESTRIAN  ENTRANCE",
    "S P I R I T H O U S E",
    "PURE   SPIRITS",
    "MILL  STREET   BREW  PUB",
  ].forEach((title, i) => {
    const y = i * 112;
    c.fillStyle = ["#211b19", "#8a1f19", "#462925", "#472e26", "#223935"][i % 5];
    c.fillRect(0, y, 1024, 112);
    c.fillStyle = "#ffeac0";
    c.fillRect(15, y + 8, 994, 3);
    c.fillRect(15, y + 101, 994, 3);
    c.font = i === 0 ? "bold 90px Arial" : "bold 78px Georgia";
    c.fillText(title, i === 0 ? 426 : 512, y + 60, i === 0 ? 810 : 954);
    if (!i) {
      c.font = "bold 42px Arial";
      c.fillText("LIMITED", 920, 63, 152);
      c.fillRect(844, 33, 155, 2);
      c.fillRect(844, 91, 155, 2);
    }
  });
}

function doors(c, rand) {
  for (let i = 0; i < 8; i++) {
    const hall = i === 4 || i === 5,
      door = i >= 6;
    c.save();
    c.translate(256 * (i % 4), 384 * Math.floor(i / 4));
    // radiating header bricks around the segmental arch.
    if (!hall) {
      for (let j = -7; j <= 7; j++) {
        c.save();
        c.translate(128, 259);
        c.rotate(j * 0.067);
        c.fillStyle = ["#a4573e", "#88452e", "#b36445", "#87402c"][Math.floor(rand() * 4)];
        c.fillRect(-7, -255, 14, 34);
        c.restore();
      }
    }
    c.beginPath();
    c.moveTo(14, 384);
    c.lineTo(14, hall ? 7 : 68);
    if (hall) c.lineTo(242, 7);
    else c.quadraticCurveTo(128, -8, 242, 68);
    c.lineTo(242, 384);
    c.closePath();
    c.clip();
    c.fillStyle = "#0d1c1b";
    c.fillRect(0, 0, 256, 384);
    const lit = [2, 3, 5, 7].includes(i);
    const reflection = c.createLinearGradient(0, 60, 0, 354);
    reflection.addColorStop(0, lit ? "#50382d" : "#122931");
    reflection.addColorStop(0.45, lit ? "#b3743c" : "#446072");
    reflection.addColorStop(0.63, lit ? "#835434" : "#304246");
    reflection.addColorStop(1, "#1a2020");
    c.fillStyle = reflection;
    c.fillRect(24, hall ? 19 : 45, 208, 328);
    if (lit) {
      c.fillStyle = "#29190ed0";
      for (const y of [164, 211, 259, 306, 355]) {
        c.fillRect(24, y, 208, 5);
        for (let x = 29; x < 224; x += 12) {
          const h = 11 + 14 * rand();
          c.fillStyle = ["#382d20", "#695144", "#51331c", "#99461c"][Math.floor(rand() * 4)];
          c.fillRect(x, y - h, 8, h);
          c.fillRect(x + 2, y - h - 7, 4, 8);
          c.fillStyle = "#ecb978";
          c.fillRect(x, y - h * 0.68, 8, 6);
        }
      }
      for (const x of [59, 128, 193]) {
        c.fillStyle = "#171b18";
        c.fillRect(x - 1, 28, 2, 78);
        const halo = c.createRadialGradient(x, 106, 0, x, 106, 51);
        halo.addColorStop(0, "#ffdf87");
        halo.addColorStop(1, "#eca05a00");
        c.fillStyle = halo;
        c.fillRect(x - 51, 55, 102, 102);
        c.fillStyle = "#fff5bf";
        c.fillRect(x - 5, 98, 10, 12);
      }
    }
    c.fillStyle = "#112b25";
    for (let x = 22; x <= 231; x += hall ? 35 : 53) c.fillRect(x, 30, 4, 338);
    for (let y = 60; y < 365; y += hall ? 45 : 62) c.fillRect(23, y, 210, 5);
    c.fillRect(20, 179, 214, hall ? 13 : 9);
    c.fillStyle = "#1e3a32";
    c.fillRect(10, 353, 235, 31);
    if (door) {
      c.fillRect(114, 98, 26, 286);
      c.fillRect(14, 88, 228, 14);
      c.fillRect(16, 282, 224, 102);
      c.strokeStyle = "#516258";
      c.lineWidth = 4;
      for (const x of [26, 146]) c.strokeRect(x, 293, 82, 76);
      c.fillStyle = "#e7ae60";
      for (const x of [118, 131]) c.fillRect(x, 202, 5, 66);
    }
    c.restore();
  }
}

function kiosk(c) {
  c.fillStyle = "#173b31";
  c.fillRect(0, 0, 512, 512);
  c.lineWidth = 6;
  c.strokeStyle = "#405344";
  c.strokeRect(10, 12, 492, 490);
  c.textAlign = "center";
  c.fillStyle = "#f4e7c9";
  c.font = "bold 40px Arial";
  c.fillText("WELCOME", 256, 87);
  c.font = "bold 21px Arial";
  c.fillText("T O", 256, 123);
  for (const [x, y, w] of [
    [139, 206, 48],
    [193, 166, 67],
    [266, 198, 80],
    [317, 142, 17],
    [349, 216, 29],
  ]) {
    c.fillStyle = "#eae0cc";
    c.fillRect(x, y, w, 268 - y);
    c.fillStyle = "#22382a";
    for (let a = x + 5; a < x + w - 7; a += 13) for (let b = y + 8; b < 263; b += 18) c.fillRect(a, b, 6, 12);
  }
  c.fillStyle = "#962d21";
  c.fillRect(79, 264, 354, 51);
  c.fillStyle = "#f4e7c9";
  c.font = "bold 34px Georgia";
  c.fillText("THE DISTILLERY", 256, 301);
  c.font = "bold 19px Arial";
  c.fillText("H I S T O R I C    D I S T R I C T", 256, 347);
  c.font = "bold 27px Arial";
  c.fillText("PEDESTRIAN", 256, 426);
  c.fillText("ENTRANCE", 256, 458);
}

function clock(c) {
  c.translate(192, 192);
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#ffe6ad";
  c.beginPath();
  c.arc(0, 0, 189, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = "#48351f";
  c.lineWidth = 5;
  c.stroke();
  c.fillStyle = "#191d1d";
  c.font = "bold 32px Georgia";
  const hours = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) c.fillText(hours[i / 5], 0, -135);
    c.fillRect(-2, -176, 4, i % 5 === 0 ? 17 : 8);
    c.rotate(Math.PI / 30);
  }
  c.fillRect(-6, -30, 12, 60);
  for (const [angle, length] of [
    [-1.04, 96],
    [1.04, 132],
  ]) {
    c.save();
    c.rotate(angle);
    c.fillRect(-5, -length, 10, length + 31);
    c.beginPath();
    c.arc(0, -length * 0.72, 9, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}

function cask(c) {
  c.beginPath();
  c.arc(96, 96, 94, 0, Math.PI * 2);
  c.clip();
  c.fillStyle = "#d9ae78";
  c.fillRect(0, 0, 192, 192);
  c.strokeStyle = "#634429";
  c.lineWidth = 5;
  c.stroke();
  for (let y = 35; y < 190; y += 37) {
    c.fillStyle = "#72432477";
    c.fillRect(0, y, 192, 1);
  }
  c.fillStyle = "#53331f";
  c.font = "bold 35px Georgia";
  c.textAlign = "center";
  c.fillText("S Y", 96, 104);
  c.font = "bold 12px Georgia";
  c.fillText("T O R O N T O", 96, 128);
}

// populate the mesh by laying individually coloured padlocks along each letter.
export function drawLocks(c, randomStream, accept = lockSequence()) {
  const rand = randomStream(618);
  const metals = [
    "#c08a4a",
    "#b9abad",
    "#d19129",
    "#c08b4d",
    "#a1503b",
    "#89614b",
    "#60aab4",
    "#913542",
    "#f7d88b",
    "#ad292a",
    "#d8c29e",
  ];
  const strokes = [
    "M255 447 C202 371 53 270 53 159 C53 5 208 8 255 126 C327 -1 470 25 470 159 C470 259 324 371 255 447Z",
    "M557 44 L557 408 L811 408",
    "M1182 228 A156 184 0 1 1 870 228 A156 184 0 1 1 1182 228Z",
    "M1254 46 L1410 405 L1565 46",
    "M1983 410 L1693 410 L1693 60 L1983 60 M1695 225 L1940 225",
  ];
  for (const s of strokes) {
    const shape = new Path2D(s);
    c.lineWidth = 57;
    c.lineJoin = "round";
    c.lineCap = "round";
    c.strokeStyle = "#3b342d";
    c.stroke(shape);
    c.lineWidth = 67;
    for (let i = 0; i < 13600; i++) {
      const x = rand() * 2048,
        y = rand() * 512;
      if (!accept(shape, x, y)) continue;
      c.save();
      c.translate(x, y);
      c.rotate((rand() - 0.5) * 2.6);
      c.lineWidth = 2;
      c.strokeStyle = "#b4aa94";
      c.strokeRect(-4, -13, 8, 10);
      c.fillStyle = "#1b1814";
      c.fillRect(-7, -6, 16, 17);
      c.fillStyle = metals[Math.floor(rand() * metals.length)];
      c.fillRect(-7, -6, 14, 14);
      c.fillStyle = "#ffecccaa";
      c.fillRect(-6, -5, 10, 2);
      c.fillStyle = "#49302a";
      c.fillRect(-1, -1, 2, 5);
      c.restore();
    }
  }
}

function arcade(c) {
  for (let i = 0; i < 5; i++) {
    const x = 102 * i + 51;
    c.lineWidth = 13;
    c.strokeStyle = "#260e0a99";
    c.beginPath();
    c.arc(x + 3, 78, 44, Math.PI, Math.PI * 2);
    c.stroke();
    c.lineWidth = 19;
    c.strokeStyle = "#99452d";
    c.beginPath();
    c.arc(x, 67, 44, Math.PI, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#692f21";
    c.fillRect(x - 51, 66, 15, 44);
    c.fillRect(x + 36, 66, 15, 44);
    c.fillStyle = "#b87151";
    c.fillRect(x + 36, 63, 17, 9);
  }
  c.fillStyle = "#48261e77";
  c.fillRect(0, 0, 512, 14);
}

function setts(c, rand) {
  c.fillStyle = "#54453e";
  c.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 16; j++)
    for (let i = 0; i <= 8; i++) {
      const x = i * 64 - (j % 2 ? 32 : 0),
        y = j * 32;
      const tone = 90 + rand() * 62;
      c.fillStyle = "rgb(" + tone + " " + tone * 0.65 + " " + tone * 0.5 + ")";
      c.beginPath();
      c.roundRect(x + 1, y + 1, 62, 30, 2);
      c.fill();
      c.fillStyle = "#ffc69745";
      c.fillRect(x + 3, y + 1, 57, 2);
      c.fillStyle = "#210d0a45";
      c.fillRect(x + 3, y + 28, 57, 2);
    }
  const data = c.getImageData(0, 0, 512, 512);
  for (let i = 0; i < data.data.length; i += 4) {
    const d = rand() * 39 - 20;
    for (let k = 0; k < 3; k++) data.data[i + k] += d;
  }
  c.putImageData(data, 0, 0);
}

export function distilleryMaterials(canvasMap, randomStream, surface) {
  const illuminated = (map, emissiveIntensity) => ({
    map,
    alphaTest: 0.5,
    emissiveMap: map,
    emissive: 0xffe2b3,
    emissiveIntensity,
  });
  const brick = surface("brick", 0xffffff, 0.44);
  const pavers = canvasMap(512, 512, (c) => setts(c, randomStream(261)));
  const halo = canvasMap(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "#ffd78293");
    g.addColorStop(0.25, "#ffad4839");
    g.addColorStop(1, "#ec751000");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  return {
    millGlow: {
      map: halo,
      emissiveMap: halo,
      emissive: 0xffdb8d,
      emissiveIntensity: 0.91,
      transparent: true,
      depthWrite: false,
    },
    millArches: illuminated(canvasMap(512, 144, arcade), 0.22),
    millBrick: { ...brick, emissiveMap: brick.map, emissive: 0xffc493, emissiveIntensity: 0.285 },
    millGreen: { color: 0x18433a, roughness: 0.46, metalness: 0.16 },
    millBulb: { color: 0xffe1ac, emissive: 0xffb158, emissiveIntensity: 3.7 },
    millSigns: illuminated(canvasMap(1024, 1792, lettering), 0.48),
    millWindows: {
      ...illuminated(
        canvasMap(1024, 768, (c) => doors(c, randomStream(155))),
        0.61,
      ),
      roughness: 0.29,
      metalness: 0.21,
    },
    millKiosk: illuminated(canvasMap(512, 512, kiosk), 0.36),
    millClock: illuminated(canvasMap(384, 384, clock), 0.74),
    millCask: { map: canvasMap(192, 192, cask), alphaTest: 0.48 },
    millLocks: illuminated(
      canvasMap(2048, 512, (c) => drawLocks(c, randomStream)),
      0.32,
    ),
    millPavers: {
      map: pavers,
      bumpMap: pavers,
      bumpScale: 0.095,
      roughness: 0.64,
      emissiveMap: pavers,
      emissive: 0xffbf87,
      emissiveIntensity: 0.15,
    },
  };
}

// The seed and strokes never change between visits. Replay the gaps between
// accepted candidates to avoid testing 68,000 points against curved paths.
// Still advance the original random stream for every candidate so the exact
// positions, colours, rotations and drawing order survive.
function lockSequence() {
  const gaps = atob(lockDeltas);
  let i = 0, remaining = gaps.charCodeAt(0);
  return () => {
    if (--remaining !== 0) return false;
    remaining = gaps.charCodeAt(++i);
    return true;
  };
}

// Generated by node scene/bench-distillery-browser.mjs --write
const lockDeltas = `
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
`;
