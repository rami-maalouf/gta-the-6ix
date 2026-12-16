<a name="gta-the-6ix"></a>
<p align="center">
  <a href="https://opencitystreets.com/"><img src="hosting/ocs/public/media/planet.webp" width="120" alt="Open City Streets globe"></a>
</p>
<h1 align="center">Open City Streets</h1>
<p align="center">An open-source browser game where you can drive, race and fly through real cities.</p>
<p align="center">
  <strong><a href="https://opencitystreets.com/">Play&nbsp;now</a></strong> ·
  <a href="https://playthe6ix.com/media/trailer.mp4">Watch&nbsp;the&nbsp;28-second&nbsp;trailer</a> ·
  <a href="#improve-the-websites">Improve&nbsp;the&nbsp;websites</a> ·
  <a href="CONTRIBUTING.md#build-your-own-city">Build&nbsp;your&nbsp;own&nbsp;city</a> ·
  <a href="#run-a-local-game">Run&nbsp;the&nbsp;game&nbsp;locally</a>
</p>

## Pick a city

One driver account takes you to all six cities. Play solo in any of them, or meet friends online in [The 6ix](https://playthe6ix.com/), the Toronto edition. Select a screenshot to open that city.

<table>
  <tr>
    <td valign="top" width="50%"><a href="https://opencitystreets.com/toronto"><img src="launch/public/media/flight.webp" alt="A jet banking past the CN Tower at dusk in the Toronto trailer"><br><strong>Toronto</strong></a> · Fly past the CN Tower</td>
    <td valign="top" width="50%"><a href="https://opencitystreets.com/calgary"><img src="docs/screenshots/calgary.webp" alt="A red coupe on the Trans-Canada Highway with the Rockies in the distance"><br><strong>Calgary</strong></a> · Head west toward the Rockies</td>
  </tr>
  <tr>
    <td valign="top"><a href="https://opencitystreets.com/new-york"><img src="docs/screenshots/new-york.jpg" alt="The neon billboards of Times Square from the driver's seat"><br><strong>New York</strong></a> · Cruise Times Square at night</td>
    <td valign="top"><a href="https://opencitystreets.com/beirut"><img src="docs/screenshots/beirut.jpg" alt="A passenger jet over the Mediterranean on approach to Beirut"><br><strong>Beirut</strong></a> · Fly along the Corniche</td>
  </tr>
  <tr>
    <td valign="top"><a href="https://opencitystreets.com/san-francisco"><img src="docs/screenshots/san-francisco.jpg" alt="The Golden Gate Bridge seen through the windshield"><br><strong>San Francisco</strong></a> · Cross the Golden Gate Bridge</td>
    <td valign="top"><a href="https://opencitystreets.com/dubai"><img src="docs/screenshots/dubai.jpg" alt="Street view of the Burj Khalifa between downtown towers"><br><strong>Dubai</strong></a> · Drive toward the Burj Khalifa</td>
  </tr>
</table>

## Improve the websites

Both websites live in this repository. You can work on the design, copy or 3D globe without building the game or signing in to Cloudflare. Both previews use [Bun](https://bun.sh/). The city hub also needs [Node.js](https://nodejs.org/) 22.19 or newer for Wrangler.

| Website | Source | Local preview |
| --- | --- | --- |
| [Open City Streets](https://opencitystreets.com/) | [Homepage and city picker](hosting/ocs/public/), [globe and landmarks](hosting/ocs/world/) | [Run the hub](hosting/ocs/README.md#run-locally) |
| [Play the 6ix](https://playthe6ix.com/) | [Toronto cover, map and trailer player](launch/public/) | [Run Toronto’s site](launch/README.md#run-locally) |

Try [editing the city picker heading](hosting/ocs/README.md#try-a-first-change) or [changing the Union Station button](launch/README.md#try-a-first-change). The [website contribution guide](CONTRIBUTING.md#improve-the-websites) explains how to check your work and share it.

## Build your own city

What’s the first drive you’d take a friend on in your hometown? Start with one intersection, a route to a landmark and a detail only a local would notice. The [city contribution guide](CONTRIBUTING.md#build-your-own-city) shows how to propose a city, find the right map files and make your first change to the Calgary skyline.

[Request a city](https://opencitystreets.com/#request) · [Support the project](https://github.com/sponsors/rami-maalouf?frequency=one-time) · [MIT license](LICENSE) · [Data and asset credits](NOTICES.md)

## Run a local game

Start with Toronto, then try the [other five cities](#new-york-beirut-dubai-san-francisco-and-calgary). Local solo play runs without a sign-in, a Cloudflare account or a map API key. Use a browser with WebGPU, WebGL 2 and hardware acceleration enabled.

Install Git, [Bun](https://bun.sh/) and Rust via [rustup](https://rustup.rs/). Follow the [Exact prerequisites](https://github.com/expo/exact/tree/e1d19108811792027266e7184f8c1d5321cf5aea#quick-start) for your platform. Use the revision below or a compatible newer checkout that includes the [fix for hiding a browser tab](https://github.com/expo/exact/commit/9379790956720025b4fce978691a28177a3ed494). Older builds can stop advancing the game when you switch tabs.

```sh
git clone https://github.com/rami-maalouf/open-city-streets.git
git clone https://github.com/expo/exact.git expo-exact
cd expo-exact
git checkout --detach e1d19108811792027266e7184f8c1d5321cf5aea
bun scripts/exact.mjs setup
cd ../open-city-streets
export EXACT="$PWD/../expo-exact"
bun install --cwd scene --frozen-lockfile
bun exact.mjs web --port 8765
```

Open [the local game](http://127.0.0.1:8765/). To try Toronto’s **Play now** button with this game, run `bun launch/serve.mjs` from the repository root in a second terminal and open [the Toronto homepage](http://127.0.0.1:8790/). See the [hosting guide](hosting/README.md) for sign-in, multiplayer and local phone pairing.

For a separate deployment, configure your own domain, database, email and credentials in [the hosting project](hosting/). Replace the Observe project ID in [app.json](app.json) with your own or remove the Observe launch and module settings. Keep secrets out of Git.

## License

The [MIT License](LICENSE) covers the original software and documentation, including commercial reuse. Include the copyright and license notice with copies or substantial portions. [Notices and credits](NOTICES.md) describe the separate terms for third-party code, maps, models, fonts, media and branding.

## Explore Toronto

Start beside Rogers Centre on Bremner Boulevard. Follow the teal route along Bremner, Lower Simcoe, Front and Yonge to the Eaton Centre entrance by Dundas. Look up at the pedestrian bridge where it crosses Queen, or get out at the mall and walk around the square. For the waterfront, turn right on Rees Street and right again under the Gardiner onto Queens Quay West.

For a first flight, press **F** or click **Fly** for a Porter Dash 8-400 at Billy Bishop. Press **P** or select **YYZ** for an Air Canada A220-300 at Pearson. Hold **W** through liftoff, then release it. Press **C** for the cockpit or **T** for a terminal panorama while stopped. Starting the takeoff roll brings the camera back to the plane.

The playable web district covers 19.25 km² of central Toronto, from the waterfront north to Bloor and beyond. Press **M** and choose a gold landmark label for directions to Kensington, U of T, Queen’s Park, the ROM, St. Lawrence Market or the Distillery District. The map contains 11,811 mapped building shapes, 174 parks and 415 street names across 240.8 km of roads, counting each side of a divided road separately. The roads and footprints come from local map extracts. The skyline, glass atrium, storefronts, props and road widths are artistic reconstructions. Four Queen Street blocks marked for construction use their open alignment in the game. You can drive above Lake Shore on the Gardiner, park under Bremner and take a lift to the roof.

### Existing SSD launcher

On SSK SSD, open the exact folder and double-click **Play Toronto Drive.command**. This mounts the workspace and opens the game in your browser. Use a browser with WebGPU, WebGL 2 and hardware acceleration enabled. Press Control-C in the server Terminal before ejecting Exact, then eject SSK SSD.

For development, mount the workspace with **Open Exact.command** and use the SSD environment in each new shell. Stop the play server before starting the development server on the same port.

```sh
source /Volumes/Exact/env.sh
cd /Volumes/Exact/projects/toronto-drive
export EXACT="$EXACT2" UV_CACHE_DIR="$EXACT_ROOT/cache/uv"
bun exact.mjs web --port 8765
```

Run `bun exact.mjs web-build` from the same environment after making changes to refresh the packaged game used by the Finder launcher. The game source, Rust targets and local web builds live on the SSD. The original Mac project path is a link to this folder.

### New York, Beirut, Dubai, San Francisco and Calgary

Run `./play-new-york` for [Midtown Drive](http://127.0.0.1:8775/). The first launch builds a separate Exact web app on the SSD. Subsequent launches use that build. Toronto can stay open on port 8765. See the [Midtown map and build notes](scene/nyc/README.md).

You start on Seventh Avenue facing Times Square. Hold **W** to drive through the plaza district or follow the teal route to the Empire State Building. Press **M** to choose a race, a job or a landmark and **E** to get out and walk. Click the clock for time and weather. Press **O** for the regional atlas. Try routing to Brooklyn, starting a time trial or flying over the Hudson. **B** opens nearby train departures. For a flight from JFK, LaGuardia or Newark, select the airport in the atlas.

Run `./play-city beirut` for [Beirut Drive](http://127.0.0.1:8785/), `./play-city dubai` for [Dubai Drive](http://127.0.0.1:8795/) or `./play-city sf` for [San Francisco Drive](http://127.0.0.1:8805/).

Run `./play-city calgary` for [Calgary Drive](http://127.0.0.1:8815/). Start on Centre Street facing Calgary Tower. To see the mountains, press **O**, select **Rockies · Trans-Canada Highway** and choose **Drive here** or **Fly over**. Both face west. Press **F** for a WestJet departure on runway 29 at Calgary International.

The five [regional editions](scene/editions/README.md) share the atlas, transit and airport controls. The controls below describe Toronto.

All six games use the same map controls. Use the crosshair to find your position and the four corners to fit the map. The pin marks the proposed arrival on a road, which can be a few metres from your click. You can dismiss it without moving. Zoom in before picking a lane, especially where the Gardiner crosses local streets. Toronto supports driving within the playable downtown district and on the elevated expressway. For a wider view in the other games, fit the region to the map and tap a place name to zoom in.

## Controls

In every city, tap the mint grid at the top left or press `/` while driving or walking. The menu pauses local play and shows your current street. Use the arrow keys to move between actions, Enter to select and Escape to return to the road. Other online drivers keep playing.

On small screens, open Menu for actions such as getting out, changing the camera or connecting a controller. To start over, open Pause, choose Restart drive or Reset flight, then confirm.

| Control | What it does |
| --- | --- |
| Esc / Shift+P / pause button | Pause or resume. Esc first closes an active panel or recenters a free camera. Shift+P pauses directly. Online, you disappear from the road while other players continue. Exit to main menu returns to the game's website. |
| W / S or up / down | Accelerate or brake. Keep holding the opposite direction to reverse. |
| A / D or left / right | Steer. You control the car through curves and intersections. |
| Space | Hold the handbrake. Steer while braking to slide. |
| E | Get out below about 5 km/h. Get back in within 3.5 m of your car. |
| F or Fly | Switch from driving or walking to Billy Bishop. F or Street brings you back. |
| W / S and A / D on foot | Walk forward or backward and turn. The gold dot marks the parked car. |
| V or Garage | When stopped in free drive, choose a car, change its paint or repair damage. |
| I | Switch between the driver's seat and chase view. |
| O or the radio dial | Open the tuner, skip the song, switch the radio off or adjust music and effects separately. |
| [ / ] | Previous or next station while driving. These keys still control simulation speed in flight. |
| Z or Horn in the tuner | Sound the car horn. |
| G / Shift+G | In street mode, jump to the eastbound or westbound Gardiner approach. |
| J | Enter the place shown nearby, ride the lift or take the ferry. Escape returns to the street. |
| C | Cycle through chase, driver and cinematic cameras. |
| Hold Q | Look behind the car in a driving camera. Release to return. |
| T | Look at the CN Tower or return to your driving camera. |
| Drag | Look horizontally and vertically. Escape or double-click to recenter. |
| B or Transit | Watch streetcars or ride Line 1. C changes the camera or boards a train. Esc or Street returns to the street. |
| N or the clock | N jumps to the next of dawn, day, sunset and night. The clock lets you set any minute, cycle through a day or follow Toronto time. Open the clock for weather and live aircraft. |
| M or tap the minimap | Drag to pan. Use the wheel, pinch or + / - to zoom. Pick a numbered event or a road. Choose **Route** for directions or **Teleport** to put your car at the pin. Escape clears the pin, then closes the map. |
| R or Races | Open City events, choose a solo time trial, play Street scramble or return to free drive. |
| Restart | Reset the car, parked vehicles and street furniture, then return to Bremner in chase view. |

On a touchscreen, drag the drive stick up or down for speed and sideways for steering. The Brake button applies the handbrake. After getting out, the stick controls walking. Tap the radio dial between those controls to change the music.

### The 6ix FM

Start driving or tap the speaker to enable sound. The speaker mutes everything. The power button inside the tuner turns off just the music. The browser remembers your mix, station and song. Music pauses when you leave your car, fly or ride transit, then resumes when you return. Pausing the game or leaving the tab silences both music and effects.

| Station | Style | Original tracks |
| --- | --- | --- |
| 88.6 Afterhours | House and synthwave | Gardiner Glow, Last Ferry |
| 94.9 Junction | Hip-hop and R&B | Westbound Glass, Warm Signal |
| 103.5 Islands | Funk and soul | Hanlan’s Point, Lanterns on the Lake |

Each station cycles through two original instrumentals. The game streams one track at a time. The in-game artist names are fictional. The [scores and synthesizers](scene/music/) need only uv and FFmpeg to render again. For example, run `uv run scene/music/islands.py` from the checkout to rebuild the Islands tracks.

For a quieter ride, switch off the radio and leave **Effects** on. You'll hear Toronto street recordings underneath the simulated traffic. Step outside for the full sound of the sidewalk, then press **N** to hear the city settle down at night. Nearby pedestrians influence where you hear voices and footsteps. The driver's seat muffles the street through the windows.

### Gamepad and phone

Pair a standard gamepad with your Mac, focus the game and press a button. The controller icon lights up. Open **Controllers** or press **K** for the button guide. The left stick steers, walks or banks. Pull back to climb. The right stick looks around. RT and LT (R2 and L2) operate the pedals or change engine power. Press B (Circle) to fly, Y (Triangle) to return to the street, and RB (R1) to cycle cameras. In menus the D-pad moves, A selects and B goes back.

Start Toronto with **Play Toronto Drive.command** or `./play`. The New York, Beirut and Dubai launchers also start the same phone service. On the Mac, press **K** and choose **Connect phone**. Leave that panel open until the phone connects. On the same trusted Wi-Fi network, scan the QR code or open the address shown on the Mac and enter the six digits. Use the displayed Wi-Fi address on the phone. Typing `localhost` on a phone points back to the phone itself.

You can bookmark the phone page and open it before pressing **K**. The invitation expires in two minutes. If it expires, choose **New code** on the Mac and enter the fresh digits on the same phone page. Opening another pairing window moves an unused invitation to that window and invalidates the old code. A connected phone stays with its game until disconnected. If the Mac cannot reach the service, reopen the city launcher and choose **Try again**. Keep the launcher's terminal open while playing.

Leave the game focused on the Mac. Rotate the phone sideways for two-thumb controls. Drag the centre gauge to look around, or tap **Map** to replace it with live navigation. The sliders button opens airport selection, events and other controls. Press **H** or click the right stick to hide or restore the Mac HUD. Escape also restores it.

The launcher runs the pairing service separately from the game. During development, run `bun install --cwd scene --frozen-lockfile` once, then `bun scene/phone-relay.mjs` alongside the web game on port 8765. The Mac endpoint stays on loopback port 8768. The service hosts the controller page on one private network interface on port 8767 while running. Anyone who can reach that address can load the page. Pairing requires a live invitation and its QR token or six-digit code. Closing an unused invitation, disconnecting or closing the game ends that session. If the Mac changes networks, open **Connect phone** again and use the updated address. If the wrong adapter is selected, set `PHONE_IP` to the Mac's Wi-Fi IPv4 address before launch.

Choose **Touch** or **Tilt** at the top left of the phone controller. With Touch, drag the wheel left or right to steer. For motion controls, hold the phone steady at a comfortable angle, tap **Tilt** and allow motion access when asked. That angle becomes your centre. Tap **Touch** or drag the wheel or flight stick to switch back.

Touch works over local HTTP. Use a trusted network because HTTP traffic is unencrypted. For tilt controls, use HTTPS with a certificate the phone trusts. Provide `PHONE_TLS_CERT` and `PHONE_TLS_KEY` file paths in the launch environment and set `PHONE_HOST` if the certificate uses a local DNS name.

## Exploring Toronto

After signing in, select **Change** beside **Start at** to preview nine starting points. Choose a location, then **Play solo** or **Play online**. The default is the CN Tower on Bremner Boulevard. The other street starts are Yonge & Dundas, Nathan Phillips Square, Harbourfront, the Distillery District, Union Station, Kensington Market, U of T and TMU. Shared links to a flight, subway or walking spot keep that start unless you choose another.

Press **M** or tap the minimap, then choose **Places**. Use **Set GPS** to drive the route or **Drive here** to start nearby. **On foot** puts you at a viewpoint and leaves the car on the nearest selected street. Choose **Drive here** at the same place to get back in the car.

For the Financial District skyline, choose **Brookfield Place** to see both towers from Bay Street. Try **Royal Bank Plaza** at sunset, or look up from Yonge Street at the V in **Scotia Plaza**. **First Canadian Place**, **Toronto-Dominion Centre** and **Commerce Court West** each have a street view too. Zoom in to tap a tower on the map. Its pin marks the building and the route ends on a nearby street with a view of it. Start driving to return to the chase camera.

Visit [Front Campus](https://playthe6ix.com/play/?start=uoft), [TMU’s Student Learning Centre](https://playthe6ix.com/play/?start=tmu), [Lake Devo and Kerr Hall](https://playthe6ix.com/play/?start=lake-devo), [Queen’s Park](https://playthe6ix.com/play/?start=queens-park), [Allan Gardens](https://playthe6ix.com/play/?start=allan-gardens), [Berczy Park](https://playthe6ix.com/play/?start=berczy), [Harbourfront Centre](https://playthe6ix.com/play/?start=harbourfront) and [HTO Park](https://playthe6ix.com/play/?start=hto). These are modelled exteriors. Campus paths and gardens are approximations.

From the Bremner start, press **J** to drive into P1. Stop near the lifts, use **E** to get out, then press **J** for the lobby and **J** again for the sky terrace. You can also enter the lobby on foot from Bremner. Go back down and choose **P1** to find your car where you parked it. These are original interiors with separate entrances and level transitions.

At Bay and Queens Quay, get out by the ferry terminal and press **J** for Centre Island. Walk to skip the crossing, or stay aboard for the skyline view. The walkable section covers the landing and a 130 by 76 metre stretch of promenade. **Return ferry** takes you back to the quay.

Press **M** and choose **Gardiner E** or **Gardiner W** to start near an on-ramp. Hold **W** to climb from Lake Shore. The playable section runs about 2.1 km eastbound toward Jarvis and 2 km westbound toward Spadina. Each direction has one on-ramp and one off-ramp. The elevated roadway is for driving only. Traffic travels in both directions on the elevated Gardiner. Drivers make room when you overtake them, but contact with these cars does not push either vehicle.

## Time and street life

The default day starts at 15:00 and lasts 24 real minutes. Select a preset or drag the slider to hold the time. Cycle resumes from the selected hour. Select **Toronto** to follow the local clock. This mode uses the current day of the year and UTC offset, including daylight saving, to estimate the sun’s path from [NOAA’s solar equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF). Fixed and Cycle repeat June 21. Your browser remembers the mode and selected start time. Weather can change independently of the clock.

As daylight fades, watch for the CN Tower’s blue and white lights and red beacon, lit windows, headlights, brake lights and pools of light under the streetlamps. Knocking down a lamp removes its light. Try looking back at the city during a flight at sunset.

Toronto's traffic lights also break away on a hard hit. The arm, street sign and signal heads fall with the pole. Traffic ignores the dark heads while the other lights keep cycling. Restart restores the intersection.

For a night flight, set the clock to 23:00. Distant lights follow mapped streets and settlements, and fade into the detailed lamps and windows as you descend. Lamp spacing, color, and which rooms are occupied are simulated. Toronto loads a compact street survey on the first night flight. The regional games reuse their own road networks and terrain heights. The lights have no dependency on a live service.

Pedestrians walk along 1,708 sidewalk routes and 3,185 crossing paths. They walk alone or in pairs, pause at curbs and react to nearby cars. Crowd density changes by time of day and location. The game uses historical pedestrian counts at 557 intersections, weighted by survey age and proximity. Walkers run locally near the player. Crossings use individual timing, independent of signal phases.

If a walker cannot get out of the way, the speed and direction of your car determine how far they tumble and slide. They can roll off the hood, bounce off a building, get back up and walk to their route. The web game simulates each impacted body at 120 Hz and animates its limbs around the hips. This response applies to local street pedestrians. Other players and transit passengers are separate.

Look for two raccoons on the right sidewalk as you pull away from the Bremner start. Others forage alone or in pairs on sidewalks and in parks throughout Toronto. They look up when you approach on foot and scamper away from traffic. Visit at dusk or night to see more of them. Each browser simulates nearby wildlife locally, with a maximum of 32 animals on screen.

Traffic density follows historical vehicle counts at the same 557 locations. Nearby cars follow lanes, signal turns, wait at intersections and leave room when a streetcar opens its doors. Signal timings and overnight volumes are simulated. Moving traffic yields to the player. A collision transfers a limited impulse to both cars, then the traffic car steers back into its lane.

### Road conditions

Click the clock and choose **Clear**, **Overcast**, **Rain**, **Snow** or **Live**. Rain makes the asphalt wet. Snow covers the streets, leaves tire tracks and reduces acceleration, braking and cornering grip. Your rivals adapt to the same conditions. You can change the weather mid-drive without resetting the car.

**Live** asks [Open-Meteo](https://open-meteo.com/en/docs) for current weather at a fixed downtown Toronto location. It refreshes every 15 minutes while the tab is visible. Snowfall or a snow code selects the snow preset. The game estimates surface conditions from the weather and has no measurement of local snow depth. If the data is missing or older than 45 minutes, the game keeps the last preset and reports the interruption. Manual settings work offline. The public weather API is for non-commercial use under [Open-Meteo's terms](https://open-meteo.com/en/terms).

## Transit

Press **B** or select **Transit** from the street to see the 501 Queen at John Street. Select the destination on the ticket to change direction or try the 504 King, 505 Dundas, 506 Carlton, 509 Harbourfront, 510 Spadina or 511 Bathurst. Try the 509 at sunset for a view along the water. **C** cycles through Trackside, Follow and Front. Drag to look around, scroll to zoom in the exterior views, and press **N** to change the light.

The five-section Flexity model follows the rails through curves. Watch for the pantograph under the contact wire, boarding passengers, four opening doors and the double bell at departure. The 215 stop calls count each route and direction separately. The destination display names the full service, while the simulation covers the downtown tracks. At the edge of the district the camera picks up the return service. This is a passenger view. It does not let you drive the streetcar.

Select **Subway** for Union or walk near a red subway entrance sign and press **B**. Use **Board train** to ride a six-car Toronto Rocket. **Platform** puts you on the current or approaching platform. The 7 km Line 1 segment connects 14 stations between Spadina and Bloor via Union. Street signs mark 50 entrances at 13 stations. Museum is available through the station picker. The stations share an interior design with local signs and colours.

These are local tours. Starting one ends an active race. **Street** or **Esc** returns to your car or walking position. Transit uses a simulated timetable, with no live vehicle locations or arrival predictions.

## Flying

Choose **Overcast**, **Rain** or **Snow** in the clock menu and climb through the clouds into sunlight. Rain and snow thin out on the climb and return on descent. The game skips 3D clouds while driving and in clear weather. Phones use a smaller cloud image. Even when the game turns off 3D clouds to save memory or keep the frame rate steady, the weather still follows your altitude.

The game recreates the Toronto end of four scheduled Montréal services. It uses example aircraft assignments, which can vary by date. Departures begin on the runway. Choose **Land** to join an inbound service on final approach. The other planes are simulated locally by default. Montréal is outside the playable area.

**Live aircraft** in the clock menu shows up to four nearby commercial aircraft during flight. The SSD launcher starts a local relay on port 8766. For development on port 8765, run `bun scene/air-feed.mjs` in a second terminal. The relay fetches [adsb.lol data](https://www.adsb.lol/docs/open-data/free-adsb-api) on demand at most once every 45 seconds and backs off on rate limits. Positions are estimated between observations and the two models represent aircraft types. The game uses simulated movements if the feed is unavailable, too old or has no eligible flights nearby. Aircraft data is provided under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Both live settings start off and are remembered by this browser.

| Start | Aircraft | Departure to YUL | Arrival from YUL | Liftoff in game |
| --- | --- | --- | --- | --- |
| Y or YTZ, Billy Bishop 08 | Porter Dash 8-400 | [PD2457](https://info.flightmapper.net/flight/Porter_Airlines_PD_2457) | [PD2458](https://info.flightmapper.net/flight/Porter_Airlines_PD_2458) | 209 km/h |
| P or YYZ, Pearson 05 | Air Canada A220-300 | [AC402](https://info.flightmapper.net/flight/Air_Canada_AC_402) | [AC403](https://info.flightmapper.net/flight/Air_Canada_AC_403) | 256 km/h |

With power on, the Dash climbs toward 420 m and the A220 toward 610 m until you take over pitch. The flight area spans 34.5 by 23 km with a 1,600 m ceiling and an automatic turn near the boundary. You can fly the Dash between airports. It can land on Billy Bishop 08/26 or any of Pearson's five runways in either direction. The jet uses Pearson only. Billy Bishop's shorter 06/24 is scenery for these aircraft.

| Flight control | What it does |
| --- | --- |
| W / S | Increase or decrease throttle. Releasing the key holds the current setting. Add power to recover from a stall. |
| A / D or left / right | Steer on the ground or bank in the air. Release to level the wings. |
| Up / down | Pitch up to climb or down to descend. |
| [ / ] | Slow down or fast-forward flight time one step. You can keep holding the throttle or banking while you click the multiplier beside the compass and choose a speed. |
| 1 through 6 / 0 | Pick one of the six speeds in order. Press 0 to return to 1× immediately. |
| L or Land | Start on final approach to the selected runway. Hold Space through touchdown until stopped. |
| G or A (Cross) | Toggle landing gear above 15 m. The gear follows altitude automatically until overridden and returns to automatic below 15 m. |
| Space | Set a gentle glide and approach speed in the air. Brake on the runway. |
| X or Reset | Return to the start of the runway, including after a crash. |
| C | Cycle through Chase, Cockpit, Cinema and Window. Drag to look around and press Escape to recenter. |
| Q / T | Hold Q to look behind. Press T for the terminal while stopped or to frame the plane against a local landmark in flight. |
| M | Pan and zoom the flight chart. Select **Toronto streets** and pick a road to return to the car. The small map shows the bearing and distance to the runway. |

For a view over the wing, press **C** three times from Chase. The cabin softens the engine and wind. Listen for the runway rumble to fade at liftoff, the gear moving and the tyres touching down. Press **H** to hide the instruments for a photo.

When you approach a suitable runway, the instruments show the runway end ahead of you. If you drift, make a short correction in the direction shown. When the prompt returns to **Final approach**, hold **Space** through touchdown and braking. If you see **Go around**, release the brake, add power and climb. The prompts estimate where you will touch down and leave you in control.

Choose 1×, 2× or 4× on the runway, even before moving. The setting carries through the assisted climb. At 65 m, 8×, 10× and 20× unlock. At 20×, ten minutes of flying takes 30 seconds. The airspeed gauge still shows the aircraft's actual speed. Brake, Land, Reset and leaving flight restore 1×. The game also returns to 1× on a low approach below 65 m, in a stall or during an automatic turn at the map edge.

On a gamepad, press **Menu / Options** to step up and click the **left stick** to return to 1×. On a paired phone, use **−** and **+** to change speed and tap the multiplier to return to 1×.

On touchscreens, move the stick up or down for throttle and sideways to bank. Use Climb, Descend and Brake on the left. Hold Brake through touchdown until stopped. Switching to the plane ends any unfinished event and pauses the street simulation. Returning to the street resumes the car or walker where you left them.

## Driving and events

Open **Garage** while stopped. The Vector GT coupe, Avenue S sedan and Highland crossover come with the game. The Vector R adds a rear wing, faster shifts, more torque, stronger brakes and extra grip. Each star in your best city event ratings earns 1,000 credits. Buy the R for 3,000 credits without losing any stars. The browser saves your purchase, car and choice of seven paint finishes per car. A hard hit dents panels and can reduce engine power by up to 28%. Repairs are free. Changing vehicles also clears damage.

Press **I** to drive from inside. The cars share an original 3D cockpit with a moving steering wheel, gauges, gear indicator, GPS and automatic rain and snow wipers. Drag to look around, hold **Q** to check behind you and press **H** to hide the HUD. The three mirrors show different crops of one live rear-facing camera, rendered at 576 by 160 up to 18 times per second. Use the **Map** button when the dash screen is out of view.

Try a brisk turn under power on Bremner at about 45 to 55 km/h. As the car rotates, ease off the steering and throttle to catch the rear. The six-speed automatic, weight transfer and lateral grip respond to the road surface. A small steering correction stays composed, while a committed corner lets the rear slide. Space locks the rear for a much bigger slide. The gear readout and rev bar share their inputs with the engine sound.

Steer briefly into a slide to help the rear regain grip. On dry pavement the rear tyres leave darker marks and thicker smoke as slip increases. Select **Rain** or **Snow** in the weather menu to see spray or powder instead. In snow or live weather at 6 °C and below, watch for exhaust vapour at idle. Live wind moves the plumes with an estimate of shelter at street level. These effects are local to your car. The renderer shares a 16-puff budget across both tyres and the exhaust.

### City events

Press **M** to open the map. Select a numbered pin or a name under **Races** or **Jobs**. Choose **Set GPS** to drive there, or start from the event card. Slow down near a start and press **Enter** or tap the prompt to see its details. Hold **W** during the three-second countdown to launch on green.

Select **01 Bremner Breakaway** and choose **Race now**. This 2.7 km sprint is open from the start and takes you and three rivals around Rogers Centre and up Yonge to the Eaton Centre. The seven street races also include Queen East Dash, the two-lap Garden Circuit and the 6.9 km City Final. Maya brakes late, Jules launches fast and Noah has the highest top speed. These are simulated opponents. They change lanes and brake to avoid the player, without exchanging collision forces. City events close the course to ordinary traffic, streetcars and pedestrians. Parked cars and breakable street furniture remain in play.

For **Bitondo’s Pizza Run**, open [11 Clinton Street](https://playthe6ix.com/play/?start=bitondos) or find the gold **Bitondo’s** label on the west side of the map. Choose **Teleport** to pull up outside the shop. Press **Enter** or tap the courier prompt and choose **Start job**. Stop in the first gate for the pizza, follow College, Manning and Dundas, then stop at the Eaton Centre before the 3½ minutes run out.

Drive **Campus Shuttle** from U of T via two TMU pickups to Allan Gardens. **Beach to Berczy** starts at HTO Park, picks up dog walkers at Harbourfront Centre and finishes at Berczy Park. Stop at the final gate of each shuttle to drop everyone off.

The other six jobs include a last-ferry run, two fragile deliveries, a speed run, a drift challenge and a pickup route. Go through each gate in order. Stop at both pickups on The Night Shift. In Garden of Slides, only moving slides close to the course and clear of impacts count. For the top Dundas Speed Run medal, switch to clear weather for a shot at 175 km/h.

Finishing a race earns at least one star, second earns two and first earns three. Jobs award stars for their objectives. The best star rating for each event counts toward 48 possible stars. Earn eight to unlock The City Final. Progress stays in this browser on this origin. Select **Races** then **Free drive** to abandon an attempt.

Choose **Watch replay** after a city event. Drag the timeline or press left or right to jump five seconds. **Space** pauses or resumes playback. Use **C** to change camera, the speed button to cycle from ½× through 8× and **Escape** to return to results. The last ten minutes are sampled in memory at up to 12 Hz and interpolated in 3D. The recording follows the player, rivals, daylight, weather and displaced cars. Debris, tire marks and particles are visual approximations. The simulation stays at the finish. Leaving the event or reloading discards the recording.

### Solo events

The four solo events restart the car on Bremner and wait for motion before starting the clock. Restart, free drive, setting a new destination and getting out all end an unfinished attempt. Records are local to this browser and origin.

| Event | Route or scoring |
| --- | --- |
| Eaton Centre | 2.445 km, 26 gates. Sprint to the Yonge entrance near Dundas. |
| Harbourfront | 388 m, 4 gates. Turn onto Rees and then Queens Quay West. |
| Downtown circuit | 5.539 km, 58 gates. Continue past Eaton Centre on Dundas, then take University, King, Blue Jays Way and Navy Wharf back to Bremner. |
| Street scramble | Score for 90 seconds anywhere in the district. A sustained drift earns 75 points, a post 100 and a displaced car 200. Chain within three seconds for up to 4×. |

Pass each gate in sequence in a time trial. The first ghost on each course is a recorded keyboard run. After your first finish you race your own best run. Negative checkpoint splits mean you are ahead. Ghosts do not collide with the city or your car. The starter runs are in `deck/pace.json`. They were recorded before the latest cornering adjustment.

In Street scramble, posts and cars score only once each. Drive fast enough to break a lamp away from its base or move a parked car at least 45 cm. A drift needs 0.3 seconds of sustained sideways motion and continues scoring every half second. A collision interrupts the drift.

## How it works

Exact runs the Rust simulation at 60 ticks per second. The driver in `logic/src/physics.rs` keeps position, velocity, heading and grip independent of the nearest street. Three overlapping discs approximate the vehicle body. All 24 parked cars can slide, rotate, hit solid obstacles and push one another. Hard impacts release 5,495 streetlights, 856 traffic signal poles, 33 bollards and eight parking signs. Buildings and trees stay fixed. On foot you can return to the car where you left it.

The web renderer uses the impact velocity and angle to throw each broken object into the air. The base, shaft and lamp head can strike building edges and fixed obstacles. If a falling pole comes to rest on your car, it drops when you pull away. Poles that land on the ground stay there until restart. They no longer block driving, and debris can pass through other vehicles. A wheel can briefly intersect a curb because the car follows the surface height at its centre. The native fallback is the earlier simplified environment.

`logic/src/flight.rs` simulates the plane, including lift-off assistance, banking, stalls, landing and collisions. The web aircraft, cockpits, terminal façades and airfield lighting are built locally in `deck/`. The aircraft samples heights at the nose and across the wings against a 3 m grid generated from the downtown meshes, plus building footprints and tower volumes at both airports. Runways share the same mapped endpoints in the simulation, on the ground and on the chart. The two airports use a common flat datum. Outlying buildings, traffic and parked planes are visual scenery. The grid records the highest surface in each cell, so there is no flying under overhangs.

The simulation publishes speed and pose through `app.contract`. The web renderer in `deck/city.js` uses this pose to update the camera, vehicle, sound, moving minimap and street name. Street geometry, collision locations and the map use one coordinate system. Local X points south and Z points west, with the origin at 43.6407061, -79.3915229. Nearby trees use the full crown mesh. More distant blocks use fewer leaves or are culled. Static shadows refresh as the player crosses the district.

## Rebuilding

`scene/collect.py` combines four waterfront map exports with downtown data in `scene/toronto.json`. The downtown query is in `scene/downtown.ql`. The expanded district uses the December 5, 2026 [BBBike Toronto extract](https://download.bbbike.org/osm/bbbike/Toronto/). To refresh it, run `uv run scene/collect.py /path/to/Toronto.osm.pbf`. Refresh the separate city survey with `uv run scene/activity.py` or supply a local CSV path. The included local extract works offline. Blender and Shapely produce the scene and map. Regenerate the Rust collision data from the map before building the web app.

```sh
uv run scene/build.py
uv run scene/footways.py
uv run scene/streetcars.py /path/to/opendata_ttc_schedules.zip
uv run scene/subway.py /path/to/opendata_ttc_schedules.zip /path/to/Toronto.osm.pbf
uv run scene/traffic.py
bun scene/collisions.mjs
bun scene/airspace.mjs
uv run scene/airports.py /path/to/Toronto.osm.pbf
uv run scene/region.py /path/to/Toronto.osm.pbf
uv run scene/flight-lamps.py /path/to/Toronto.osm.pbf
bun scene/airports.mjs
bun install --cwd scene --frozen-lockfile
bun run --cwd scene build
bun exact.mjs web-build
```

The city build uses `scene/gardiner.py` to produce `deck/carriageways.js` and `logic/src/carriageways.rs` from the same routes. Ramp transitions and road heights are adjusted to meet the playable streets.

To rebuild the bundled GT after installing the scene dependencies, run `bun scene/import-gt.mjs`. You can pass a local copy of the source GLB as the last argument. The importer checks its SHA-256 digest before removing the logo textures and preparing the wheel rig.

## Verification

```sh
bun scene/collisions.mjs --check
bun scene/airspace.mjs --check
bun scene/airports.mjs --check
bun test scene/
bun exact.mjs test-rust
bun exact.mjs contract build app.contract --json
bun exact.mjs test web
# run against the local game with the checkout's playwright chromium installed
bun scene/check.mjs
bun scene/check-radio.mjs
bun scene/check-dashboard.mjs
bun scene/check-pause.mjs
bun scene/check-world.mjs
bun scene/check-transit.mjs
bun scene/check-plane.mjs
bun scene/check-flight-speed.mjs
TOUCH=1 bun scene/check-flight-speed.mjs http://127.0.0.1:8785/
bun scene/check-handling.mjs
bun scene/check-garage.mjs
bun scene/check-gardiner.mjs
bun scene/check-places.mjs
bun controller/check.mjs
# requires the toronto game and phone relay running through ./play
bun scene/check-controllers.mjs
bun scene/check-events.mjs
bun scene/check-series.mjs
bun scene/check-race.mjs quay
bun scene/check-race.mjs eaton
bun scene/check-race.mjs circuit
```

Set `SHOTS` to an existing directory to capture rendered states. The tests use keyboard and touch input. The general browser check also measures actual WebGL frames over five seconds. The handling check compares a slow turn, a brisk powered corner and a handbrake turn. The event check lets the full 90-second timer expire.

To refresh the starter ghosts, export `RECORDS` pointing to a scratch directory on the SSD, run the three race checks and run `bun scene/pace.mjs` in the same shell. It verifies the recorded gates before writing the bundled ghosts. Rebuild the web package after a change.

## Data and assets

The [Financial District model](scene/skyline.py) combines the mapped footprints with 49 OpenStreetMap building parts. The [window patterns and roof signs](deck/skyline.js) are drawn in the game. Visual references include [First Canadian Place](https://www.skyscrapercenter.com/building/wd/543), [Scotia Plaza](https://torontosocietyofarchitects.ca/buildings/scotia-plaza/), [TD Bank Tower](https://assets.cadillacfairview.com/m/200ef1bdeb02696c/original/Technical-Specifications-TD-Bank-Tower.pdf), [Commerce Court](https://commercecourt.ca/building/history), [Royal Bank Plaza](https://royalbankplaza.com/wp-content/uploads/2026/05/RBP_TenantManual_R8.pdf) and [Brookfield Place](https://axiistenantapp.com/wp-content/uploads/2025/11/Brookfield-Place-Tenant-Design-and-Construction-Manual71514.11.pdf). The windows, rooftop equipment and lighting are approximations. No reference photographs are bundled.

Contains information licensed under the [Open Government Licence - Toronto](https://open.toronto.ca/open-data-licence/). [Traffic volumes at intersections for all modes](https://open.toronto.ca/dataset/traffic-volumes-at-intersections-for-all-modes/) provides the historical pedestrian counts in `deck/activity.json` and vehicle counts in `deck/traffic.json`. The game uses a local snapshot.

The [TTC schedule feed](https://open.toronto.ca/dataset/ttc-routes-and-schedules/) from December 20, 2026 to January 2, 2027 supplies the streetcar routes, service destinations, stop positions and subway distances. The streetcar importer follows the most frequent rail pattern in each direction and skips replacement buses. It matches these patterns to local tracks. The streetcars and trains are original models. References include the [TTC floor plan](https://cdn.ttc.ca/-/media/Project/TTC/DevProto/Images/Home/Safety-and-Security/StreetCarCameras_v4.jpg) and [Flexity fleet photos](https://www.barraclou.com/bus/toronto/flexity.html).

Airport layouts, regional scenery, roads, building footprints, height data and tree locations are derived from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The extracted data in `scene/toronto.json`, `scene/neighbourhood.json`, `deck/district.json`, `deck/carriageways.js`, `logic/src/carriageways.rs`, `deck/footways.json`, `deck/streetcars.json`, `deck/subway.json`, `logic/src/district.rs`, `logic/src/route.rs`, `logic/src/airspace.rs`, `logic/src/airports.rs`, `deck/airports.json`, `deck/region.json`, `deck/region-0.webp`, `deck/region-1.webp`, their mobile variants, `deck/toronto-lamps.bin` and `logic/src/skyline.bin` are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Some building heights use storey estimates. The landmark profiles, façade patterns, widths, parking pockets and other details are artistic reconstructions.

[Poly Haven](https://polyhaven.com/license) provides the CC0 photographs and HDR environments. The assets are [Asphalt 02](https://polyhaven.com/a/asphalt_02), [Concrete Pavement 02](https://polyhaven.com/a/concrete_pavement_02), [Concrete Wall 004](https://polyhaven.com/a/concrete_wall_004), [Red Brick 03](https://polyhaven.com/a/red_brick_03), [Grass Path 2](https://polyhaven.com/a/grass_path_2), [Tree Small 02](https://polyhaven.com/a/tree_small_02), [Kloofendal 48d Partly Cloudy Pure Sky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) and [Urban Street 01](https://polyhaven.com/a/urban_street_01). The sky and reflection photographs were taken outside this simulated street.

The Vector GT and Vector R adapt [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, based on Unity Fan’s CC0 Concept Car 004. The model is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [source license](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/Models/CarConcept/LICENSE.md) excludes logos and associated trademarks. We removed the branded textures, changed the finish, lights and plates, rigged the wheels and added a track variant. See [vehicle credits](deck/vehicle-credits.txt) in the garage.

The [sedan](https://mint.gg/free-3d-models/realistic-modern-car) and [crossover](https://mint.gg/free-3d-models/red-crossover-suv) models are CC0 from Mint. The local Three.js bundle includes the GLTF and HDR loaders and is distributed under the [MIT license](deck/three-license.txt).

### Visit Georgian at 2 St Clair Avenue West

**Independent fan project.** The office and games have no affiliation with or endorsement from Georgian, its portfolio companies, Madalin Mihailescu or David Tingle.

At the glass entrance, read the disclaimer and scroll to the end if needed. After four visible seconds, choose **I acknowledge** or press **E** or **Enter** to continue. Press **Esc** to step back outside. **Fan project · Sources** reopens the notice and reference links throughout your visit.

> Nothing presented here should be constituted as investment, legal or regulatory advice. The statements and representations made here don’t necessarily reflect the views of Georgian. Any discussion of portfolio companies or customers is for illustration purposes only and may not be reflective of Georgian’s investment strategy or the performance of any Georgian portfolio company or fund.

Press **B**, choose **Subway**, then **St Clair · Georgian**. You can also stop at the Toronto spawn, press **E** to get out, press **J** to enter the Bremner lobby and choose **2 St Clair W · Georgian**. Both routes open a separate, walkable Midtown scene. The original downtown road and train networks end before St Clair.

Walk through the glass entrance to the lift. Use **WASD** to walk, drag or use the arrows to look, and press **E** or tap the prompt to interact. Check in at reception on 14. Head left past the spiral stairs and enter the glass meeting room to play **Compute Rush**. Take the spiral stairs to 15. **Esc** closes an activity or returns you to the lobby or subway.

- **Table tennis** · Follow the windows to the yellow chairs, then turn right just before the tables. Press **E** beside the table at the floral mural to play a fictional match against [Madalin Mihailescu](https://georgian.io/team/madalin-mihailescu). You can serve during the introduction to skip the camera movement. Move the paddle with the mouse, **A/D**, **← →** or a drag. Line it up for a return. Use **Space** or tap to serve or time a smash. Service changes every two points. First to five wins.
- **Pool** · On 15, continue past the bench divider to the second table. Press **E** to play a fictional match against a 3D version of [David Tingle](https://georgian.io/team/david-tingle). You break, then take turns. Drag or use **← →** to aim, set the power and press **E** or **Space** to shoot. Every numbered ball is worth one point. Sink the cue ball and the other player gets the points from that shot. First to eight wins. **Stand up** pauses the match and **Re-rack** starts over.
- **Portfolio wall** · Follow the aisle beside the stairs to the directory. Choose Recent, Active, Exits or All, then select a company to enlarge its logo.

Look south from the windows by the Fiix sign on 14 or the café on 15 to spot the CN Tower.

**Compute Rush** gives you $45M and 10 compute clusters. Reach 100% AGI, close at least one profitable startup investment and stay solvent through the winning quarter. You have 12 quarters. Use **Show math** (M) to see how your allocations affect the price, costs, growth and exit proceeds before committing. Press **Ctrl+Enter** or **⌘+Enter** to run a quarter.

- Allocate clusters to paid inference contracts, research that improves future efficiency, or training that grows AGI progress. Serving more buyers reduces the clearing price on every contract. Meeting demand helps attract repeat business and high prices attract more rival capacity.
- Hardware orders take two quarters to arrive. Check your cash forecast before buying. Even idle clusters cost money.
- Decide whether to fund a startup. Factor in its perk, dilution, failure risk and planned exit. Forecasts exclude exit proceeds.
- Your first win adds **3,000 CR** to the local garage balance. Return to the street, stop the car and press **V** to buy the Vector R. Replays never pay twice. The fictional fund balance has no cash value.

The reconstruction draws on [Georgian’s address](https://georgian.io/contact), [office photos](https://georgian.io/careers), [meeting room photos](https://georgian.io/transferred-learnings), [Linebox Studio’s interiors](https://www.linebox.ca/work/georgian-partners) and [the building entrance](https://urbanretailtoronto.com/code/wp-content/uploads/2026/07/2-St.-Clair-Avenue-West-Brochure.pdf). Two private walkthroughs informed the order of the rooms, furniture and finishes. Dimensions and floor connections are approximate. Compute Rush is an original game with fictional firms and market events. No source photos are bundled. See the [office and player references](scene/georgian-sources.md) and the [portfolio art credits](scene/georgian-portfolio.md) for the 88 companies in this snapshot.
