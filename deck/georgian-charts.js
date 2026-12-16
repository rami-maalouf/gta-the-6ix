import { sprite } from "./georgian-rush-art.js";

// Native SVG keeps the market and cluster displays sharp on a phone.
const format = (value) => "$" + Number(value.toFixed(1)) + "M";

export function marketChart(m, gradient = "cr-fade") {
  const demand = m.buyers - m.rivals;
  const top = m.floor + demand / m.slope;
  const x = 44 + (238 * m.served) / Math.max(1, demand);
  const y = 16 + (97 * (top - m.price)) / Math.max(0.01, top - m.floor);
  const bottom = demand ? 113 : 16;
  return `<svg class="cr-curve" viewBox="0 0 298 143" role="img"
    aria-label="${m.served} contracts sold at ${format(m.price)} each">
    <defs><linearGradient id="${gradient}" x2="0" y2="1">
      <stop stop-color="currentColor" stop-opacity=".26"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/>
    </linearGradient></defs>
    <path fill="none" stroke="currentColor" opacity=".23" stroke-dasharray="3 4"
      d="M44 16H282M44 48H282M44 81H282M44 113H282M104 16V113M163 16V113M223 16V113"/>
    <path fill="url(#${gradient})" d="M44 113V16L282 ${bottom}V113Z"/>
    <path stroke="currentColor" stroke-width="2.6" d="M44 16L282 ${bottom}"/>
    <path fill="none" stroke="var(--training)" stroke-dasharray="3 3" d="M44 ${y}H${x}V113"/>
    <g transform="translate(${x} ${y})" fill="var(--training)">
      <rect x="-9" y="-9" width="18" height="18" opacity=".18"/>
      <rect x="-5" y="-5" width="10" height="10" stroke="#fff" stroke-width="2"/>
    </g>
    <g fill="var(--dim)" font-size="11" text-anchor="end">
      <text x="37" y="20">${format(top)}</text><text x="37" y="116">${demand ? format(m.floor) : ""}</text>
      <text x="48" y="135">0</text><text x="285" y="135">${demand}</text>
      <text x="163" y="135" text-anchor="middle">Your contracts</text>
    </g></svg>`;
}

export function lightRack(root, { serve, research, train }) {
  for (const lamp of root.querySelectorAll(".cr-lamp")) {
    const i = Number(lamp.dataset.unit);
    const color =
      i < serve
        ? "var(--inference,#005bea)"
        : i < serve + research
          ? "var(--research,#008772)"
          : i < serve + research + train
            ? "var(--training,#ed692d)"
            : "";
    if (lamp.style.color !== color) lamp.style.color = color;
  }
}

// Toronto waterfront in a 210 × 85 pixel viewport. The skyline is static.
// Only the individual server trays are recoloured during a drag.
function waterfront() {
  const sky = "#aad2fb", shade = "#83b1ec";
  let scene = "";
  for (const [x, w, h] of [
    [33, 10, 10], [44, 12, 16], [57, 9, 10], [68, 8, 14], [91, 8, 23],
    [100, 6, 18], [124, 12, 34], [138, 11, 19], [175, 12, 29], [191, 7, 38], [199, 12, 28],
  ]) {
    let windows = "";
    for (let y = 2; y < h - 1; y += 4) {
      for (let u = 1; u < w - 3; u += 3) windows += `M${u} ${y}h2v2h-2Z`;
    }
    scene += `<g transform="translate(${x} ${60 - h})">
      <path fill="${sky}" d="M0 0h${w}v${h}H0Z"/>
      <path fill="${shade}" d="M${w - 3} 0h3v${h}h-3Z"/>
      <path fill="#eaf8ff" d="${windows}"/></g>`;
  }
  return `<path fill="#ffdb74" d="M153 6h10v2h4v3h2v3h2v10h-2v3h-2v3h-4v2h-10v-2h-4v-3h-2v-3h-2V14h2v-3h2V8h4Z"/>
    <path fill="#fff" d="M45 28h6v-3h5v-4h11v3h4v4h7v3H45Z
      M120 20h9v-4h6v-3h9v3h6v4h8v3h-38Z M176 16h6v-3h5v-3h7v3h4v3h7v3h-29Z"/>
    <path fill="${shade}" d="M102 9h3v1h1V9h3v1h-2v2h-3v-2h-2Z M96 15h2v1h2v-1h2v1h-2v2h-2v-2h-2Z"/>
    ${scene}
    <path fill="#79a5e8" d="M83 7h1v10h1v6h1v5h4v4h-2v2h-2v12h1v7h1v7h-9v-7h1v-7h1V34h-2v-2h-2v-4h4v-5h1v-6h1Z"/>
    <path fill="#fff" d="M82 33h2v21h-1v5h-2v-6h1Z M78 28h10v1H78Z"/>
    <path fill="#4273c2" d="M77 30h13v1H77Z M82 20h3v2h-3Z"/>
    <path fill="#ff5373" d="M83 6h1v3h-1Z M79 32h9v1h-9Z"/>
    <path fill="#7bd8ff" d="M48 60h162v19H69v-6h-6v-5h-7v-4h-8Z"/>
    <path fill="#fff" d="M64 63h10v1H64Z M83 64h8v1h-8Z M196 65h12v1h-12Z M75 67h11v1H75Z"/>
    <path fill="#9ac7ff" d="M72 69h138v2H72Z M68 78h142v2H68Z"/>
    <path fill="#d4ecff" d="M72 71h138v7H72Z M68 80h142v5H68Z"/>`;
}

