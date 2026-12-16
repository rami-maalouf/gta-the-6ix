import { marks } from "./georgian-marks.js";

// In atlas order. Sources and ownership notes in scene/georgian-portfolio.md.
const active = [
  "Aera",
  "Alida",
  "Ambience Healthcare",
  "Bedrock Robotics",
  "Bidgely",
  "Chainguard",
  "Clerk",
  "ClickUp",
  "Coder",
  "ContentStack",
  "Cority",
  "Cyera",
  "Darrow",
  "DefenseStorm",
  "Devo",
  "Disco",
  "Dominion Dynamics",
  "EON",
  "eSentire",
  "Expo",
  "FlashPoint",
  "Fractile",
  "FreshBooks",
  "Glooko",
  "Gravie",
  "IEX",
  "Island",
  "Kepler Communications",
  "OpenWeb",
  "OysterHR",
  "Path Robotics",
  "PolyAI",
  "Render",
  "Replit",
  "Savana",
  "Shipwell",
  "SPINS",
  "Strivr",
  "Sublime Security",
  "Supabase",
  "SurrealDB",
  "Tealium",
  "Tenstorrent",
  "Top Hat",
  "Total Expert",
  "TraceLink",
  "TrackTik",
  "Tractable",
  "Trinsic",
  "True Fit",
  "Trusona",
  "Vention",
  "Xanadu",
  "You.com",
];

const exited = [
  "Armis",
  "Beam Benefits",
  "Bluecore",
  "Chorus.ai",
  "Dagster Labs",
  "DataCandy",
  "eSignLive",
  "Fiix",
  "Finxact",
  "Forty First Parameter",
  "influitive",
  "integrate.ai",
  "Kinnser",
  "Kony",
  "Noname",
  "OpCity",
  "Polar",
  "PrecisionLender",
  "RazorSight",
  "Reonomy",
  "RiskIQ",
  "Ritual",
  "ScribbleLive",
  "SentientScience",
  "Shopify",
  "Siemplify",
  "Signpost",
  "Stratifyd",
  "Syncsort",
  "TeamBuy.ca",
  "Terapeak",
  "TurnItIn",
  "Welltok",
  "WorkFusion",
];

// Full company artwork occupies an entire cell, small icons use its centre.
const icons = new Set([
  "Alida",
  "ContentStack",
  "DefenseStorm",
  "IEX",
  "OpenWeb",
  "Top Hat",
  "TraceLink",
  "TrackTik",
  "Tractable",
  "Trinsic",
  "True Fit",
  "Bluecore",
  "DataCandy",
  "Finxact",
  "Kony",
  "PrecisionLender",
  "Reonomy",
  "RiskIQ",
  "Ritual",
  "Stratifyd",
  "WorkFusion",
]);

// These companies publish white or pale artwork intended for dark surfaces.
const reverse = new Set([
  "Dagster Labs",
  "Devo",
  "Fractile",
  "Path Robotics",
  "Savana",
  "SentientScience",
  "Signpost",
  "SurrealDB",
  "Vention",
  "integrate.ai",
  "Darrow",
  "Strivr",
  "Dominion Dynamics",
  "Gravie",
]);

// Recent is a separate filter. Dagster Labs appears under both Recent and Exits.
const recent = new Set([
  "Ambience Healthcare",
  "Bedrock Robotics",
  "Chainguard",
  "Clerk",
  "Coder",
  "Cyera",
  "Darrow",
  "Dominion Dynamics",
  "EON",
  "Expo",
  "Fractile",
  "Island",
  "Kepler Communications",
  "Path Robotics",
  "PolyAI",
  "Render",
  "Replit",
  "Sublime Security",
  "Supabase",
  "SurrealDB",
  "Tenstorrent",
  "You.com",
  "Dagster Labs",
]);

export const portfolio = [active, exited].flatMap((group) =>
  group.map((name) => ({ name, exited: group === exited, recent: recent.has(name) })),
);

export async function loadPortfolioAtlas() {
  const atlas = new Image();
  atlas.src = new URL("georgian-portfolio.webp", import.meta.url);
  try {
    await atlas.decode();
    return atlas.naturalWidth === 2816 && atlas.naturalHeight === 928 ? atlas : null;
  } catch {
    // The directory and vector marks remain available if the texture is missing.
    return null;
  }
}

function drawMark(ctx, [w, h, paths], x, y, scale) {
  ctx.save();
  ctx.translate(x - (w * scale) / 2, y - (h * scale) / 2);
  ctx.scale(scale, scale);
  for (const [paint, path, transform] of paths) {
    if (Array.isArray(paint)) {
      const [start, end, ...stops] = paint;
      const gradient = ctx.createLinearGradient(0, start, 0, end);
      for (const [offset, color] of stops) gradient.addColorStop(offset, color);
      ctx.fillStyle = gradient;
    } else ctx.fillStyle = paint;
    if (transform) {
      ctx.save();
      ctx.transform(...transform);
    }
    ctx.fill(new Path2D(path));
    if (transform) ctx.restore();
  }
  ctx.restore();
}

// A single offline texture with 11 columns and 8 rows. Fit longer names
// across two lines rather than squashing the lettering into a narrow tile.
export function drawPortfolio(ctx, x = 0, y = 0, width = 2816, height = 928, atlas = null) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / 2816, height / 928);
  ctx.fillStyle = "#d0cdc5";
  ctx.fillRect(0, 0, 2816, 928);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  portfolio.forEach(({ name }, index) => {
    const cx = (index % 11) * 256 + 128;
    const cy = Math.floor(index / 11) * 116 + 58;
    ctx.fillStyle = atlas && reverse.has(name) ? "#152338" : "#fffefa";
    ctx.fillRect(cx - 127, cy - 57, 254, 114);
    const mark = marks[name];
    if (mark && mark[0] > mark[1]) {
      drawMark(ctx, mark, cx, cy, 164 / mark[0]);
      return;
    }
    if (atlas && !mark && !icons.has(name)) {
      ctx.drawImage(atlas, cx - 128, cy - 58, 256, 116, cx - 128, cy - 58, 256, 116);
      return;
    }
    const lines = name.length > 12 && name.includes(" ") ? name.split(" ") : [name];
    const hasIcon = atlas && !mark;
    const size = lines.length > 1 ? 22 : hasIcon ? 26 : 30;
    ctx.font = "600 " + size + "px Arial, sans-serif";
    ctx.fillStyle = "#192c38";
    let center = cx;
    if (mark || hasIcon) {
      const text = Math.min(165, Math.max(...lines.map((line) => ctx.measureText(line).width)));
      const iconX = cx - (text + 12) / 2;
      if (mark) drawMark(ctx, mark, iconX, cy, 36 / mark[0]);
      else ctx.drawImage(atlas, cx - 32, cy - 32, 64, 64, iconX - 22, cy - 22, 44, 44);
      center += 27;
    }
    lines.forEach((line, i) => {
      ctx.fillText(line, center, cy + 2 + (i - (lines.length - 1) / 2) * 29, mark || hasIcon ? 165 : 224);
    });
  });
  ctx.restore();
}
