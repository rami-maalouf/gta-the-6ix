# Georgian office sources

This independent game has no affiliation with or endorsement from Georgian, its portfolio companies, Madalin Mihailescu or David Tingle.

## Office and games

- [Georgian’s contact page](https://georgian.io/contact) identifies the Toronto address. The [building brochure](https://urbanretailtoronto.com/code/wp-content/uploads/2026/07/2-St.-Clair-Avenue-West-Brochure.pdf) informed the street entrance.
- [Georgian’s office photos](https://georgian.io/careers), [meeting room photos](https://georgian.io/transferred-learnings) and [Linebox’s project](https://www.linebox.ca/work/georgian-partners) informed the room finishes and layout. Two private walkthrough videos were reviewed from start to finish. They informed the curved boardroom and window corridor on 14, the spiral landing, café seating, kitchens, floral mural and order of the two games tables. The south-facing views by the Fiix sign and the café also informed the ribbed tower, rooftop equipment, street and residential buildings. The nearby buildings are modeled in 3D. The far skyline is a procedurally drawn panorama. Building sizes, placements, traffic and distant silhouettes are estimates. The events are fictional. The game does not include private images, recordings or identifying file metadata from the walkthroughs.
- The [published portfolio](https://georgian.io/portfolio) informs the portfolio wall. The [portfolio credits](georgian-portfolio.md) list artwork sources and limitations. A Recent label in the directory does not establish a fund vintage.
- [Georgian’s website](https://georgian.io/) informed the blue and white palette. The handheld-style [pixel illustrations and icons](../deck/georgian-rush-art.js), game logo and [eleven fictional startup marks](../deck/georgian-identities.js) were drawn for this project. The [simulation](../deck/georgian-economy.js) defines the fictional prices, capacities, deals and payouts. None describe actual investment returns, Georgian policies, advice or live markets.

The [CN Tower](https://www.cntower.ca/) uses the heights from the [downtown model](cn_tower.py). The panorama places it roughly 10° to the right of southbound Yonge. The observation decks are slightly wider so they remain visible at a distance.

## Pool opponent

The pool match on floor 15 is fictional. A user supplied [David Tingle’s Georgian team portrait](https://georgian.io/team/david-tingle). ImageGen estimated frontal, three-quarter and profile views at rest and a closed smile from that single photograph. Those views guide the fit of the Blender Studio base mesh. The original portrait supplies the smile lines and cheek colour and guides the shape of the smile. Twenty individually modelled teeth share their roots with two curved gum surfaces. The palate, inner cheeks and floor form a hollow mouth. The tongue follows the jaw at the tip and stays anchored at the back. These shapes are artistic estimates. The lower row pivots with the jaw as the lips part and the cheeks and lower eyelids lift. The profile and stance are estimates. The game loads David’s vertex colors from `deck/georgian-david.bin` only when you start playing pool. All source images stay outside the game.

The [shot planner](../deck/georgian-pool-aim.js) checks the path of the cue ball to the contact point and of the target ball to each pocket. The [3D player](../deck/georgian-pool-player.js) adjusts his reach and stroke to the chosen shot. At cue contact, both players use the same [ball physics](../deck/georgian-pool.js). No performance was recorded from David.

## Table tennis opponent

The match is fictional. [Georgian’s CTO profile](https://georgian.io/team/madalin-mihailescu) shows the supplied portrait of Madalin Mihailescu at higher resolution. A [Data Driven VC panel](https://www.newsletter.datadrivenvc.io/p/who-should-own-the-tech-stack-investors-vs-engineers) provided a second view for comparison. The profile and hair behind the ears are estimates. The movement is generated from ball position, racket reach and footwork. No performance was recorded from him.

The [Blender Studio Human Base Meshes bundle](https://download.blender.org/demo/asset-bundles/human-base-meshes/) supplies the CC0 realistic animation head and eyes. The exporter keeps the head above the collar and converts it to metres at runtime. Both players use continuous skin around the eyelids, ears, nose, lips and jaw. Each eye has a curved cornea that moves with the gaze. The shader traces refracted rays to a recessed iris and pupil. The neck shares a moving rim with the torso. Hair detail comes from surface shading. The game needs no webcam or remote inference.

For character art background, see [Maxis on fitting a shared base head](https://media.gdcvault.com/gdc2015/presentations/Nair_Sri_InnovationsInSims4CharacterCreator_GDC15.pdf#page=71) and [Epic’s digital human rendering notes](https://dev.epicgames.com/documentation/en-us/unreal-engine/digital-humans?application_version=4.27). The game uses its own Three.js materials. Blender bakes short-range visibility with 64 rays per vertex. Window lighting, skin detail, eye reflections and contact shadows are evaluated in the scene. The head and torso share 48 positions, normals and skin tones at the collar. The throat gradually follows the rotation of the shoulders as it approaches this edge. The face stays rigid, and the shirt meets the neck without a second overlapping cylinder. During a match the camera uses the denser surface for the close-up and switches to the base triangle list as it pulls away.

## Rebuilding the player artwork

The game ships the shared mesh and a separate set of vertex colors for each player. Run the exporter from the repository root using Blender and the v1.4.1 bundle. The two color scripts use Node and FFmpeg. Supply Madalin’s 2400 × 3600 portrait to the first script and the directory containing David’s original portrait and four estimated views to the second. Keep the images outside the repository. If you change the mesh or vertex order, rebuild both sets of colors. If you change one player’s proportions, rebuild that player’s colors.

```sh
blender -b --factory-startup --disable-autoexec /path/to/human_base_meshes_bundle.blend --python-exit-code 1 --python scene/export-georgian-head.py
node scene/bake-georgian-opponent.mjs /path/to/madalin.jpg
node scene/bake-georgian-david.mjs /path/to/registered-views
```

David’s bake uses the original 853 × 1280 portrait (`original.jpg`) and four registered 1254 × 1254 views. The frontal image (`front.png`) has eyes at roughly (502, 496) and (744, 500). The closed smile (`smile.png`) shares this framing. The nose points right in `oblique.png` and left in `profile.png`. Keep these views with the original outside the repository. New generations require recalibration. The [bake](bake-georgian-david.mjs) samples the cheeks and smile lines from the original portrait and the lips from the closed smile. Gum and enamel colours come from the geometry. The [head fit](../deck/georgian-head.js) uses the side silhouette to shape both poses before the renderer computes normals.
