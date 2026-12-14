import { currentPlayer } from "./accounts.js";
import { regions } from "./worlds.js";

const headers = { "Cache-Control": "private, no-store" };
const deny = (status, extra) => new Response(null, { status, headers: { ...headers, ...extra } });

export async function isSubscribed(db, playerId, city) {
  const row = await db.prepare("SELECT 1 FROM multiplayer_notifications WHERE player_id = ? AND city = ?")
    .bind(playerId, city).first();
  return Boolean(row);
}

export async function multiplayerNotifications(request, env) {
  if (request.method !== "POST") return deny(405, { Allow: "POST" });
  const url = new URL(request.url);
  if (url.search || request.headers.get("Origin") !== url.origin) return deny(403);
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") return deny(415);
  const size = Number(request.headers.get("Content-Length"));
  if (!Number.isSafeInteger(size) || size < 1 || size > 128) return deny(413);
  const body = await request.json().catch(() => null);
  if (typeof body?.city !== "string" || !Object.hasOwn(regions, body.city) ||
      typeof body.subscribed !== "boolean" || Object.keys(body).length !== 2) return deny(400);

  try {
    const player = await currentPlayer(request, env);
    if (!player) return deny(401);
    if (!(await env.MULTIPLAYER_REQUESTS.limit({ key: player.id })).success) return deny(429, { "Retry-After": "60" });

    // retries preserve the original consent time. withdrawing removes only this city's row.
    const sql = body.subscribed
      ? `INSERT INTO multiplayer_notifications (player_id, city, consent_version) VALUES (?, ?, 1)
         ON CONFLICT(player_id, city) DO NOTHING`
      : "DELETE FROM multiplayer_notifications WHERE player_id = ? AND city = ?";
    const result = await env.PLAYERS.prepare(sql).bind(player.id, body.city).run();
    if (!result.success) return deny(503);
    return Response.json({ subscribed: body.subscribed }, { headers });
  } catch {
    return deny(503);
  }
}
