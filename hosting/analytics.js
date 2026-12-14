// only fixed categories reach d1. never store urls, headers or identifiers.
function source(referrer) {
  if (!referrer) return "direct";
  const host = referrer.hostname;
  const from = domain => host === domain || host.endsWith("." + domain);
  if (from("playthe6ix.com") || from("opencitystreets.com")) return "internal";
  if (from("t.co") || from("twitter.com") || from("x.com")) return "x";
  if (from("linkedin.com") || from("lnkd.in") || host === "com.linkedin.android") return "linkedin";
  if (from("google.com") || from("google.ca")) return "google";
  if (from("instagram.com")) return "instagram";
  if (from("github.com")) return "github";
  return "other";
}

function country(request) {
  const code = request.cf?.country;
  return /^[A-Z]{2}$/.test(code) ? code : "XX";
}

function skip(request) {
  return request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1" ||
    request.cf?.botManagement?.verifiedBot;
}

// keep analytics off the critical path, even if a binding is unavailable.
async function increment(db, sql, ...keys) {
  try {
    await db.prepare(sql).bind(...keys).run();
  } catch {
    console.warn("aggregate traffic counter unavailable");
  }
}

const citySQL = `INSERT INTO city_activity (hour, event, world, country)
  VALUES (unixepoch() / 3600 * 3600, ?, ?, ?)
  ON CONFLICT (hour, event, world, country) DO UPDATE SET total = total + 1`;
const siteSQL = `INSERT INTO site_activity (hour, site, country, source)
  VALUES (unixepoch() / 3600 * 3600, ?, ?, ?)
  ON CONFLICT (hour, site, country, source) DO UPDATE SET total = total + 1`;

export function navigation(request, env, ctx, site, world) {
  const h = request.headers;
  if (!ctx || request.method !== "GET" || skip(request) || h.get("Sec-Fetch-Mode") !== "navigate" ||
      h.get("Sec-Fetch-Dest") !== "document" || /prefetch|prerender/i.test([h.get("Purpose"), h.get("Sec-Purpose")].join(" "))) return;
  const raw = h.get("Referer");
  const referrer = raw && URL.canParse(raw) ? new URL(raw) : null;
  if (!world) {
    ctx.waitUntil(increment(env.PLAYERS, siteSQL, site, country(request), source(referrer)));
    return;
  }
  // only count play links on this homepage, never auth returns or mode changes.
  if (referrer?.origin !== new URL(request.url).origin || !["/", "/index.html"].includes(referrer.pathname)) return;
  ctx.waitUntil(increment(env.PLAYERS, citySQL, site + "_select", world, country(request)));
}

export function launch(request, env, ctx, world) {
  if (ctx && !skip(request)) ctx.waitUntil(increment(env.PLAYERS, citySQL, "launch", world, country(request)));
}
