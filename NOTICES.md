# Open City Streets licensing and credits

The [MIT license](LICENSE) covers the original source code and documentation by Rami Maalouf. The project includes software, data and media with separate terms. Keep the relevant notices when redistributing them.

## Software

| Component | License and credits |
| --- | --- |
| [Exact](https://github.com/expo/exact), including the generated CLI and starter code | [MIT](deck/exact-license.txt), © 2026 650 Industries, Inc. (Expo) |
| [Three.js](https://github.com/mrdoob/three.js), bundled in `deck/three.js` and the [website globe](hosting/ocs/world/globe.js) | [MIT](deck/three-license.txt), © 2010-2026 Three.js authors |
| [Earcut 3.0.2](https://github.com/mapbox/earcut/tree/v3.0.2), included in Three.js | [ISC](deck/three-license.txt), © 2024 Mapbox |

Dependencies installed separately retain their own licenses. The [scene](scene/package.json) and [hosting](hosting/package.json) manifests list the direct JavaScript dependencies. The [hub build](hosting/ocs/stage.mjs) copies the installed Three.js license to `/media/three-license.txt` alongside the globe bundle.

## Maps and public data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived databases are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/), including geographic data embedded in generated JavaScript and Rust files. The [Toronto data inventory](README.md#data-and-assets) lists the local extracts. The Toronto scene in `deck/bremner.glb` and the illustrated [launch map](launch/public/media/map.webp) also use this data.

Contains information licensed under the [Open Government Licence - Toronto](https://open.toronto.ca/open-data-licence/), including traffic counts and TTC schedule data. See the [Toronto sources and modifications](README.md#data-and-assets).

The following regional notes give the sources, licenses, modifications and required attribution for each map pack. Keep the notices with the data.

| Region | Sources |
| --- | --- |
| New York | [Midtown](scene/nyc/README.md), [regional map](scene/nyc/region/README.md), [street activity](scene/editions/activity/README.md) |
| Beirut and Lebanon | [Beirut Urban Lab, CNRS and OpenStreetMap](scene/beirut/README-sources.md), [regional map](scene/beirut/region/README-sources.md), [terrain and satellite imagery](scene/lebanon/README-sources.md) |
| Dubai | [Downtown](scene/dubai/README-sources.md), [regional map, imagery and Copernicus WorldDEM-30 obligations](scene/dubai/region/README-sources.md) |
| San Francisco | [City](scene/sf/README-sources.md), [Bay Area](scene/sf/region/README-sources.md) |
| Calgary | [City](scene/calgary/README-sources.md), [landmarks](scene/calgary/landmark-sources.md), [regional map](scene/calgary/region/README-sources.md), [terrain](scene/calgary/region/terrain-sources.md) |
| Open City Streets globe | [Natural Earth land and lake data](hosting/ocs/world/land-data/README.md) |

If you operate your own deployment, check the terms for the optional live [weather](https://open-meteo.com/en/terms) and [aircraft](https://www.adsb.lol/) services separately.

## Street recordings

The three clips under `deck/ambience` use excerpts from these Toronto field recordings released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The [audio preparation script](scene/music/streets.mjs) selects sections of the high-quality MP3 previews, filters and crossfades them, and adjusts their loudness. Run `bun scene/music/streets.mjs` with FFmpeg installed to rebuild them.

| Game sound | Freesound sources |
| --- | --- |
| Daytime traffic | [Chinatown street, Toronto](https://freesound.org/people/TRP/sounds/616851/) by TRP |
| Nighttime traffic | [Distant traffic from a residential rooftop](https://freesound.org/people/TRP/sounds/572530/) by TRP |
| Sidewalk voices and footsteps | [Luminato food festival on John Street](https://freesound.org/people/geogblog/sounds/157829/) and [A walk through Toronto's Koreatown](https://freesound.org/people/geogblog/sounds/157713/) by geogblog |

## Models, artwork and fonts

- The Vector GT and Vector R adapt Car Concept by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [vehicle credits and modifications](deck/vehicle-credits.txt) and [upstream exclusions](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/Models/CarConcept/LICENSE.md).
- The Mint sedan and crossover and the Poly Haven textures and environments are [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The [asset list](README.md#data-and-assets) links to the originals.
- [Archivo](launch/public/fonts/archivo-license.txt), [Mr Dafoe](launch/public/fonts/mr-dafoe-license.txt), [Anton](launch/concepts/anton-license.txt), [Fredoka](hosting/ocs/public/fonts/fredoka-license.txt) and [Nunito](hosting/ocs/public/fonts/nunito-license.txt) carry their respective SIL Open Font License notices.
- The [launch artwork and film credits](launch/README.md#map-and-film) describe how the illustrations, game footage and effects were made. The MIT license does not cover the project's standalone artwork, audio, videos, wordmark or branding. For permission to reuse those materials beyond existing rights, [contact Rami Maalouf](https://www.linkedin.com/in/rami-m).
- Names, logos, crests and trademarks belong to their respective owners. This independent game is not affiliated with or endorsed by the public agencies, transit operators or other brands depicted.

## Georgian office

The office is an unofficial fan reconstruction. This independent game has no affiliation with or endorsement from Georgian, its portfolio companies or Madalin Mihailescu. The table tennis match is fictional. See the [office and player references](scene/georgian-sources.md) and [portfolio artwork credits](scene/georgian-portfolio.md). Third-party marks remain the property of their respective owners and are excluded from the game’s MIT grant.
