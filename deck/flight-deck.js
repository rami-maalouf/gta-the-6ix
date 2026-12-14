import { flightAirline } from "./airlines.js";
import { mobile } from "./mobile.js";
import { place } from "./location.js";
import { tapKey } from "./drive-controls.js";
import { createFlightSpeed, rates } from "./flight-speed.js";
import { projectSkid } from "./crash-projection.js";
// the flight resource owns all motion. these instruments only read its published state.

const heading = (angle) => ((Math.round((angle * 180) / Math.PI + 90) % 360) + 360) % 360;
const bearing = (angle) => String(heading(angle) || 360).padStart(3, "0") + "°";

export function flightPose(raw, runways, previous) {
  if (!raw) return null;
  const fields = raw.split(",").map(Number);
  if (fields.length !== (fields[9] === 5 ? 20 : 16) || !fields.every(Number.isFinite)) return null;
  const [
    x,
    y,
    z,
    heading,
    pitch,
    bank,
    speed,
    throttle,
    verticalSpeed,
    state,
    turnback,
    type,
    runway,
    gear,
    rate,
    maxRate,
    skidX,
    skidZ,
    water,
    impactSpeed,
  ] = fields;
  const pose = {
    x,
    y,
    z,
    heading,
    pitch,
    bank,
    speed,
    throttle,
    verticalSpeed,
    state,
    turnback,
    jet: type === 1,
    runway,
    gear,
    rate,
    maxRate,
    canFastForward: rate < maxRate,
    airport: runways?.[runway]?.code ?? (type === 1 ? "YYZ" : "YTZ"),
  };
  if (state === 5) Object.assign(pose, { skidX, skidZ, water: water === 1, impactSpeed });
  pose.airline = flightAirline(pose.airport, pose, previous);
  return pose;
}

