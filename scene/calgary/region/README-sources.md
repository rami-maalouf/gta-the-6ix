# Calgary and the foothills

The regional map covers a 49.152 km square. Its origin is 51.047° N, 114.064° W. Local X increases southward at 111,200 metres per degree and Z increases westward at 70,000 metres per degree. The shared street graph includes central Calgary, Springbank, Chestermere and the roads around CrossIron Mills. The game simplifies grades, interchanges and driving restrictions.

In the atlas, select **Rockies · Trans-Canada Highway** for a westbound start on the crest near Springbank. **Foothills · Highway 1A** starts northwest of Calgary on the road toward Cochrane. Both choices face west in **Fly over**. **Scotsman’s Hill**, **Crescent Heights**, **Calgary Zoo** and **Nose Hill Park** look toward downtown from the air. See the [terrain and mountain sources](terrain-sources.md) for the limits of flight and scenery.

## University of Calgary

Choose **University of Calgary** to frame the northwest main campus in the atlas. **Drive here** starts at the University Court loop looking toward Taylor Quad. Get out with **E** and walk forward past the pools toward MacEwan Hall. You can also select the Olympic Oval, Cascade Hall, University Station, MacEwan Hall or Schulich School of Engineering. **Fly over** approaches from the east.

The same Alberta extract supplies campus footprints, building parts, outdoor paths, plazas, playing fields, parking and planting areas. The [university’s main campus map](https://www.ucalgary.ca/sites/default/files/teams/157/UCalgary-Main_Campus_Map-20230724.pdf) was used to check names and coverage. On campus, the builder prefers mapped heights, then matching City roof samples or storey estimates. It approximates collisions with one-metre strips aligned to each building section and keeps the ground under overhead links clear. Paths stay outside the driving graph.

The scene models exteriors. The signs, façades, station span, trees added to mapped groves and lawns, and the Oval’s roof profile are illustrative. Steps and the short quad footbridge are level with the paths. The elevated station and building links are scenery. The footprints reflect the map snapshot, including the former [Varsity Courts](https://www.ucalgary.ca/ancillary/residence/current-residents/varsity-courts) site, and may lag construction.

## Map sources

- Roads, stops and rail alignments come from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), via [Geofabrik Alberta](https://download.geofabrik.de/north-america/canada/alberta.html), 13 December 2026. The derived regional database in `world.json.gz` is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Contains information licensed under the [Open Government Licence – City of Calgary](https://data.calgary.ca/stories/s/Open-Calgary-Terms-of-Use/u45n-7awa). The City of Calgary’s [3D Buildings – Citywide](https://data.calgary.ca/Base-Maps/3D-Buildings-Citywide/cchr-krqg) geodatabase from January 2023 supplies the regional footprints and heights. Outside downtown and the main campus, each retained building uses an oriented rectangle around the roof and walls, inset by five percent, with the measured roof-to-ground height. The builder excludes the detailed downtown district, invalid samples and boxes that overlap a road or shoulder. It keeps tall structures and samples the rest more sparsely in the suburbs. The game draws and collides with the same simplified volumes.
- The [CTrain network](https://www.calgarytransit.com/content/dam/transit/rider-information/CTrain%20Map-Dec2025.pdf) follows the [Red Line](https://www.openstreetmap.org/relation/2653243) and [Blue Line](https://www.openstreetmap.org/relation/1924533). The game combines nearby platforms, uses one track alignment per service and simulates departure times.
- The [OurAirports public domain runway table](https://ourairports.com/data/) supplies the three active runway pairs at [Calgary International](https://ourairports.com/airports/CYYC/runways.html). The initial departure uses runway 29. Springbank Airport is a road destination. This scenery is for gameplay only.
- The WestJet Boeing 737-800 uses locally drawn markings based on [C-FUJR at YYC in November 2018](https://commons.wikimedia.org/wiki/File:WestJetBoeing737-800C-FUJR_YYCNovember2018.jpg). The game does not include the photograph.

## Rebuild the regional database

Run from the repository root with an external cache. The Alberta extract has MD5 `45b308bf76815ea0fa4d59b8bcc5a88c`. The City geodatabase archive has MD5 `2761a54fca13e8bc6f415affcea27940`. Recheck the highway starts, stations and runway numbers if using newer snapshots.

```sh
cache="${TMPDIR:-/tmp}/calgary"
mkdir -p "$cache/lidar"
curl -fLsS -o "$cache/alberta.osm.pbf" https://download.geofabrik.de/north-america/canada/alberta/alberta-261213.osm.pbf
curl -fLsS -o "$cache/Buildings_3D.gdb.zip" 'https://data.calgary.ca/api/views/cchr-krqg/files/33eaa584-0e5f-4c70-a093-b222d3077a2f?download=true&filename=Buildings_3D.gdb.zip'
unzip -qn "$cache/Buildings_3D.gdb.zip" -d "$cache/lidar"
curl -fLsS -o "$cache/runways.csv" https://davidmegginson.github.io/ourairports-data/runways.csv
uv run scene/calgary/region/extract.py "$cache/alberta.osm.pbf" "$cache"
uv run scene/calgary/region/build.py "$cache"
uv run scene/calgary/region/check.py
```
