import { cityWaitlist } from "../city-waitlist.js";
import { navigation } from "../analytics.js";
import { acceptProfile, gameLink, gameOrigin, hubPlayer } from "../hub-profile.js";

const repository = "https://github.com/rami-maalouf/open-city-streets";
const links = new Map([
  ["/github", repository],
  ["/contribute", repository + "/blob/main/CONTRIBUTING.md"],
]);
const files = new Set(["/index.html", "/styles.css", "/app.js", "/globe.js", "/media/three-license.txt", "/cities.js", "/favicon.svg", "/robots.txt"]);
const media = /^\/media\/(?:[\w-]+\/)*[\w-]+\.(?:avif|jpe?g|png|svg|webp|mp4|webm|vtt)$/;
const fonts = /^\/fonts\/(?:[\w-]+\/)*(?:[\w-]+\.woff2|(?:[\w-]+-license|OFL)\.txt)$/;
const assetHeaders = scriptSources => ({
  "Content-Security-Policy": [
    "default-src 'none'", "script-src " + scriptSources, "style-src 'self'", "font-src 'self'",
    "img-src 'self'", "media-src 'self' https://playthe6ix.com", "connect-src 'self'",
    "form-action 'self'", "frame-ancestors 'none'", "base-uri 'none'",
  ].join("; "),
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
});
const headers = assetHeaders("'self'");
const pageHeaders = assetHeaders("'self' https://static.cloudflareinsights.com");
const privateHeaders = { ...headers, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const deny = status => new Response(null, { status, headers: privateHeaders });

async function serveAsset(request, env, url) {
  if (url.pathname === "/") url.pathname = "/index.html";
  // check the original name against the allowlist, but only fetch the exact
  // staged filename. an invented hash must never alias a mutable response.
  const path = url.pathname.replace(/\.[a-f0-9]{24}(?=\.(?:css|js|svg|webp|woff2|vtt)$)/, "");
  if (!files.has(path) && !media.test(path) && !fonts.test(path)) return deny(404);
  url.search = "";
  const conditional = new Headers();
  for (const key of ["Range", "If-Range", "If-None-Match", "If-Modified-Since"]) {
    if (request.headers.has(key)) conditional.set(key, request.headers.get(key));
  }
  const asset = await env.ASSETS.fetch(url, { method: request.method, headers: conditional });
  if (!asset.ok && asset.status !== 304) return deny(asset.status >= 500 ? 503 : 404);
  const response = new Response(request.method === "HEAD" ? null : asset.body, asset);
  const policy = path === "/index.html" ? pageHeaders : headers;
  for (const [key, value] of Object.entries(policy)) response.headers.set(key, value);
  const cache = path === url.pathname ? "public, no-cache" : "public, max-age=31536000, immutable";
  response.headers.set("Cache-Control", /\.(?:mp4|webm)$/.test(path) ? cache + ", no-transform" : cache);
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const read = request.method === "GET" || request.method === "HEAD";
    const www = url.hostname === "www.opencitystreets.com";
    if (www || (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
      if (!read) return deny(403);
      url.protocol = "https:";
      if (www) {
        url.hostname = "opencitystreets.com";
        url.port = "";
      }
      return Response.redirect(url, 308);
    }
    try {
      if (url.pathname === "/api/player") return await hubPlayer(request, env);
      if (url.pathname === "/account/link") return await acceptProfile(request, env);
      if (url.pathname === "/api/cities") return await cityWaitlist(request, env, privateHeaders);
      if (!read) return deny(404);
      const path = url.pathname.replace(/\/$/, "");
      if (links.has(path)) return Response.redirect(links.get(path), 302);
      const next = gameLink(path);
      if (next) {
        if (path !== "/account") navigation(request, env, ctx, "hub", path.slice(1));
        return Response.redirect(gameOrigin(url, env) + "/account/?next=" + encodeURIComponent(next), 302);
      }
      const response = await serveAsset(request, env, url);
      if (url.pathname === "/index.html" && (response.ok || response.status === 304)) navigation(request, env, ctx, "hub");
      return response;
    } catch {
      return deny(503);
    }
  },
};