export function createInstruments(view, signal) {
  const box = document.createElement("div");
  box.className = "flight-deck";
  box.innerHTML = `
    <div class="service" title="Simulated airline service"><div><strong></strong><span></span></div><small></small></div>
    <div class="flight-bearing"><span class="compass"></span><strong></strong></div>
    <span class="gear-state"></span>
    <div class="flight-data">
      <div><span>Airspeed</span><strong class="airspeed"></strong> km/h</div>
      <div><span>Altitude</span><strong class="altitude"></strong> m</div>
      <div class="power"><span>Throttle</span><strong></strong>%</div>
      <div class="power-bar"><i></i></div>
    </div>
    <div class="flight-message" role="status"><strong></strong><span></span></div>
    <div class="flight-help"><span><b>W S</b> Throttle</span><span><b>A D</b> Bank</span><span><b>↑ ↓</b> Pitch</span><span><b>Space</b> Brake</span><span><b>C</b> Camera</span></div>`;
  view.append(box);
  const speed = createFlightSpeed(box, signal, (rate) => {
    tapKey(view.parentElement, "Digit" + (rates.indexOf(rate) + 1));
  });
  const find = (s) => box.querySelector(s);
  const airspeed = find(".airspeed"),
    altitude = find(".altitude"),
    throttle = find(".power strong");
  const compass = find(".flight-bearing strong"),
    card = find(".compass"),
    power = find(".power-bar i");
  const title = find(".flight-message strong"),
    hint = find(".flight-message span");
  const touch = matchMedia("(pointer:coarse)");
  const set = (el, value) => {
    if (el.textContent !== value) el.textContent = value;
  };
  function notice(text, detail = "") {
    set(title, text);
    set(hint, detail);
  }
  const service = find(".service");
  const wheels = find(".gear-state");
  let strips,
    arriving = false,
    previous;
  function render(p) {
    speed(p);
    if (!p) {
      previous = null;
      return;
    }
    const pad = view.dataset.controls === "pad";
    const phone = view.dataset.controls === "phone";
    const powerHint = phone ? "Slide throttle up" : pad ? "Hold RT / R2" : null;
    // Keep the changing estimate outside the live status announcement.
    if (p.state === 5 && p.speed > 0) {
      set(wheels, "Est. slide remaining " + Math.ceil(projectSkid(p).distance) + " m");
    } else {
      set(wheels, p.gear >= 0.5 ? "Gear down" : "Gear up");
    }
    const strip = strips[p.runway];
    const { along, cross, aligned } = positionOnStrip(p, strip);
    const inbound = aligned && Math.abs(cross) < 90;
    if (!previous || previous.jet !== p.jet || p.state === 0) arriving = false;
    if (p.state === 2 && along < 0 && inbound && p.y < 110 && p.verticalSpeed < 0) arriving = true;
    if (p.state === 4) arriving = true;
    const site = strip.code;
    const runway = strip.name.split("/")[0];
    const coastal = inbound && p.state === 2 && p.y < 530 && place.approachView?.(runway, -along);
    const scheduled = site === (p.jet ? "YYZ" : "YTZ");
    const number = p.jet ? (arriving ? "AC 403" : "AC 402") : arriving ? "PD 2458" : "PD 2457";
    const { short, name, model } = p.airline;
    set(service.querySelector("strong"), scheduled ? number : short);
    if (previous?.airline !== p.airline) service.title = name + " · " + model;
    previous = p;
    set(
      service.querySelector("span"),
      scheduled
        ? arriving
          ? "YUL → " + site
          : site + " → YUL"
        : coastal
          ? site + " · Runway " + runway
          : site + " · Free flight",
    );
    set(service.querySelector("small"), place.regional ? model + " · " + strip.name : name + " · " + model);
    const direction = heading(p.heading);
    set(airspeed, String(Math.round(p.speed * 3.6)));
    set(altitude, String(Math.max(0, Math.round(p.y))));
    set(throttle, String(Math.round(p.throttle * 100)));
    power.style.transform = "scaleX(" + p.throttle + ")";
    set(compass, bearing(p.heading));
    set(card, ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(direction / 45) % 8]);
    box.dataset.state = p.state;
    if (p.state === 5)
      return notice(
        "Crash",
        pad
          ? "D-pad down to reset"
          : phone || touch.matches
            ? "Tap Reset to fly again"
            : "Press X to return to the runway",
      );
    if (p.state === 4 && p.throttle < 0.05)
      return notice(
        "Touchdown",
        p.speed > 0
          ? "Brake to a stop"
          : place.regional
            ? "Street to exit at the terminal"
            : "Ready to take off again",
      );
    if (p.state === 3)
      return notice(
        "Stall",
        powerHint || (touch.matches ? "Push up on the stick to add power" : "Hold W to recover airspeed"),
      );
    if (p.turnback) return notice("Turning back", "Edge of flight area");
    if (p.state === 0)
      return notice(
        strip.airport + " · " + runway,
        (powerHint || (touch.matches ? "Push the stick up" : "Hold W")) + " to take off",
      );
    if (p.state === 1 || p.state === 4)
      return notice(
        "Takeoff",
        p.throttle < 0.6 ? "Increase throttle" : p.jet ? "Liftoff at 256 km/h" : "Liftoff at 209 km/h",
      );
    if (coastal && p.y >= 140 && p.verticalSpeed < 0) return notice(place.city + " coast", coastal);
    const approaching =
      along < 220 && inbound && p.y < 140 && (p.verticalSpeed < 0 || (coastal && p.verticalSpeed === 0));
    if (approaching)
      return notice(
        "Final approach · " + runway,
        pad
          ? "Hold B / Circle through touchdown"
          : phone || touch.matches
            ? "Hold Brake through touchdown"
            : "Hold Space through touchdown",
      );
    if (p.y >= (place.regional ? 7999 : 1599))
      return notice("Altitude limit", place.regional ? "8,000 m" : "1,600 m");
    if (p.y < 95 && !inbound && p.x < 510)
      return notice(
        "Low altitude",
        powerHint ? "Pull back to climb" : touch.matches ? "Climb to clear the skyline" : "Hold ↑ to climb",
      );
    if (p.y > 20 && p.y < 95 && inbound && p.verticalSpeed > 0)
      return notice(
        "Climbing",
        touch.matches || powerHint ? "Use the stick to bank" : "Use ↑ ↓ to adjust pitch",
      );

    notice("");
  }
  render.setAirports = (sites) => {
    strips = sites.flatMap((s) =>
      s.runways.map((r) => ({
        ...r,
        code: s.code,
        airport: place.regional ? s.code : s.code === "YTZ" ? "Billy Bishop" : "Pearson",
      })),
    );
  };
  return render;
}

function positionOnStrip(p, { points: [[x, z], [x2, z2]] }) {
  const len = Math.hypot(x2 - x, z2 - z),
    dx = (x2 - x) / len,
    dz = (z2 - z) / len;
  return {
    along: (p.x - x) * dx + (p.z - z) * dz,
    cross: (p.z - z) * dx - (p.x - x) * dz,
    aligned: Math.sin(p.heading) * dx - Math.cos(p.heading) * dz > 0.92,
  };
}

export const flightBounds = [-14400, -8800, 8600, 25700];

