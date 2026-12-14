# Open City Streets website

This folder contains [opencitystreets.com](https://opencitystreets.com/), including the interactive globe, city picker and request form. You can preview the site without building a game or signing in to Cloudflare. For the separate Toronto homepage at **playthe6ix.com**, see the [Toronto website guide](../../launch/README.md).

## Run locally

Install [Bun](https://bun.sh/) and [Node.js](https://nodejs.org/) 22.19 or newer. Start at the root of your clone. The globe uses Three.js from `scene/`. The local Cloudflare Worker uses Wrangler from `hosting/`, which runs on Node.js.

```sh
bun install --cwd scene --frozen-lockfile
cd hosting
bun install --frozen-lockfile
bun ocs/stage.mjs
bun run wrangler d1 migrations apply PLAYERS --config ocs/wrangler.jsonc --env "" --local
bun run wrangler dev --config ocs/wrangler.jsonc --env "" --local --ip 127.0.0.1 --port 9182
```

Open [the local hub](http://127.0.0.1:9182/). **Request a city** saves to a local D1 database. **Play** and **Sign in** open the live account service at playthe6ix.com, and **Watch trailer** streams the hosted film. To test account changes locally, [run both sites together](#test-both-sites-together).

## Try a first change

In [public/index.html](public/index.html), find `id="next-title"` and change “Pick your city.” to “Where to next?” Leave Wrangler running. From a second terminal in `hosting/`, run `bun ocs/stage.mjs` and reload [the city picker](http://127.0.0.1:9182/#next). Check that the new heading and **Request a city** fit above the cards at desktop and phone widths.

Repeat that staging step after each frontend change. [stage.mjs](stage.mjs) rebuilds `ocs/.build/assets/` from source and turns the template’s waitlist links into six playable city links. Edit the source files, since staging replaces the output directory each time.

[fingerprint.mjs](fingerprint.mjs) gives each static dependency a filename containing the first 24 hex digits of its SHA-256 digest. Staging updates the imports and CSS references before hashing the entry points, then updates the HTML links. Only these versioned files are immutable for one year. The HTML and original asset names revalidate, and the player profile stays private and uncached.

## Where to edit

| Change | Source |
| --- | --- |
| Page text, city cards and dialogs | [public/index.html](public/index.html) |
| Layout, fonts, day and night themes, phone styles | [public/styles.css](public/styles.css) |
| Scrolling, city descriptions, keyboard controls and trailer playback | [public/app.js](public/app.js) |
| Three.js globe, camera, marker and drag controls | [world/globe.js](world/globe.js) |
| Miniature landmarks, planes, boats and clouds | [world/landmarks.js](world/landmarks.js) and [world/sky.js](world/sky.js) |
| Coastlines and lakes | [world/land.js](world/land.js) and the [Natural Earth data generator](world/land-data/README.md) |
| Published assets, page transformations and URL handling | [stage.mjs](stage.mjs), [worker.js](worker.js) and [wrangler.jsonc](wrangler.jsonc) |
| Shared city request form and submission handler | [cities.js](../../launch/public/cities.js) and [city-waitlist.js](../city-waitlist.js) |
| Account handoff and game destinations | [hub-profile.js](../hub-profile.js) and [worlds.js](../worlds.js) |

The tour pairs the city cards, the `cities` array in `app.js` and the `route` array in `globe.js` by position. Keep them in the same order so the label, landmark and Play button agree. For new assets, include the source path in the staging list and check that the Worker serves that path. For a new playable map, see [Build your own city](../../CONTRIBUTING.md#build-your-own-city).

## Check your change

From `hosting/`, run `bun test ocs/` for routing, fingerprints, caching and forms, or `bun test` for the full hosting suite. In the browser, tab to the globe and use the arrow keys to visit cities. Test the night view and check the request form with an empty field and a sample address. Include desktop and phone screenshots in a pull request for a visual change.

The optional [browser checks](check.mjs) use Playwright from `.exact/checkout/`. Follow the [Exact setup](../../README.md#run-a-local-game) through setting `EXACT`, then run `bun exact.mjs --help` at the repository root to link the checkout. From `hosting/`, install the matching browsers once and run the checks while the local hub is running.

```sh
bun ../.exact/checkout/node_modules/playwright-core/cli.js install chromium webkit
bun ocs/check.mjs http://127.0.0.1:9182 ocs/.build/shots
BROWSER=webkit bun ocs/check.mjs http://127.0.0.1:9182
```

The Chromium check saves screenshots under `ocs/.build/shots/`. The checks submit synthetic requests only to `http://127.0.0.1:9182` and simulate submissions for other origins. After a globe design change, run [`bun ocs/poster.mjs`](poster.mjs) from `hosting/` with the latest globe staged to regenerate the static fallback image. Stage again to preview the new image.

The browser checks cover scrolling to the cards, opening `/#next` directly, reduced motion and the static poster when WebGL is unavailable. To inspect transfer sizes in the Network panel, leave the browser cache enabled. A fresh visit to `/` should show the globe poster without city artwork. On a return visit, only the page and `/api/player` should reach the network until you scroll or open a dialog.

## Test both sites together

The hub runs on its own Worker. The routes `/toronto`, `/new-york`, `/san-francisco`, `/dubai`, `/beirut` and `/calgary` share a driver account with the game Worker. Toronto offers solo and multiplayer. The other five cities offer solo driving and flying, with an optional [multiplayer launch notification](../README.md#multiplayer-launch-notifications) before play. See [shared accounts and city activity](../README.md#shared-accounts-and-city-activity) for the profile handoff and private report.

Both sites share the [city waitlist](../README.md#city-waitlist). The form at `/#request` saves one request per email and city, independently of driver accounts. Sending launch announcements is a separate step.

Build all six games using the [hosting guide](../README.md#build-and-deploy). Run the following commands from `hosting/`. The two local Workers use different hostnames and share one local database.

```sh
bun run keys
bun run stage
bun ocs/stage.mjs
bun run wrangler d1 migrations apply PLAYERS --local --persist-to "$PWD/.wrangler/world-state"
```

Start the game and hub in separate terminals, both from `hosting/`.

```sh
bun run wrangler dev --local --ip 127.0.0.1 --persist-to "$PWD/.wrangler/world-state" --port 9190 \
  --infer-origin-from-routes=false --var LOGIN_MAIL:cloudflare --var HUB_ORIGIN:http://localhost:9192
```

```sh
bun run wrangler dev --local --ip 127.0.0.1 --persist-to "$PWD/.wrangler/world-state" --port 9192 \
  --config ocs/wrangler.jsonc --env "" --var GAME_ORIGIN:http://127.0.0.1:9190
```

Run `bun check-worlds.mjs` from `hosting/` while the simulated mailbox is idle. The check signs in once with a simulated email, verifies city-specific notification signup and cancellation, drives and flies in each regional city, opens Toronto, verifies the shared profile and signs out.

## Analytics

See [traffic and city choices](../README.md#traffic-and-city-choices) to compare the hub and Toronto homepage, inspect Play selections by city and check launches by country. Both Workers use the same private D1 database. Apply [migration 0007](../migrations/0007_city_analytics.sql) before deploying either Worker. The hub’s browser checks intercept the Cloudflare beacon to avoid sending synthetic measurements.

## Deploy

Maintainers run these commands from `hosting/` to publish the site. The final step requires the [security gate](../security-ci.md) on the current main commit and restages the hub. Apply all [game migrations](../migrations/), including 0005 and 0006, to the shared PLAYERS database and deploy the [game Worker](../README.md#build-and-deploy) first. Stage the hub with the default six-city links. The legacy `--waitlist` option is only for the older Toronto-only Worker. Deploy with `--env domains` to keep both hub hostnames attached. The www hostname redirects to the apex.

```sh
bun ocs/stage.mjs
bun run wrangler deploy --config ocs/wrangler.jsonc --env domains --dry-run
bun run deploy:hub
bun ocs/check.mjs https://opencitystreets.com
bun check-worlds.mjs https://opencitystreets.com https://playthe6ix.com
```

The production checks simulate form submissions and stop at sign-in. They check the city destinations and anonymous access restrictions without sending verification emails.

The [Toronto artwork and trailer](../../launch/README.md#map-and-film) are reused here. The Calgary illustration was generated for this page with OpenAI image generation and encoded as WebP. City illustrations are promotional art. See the [project notices](../../NOTICES.md#models-artwork-and-fonts).
