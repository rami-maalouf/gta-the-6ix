// use the same runway endpoints and aircraft limits as logic/src/flight.rs.
export function runwayGeometry(sites) {
  return sites.flatMap((site) =>
    site.runways.map(({ name, width, points: [[x, z], [u, v]] }) => {
      const length = Math.hypot(u - x, v - z);
      const [start, end] = name.split("/");
      return {
        code: site.code,
        name,
        start,
        end,
        width,
        length,
        x,
        z,
        dx: (u - x) / length,
        dz: (v - z) / length,
      };
    }),
  );
}

// positive cross-track distance is to the pilot's right, including on the reciprocal end.
export function runwayTrack(p, strip) {
  const { x, z, dx, dz, length } = strip;
  const along = (p.x - x) * dx + (p.z - z) * dz;
  const cross = (p.z - z) * dx - (p.x - x) * dz;
  const alignment = Math.sin(p.heading) * dx - Math.cos(p.heading) * dz;
  const drift = -Math.cos(p.heading) * dx - Math.sin(p.heading) * dz;
  const reverse = alignment < 0;
  return {
    strip,
    runway: reverse ? strip.end : strip.start,
    along: reverse ? length - along : along,
    cross: reverse ? -cross : cross,
    alignment: Math.abs(alignment),
    drift: reverse ? -drift : drift,
  };
}

export function finalApproach(p, strips) {
  if (p.state !== 2 || p.turnback || p.y <= 0 || p.y >= 140 || p.verticalSpeed > 0) return;
  let best,
    score = Infinity;
  for (const strip of strips) {
    if (strip.length < (p.jet ? 1700 : 1000)) continue;
    const track = runwayTrack(p, strip);
    const { along, cross, alignment } = track;
    if (alignment < 0.92 || along < -2700 || along > strip.length || Math.abs(cross) > 140) continue;
    const distance = Math.abs(cross) + (1 - alignment) * 1000 + Math.abs(along) * 0.02;
    if (distance < score) {
      best = track;
      score = distance;
    }
  }
  if (!best) return;
  return { ...best, cue: correction(p, best) };
}

function correction(p, { strip, along, cross, alignment, drift }) {
  // project the assisted three-degree glide. allow for the existing sink rate
  // settling and the extra distance flown during the last ten metres of flare.
  const response = p.jet ? 1.45 : 2;
  const slope = Math.tan(Math.PI / 60);
  const settling = (p.verticalSpeed + p.speed * slope) / response;
  // from 10 m the assisted dash travels about 284 m and the jet 266 m,
  // compared with 191 m on a straight glide. taper that allowance to zero.
  const flare = p.jet ? 75 : 93;
  const glide = Math.max(0, p.y / slope + Math.min(1, p.y / 10) * (flare + settling / slope));
  // steering neutralizes bank gradually. account for the remaining turn so
  // the correction disappears as the pilot rolls out on target.
  const turn = (9.81 * Math.tan(p.bank)) / (response * p.speed);
  const course = Math.atan2(drift, alignment) + turn;
  const touchdown = along + glide * Math.cos(course);
  const offset = cross + glide * Math.sin(course);
  const approachSpeed = p.jet ? 69 : 60;
  const decel = p.jet ? 4.1 : 4.8;
  const contactSpeed = Math.max(approachSpeed, p.speed - (decel * glide) / p.speed);
  const stop = touchdown + (contactSpeed * contactSpeed) / (2 * decel);
  if (stop > strip.length || contactSpeed >= approachSpeed + 12) return "around";
  // once flaring, avoid last-second steering advice for a safe off-centre landing.
  if (p.y < 10) {
    const miss = Math.abs(offset) > strip.width / 2 || touchdown < 0 || alignment <= 0.97;
    if (miss || p.verticalSpeed <= -5 || (p.y < 2 && Math.abs(p.bank) >= 0.17)) return "around";
  } else {
    if (touchdown < 70) return "low";
    if (Math.abs(offset) > strip.width * 0.4) return offset > 0 ? "left" : "right";
    if (Math.cos(course) <= 0.97) return course > 0 ? "left" : "right";
  }
  if (p.speed >= approachSpeed + 12) return "fast";
  if (touchdown > 550) return "high";
  return "glide";
}

export function approachPrompt({ runway, cue }, controls) {
  const pad = controls === "pad";
  const keys = controls === "keys";
  const brake = pad ? "B / Circle" : keys ? "Space" : "Brake";
  if (cue === "around")
    return [
      "Go around · " + runway,
      keys ? "Release Space · W + ↑" : "Release " + brake + " · Power up and climb",
    ];
  if (cue === "low") return ["Too low · " + runway, "Release " + brake + " to level off"];
  if (cue === "left" || cue === "right") {
    const action = keys ? "Tap " + (cue === "left" ? "A" : "D") + " to bank " : "Nudge ";
    return ["Line up · " + runway, action + cue];
  }
  if (cue === "fast") return ["Too fast · " + runway, "Hold " + brake + " to slow down"];
  if (cue === "high") return ["High · " + runway, "Hold " + brake + " to descend"];
  return ["Final approach · " + runway, "Hold " + brake + " through touchdown"];
}