// the full chart shows the flight boundary. the inset follows the aircraft.
export function flightChart(button, atlas, bounds, region) {
  const canvas = button.querySelector("canvas"),
    ctx = canvas.getContext("2d");
  const address = button.querySelector(".street");
  const [north, east, south, west] = bounds;
  const [airNorth, airEast, airSouth, airWest] = flightBounds;
  const airWidth = airWest - airEast,
    airHeight = airSouth - airNorth;
  const map = document.createElement("canvas");
  const density = mobile ? 0.04 : 0.1;
  map.width = Math.round(airWidth * density);
  map.height = Math.round(airHeight * density);
  const g = map.getContext("2d");
  g.scale(density, density);
  g.fillStyle = "#174968";
  g.fillRect(0, 0, airWidth, airHeight);
  const tileWidth = (region.width * region.step) / region.tiles.length;
  region.tiles.forEach((t, i) =>
    g.drawImage(
      t.image,
      airWest - region.west + tileWidth * i,
      region.north - airNorth,
      tileWidth,
      region.height * region.step,
    ),
  );
  g.fillStyle = "#081a32ad";
  g.fillRect(0, 0, airWidth, airHeight);
  g.drawImage(atlas, airWest - west, north - airNorth, west - east, south - north);
  for (const site of region.airports) {
    g.beginPath();
    for (const [x, z] of site.outline) g.lineTo(airWest - z, x - airNorth);
    g.fillStyle = "#294e51";
    g.fill();
    for (const strip of site.runways) {
      const [[x, z], [x2, z2]] = strip.points;
      const l = Math.hypot(x - x2, z - z2);
      const a = (z - z2) / l,
        b = (x2 - x) / l;
      g.lineWidth = 11;
      g.strokeStyle = "#e5b96c";
      g.setLineDash([75, 64]);
      g.beginPath();
      g.moveTo(airWest - z - a * 1600, x - airNorth - b * 1600);
      g.lineTo(airWest - z2 + a * 500, x2 - airNorth + b * 500);
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = strip.width;
      g.strokeStyle = "#eef4ee";
      g.beginPath();
      g.moveTo(airWest - z, x - airNorth);
      g.lineTo(airWest - z2, x2 - airNorth);
      g.stroke();
    }
  }
  const glyph = new Path2D(
    "M0 -12 Q2 -12 2 -4 L11 1 L11 4 L2 2 L1.5 8 L5 10 L5 12 L0 11 L-5 12 L-5 10 L-1.5 8 L-2 2 L-11 4 L-11 1 L-2 -4 Q-2 -12 0 -12",
  );
  let last;
  return (p, force, explorer) => {
    const full = button.ariaExpanded === "true",
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const camera = full ? explorer?.camera : null,
      revision = full ? explorer?.revision : null;
    if (
      !force &&
      revision === last?.revision &&
      last &&
      last.full === full &&
      last.w === w &&
      last.h === h &&
      Math.hypot(p.x - last.x, p.z - last.z) < 2 &&
      Math.abs(p.heading - last.heading) < 0.01
    )
      return;
    last = { ...p, w, h, full, revision };
    const dpr = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const scale = camera
      ? camera.scale
      : full
        ? Math.min((w - 14) / airWidth, (h - 14) / airHeight)
        : w / (p.y > 190 ? 10500 : p.jet ? 7100 : 4100);
    const left = camera
      ? camera.X(airWest)
      : full
        ? (w - airWidth * scale) / 2
        : w / 2 - (airWest - p.z) * scale;
    const top = camera
      ? camera.Y(airNorth)
      : full
        ? (h - airHeight * scale) / 2
        : h / 2 - (p.x - airNorth) * scale;
    const X = (z) => left + (airWest - z) * scale,
      Y = (x) => top + (x - airNorth) * scale;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0c1725";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(map, left, top, airWidth * scale, airHeight * scale);
    if (camera) ctx.drawImage(atlas, X(west), Y(north), (west - east) * scale, (south - north) * scale);
    ctx.strokeStyle = "#eabb73";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, airWidth * scale, airHeight * scale);
    ctx.setLineDash([]);
    ctx.font = "600 12px system-ui";
    ctx.textAlign = "center";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#0c1725";
    function label(text, x, y) {
      ctx.strokeText(text, x, y);
      ctx.fillStyle = "#f9fafc";
      ctx.fillText(text, x, y);
    }
    if (full) {
      for (const {
        tower: [x, z],
        code,
      } of region.airports) {
        ctx.beginPath();
        ctx.arc(X(z), Y(x), 4, 0, Math.PI * 2);
        ctx.fillStyle = "#7dffe2";
        ctx.fill();
        label(
          code + (w > 540 ? (code === "YTZ" ? " · Billy Bishop" : " · Pearson") : ""),
          X(z),
          Y(x) + (code === "YTZ" ? 36 : -26),
        );
      }
      label("CN Tower", X(-357), Y(-209) - 10);
    }
    ctx.save();
    ctx.translate(X(p.z), Y(p.x));
    ctx.rotate(p.heading + Math.PI / 2);
    ctx.lineJoin = "round";
    ctx.stroke(glyph);
    ctx.fillStyle = "#75ffda";
    ctx.fill(glyph);
    ctx.restore();
    if (camera) explorer.paint(ctx);
    else label("N", w - 19, 24);
    if (full) label("Simulated traffic", w / 2, h - 24);
    const site = region.airports[p.runway >= 2 ? 1 : 0];
    const runway = site.runways[p.runway >= 2 ? p.runway - 2 : p.runway];
    const [[a, b], [c, d]] = runway.points;
    const dx = (a + c) / 2 - p.x,
      dz = (b + d) / 2 - p.z;
    const dist = Math.hypot(dx, dz);
    const title =
      site.code +
      " · " +
      (dist < Math.hypot(a - c, b - d) / 2 + 100
        ? "RWY " + runway.name.split("/")[0]
        : bearing(Math.atan2(dx, -dz)) + " " + (dist / 1000).toFixed(1) + " km");
    if (address.textContent !== title) address.textContent = title;
  };
}
