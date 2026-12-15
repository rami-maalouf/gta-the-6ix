# Independent web games

Run a launcher from the repository root. Each game has its own app identity, map, port and saved progress. The first launch builds the game. Later launches can reuse that build.

To change how a city appears on the website, follow the [globe and city picker guide](../../hosting/ocs/README.md#where-to-edit). For a new playable city, start with the [city contribution guide](../../CONTRIBUTING.md#build-your-own-city).

| Game | Command | Port | Build name |
| --- | --- | --- | --- |
| Toronto | `./play` | 8765 | `toronto-drive` |
| New York | `./play-new-york` | 8775 | `midtown-drive` |
| Beirut and Lebanon | `./play-city beirut` | 8785 | `beirut-drive` |
| Dubai | `./play-city dubai` | 8795 | `dubai-drive` |
| San Francisco Bay Area | `./play-city sf` | 8805 | `sf-drive` |
| Calgary | `./play-city calgary` | 8815 | `calgary-drive` |

The guide below covers New York, Beirut, Dubai, San Francisco and Calgary. [Toronto](../../README.md) has its own map, transit tours and flight controls.

## Play

Drive with **W/S**, steer with **A/D**, hold **Space** for the handbrake and drag to look around. Stop and press **E** to walk or return to your car. At the starting parking entrance, press **J** to enter, **E** to get out, then follow the **J** prompts for the lobby and roof. **Escape** returns you to the street.

**M** opens the detailed district map with twelve events. **R** opens the races menu, including three solo trials. Outside the starting district or in flight, **M** opens the regional atlas. **O** or **Atlas** opens it directly in free roam.

In the car, press **Shift+O** or tap the radio dial to tune the radio. Use **[** and **]** to change stations. In Toronto, **O** opens the radio.

Drag either map to pan and pinch, scroll or use **+** and **-** to zoom. On the district map, use the button at the top left to fit the full region. Select a town label to zoom to its streets. Tap a road to preview the arrival, then choose **Teleport** to move the car. An orange pin means there is no suitable road nearby. The crosshair recentres the map on you.

In the regional atlas, select a destination or drop a pin. **Route** gives turn directions and recalculates if you leave the route. **Time trial** starts a timed drive over a route of at least 100 m. The timer starts when you move. Stay on course and in the car to record a local best for that start and finish. **Drive here** finds a road near a named destination. **Teleport** takes you to the road shown by a dropped pin. **Fly over** puts you in the air above the pin.

| Starting district | Try a route to | Transit | Airports |
| --- | --- | --- | --- |
| Midtown Manhattan | Brooklyn Bridge or Newark | Subway and regional trains | JFK, LGA, EWR |
| Beirut | Tripoli or Cedars of God | Buses | BEY |
| Downtown Dubai | Dubai Marina or Palm Jumeirah | Metro, tram and monorail | DXB, DWC |
| San Francisco Embarcadero | Golden Gate Bridge, Oakland or Berkeley | BART, F line and cable car routes | SFO, OAK |
| Downtown Calgary | Calgary Tower or Trans-Canada Highway | CTrain Red and Blue lines | YYC |

In Calgary, press **O** and select **University of Calgary** to see the main campus. Choose **Drive here**, press **E** and hold **W** to cross Taylor Quad toward MacEwan Hall. Zoom in for individual buildings and paths. The Olympic Oval, Cascade Hall, University Station and Schulich School of Engineering also have their own starting points.

In Calgary, drive south on Centre Street toward Calgary Tower. Stop at the starting garage and take the lift to The Bow’s terrace for a view of the skyline. In clear weather, press **O** and choose **Rockies · Trans-Canada Highway** or **Foothills · Highway 1A**. **Drive here** and **Fly over** both start facing the mountains. The [downtown survey](../calgary/README-sources.md) and [landmark meshes](../calgary/landmark-sources.md) cover the centre of a [49 km square region](../calgary/region/README-sources.md). The [mountain mesh](../calgary/region/terrain-sources.md) extends 180 km west of downtown as scenery. Distant peaks have extra vertical relief for the wide camera angle.

Press **O** in San Francisco and choose **Golden Gate Bridge** for the drive north to Marin, or **Bay Bridge** for the lower deck toward Oakland. **Golden Gate south** and **Bay Bridge west** start on the return carriageways. Treasure Island and Yerba Buena Island have road access. The island menu offers flyovers of Alcatraz and Angel Island. See the [city survey](../sf/README-sources.md) and [regional sources](../sf/region/README-sources.md).

For the East Bay, choose **Oakland** for City Hall, **Fox Theater** for the marquee on Telegraph Avenue or **Jack London Square** for the waterfront. Try **Lake Merritt** at night to see the lights along the shore. In Berkeley, choose **Campanile View** to see the tower from Bowditch Street or **Sather Tower** to start nearby. To walk through campus, choose **UC Berkeley** and **Drive here**. Press **E** to get out, then hold **W** to cross Bancroft Way and follow the brick walk through Sproul Plaza and Sather Gate. Zoom in on the atlas for paths and building names.

For a hill start in San Francisco, open **O**, choose a street and select **Drive here**. **Lombard Street** starts just above the brick switchbacks. **Hyde Street** follows the cable car tracks toward the water. Choose **Painted Ladies** for the row of seven houses beside Alamo Square, or **Filbert Street**, **Pacific Heights** and **Potrero Hill** for steeper descents. Braking distance depends on the slope. The car holds its position when you come to a stop.

In Dubai, open **O**, select **E11 · Marina interchange** and choose **Drive here**. **D67 · Three-level flyover** and **Hessa · Loop ramp** put you on elevated approaches. Use **N** to select **Night** and **C** to change your view. In Manhattan, head south through Times Square or walk from Radio City along West 50th Street to the rink.

**B** opens the nearest stop. Choose **Go to stop** if prompted, then select a departure and a destination. **Ride** advances the simulated timetable and places you on foot near the destination. Pick another departure to transfer, or press **Escape** to leave. Only selected services are modeled. The game skips the journey between stops.

## From street to runway

Press **F** for a quick start in the primary airport’s jet. Use **Y** for a Dash 8-400 in free flight or **P** to switch back to the jet. To board from the street, select an airport in the atlas and choose **Drive to terminal**. Stop and follow the **J** prompts for **Gate shuttle**, **Board aircraft** and **Line up**. You can also select a runway and compatible aircraft in the atlas, then choose **Fly** or **Approach**.

At Beirut, **Auto** uses runway 03 for departure (033°) and runway 17 for approach (177°). **Land** or **L** starts you 9.5 km from runway 17, over the Mediterranean facing the Corniche. The plane follows the descent over Beirut while you look around. Steering, pitching or changing throttle gives you manual control. When **Final approach** appears, hold **Space** or **Brake** through touchdown and until you stop. The flyover takes about 2 minutes in the jet and a little longer in the prop. **Reset** or **X** returns you to runway 03. Pick an individual runway in the atlas to override Auto for that launch or approach.

For the night approach, set the clock to **Night** and the weather to **Clear**. After **Land**, drag left to look inland toward Mount Lebanon. Press **Escape** to face the runway again. Lights follow the mapped roads and settlements on the hills. Their placement and brightness are simulated. Rain and snow reduce visibility.

Hold **W** through liftoff. **W/S** change throttle, **A/D** steer or bank and the up and down arrows control pitch. **C** cycles cameras. **L** starts the landing approach. Hold **Space** through touchdown until stopped, then press **F** to leave on foot at the terminal and **E** to get into the car. Leaving flight early with **F** returns you to your previous ground position.

Click the multiplier beside the compass to choose **1×, 2× or 4×** while parked, on the runway or during the initial climb. At 65 m, **8×, 10× and 20×** also become available. Press **[** to slow down, **]** to speed up and **0** to restore normal time. Braking returns you to **1×**. See [flight controls](../../README.md#flying) for gamepad and phone shortcuts. Each game keeps its own flight boundaries.

### Local aircraft

The atlas shows the airline above the aircraft selector. **Fly**, **Approach** and the boarding gate use the selected airport. **Fly over** keeps the pin’s position and chooses the nearest airport with a compatible runway. A manual landing at another airport keeps the aircraft you took off in.

| Airport | Default aircraft | Basis for the choice |
| --- | --- | --- |
| Beirut (BEY) | MEA Airbus A320-200 | [Passenger traffic in 2025](https://www.businessnews.com.lb/cms/Story/StoryDetails.aspx?ItemID=12463) and [Lebanon’s A320 fleet](https://www.icao.int/environmental-protection/Documents/ActionPlan/Lebanon%27s%20Action%20Plan%202023-Approved%20by%20DG.pdf#page=44) |
| Dubai International (DXB) | Emirates Airbus A380-800 | [Emirates A6-EOE livery](https://www.emirates.com/media-centre/emirates-unveils-new-signature-livery-for-its-fleet/) and [Airbus A380 dimensions](https://www.aircraft.airbus.com/sites/default/files/2025-12/AC_A380_20251201.pdf#page=34) |
| Al Maktoum (DWC) | Emirates SkyCargo Boeing 777-300ERSF | [Freight hub](https://www.emirates.com/english/skywards/partners/emirates-skycargo/) and [converted freighter](https://www.emirates.com/media-centre/a-cargo-makeover-introducing-emirates-skycargos-boeing-777-300-er-special-freighter/) |
| JFK and LaGuardia (LGA) | Delta Airbus A220-300 | [Port Authority passenger shares, table 2.4.1](https://www.panynj.gov/content/dam/airports/statistics/statistics-general-info/annual-atr/ATR_2025.pdf#page=53) |
| Newark (EWR) | United Boeing 737-800 | [Port Authority passenger shares, table 2.4.1](https://www.panynj.gov/content/dam/airports/statistics/statistics-general-info/annual-atr/ATR_2025.pdf#page=53) |
| San Francisco (SFO) | United Boeing 737-800 | [Airport passenger shares](https://www.flysfo.com/sites/default/files/2025-12/2025DE%20FOS.pdf#page=35) |
| Oakland (OAK) | Southwest Boeing 737-800 | [Port of Oakland passenger shares](https://www.portofoakland.com/wp-content/uploads/2025/07/FY-2026-Port-of-Oakland-Budget-Summary-Secured.pdf#page=81) |
| Calgary (YYC) | WestJet Boeing 737-800 | [C-FUJR at Calgary International](https://commons.wikimedia.org/wiki/File:WestJetBoeing737-800C-FUJR_YYCNovember2018.jpg) |

These are representative aircraft from each operator’s fleet. The game uses fixed airport defaults and draws the liveries locally. All jets share handling and cockpit controls. The exterior, camera placement and collision dimensions vary by aircraft. Unidentified live traffic and regional free-flight turboprops have neutral paint. Toronto retains Porter at Billy Bishop and Air Canada at Pearson.

## How the map works

The detailed district and the wider road network share one world. You can drive across the district edge. The atlas builds a route graph from shared road vertices and mapped one-way directions. It omits turn restrictions and live closures. A pin without nearby road access may only offer a flyover.

[Staging](game.mjs) packages the current shared source and the selected city’s assets. [Regional geography](region.mjs) prepares the elevation grid, runway coordinates and building collision index for the renderer and Exact simulation. The game loads one compressed road and building dataset per region and draws nearby streets and buildings in chunks. Outlying buildings use simplified boxes. Terrain is leveled under the detailed district and airfields. The imagery, roads, bridges, tunnels, storefronts and terminals are approximate. These maps are for gameplay only.

New York’s daily traffic and pedestrian patterns use 2024 NYC DOT samples. Beirut, Calgary, San Francisco and Dubai use modeled patterns. See the [activity notes](activity/README.md), [New York](../nyc/region/README.md), [Lebanon roads](../beirut/region/README-sources.md), [terrain](../lebanon/README-sources.md) and [Dubai](../dubai/region/README-sources.md) for data sources. Each regional build also includes its own credits in `deck/map-sources.txt`.

## Build and test

Use Bun, uv and the Exact checkout with its Rust toolchain. On the SSD, regional builds live in `/Volumes/Exact/cache/build`. Elsewhere set `EXACT` to the engine checkout. The launchers default to `target/cache/build` under the project when `EXACT_ROOT` is unset. Override `DRIVE_BUILDS` for Beirut, Calgary, Dubai and San Francisco or `MIDTOWN_OUTPUT` for New York, including the final `/midtown-drive` directory. Map assets are checked in. Uncached dependencies need internet access.

Use `--refresh` to repackage code and regional data with existing district geometry, or `--rebuild` to regenerate that geometry too. Add `--build-only` to skip serving or `--no-open` to serve without opening a browser. Each city produces its own `target/web-dist`. Avoid concurrent builds of the same city.

Run the source checks from the repository root. Set `MIDTOWN_OUTPUT`, `BEIRUT_OUTPUT`, `DUBAI_OUTPUT`, `SF_OUTPUT` or `CALGARY_OUTPUT` to the respective build directory to check routes against its final collision map.

```sh
bun test scene/nyc/courses.test.mjs scene/beirut/courses.test.mjs scene/dubai/courses.test.mjs scene/sf/ scene/calgary/
bun test scene/editions/activity/profile.test.mjs scene/editions/trial.test.mjs
```

Run `bun exact.mjs test-rust` from a staged regional build directory for the [airport and journey tests](tests.rs). For browser checks, start the relevant launcher and use Playwright Chromium. Run these from the repository root. Substitute `beirut`, `sf`, `calgary` or `dubai` for `nyc` in the visit and journey checks. Set `SHOTS` to a directory for screenshots.

```sh
bun scene/nyc/check.mjs
bun scene/editions/check.mjs beirut
bun scene/editions/check.mjs dubai
bun scene/editions/check.mjs sf
bun scene/editions/check.mjs calgary
bun scene/calgary/check-rockies.mjs
bun scene/calgary/check-rockies.mjs --phone
bun scene/calgary/check-campus.mjs
bun scene/calgary/check-campus.mjs --phone
bun scene/dubai/check-highways.mjs
bun scene/sf/check-bridges.mjs
bun scene/sf/check-hills.mjs
bun scene/sf/check-hills.mjs --descent  # steer through all eight Lombard Street bends
bun scene/sf/check-hills.mjs --east-bay  # drive the east bay starts and check touch controls at night
bun scene/sf/check-hills.mjs --campus-walk  # walk from telegraph avenue through sather gate
bun scene/check-map.mjs                 # road picks across all six local games
bun scene/editions/visit.mjs nyc         # garage, roof, transit and a complete time trial
bun scene/editions/journey.mjs nyc full  # boarding, takeoff, landing and regional travel
bun scene/editions/journey.mjs nyc phone # touch controls and regional travel
bun scene/editions/isolated.mjs          # requires all six games running
bun scene/editions/pins.mjs /Volumes/Exact/cache/build/beirut-drive/target/web-dist
```
