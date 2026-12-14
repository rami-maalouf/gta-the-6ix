# Open City Streets and The 6ix

## Choose a local preview

For design and frontend work, run just the site you’re changing. All previews use [Bun](https://bun.sh/). The Worker previews also need [Node.js](https://nodejs.org/) 22.19 or newer for Wrangler. The game build and deployment steps below are for testing gameplay, account integration and releases.

| Task | Local setup | What it runs |
| --- | --- | --- |
| Edit the globe, city picker or request form | [Hub on port 9182](ocs/README.md#run-locally) | A local Worker and D1 database. Play and sign-in links open the live account service. |
| Edit Toronto’s cover, map or trailer player | [Toronto on port 8790](../launch/README.md#run-locally) | A static preview. Play now points to the local game on port 8765. |
| Test sign-in, game access or multiplayer | [Game Worker on port 9180](#build-and-deploy) | All six game builds, local accounts and a simulated mailbox. |
| Test the profile across both sites | [Two Workers on ports 9190 and 9192](ocs/README.md#test-both-sites-together) | Both sites share a local database. |

Follow the [website contribution guide](../CONTRIBUTING.md#improve-the-websites) for source files and pull request checks. Keep local credentials and build output out of Git.

## Public addresses

[opencitystreets.com](https://opencitystreets.com/) runs on the [city hub Worker](ocs/worker.js). It serves the [globe and city picker](ocs/README.md#where-to-edit) and redirects players to the selected game through the shared account service. The [game Worker](worker.js) serves the [Toronto homepage](../launch/public/), accounts, controllers and all six playable cities.

[playthe6ix.com](https://playthe6ix.com/) and the [original beta address](https://the-6ix-beta.ramim66809.workers.dev/) serve the same Worker. Each hostname has its own access cookies.

The separate `the-6ix-www` Worker redirects HTTP and HTTPS requests from `www.playthe6ix.com` to the HTTPS root domain with a 308, preserving the path and query string. It has no game assets or secrets. To update only the redirect, run `bun test www/redirect.test.mjs` and `bun run deploy:www` from `hosting/`.

## Access

The landing page, trailer, multiplayer preview and privacy notice are public. [Play now](https://playthe6ix.com/play/) offers Google and a one-time email code on the same screen. Either method signs in or creates a verified driver account. Returning players with an active session go straight to the choice of **Play solo** or **Play online**. The [account page](https://playthe6ix.com/account/) offers the same choice and a sign-out link.

Solo play runs without a public drive connection. The hosted game still needs internet access to sign in and fetch assets. In **Play online**, everyone shares one Toronto. Drive or walk toward another player to meet them. Open **nearby** to see who's around you and how many people are online across the city. Traffic, collisions, races and flight stay local. The multiplayer preview uses illustrations. The trailer shows gameplay.

When stopped, open **Garage** or press **V** to pick a car and paint. Nearby players see your car and paint, including when the car is parked. The first new driver starts with a red Vector GT. The game suggests a less common finish for newcomers without a saved colour. Friends can choose matching colours. The garage remembers choices on this browser.

Map links use `/play/?start=` with one of `flight`, `yonge`, `union` or `drift`. Both sign-in methods preserve the selected start. The mode links append `online=0` or `online=1`. The Worker checks the verified session before serving either game page. A ten-minute signed cookie tied to that session speeds up asset requests. The Worker rechecks the session when the cookie expires.

## Shared accounts and city activity

[Open City Streets](ocs/README.md) sends each city link to the account service on playthe6ix.com. Toronto retains the mode chooser. The five [regional destinations](worlds.js) offer a solo launch screen at `/worlds/<slug>/`. Choosing **Play solo** adds `?online=0` and opens the game. Both Google and email verification return to an allowlisted destination. The hub receives a single-use code through a top-level form POST. The code expires after a minute. Redemption replaces it with a separate HttpOnly profile cookie. A request to `/api/player` checks the underlying session and returns only the public driver name, username and number. Deleting the session also removes linked profiles. The hub cookie cannot authorize game access.

Run `bun run world-report` from `hosting/` with production D1 access. The [read-only report](world-report.sql) returns one row per city. A verified registration counts only in the selected city. Earlier accounts and signups through the general Open City Streets account button have no attributed signup city. A player counts in each city they launch. The `signed_up_and_played_here` column counts people who both signed up and played in that city. Do not add the player counts to estimate global unique players.

The browser sends a readiness event after rendering. The Worker checks the game grant and verified session and keeps a count plus first and latest timestamps per player and city. Retries within ten seconds count once. These are game starts, independent of time spent or distance travelled. To check one driver's history privately in Cloudflare D1, substitute their public driver number for 42.

```sql
SELECT d.number, u.signup_world, w.world, w.launches,
       datetime(w.first_played_at, 'unixepoch') AS first_utc,
       datetime(w.last_played_at, 'unixepoch') AS latest_utc
FROM driver_profiles d JOIN players p ON p.id = d.player_id
JOIN user u ON u.id = p.auth_user_id
LEFT JOIN world_plays w ON w.player_id = p.id
WHERE d.number = 42 ORDER BY w.last_played_at DESC;
```

## Multiplayer launch notifications

The signed-in launch screen for each solo city offers **Notify me about multiplayer**. Choosing it requests one email when multiplayer opens in that city. **Undo** removes only that request. Launching a city never signs a player up. Toronto keeps its existing mode choices.

Apply [migration 0008](migrations/0008_multiplayer_notifications.sql) before publishing. The game Worker verifies the player, accepts only the five regional city slugs, and stores one row per player and city in D1. The table references the account without copying its email address. To count current requests, run the following from `hosting/` with production D1 access.

```sh
bun run wrangler d1 execute PLAYERS --remote --command "SELECT city, COUNT(*) AS requests FROM multiplayer_notifications GROUP BY city ORDER BY requests DESC, city"
```

Email delivery is a separate step. At launch, use only current requests for the selected city and verified, active accounts. Keep account addresses private. The existing general city waitlist is independent of these requests.

## Traffic and city choices

Use [Cloudflare Web Analytics](https://dash.cloudflare.com/?to=/:account/web-analytics) for browser visits, page views, referrals and performance on each domain. For a new deployment, [enable automatic setup](https://developers.cloudflare.com/web-analytics/get-started/) for each zone. The hub permits Cloudflare’s script on public HTML only. Authentication forms use `no-transform` and a separate script policy.

Run the private reports from `hosting/` with D1 read access. The [city report](city-report.mjs) reads the same database for both sites. It defaults to the current UTC hour and the previous 23 hours. For example, at 15:30 UTC, seven buckets cover 09:00 through 15:30 UTC. The report prints both boundaries. Add `--local` to use the game Worker’s default local D1 database.

```sh
bun run city-report 7
bun run world-report
```

| Count | What qualifies |
| --- | --- |
| Homepage loads | Successful top-level browser navigations to either homepage, including refreshes. The report groups loads by country and referral source. A missing referrer appears as `direct`. |
| `hub_select` | A navigation from the Open City Streets homepage to a city’s Play link. |
| `toronto_select` | A navigation from the Play the 6ix homepage to Play now or a Toronto starting point. |
| `launch` | The signed-in game rendered a city and the server accepted its readiness signal, with duplicate signals within ten seconds counted once. |

Selections require a same-site homepage referrer. A direct game link, hidden referrer or returning player can produce a launch without a recorded selection. Compare the counts as separate activities. Use `world-report` for distinct players per city and verified signups since city tracking began. Players can visit multiple cities.

The [hourly counters](migrations/0007_city_analytics.sql) start when the Workers are deployed. They use the country Cloudflare reports for each request (`XX` if unknown). They store no driver ID, IP, raw URL or cookie. The [collection code](analytics.js) skips prefetches, known verified bots and requests carrying DNT or Global Privacy Control. Navigation counts depend on browser fetch metadata. These totals can differ from browser beacons or account records. A counter write failure never blocks play.

## City waitlist

The [hub](https://opencitystreets.com/#request) and [Toronto homepage](https://playthe6ix.com/#request) use the same [form logic](../launch/public/cities.js) and [request handler](city-waitlist.js). Each submission requires explicit consent to launch updates for that city. No sign-in is required. The form sends no email and does not verify addresses or create accounts. Existing waitlist requests remain separate from registrations and plays.

The Worker accepts same-origin JSON at `POST /api/cities`. The private `city_waitlist` table in `PLAYERS` D1 stores the normalized email, city, city key, consent timestamp and consent version. Duplicate email and city pairs keep the original consent record. Both new and repeated submissions return an empty `204`. There is no public lookup. `CITY_REQUESTS` limits submissions to eight per minute per IP at each Cloudflare location. The waitlist stores no IP addresses.

For a quick check, [start the hub](ocs/README.md#run-locally), then open [the local form](http://127.0.0.1:9182/#request). Try an empty submission, then enter a city, a synthetic address such as `driver@example.org` and consent. Submit the same request twice. Both should succeed, leaving a single record. Run `bun test ocs/worker.test.mjs` from `hosting/` to verify duplicate handling.

Toronto’s static preview cannot save submissions. To test Toronto’s form end to end, run the [game Worker](#build-and-deploy) and visit [the local Toronto form](http://127.0.0.1:9180/#request). Both local Worker setups apply [migration 0004](migrations/0004_city_waitlist.sql).

## Historical signup records

The previous solo form is retired. The Worker no longer accepts `/signup` requests or guest cookies. New sign-ins go to Better Auth. They do not enroll players in marketing.

The Worker retains earlier registrations in a separate SQLite-backed Durable Object. Open [Cloudflare Data Studio](https://developers.cloudflare.com/durable-objects/observability/data-studio/) for the **Signups** class on the **the-6ix-beta** Worker. Select the object named `early-access`. The dashboard requires Editor access to the Worker. The app has no public signup list or address lookup.

To see the number of unique submitted addresses and how many expressed interest in updates, exclude the reserved browser test address.

```sql
SELECT COUNT(*) AS signups, COALESCE(SUM(updates_requested), 0) AS interested
FROM signups
WHERE email <> 'six-smoke-test@example.invalid';
```

Earlier entries include a normalized email address, first signup time and update preference. They expire after 365 days. These addresses are unverified and confer no account access. Verify ownership and obtain consent before sending updates.

## Driver accounts and public sessions

Better Auth uses the PLAYERS D1 binding. A verified account maps to one random game UUID in the players table. Nearby players see a chosen username or a generated name, a temporary seat ID and validated driving data. The Worker checks the session at every /drive upgrade and constructs fresh identity headers for the DRIVES object. Sign-out requests immediate removal, and sockets renew every nine minutes. The relay trusts client motion, so do not use it for ranked results.

Apply migration 0003 before deploying the username endpoints. It numbers existing drivers in signup order, then assigns a permanent driver number whenever a player is created. The public username check never reserves a name. A tab can keep a draft through Google or email sign-in. Only the signed-in player can confirm it. D1 enforces case-insensitive uniqueness and keeps the prior name if a claim loses a race. Successful changes release the old username and notify the player's socket host. An open drive refreshes the roster even when parked.

**View licence** opens a collectible card on the mode chooser. Players can save a PNG or use native file sharing on supported devices. The browser renders the card locally with the driver's public name, number, tier and Toronto membership month. No email address or account identifier appears on it.

Numbers 1 to 100 receive the black and gold Original 100 plate, 101 to 1,000 the gold Founding Driver plate, 1,001 to 10,000 the silver Early Adopter plate and later drivers the standard Resident plate. The authenticated game launch and nearby driver roster supply the same server-assigned number. Changing cars, paint or username does not change it.

### How the shared city works

The first hexadecimal digit of the server-assigned UUID routes both sign-in and sign-out to the same one of 16 socket hosts. Each admits up to 56 simultaneous drivers and replaces a previous tab for the same account. An overloaded host refuses new seats even if another host has space. These are safety bounds, not a measured capacity guarantee.

Each host batches the latest movement into 1,600 m districts. A driver subscribes to one district at a time. Overlapping edges and separate indexing for parked cars keep people visible across boundaries. Each district rebuilds its spatial grid from short leases. A separate presence object counts temporary seats and suggests paint. It receives no positions. Losing a district's in-memory state requires only the next batches to rebuild it.

New peers enter within 240 m and leave beyond 270 m. In a crowd, the nearest 31 peers on desktop or 12 on mobile take priority. The closest eight get the fastest motion updates. The browser gives the nearest visible vehicles detailed models (ten on desktop and five on mobile) and draws the rest with cheaper meshes. Pausing, entering transit, flying and replaying a race hide a driver's street position until they return.

From the game root, run `bun hosting/check-crowd.mjs 100` to test real loopback WebSockets and local Durable Objects. The optional count accepts 2 to 500. Drivers cross four districts, converge at an intersection and disperse. The check validates the final visible peers, position updates and population, and reports latency and traffic. These local tests exclude public Internet latency, real device rendering and hosted capacity. District calls and active Durable Object duration contribute to the Cloudflare bill.

### Multiplayer spending guardrails

The game pauses Toronto multiplayer when it estimates 80 million Durable Object requests or 750 hours of active socket hosts in a billing period. Drivers sharing a host share that time. At [current prices](https://developers.cloudflare.com/durable-objects/platform/pricing/), the request threshold represents $11.85 after included usage. The time threshold leaves room for district activity before the first $12.50 duration charge. [Check the thresholds and renewal day](drive-budget.js) if pricing or the subscription changes.

Each active host reports aggregate counts with its existing population update about every three seconds. The presence object persists a row per cycle in SQLite. The next cycle starts on the sixth at 00:00 UTC. The estimate starts with the deployment and excludes earlier traffic, other applications, phone controllers and district execution time. Check [Billing](https://dash.cloudflare.com/?to=/:account/billing) for actual usage and [account-wide spending limits](https://developers.cloudflare.com/billing/manage/spend-management/). The game has no billing credentials.

At the game threshold, new online links open solo at the selected starting point. Connected players keep driving in place. If the presence service stops responding, two failed reports also send active drivers to solo. Once service returns and the budget allows it, players can choose online again. A Workers pause can still interrupt sign-in and asset downloads for every city.

Run `bun test hosting/drive-budget.test.mjs hosting/drive-rooms.test.mjs` from the game root for cycle rollover and a simulated pause across hosts. Run `bun hosting/check-solo.mjs` and `bun hosting/check-solo.mjs --webkit` to check the in-game notice, reconnect behavior and sign-out using simulated sockets.

### Sign-in configuration

Run `bun run keys` for independent asset and account signing keys. Preserve both across deployments. Keep GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the ignored deployment secrets file next to the signing keys. Register `https://playthe6ix.com/api/auth/callback/google` as the OAuth redirect URI. The Worker exposes only the sign-in methods configured for the current environment.

Production uses `LOGIN_MAIL=cloudflare` to send five-minute codes from `codes@login.playthe6ix.com`. This requires the sending domain to be enabled and Cloudflare's recipient mode to be `arbitrary`. If delivery becomes restricted, set `LOGIN_MAIL` to `disabled` in `wrangler.jsonc` and redeploy to keep Google sign-in available on its own. The local dev command simulates delivery in Wrangler's local mailbox. Never use remote email bindings in local tests.

## Phone pairing

Press **K** and scan the QR code. The phone can use cellular data and skips sign-in. The QR grant is valid for two minutes and can be paired only once. Manual pairing uses `/controller/` on the same site. Sign in there if prompted, then enter the six digits from the game. Keep the game in the foreground. The local launchers still use the LAN relay.

## Gameplay trailer

Both sites play [the Toronto trailer](https://playthe6ix.com/media/trailer.mp4). Open City Streets hosts its own copy of the captions. The release uses Drake’s “Know Yourself” with the original game effects. The music and master recordings are excluded from the repository license.

Keep the approved MP4 at `.exact/launch/release/trailer.mp4` on the build machine. From `hosting/`, `bun stage.mjs --release` and `bun run deploy` require that file and check its SHA-256 against [trailer.mjs](trailer.mjs). On a new machine the approved file can be restored from the live trailer while it matches that hash. Local development without the file uses the effects-only cut. For another release, verify the picture and audio timing, update the approved digest and opening cue, then stage and deploy both sites. The source for the [hub](ocs/README.md) points to the same MP4.

## Build and deploy

This section builds the game Worker for playthe6ix.com. For opencitystreets.com, use the [hub guide](ocs/README.md#run-locally). Follow the [local game setup](../README.md#run-a-local-game) to select Exact and install the scene dependencies. From the repository root in the configured SSD environment, run the following commands.

```sh
bun exact.mjs web-build
./play-new-york --refresh --build-only
for city in sf beirut dubai calgary; do
  ./play-city "$city" --refresh --build-only
done
cd hosting
bun install --frozen-lockfile
bun run keys
bun run dev
```

The local Worker binds to loopback on port 9180. Local development uses independent signing keys in the ignored `.dev.vars`. The private deployment file `../.exact/hosting/session.json` holds both production signing keys and any Google OAuth credentials. Initial setup reuses the previous guest key if available. Never publish either file. Rotating a signing key invalidates its existing sessions.

### Map streaming and shared assets

Standalone Exact builds retain the original scene. Hosting [splits a disposable copy](spatial-pack.mjs) into a compressed base with streets, building shells, landmarks and gameplay geometry plus separately compressed 512 m cells for street and building details. [The renderer](../deck/scenery.js) follows the player, drops distant detail and cancels obsolete requests on a jump. It retains the skyline during high flight and retries failed downloads while parked. The target for resident detail is 16 MiB on mobile and 36 MiB on desktop, measured in decoded GLB bytes. Those figures exclude the core, textures, JavaScript heap and GPU allocations.

[Packing](shared-pack.mjs) groups identical files from different cities by SHA-256 and extension. The game Worker checks access both at the original path and at the shared URL. A browser can reuse validated bytes between games. Each city still owns its map, runtime entry point and saves. Keep the R2 bucket private, with no public development URL or custom domain. Retain prior versions of objects for rollback.

Normal local development serves one copy per hash from the assets binding. To test R2, run these commands in `hosting/` after staging. The local upload uses the same state as [the two-site check](ocs/README.md#test-both-sites-together). Add `--config .wrangler-r2-local.jsonc` to the game Worker command there. The bucket build omits the shared assets from its static directory, so missing objects fail the game checks.

```sh
bun upload-shared.mjs --dry-run
bun upload-shared.mjs --local open-city-streets-assets
bun verify-shared.mjs --local
```

Run `bun check-worlds.mjs` with both local Workers. It checks each map's detail downloads, a Toronto teleport, cross-city cache reuse and revocation after sign-out. Staging again invalidates both generated bucket configurations. Repeat the upload and verification before deploying a fresh build.

### Game release

For an authorized release, check the [trailer file](#gameplay-trailer) and target account first. Run from `hosting/`. The [hub deploys separately](ocs/README.md#deploy). The existing account has a private `open-city-streets-assets` bucket. On a fresh account create it once with `bun run wrangler r2 bucket create open-city-streets-assets`. Apply any outstanding D1 migrations before deploying.

The [release checks](security-ci.md) require GitHub CLI access and a clean checkout of the latest tested main commit. The following steps publish the game. Use R2 write and read access for the upload and readback, and the normal Worker deployment credentials for the last two commands. A failed verification blocks release. With one login that has both permissions, `bun run deploy` stages, uploads, verifies and deploys in sequence.

```sh
bun run security:release
bun run wrangler whoami
bun stage.mjs --release
bun upload-shared.mjs --remote open-city-streets-assets
bun verify-shared.mjs --remote
bun run wrangler deploy --dry-run --config .wrangler-r2-remote.jsonc
bun run publish:game
```

Staging builds the public allowlist from `launch/public/` and the Calgary postcard. Keep private files out of those locations. The game and controller remain behind the Worker. [Regional staging](stage-worlds.mjs) checks all five app IDs and shared runtime files before packing. Large models, MP4 clips, M4A audio and MP3 radio tracks use the Worker's byte-range handler. Each regional game loads its own assets. The phone relay and signup list have separate Durable Object bindings and migrations.

## Verification

With `bun run dev` running locally, run `bun hosting/check-accounts.mjs http://127.0.0.1:9180` from the project root. It uses synthetic addresses and simulated mail to test code entry, sessions, competing username claims, live renames in two browsers sharing a drive, and sign-out. The optional second argument saves screenshots. It never completes a real Google login.

From the repository root, run `bun test hosting/ scene/live-air.test.mjs scene/phone-relay.test.mjs`. With Chromium and WebKit installed for the Exact checkout, run `bun hosting/check.mjs http://127.0.0.1:9180` or supply the deployed HTTPS origin. Set `WEBKIT_ROOT` to the directory containing `pw_run.sh` only for a custom WebKit installation.

The browser test checks the public preview, trailer playback, media ranges and sign-in from the map. On HTTPS it stops there without sending mail. On local Wrangler it signs in with a simulated code, starts a solo drive at Yonge and Dundas, checks the existing session and tests QR pairing, acceleration and invitation replay. An optional second argument saves screenshots with pairing details obscured. Run these browser checks one at a time so each reads its own simulated message.

Run `bun hosting/check-flight.mjs http://127.0.0.1:9180` to exercise the game itself in a landscape WebKit touch viewport. It drives, switches between street and flight three times, visits both airports and checks the cockpit, approach and mobile asset requests. The optional second argument saves screenshots. The timings include input and two animation frames. Check separately on a physical iPhone for Safari reloads under memory pressure.

After replacing car models, regional maps or material images, run `bun scene/mobile-assets.mjs` from the repository root before building. Commit the regenerated phone assets with their source changes.