function serverCabinet(x, width, first, units) {
  const w = width - 4;
  let trays = "";
  for (let i = 0; i < units; i++) {
    const y = Math.floor((i * 40) / units);
    const height = Math.floor(((i + 1) * 40) / units) - y - 1;
    trays += `<g class="cr-lamp" data-unit="${first + i}" transform="translate(3 ${7 + y})">
      <rect width="${w - 6}" height="${height}" fill="currentColor"/>
      <path fill="#fff" opacity=".37" d="M0 0h${w - 6}v1H0Z"/>
      <path fill="#122759" opacity=".38" d="M0 ${height - 1}h${w - 6}v1H0Z"/>
      ${w > 17 ? '<path fill="#162956" opacity=".55" d="M2 1h1v2H2Z M4 1h1v2H4Z M6 1h1v2H6Z"/>' : ""}
      <path fill="#fff" d="M${w - 9} 1h2v1h-2Z"/></g>`;
  }
  return `<g transform="translate(${x} 22)">
    <rect x="2" y="50" width="${w}" height="2" fill="#7da9e8"/>
    <rect x="2" width="${w}" height="50" fill="#1b3168"/>
    <rect y="2" width="${w}" height="48" fill="#122759"/>
    <rect x="1" y="1" width="${w - 2}" height="47" fill="#92bbff"/>
    <rect x="2" y="6" width="${w - 4}" height="41" fill="#162956"/>
    <path fill="white" d="M1 1h${w - 2}v1H1Z M2 3h4v2H2Z"/>
    <rect x="${w - 5}" y="3" width="3" height="2" fill="#00776c"/>
    ${trays}</g>`;
}

export function clusterRack(capacity) {
  const count = Math.max(2, Math.ceil(capacity / 10));
  const width = Math.floor(71 / count);
  let cabinets = "";
  for (let n = 0; n < count; n++) {
    const first = Math.floor((n * capacity) / count);
    cabinets += serverCabinet(99 + n * width, width, first, Math.floor(((n + 1) * capacity) / count) - first);
  }
  const pet = sprite(`
...kk..........kk
..kwik........kwik
..klck........klck
..ktgkkkkkkkkkktgk
..kwwwwwwwwwwwwwik
.kiillllllllllllilk
kwiikkkkkkkkkkkkilbk
kwikddddddddddddklbk
kwikddwwddddwwddklbk
kwikddccddddccddklbk
kikdppddkddkddppdklk
kikdddddkkkkdddddkbk
klbkkkkkkkkkkkkkkbdk
.kblwwwwwwwwwwwwlbk
..kkkkkkkkkkkkkkkk
.kwwkiiiiiiiiiikwwk
.klbkiiktttkilbkblk
..kkkiilktkilbbkkk
....kbbbbbbbbbbk
...kwwikkkkkliibk
...kbbbk...kbbbdk
....kkk.....kkkk`, "cr-helper", 22, 44);
  const chick = sprite(`
.....kk.k
....koyyk
..kkkyyykkk
.kwwyyyyyyok
kyyyyyyyyyyok
kyykyyyykyyok
kyykyrrykyyok
kppyyooyyppok
.kyyyyyyyyok
..koooooook
...kkkkkkk
....rr.rr`, "cr-chick", 13);
  return `<svg class="cr-racks" aria-hidden="true" shape-rendering="crispEdges" preserveAspectRatio="xMaxYMid meet" viewBox="0 0 210 85">
    ${waterfront()}${cabinets}
    <g transform="translate(113 9)">${chick}</g>
    <path fill="#f34866" d="M128 8h2v1h1V8h2v1h1v2h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1V9h1Z"/>
    <path fill="#85b9ef" d="M160 75h40v3h-40Z"/>
    <g transform="translate(167 32)">${pet}</g>
    <path fill="#ff9e24" d="M178 24h2v3h3v2h-3v3h-2v-3h-3v-2h3Z M203 28h2v2h2v2h-2v2h-2v-2h-2v-2h2Z"/>
    </svg>`;
}
