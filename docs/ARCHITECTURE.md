# Architecture

Endless Realm is built so that a future port to Godot is mostly a translation. The code is split into
parts that **port almost line for line** and parts that are **rebuilt on purpose** in an engine.

```
src/
  core/        math, seeded noise, colour helpers                         ← ports as-is
  world/       deterministic world generation, chunk layout, streaming;   ← ports as-is (stream.ts excepted)
               hydro.ts + water.ts: the river and lake simulation and its queries
  game/        game rules and state: state.ts (what a save holds), save.ts (versioned format),
               settlement.ts (founding), buildingTypes.ts + build.ts (placing, construction, roads),
               economy.ts (households, stores, jobs, production by the land; one tuning table, ECON),
               zones.ts (painted zones), steward.ts (fills zones with what's needed),
               player movement, ships                                    ← ports as-is (target)
  render/      mapcam.ts: the map overview's camera, framing and picking shared by all renderers
               perspcam.ts: the perspective camera (first person and the close view), projection, picking
               closecam.ts: the map's close view, a perspective camera placed over the map focus
  render/gl/   WebGL2 renderer, the default; same look on the GPU          ← rebuilt in Godot
  render/cpu/  software renderer: fallback without WebGL2, and the pixel reference (#cpu in the URL, G toggles)
  input/       keyboard, mouse, touch; zoom.ts: one zoom from the map overview into the close view
                                                                          ← rebuilt as Godot input
  ui/          HUD, map tools (tool.ts: one active tool + prompt bar), banner placement, build bar
               (build.ts), zone brush (zones.ts), stores strip and settlement panel (stock.ts),
               realm menu (menu.ts)                                      ← rebuilt as Godot scenes
  app/         seed and world start (world.ts), save storage (storage.ts: browser + cloud), the
               current view (session.ts), mode switching, shared clock    ← glue
  render/models/ renderer-neutral model descriptions (banner, campfire, construction sites)
  render/overlays.ts map overlay pixels shared by both renderers and both map cameras (marker, banner, claim,
               placement preview, build footprints, painted zones and the brush)
  main.ts      boot and frame loop
web/index.html page shell (CSS, buttons); the build injects the bundle at /*__BUNDLE__*/
```

## Rules

1. **core/ and world/ never touch the browser** (no DOM, no canvas, no `Math.random`). They run in workers
   and must produce bit-identical results for the same seed. `tests/golden` checks this with fingerprints.
2. **The world is a pure function of (seed, edits).** Boot picks the seed first (from the save being opened),
   then starts the world; nothing may touch world/ before `startWorld()`. The player's changes are an edit list
   (`world/edits.ts`: buildings on whole-number squares, road squares) built from the game state by
   `app/worldsync.ts`, sent to every generation worker, and applied inside `chunkgen.ts` (levelling, clearing
   trees, stamping roofs, fields, quarry cuts and roads). Changing the edits regenerates only the affected chunks,
   in place (`world/stream.ts`), with a version check so a chunk made from older edits is redone.
3. **Renderers only read** world and game state. The one exception: views ask the streamer for missing
   chunks (`queue`, `focus` in `world/stream.ts`). That's a request, not a change of state.
4. **Game rules** will take commands (place building, send expedition) and emit events, advancing on a fixed
   tick (~10 Hz), so they map onto Godot's fixed-rate update. Not there yet — see *Known debt*.
5. **Data over code** for anything a designer tunes: building, resource, dungeon and loot definitions will
   live in JSON-like tables, which Godot reads natively.
6. **TypeScript** for everything that ports (core, world, and new game rules). The CPU renderer, input and UI
   stay JavaScript modules for now because they are being replaced; new code in those folders can be TS.
7. **Testing (the director's rule, 2026-12-03):** the full suite (`tests/run.py`, ~25 minutes) runs before anything
   moves from the showcase into the game, and before the game is published. While iterating in the showcase, run
   only quick checks: the type check, the prototype pictures (`tools/city-proto.ts`), and the showcase's layout
   test (`tests/towns.py dist/showcase.html showcase`, a minute) when layouts change.

## Gotchas

- **Side-effect modules must be imported bare** (`import './app/worldsync'`). esbuild drops TypeScript imports
  whose names are unused, which silently removes the module's top-level registrations.

## Views and cameras

`app.mode` is `map` or `fpv`. The map mode has two cameras, and `app.close` says which is showing:

- **Overview** (`render/mapcam.ts`): parallel oblique projection, one world unit per low-res pixel. Drawn by
  the map renderers (`render/cpu/map.js`, `render/gl/mapgl.ts`).
- **Close view** (`render/closecam.ts`): a perspective camera hovering over the same focus point (`MC`),
  drawn by the first-person renderers so buildings are full models. It sets `cam.closeView`, which moves the
  grass tufts to the focus and cuts away trees standing between the camera and the visible ground.

`input/zoom.ts` is the one zoom control for both. Its value is device pixels per world unit at the focus, so
widths match at the hand-over. Past the overview's closest zoom it becomes a camera distance (14 to 80). Targets
that land in the gap between the two glide on in the direction of travel. Build tools only work in the close
view: picking one glides there, and zooming back to the overview puts it away.

The perspective camera `cam` (`render/perspcam.ts`) is set by whoever owns the view: `game/player.js` in
first person, `closecam.ts` in the close view (in `draw()`, so tests can move `MC` and render). Both renderers
call `perspFrame()` for the projection. Picking (`pickPersp`) and the overlays (`projectPersp`) use the same
frame, so a tap lands where the pixel shows. `groundAt` (`world/stream.ts`) is the surface used by walking,
picking and the close view's overlays.

## Water

Rivers and lakes come from a simulation on the land, not from noise. `world/hydro.ts` works out **regions** of
4,096×4,096 units, centred on multiples of 4,096, on an 8-unit grid; `world/water.ts` holds the regions a thread
has and answers questions about a point (`waterAt`: level, reshaped ground, flow, foam, bank distance; `waterDist`;
`groundInfo`: the ground as chunks show it and whether it is wet, for game rules).

- **No stitching.** A region is computed on a window reaching 3,072 units past its core. On the old endless worlds
  drainage basins stayed under ~2,700 units across, so every basin touching a core lay wholly inside the window. Round
  worlds have wider ones (5.6 km seen), so that no longer proves it; what is checked instead is the property itself:
  `tests/water.py` compares neighbouring regions cell for cell along the twelve borders of the three by three regions
  round the start, on two worlds each run (80 borders on two worlds agreed when this changed). Ties in the flood
  are broken by global cell position, so nothing depends on where a window starts.
- **Steps:** sample the land (`terrain.ts height`, which no longer has rivers of its own) → priority flood (spill
  levels, downstream links) → lake caps (a capped lake's outlet is cut, and only the boxes around changes are
  flooded again: identical to a full re-flood, and twice as fast; up to eight passes, as lowering one lake can leave
  another over its cap, which round worlds' broad basins do) → drained area → river levels (a steep run drops in
  one waterfall at its top, with a gorge below cut to the run's bottom) → river pieces for core cells → distance
  field to water.
- **Output** is plain typed arrays (core plus a 2-cell ring), so a region worked out once can be posted to every
  thread. One region takes about 1.5–2 s in a desktop browser.
- **Ownership:** each river cell's curve belongs to the region whose core holds the cell; `waterAt` also looks at
  a neighbour's pieces within `REACH` of the edge. A region missing on a thread is worked out there
  (`stats.computed` counts it): on the main thread without workers, in tests, and in a worker when a road's way
  round water reads past `GEN_REACH` (below); a worker passes such a region on (`selfMade`, `{shared}`), and the
  main thread keeps it and forwards it like any other.
- **Scheduling (`world/stream.ts`):** a chunk is sent to a worker only once every region within `GEN_REACH` (about
  1,070) of it is held: the settlements near it and the water along the roads it draws. A missing region is asked
  of the least busy worker, which posts it back; the main thread keeps it and forwards it to the other workers.
  Regions far from the focus are dropped everywhere.
- **Chunks (`world/chunkgen.ts`):** the land is reshaped by `waterAt` (beds, cut banks, gorges); fresh water
  squares have side 11 and carry depth, flow, foam and bed material (`chunk.ts`); a shore band in the bed's material
  replaces grass along the water; trees keep off water and banks; roads cross water on wooden decks.
- **Settlements (`world/settlements.ts`):** each grid cell's *anchor* comes from the land alone and decides whether
  a settlement exists, its tier (`TIERS`: farmstead, hamlet, village; proportionate sizes) and where roads between
  settlements run. An anchor gives way to a stronger one (higher tier, then the higher draw) closer than the
  stronger tier's spacing, so big villages have room (farmsteads and hamlets keep only out of a town's or city's
  fields, `room`; with the city update villages do too, and the village and town shares are a little bigger:
  `VILLAGE_ABOVE`, `TOWN_ABOVE`). The settlement is then sited within 110 units of its anchor,
  beside water but clear of it and of the buildings of every stronger settlement nearby (computed first: the order
  is strict, so there is no cycle); a village with no room for its houses settles for a hamlet.
- **Towns** (`TIERS.town`, `plan.ts planTown`; in the game since 2026-12-03). A town is a market square
  where four main streets start, cross lanes off them every block and back lanes off those, all cut short of the
  buildings on the square; the church, the inn and market stalls go on the square first, forges along the longest
  main street, then houses packed along every street (half a verge, two storeys near the middle). Every plan
  records where each street joins another (`Plan.joins`), which `world/people.ts` follows to route people.
- **Towns, continued:** main streets (and a road through, as far as the houses) are paved (`Plan.paved`, painted as
  cobbles by `chunkgen.ts`, as is a town's market square); farmsteads stand out among the fields between the main
  streets (`Bld.yard`), and a town keeps only its own fields clear of other farmsteads and hamlets (`TIERS.room`).
  A settlement's `ext` is how far its fields, buildings and streets reach: chunks look that far.
- **Walled cities** (`TIERS.city`, `world/city.ts planCity`; showcase only for now: `build.mjs` defines
  `__CITIES__` for the showcase build). Cities aren't drawn by the anchor hash: `kingdoms.ts cityIn` places them
  (below), and the anchor cell a city's site falls in becomes the city's anchor (it outranks every other tier, so
  weaker anchors give way within `apart`/`room`). The city is sited within 110 units of its anchor where its wall
  has most room (`cityRoom`, rays out to steep ground or water wider than a stream); one that finds too little
  room settles for a town. A city links to its four nearest by main road (`roads.ts linksOf`): each road in
  becomes a gate.
- **City types and districts** (`world/districts.ts`): `cityType` picks the type from the site's cues
  (`CityCtx.cues`) and chance; `claimDistricts` builds the forts (`ward`: a walled square with towers, a gate toward
  the square and the way up; `keep` for every city, `castle` for military cities and capitals) and the church on
  the square (cathedral or parish church) before the streets, and marks quarters as sectors (`sectorAt`: centre
  angle, width, radii as shares of the wall's); `houseStyle` and `laneOk` let a quarter build its houses and lanes
  its own way. Wards are keep-out zones (`CityCtx.keepOut`) that rings, lanes and houses respect; their yards are
  cobbled (`Plan.wards`; a close is lawn). `Plan.city` records the type, the districts wanted and those built.
  Order: the type is chosen once the wall and main streets are laid, so a port's street (`harbourStreet`) becomes a
  main street and gets a water gate; then gates and walls; then `claimDistricts` (forts, church and close, market
  square, sectors); after the houses `finishDistricts` (guild workshops and guildhall, the port's quay and piers).
- **City layout** (`planCity`): the wall is traced along 64 rays from the square: out to `reachAlong` (the last
  usable dry ground before steep ground, the sea or water wider than `STREAM`; streams run through under it), on
  the highest ground near a wobbling radius, its radius limited in slope from ray to ray (water dents it instead of
  spiking it) and smoothed; `Plan.wall` keeps the radii (`insideWall`: `settledAt` makes everything inside a garden
  or yard, no fields). Roads in are split at the square into main streets running out; where one crosses the wall
  stands a gatehouse (kind 14, along the road), and the wall leaves a gap square to the road. Wall pieces (kind 12)
  run between the gaps and over dry ground only; towers (13) every few rays and at sharp turns. Then the keep (15)
  and its bailey on the highest ground clear of the main streets, with an approach street; the cathedral (a church
  and bell tower with `role:'cathedral'`, `BLD_FLAG.GRAND`: taller), guildhall, inn and stalls on the square; ring
  streets at shares of a smoothed wall radius and a street along the wall (set back square to it), split where
  main streets cross them so each piece starts on one (`Plan.joins`); lanes across the bands between them; then
  houses packed along every street inside (two storeys; the street along the wall from its inner side only), each
  front following its street from corner to corner, a narrower one tried where a wider won't fit; forges and an
  inn by the first gate; one-storey houses along the roads outside the gates, and farmsteads among the fields.
  The cathedral's forecourt is kept clear by a blocker in the grid only (kind -1, never in the plan).
  About 1,000 buildings and 150 streets, so its overlap and clearance tests use grids (`Blds`, `Segs`; same rules
  as `plan.ts overlaps`/`clearOf`). `tools/city-proto.ts` plans one in node and writes a picture.
- **Roads** (`world/roads.ts`): roads prefer roads. Main roads join each village or town to its two nearest
  (within `NET.MAIN_REACH`); a hamlet takes a lane to the nearest road, a farm a track (or, with none in reach, to
  the nearest place at least as big). Each is found over the land on an 8-unit grid (`ROUTE`: distance, slope,
  steeply past 1:7, height; never into the sea), and where it runs along an earlier road it pays `NET.REUSE` of
  the usual, so it joins it and forks off; only the fresh stretches are kept, their ends placed on the road joined.
  What may come earlier is local and strictly ordered, so every chunk and thread finds the same network and one
  chunk's roads stay cheap: all main roads before lanes, lanes before tracks; a stronger main road leaving the same
  place (bigger places, then shorter); a lane or track from a place within `LANE_SHARE`/`TRACK_SHARE` with a higher
  draw. Heights on the routing grid are kept in tiles (`gridHeight`), shared by the searches. `networkNear` gives
  the roads reaching a rectangle; `settlements.ts roadsNear` clips them (with streets and spurs) into segments,
  `roadsNearW` with each segment's width share (lanes 0.72, tracks 0.6), which chunkgen paints narrower (tracks as
  two ruts). A settlement whose anchor has no road gets no spur (`anchorLinked`). `roadStats` counts the work.
- **Roads round water** (`roads.ts drawnNear`): the network is found over the land alone, since routing over the
  water would need water regions all along every road's long corridor (ten times the work in a test). Where a
  road's way crosses water too wide to bridge, the crossing is replaced, where it is drawn, by a way round: from
  `ROUND.BACK` before the shore to as far after it, over land and water inside a box `ROUND.M` round the crossing
  (lakes and the sea shut, rivers crossed at `RIVER_K` the cost, so square on; cells near the buildings of the
  places there shut too). A crossing off a road's end, where a lane met its road out on the water, is led to that
  road's dry stretch; one whose own place's anchor is out on the water, to the place's spur ashore. Crossings are
  found by sampling the road a unit at a time, and a crossing's ends by walking at most `MAX_RUN` along it, so
  every chunk finds the same ones and the same ways round (`tests/roads.py`). Crossings longer than `MAX_RUN`, or
  with no way round, stay gaps (`clipRoad`). Settlement plans keep using the network as found (`roadLines`).
- **Piers** (`plan.ts addPier`): a hamlet, village or town within reach of the sea gets a kind 11 pier from the
  nearest shore, with a path down to it from the nearest street (a town tries for two); chunks paint its deck for
  far views and the model (shared with bridges) adds the piles.
- **Bridges** (`settlements.ts bridgesNear`): every wet run along a road or spur short enough to bridge becomes a
  kind 10 record in the chunk's buildings (deck from bank to bank), drawn as a model of planks, posts, rails and
  piles; the chunk still paints the narrow deck for far views. Water is sampled only within a bridge's length of the
  chunk, like `clipRoad`.
- **Building kinds and flags** (`world/edits.ts`, `world/chunk.ts KIND`): kinds 0 house, 1 church, 2 bell tower, 3 barn, 4 windmill, 5–7
  the player's lumber camp, quarry, field, 8 market stall, 9 forge, 10 bridge, 11 pier, and a city's 12 wall piece,
  13 round tower, 14 gatehouse, 15 keep (heights in `chunk.ts FORT`, models in `render/cpu/forts.js`: walls step
  with the ground, gatehouse passages are left unpainted so you walk through, people's routes ignore gatehouses);
  flags TALL (two storeys), SIGN (an inn's sign) and GRAND (a cathedral) on houses. `render/cpu/models.js` builds them for both renderers; `chunkgen.ts` stamps their heights. Its layout comes from `world/plan.ts`: one plan for every size (streets, a
  square, gardens, buildings, and the spur road that joins it to its anchor's roads, if any), with every building on
  a plot facing its street, on dry, usable land, clear of other buildings. Every road inside a settlement belongs to
  its plan or passes it in `Site.roads`, so one rule (`clearOf`) keeps all eaves a verge clear of the drawn edge of
  every road: roads are painted within `ROAD_HALF` of their line (shared with `chunkgen.ts`). Farms sit round a yard
  where the spur arrives, turned until they keep off the roads. Roads find crossings longer than a bridge, and drop
  those they find no way round, by sampling only within `ROUND_REACH` of the chunk being made. So generating a
  chunk reads water at most `GEN_REACH` away, but for the rare way round that keeps clear of a place or leads to one.
- **Life by the water (`chunkgen.ts`):** boulders (in rapids, with foam wakes, and on gravel and cobble banks) and
  rows of stepping stones are raised rock squares, so every view and the walking rules see them as ground; reeds,
  cattails and small stones are records in `chunk.plants`, drawn as billboards (GL per near chunk, CPU in the sprite
  list); lily pads are a flag on fresh water squares that the GL water shader draws (the map gets their colour baked).
- **Renderers:** the GL ground shader draws fresh water itself (depth bands over the bed, `palette.ts FRESH` with
  `FRESH_DEPTH` and `FRESH_BED`, shared with chunkgen's baked colours; flow streaks, foam,
  waterfalls on steep faces, a crisp water line where banks rise out of it); the map march animates it per cell;
  the software renderer shows the baked colours.
- **Map reflections** (`mapcam.ts REFL`, the same in `cpu/map.js` and `gl/mapgl.ts`): a pass over the finished
  frame where each water pixel mirrors the land just above it on screen, about the shore between them, so trees,
  houses and banks show in the water below them. The water mask says what each pixel is: land, no reflection (deep
  sea, lily pads), shallow sea by depth (faint, within 26 pixels), still or running fresh water (within 40 pixels,
  stronger on still water, tinted, wavering row by row with now and then a short light ripple). Ships and mills are
  drawn after it, so they don't show in the water yet.
- **Sky sheen** (`mapcam.ts SHINE`, in the same pass): every water pixel, deep sea too (mask `DEEP`), takes a sheen
  of sky toward the top of the screen.
- **Perspective reflections** (`perspcam.ts MIRROR`; `gl/fpvgl.ts SSR_FS`, `cpu/fpv.js reflectFPV`), first person
  and the close view: screen-space. The passes that draw water (near ground, far box tops; the software march)
  also write each water pixel's kind and level (GL: a second colour attachment of the post target, `T.winfo`,
  switched on only for those passes; the depth is now a texture). A last pass, before the close view's overlays,
  works out where the water at each pixel would be from its row and level, and skips pixels where something
  nearer stands in front. Because pitch moves the horizon instead of tilting the camera, the mirrored view ray stays
  in the pixel's column, so it steps up the column (at most `ROWS`) to the first pixel whose depth is within a
  thickness of the ray's; with none, the sky at the mirrored height. Mixed in by how flat the view meets the water
  (`mirrorK`), tinted, wavering in short runs. Off-screen things and things hidden behind others can't be mirrored.
  `reflStats` counts the software view's (`tests/reflect.py`).

## Showcase

`node build.mjs --showcase` builds `dist/showcase.html`: the game opened on a fixed round world (`app/showcase.ts`,
seed 4038400, round the kingdom of Elamark) as a visit, with a strip of named views (first person, close view or map)
and a note for each. Each view names its bucket (`group`; `GROUPS` orders them): the strip shows the buckets and drops
the open one's views down in `#viewMenu`; `__realm.showcase.pick(name)` opens a view as a tap would (tests/adventure.py
`tap_view` taps through the bucket). It is published as its own page for reviewing assets and scenery. Views are picked with
`tools/showcase/views.py` (it runs `views.js` in the page: water features from the water regions, reeds and lily
pads from chunks, settlements and roads near a centre, each with a dry place to stand facing it) and checked with
`tools/showcase/render.py` (a picture of each view); update the list, rebuild, republish. The real game is
published separately, once the director has seen the showcase. `npm run build` builds the game only: build the
showcase too before testing or publishing it (`tests/run.py` checks both pages' towns and cities).

## World shape (round worlds)

`world/shape.ts` holds the world's shape: `'globe'` (every world made since 2026-12-03, #seed visits too: wraps
east–west every `GLOBE.C` = 61,440 units, ice past `±GLOBE.Y`) or `'plane'` (endless: only worlds saved before
round ones, which still open), set by `initWorld(seed, shape)` on
every thread (workers get it with the seed) and stored in the save (`SaveFile.shape`; missing means plane). Every
helper there is the identity on a plane, so plane worlds stay bit for bit (the goldens).

A globe has one copy, x in [-C/2, C/2), and the rules that keep it seamless are:
- **Terrain and climate** canonicalise x on entry (`height`, `tempAt`, `moistAt`, `autumnAt`), and their noise
  repeats once round (`F`/`R` → `pfbm`/`pridged`). `globeLand` adds continents, the ice caps and the ice wall at
  latitude 1.08–1.1; `tempAt` follows latitude.
- **Worked out over an area, keyed by the one copy:** chunks (`stream.ts ck` wraps cx; `genChunk` makes the
  canonical chunk), water regions (`water.ts regionKey`; `waterAt`/`waterDist` canonicalise x and read a neighbour
  region over the line at the point moved to that region's copy).
- **Placed on a grid, hashed round the world:** grids are sizes the circumference is a whole number of (`gridOf`:
  anchors 256, cabins 320, stepping stones 32; chunks, regions, trees, rocks already are), and cell hashes and ids
  use `ringCell`, so a settlement, road or tree one lap over comes out the same (worked out separately, equal to
  floating-point noise). Road A* grain is hashed the same way; the road cache keys on the lap.
- **Detail noise** of x uses frequencies that repeat round (`fq` for `vn`; `F` for fbm), so colours have no seam.
- **Player edits** are read at their copy nearest the chunk (`edits.ts buildingsNear`, `roadsIn`; road cells
  keyed by their one copy). The rules keep positions in the settlement's frame (`state.ts atSettlement`: inputs
  from picking or the player move to their copy nearest the banner).
- **Views draw everything at its copy nearest the camera:** `dX(world − camera)` wherever a chunk origin, record,
  model face, site, ship or person is placed (both renderers, projections, `pushFaces`); settlers via `nearX`. The
  GL map's slot table holds each chunk's copy nearest the focus, and its water patterns use the square's one copy.
- **The scene stays on the one copy:** `app/lap.ts keepInLap` (start of each frame) wraps the explorer, the map's
  focus and the ships, and holds them inside the ice (`POLE_LIMIT`). Nothing on screen moves when it happens.
- `tests/globe.py` checks generation across the date line (terrain, water, settlements and roads seen from either
  side), the views from both sides in both renderers, walking over it, a building across it, the poles, and which
  shape opens.

## Kingdoms and the atlas (round worlds, prototype)

- **Kingdoms** (`world/kingdoms.ts`): a round world is finite, so its kingdoms are worked out once for the whole
  world on a 64-unit grid of land heights (`realmGrid`, `worldRealms`): capitals on a grid of kingdom cells
  (`KINGDOM.CELL` 6144: 10 round, 5 from ice to ice; some left empty), each on its cell's best city ground (low,
  flat, land round about, the sea near, not too cold), the weaker of two close capitals giving way; then every
  square of land goes to the capital nearest by travel (one heap over the whole grid, x wrapping; climbing, height
  and sea crossings cost more; past `REACH` the land is wild). Colours differ from every neighbour's; names come
  from the cell. Pure: the same on every thread (`tests/globe.py` compares a worker's with the main thread's).
- **Cities and capitals are chosen locally** (`siting`), so a chunk can find its city without the whole world:
  city cells of 3,072 (`KINGDOM.CITY`, four to a kingdom cell) each hold at most one city on their best city
  ground (also buildable: no mountain or mesa round it), a city giving way to a better one closer than
  `CITY_APART`; a kingdom cell's strongest city is its capital unless a stronger capital is closer than `APART`.
  `cityIn` reads heights square by square on this thread (cached); `computeKingdoms` runs the same functions on the
  whole grid, so both agree. Borders are still worked out once for the whole world, for the atlas.
- **The atlas** (`ui/atlas.ts`): past the map view's farthest zoom (`input/zoom.ts zoomHooks.farther`, wheel,
  pinch, the zoom-out button, or the atlas button) on a round world. Its picture (`world/atlasmap.ts`, 32 units a
  pixel, painted by climate and height, lit from the north-west; no rivers or lakes yet) and the kingdoms are made
  by borrowed generation workers (`stream.ts spawnWorker`) the first time it opens. Flat while the world is at
  least as wide as the screen (it wraps east–west), then a globe (orthographic, the picture with the kingdoms
  baked in). Zooming in past about 5 km across returns to the map there. No fog of war yet.

## Data

`world/chunk.ts` documents the chunk format: per-cell arrays (heights, colours, water flags) and flat record
arrays with fixed strides for trees (7), buildings (11) and hedges (4). Chunks are 64×64 one-unit cells and
are keyed by `ck(cx, cy)`.

## Threads

`world/worker.ts` is bundled separately and inlined into the page as a string (see `build.mjs`). Each worker
receives `{seed}` first, then `{cx, cy}` requests, and transfers the chunk's arrays back. If workers fail,
`world/stream.ts` falls back to generating on the main thread.

## WebGL2 renderer (render/gl)

- **Map view:** one fullscreen pass per frame runs the CPU view's column march per pixel, reading the world
  from `worldtex.ts` (a toroidal 2048×2048-cell window of chunk textures plus a dilated block-max map used
  to skip empty space). Cost scales with screen pixels, not with visible terrain. Then shoreline reflections
  (`mapgl.ts`), ships/sails/marker (`mapextras.ts`), haze and the nearest-neighbour upscale (`core.ts`).
  An earlier version drew every cell as an instanced box: about a million sub-pixel triangles, which ran
  slower than the CPU renderer on a real GPU. Avoid sub-pixel geometry.
- **First person and the close view:** geometry. Smooth ground meshes with bordered per-chunk data textures for chunks within
  150 units (`nearchunk.ts`), instanced boxes beyond that, coarsened to 2×2 / 4×4 blocks with distance
  (`chunkgl.ts`), billboards from one sprite atlas (`spriteatlas.ts`), model meshes with per-model atlases
  (`models.ts`), kept most recently drawn first: at least 260, more while more are in view (`bldStats`; a city
  square has ~300 in view; each model costs ~35,000 texels and ~1.4 ms to build). The camera shifts the horizon for pitch instead of tilting, like the CPU view. Near ground
  steeper than `CLIFF_SLOPE` is shaded as rock with world-fixed strata by the same rule in both renderers
  (`render/cpu/fpv.js` exports the constants, the GL shader reads them). Near chunks
  whose ground mesh isn't built yet are drawn as boxes meanwhile (the close view brings many in at once).
- Shaders reproduce the CPU's integer maths (seeded hash, dither, cloud shadows, water) in `glsl.ts`, so both
  renderers agree on patterns. Tests keep separate reference frames for each renderer.

## Known debt (fix when the area is next touched)

- Building models each carry their own pre-lit textures and draw one by one; a city puts ~300 in view. Share
  textures between buildings (by style, size and a few variants), light them in the shader, and merge each chunk's
  buildings into one mesh.
- GL reuses model and sprite builders from `render/cpu/` (models.js, ships.js, sprites.js). Move them to a
  renderer-neutral `render/models/`.

- `game/player.js` reads `keys` from input and places the first-person camera (`render/perspcam.ts`); split
  into input → intent → player rules → camera when the game-rules layer is built (step 1).
- `game/ships.js` uses `Math.random` and the render clock; give it a seeded RNG and the fixed tick.
- The map camera `MC` (`render/mapcam.ts`) and the map zoom `scale` (`render/cpu/display.js`) are used by
  input, modes and the close view; move them to a view-state module in app/.
- A few unused variables in `render/cpu/fpv.js` and `models.js` (lint warnings); they go away with the renderer.

## Porting to Godot (sketch)

| Here | Godot |
|---|---|
| core/, world/ (TS) | GDScript or C# classes; verify with the same fingerprints as `tests/golden.py` |
| world/stream.ts + worker | `WorkerThreadPool` jobs filling chunk resources |
| render/* | Low-res `SubViewport` + 3D chunk meshes + shaders (pixel look, HD-2D lighting) |
| input/, ui/ | Input map + Control scenes |
| saves (planned JSON) | Same files, read with `JSON` |

## The settlement economy

- **One clock for the rules** (`main.ts` tickRules): `economy.tickEconomy` (stores, arrivals and departures, the
  claim growing), `build.tickConstruction` (idle workers build, a crew of three to a site, oldest first),
  `steward.tickSteward` (a look round every few seconds). Tests play it forward with `window.__realm.run(s)`.
- **Staffing is derived, not stored:** `economy.staffing()` fills jobs every time it's asked: builders first (the
  number you set, else a quarter of the workers while anything is going up), then the trades you've set
  (`game.labour`, nudged from the panel), then the rest in order (fields, hall, lumber camps, quarries,
  storehouses); whoever is left builds.
  Saves hold only households, stores, timers, buildings (with their land quality `q`) and zones.
- **Zones** are squares per kind in the save; `zones.ts` keeps a square → kind map beside them. The steward's
  `findPlot` walks the zone's squares nearest the banner first, with cheap checks (footprint in the zone, a square
  of space round it and its door) before the full `placementCheck`, at most `STEWARD.tries` of those per look.
- **Input:** a map tool with `paint` takes one-finger (left-button) drags (`input.js`); a second finger, or the
  right button, moves the map as before.

## The adventurer (showcase only, behind `__ADVENTURE__`)

- **Rules, no DOM** (portable): `game/hero.ts` is the hero (stats, skills, level and XP, health, stamina, gold, gear,
  places found, times beaten), the numbers in `HERO` and the derived values (`maxHp`, `strikeDamage`, `blockShare`…),
  and the only ways it changes (`gainXp`, `useSkill`, `raise`, `discover`, `recover`). It lives in `game.hero`, made
  on first use, and is saved with the game (`readHero` repairs old or broken saves). `heroEvents` tells the UI.
  `game/combat.ts` is the fight: `creatures` (wolves), `fight` (your swing, shield, dodge), tuning in `WOLF`, `MOVES`
  and `WILD`, and `updateCombat(dt, t)`, called from the frame loop in first person (and `__realm.step`). A wolf is a
  small state machine (prowl → chase (to STANDOFF) → windup → lunge → stagger → recover (back out); flee; dead); a
  pack takes turns through one check (nobody else winding up, lunging or staggering, and a short rest after). `spawnPack` waits for its ground to exist.
- **Items and loot, rules only:** `game/items.ts` is data: `ITEMS` (each thing's icon, weight, value, where it's worn,
  stack size, damage, protection, block, pack squares, healing, a named find's blessing), `QUALITY` (grades), `LOOT`
  (tables) and `rollLoot`. An item anywhere is `{ id, q, n }`. The hero's `equip` (twelve slots) and `pack` (squares,
  `packSlots`) live in `game/hero.ts`, which derives `strikeDamage`, `blockShare` and `protection` from them; moving
  things is `game/pack.ts` (`stow`, `wear`, `takeOff`, `eat`, weight and `burden`, which `game/combat.ts` copies to
  `P.burden` for `game/player.js`). `game/loot.ts` keeps `containers` (a corpse is tied to its creature, which
  stays until the container goes), `within()` for what's in reach, `take`, `takeAll`, `drop`, and tidies emptied
  ones once you've walked off. Containers aren't saved.
- **Drawing:** `render/people.ts` adds creatures and loose containers (`lootSprite`) to the people list (`wolfSprite` in `render/cpu/sprites.js`, each
  entry with its own height), so both renderers draw them like people.
- **Sheet and loot UI:** `ui/sheet.ts` (tabs: Equipment, Pack, Skills; `cell` and `describe` are shared),
  `ui/loot.ts` (the Search button and the window), `ui/icons.ts` (12×12 icons from character maps, and the figure).
- **UI** (`ui/hero.ts`): bars, the Level button (first person only, top left), the message feed, a red
  flash when hurt, and the sword and shield on their own canvas over the view (pixels about a hundredth of the
  screen's short side). Keys are its own (G is taken: the renderer switch).
- **Gestures** belong to `input.js`, which owns the view's pointers: the look touch (right side) is classified as a
  tap, a hold or a flick (`GESTURE` holds the thresholds) and handed to `fpvHooks` (tap, hold, flick, and the mouse
  buttons while the pointer is locked, a controller's Y for the sheet), which `ui/hero.ts` fills in. Flicks count
  only while `fpvHooks.armed()` (a fight is on), and put back the view the swipe turned (looking is never held
  back: that read as a hitch).
- **Controllers** (`input/gamepad.ts`): `pollPad(dt)` runs first in each frame (and in `__realm.step`), reads the
  first controller (standard mapping), turns the view itself, leaves walking in `fpvCtl.pad` for `game/player.js`,
  and sends fight moves through the same `fpvHooks`; on the map it pans, turns, zooms a step at a time, drops in.
  Behind `__ADVENTURE__` for now. Browsers report a controller only after a button press; a page whose host forbids
  the gamepad feature gets none (no error).
- **Flag:** `__ADVENTURE__` (build.mjs) is true in the showcase only, like `__CITIES__`; the game build never calls
  `updateCombat` or `initHeroUI`. Tests: `__realm.adventure` {hero, creatures, fight, spawnPack};
  `tests/adventure.py` plays a fight with touch gestures on a stepped clock.

## Combat feel (showcase only)

- `game/combat.ts` emits `fightEvents` (swing, hit with its tier and combo, whiff, block, hurt, dodge, dodged,
  windup, lunge); the rules know nothing of how they look or sound. `FAVOUR` holds the player's quiet advantages and
  the input buffer; `fight.queued` is a buffered cut or dodge.
- `render/fx.ts`: hit-stop (`feel.stop`; main.ts holds you and the fight while it runs), the camera's shake and push
  (`cameraNudge`, applied round the draw in main.ts), pooled sparks, debris and numbers drawn as billboards with
  the people (`fxShown`), `feel.alpha` for drawing creatures between fight steps, `feel.density` from the quality
  tier.
- `audio/sound.ts`: Web Audio, started on the first touch (`initSound`); sound effects from `fightEvents`,
  `lootEvents` (game/loot.ts) and `heroEvents`; the music scheduled a beat ahead; the dip and the muffle.
- main.ts `adventureFrame`: the controller, you, and the fight at a fixed step (`FIGHT_STEP`) with an accumulator;
  `qualityTiers` (three tiers with hysteresis) replaces the one-off resolution drop in the adventure build.
  `render/warm.ts` makes the fight's and lairs' sprites ahead, about 2 ms a frame.
- `game/player.js`: with `P.feel` (set by the adventure UI) movement eases (`MOVE`), and jumps go through
  `jumpPress`/`jumpRelease` (coyote time, buffer, short hop); without it, movement is as before (the game build).
- `ui/hero.ts`: edge indicators (`edgesTick`), low-health desaturation (`DRAIN`: a CSS filter on both canvases,
  `#view` and the GL renderer's `#glview` over it), the combo, the
  corner banner, the ♪ button. Sprites (`wolfSprite`, `banditSprite`) take hurt 0/1/2 (none, pale, white) and get an
  outline from their own colours (`outlineIn`).

## Day and night (showcase only, behind `__SHOWCASE__`)

- `world/daytime.ts`: the hour (`daytime.hour`, `DAY.LENGTH` real seconds a day; `tickDay` from main.ts each frame,
  `advanceHours` for travel and rest), `nightness`, `isNight`. The game build stays at noon.
- `render/daylight.ts`: keyframes (`KEYS`) eased by the hour into a `Light`: `tint` and `desat` (how lit things are
  graded), the sky's `top` and graded `horizon`, the dawn/dusk `glow`, cloud colours, `win` (window light), `stars`,
  `sun`. `grade()` for colours on the CPU side. Off (identity) in the game build.
- GL: `dayc()` (fpvgl.ts `DAYC`, uniforms `u_tint`, `u_desat` set by core.ts `commonUniforms`; `u_desat` < 0 is off)
  grades after the fog in `fog()`; `fogE()` doesn't (fires: billboards with `u_emit`; lit windows). The sky shader
  draws the hour's sky, glow, stars, sun and moon (`u_LD` = world/sun.ts L3); the SSR pass's sky fallback and the
  swell's crests follow. Windows: wall textures mark glass (render/cpu/twice.ts `markGlass`, 1 lit / 2 dark,
  `WIN_LIT` lit) and models.js `litTex` carries it in the texel's alpha (254 / 253); `MODEL_FS` lights alpha 254 by
  `u_win`.
- CPU: the sky by the hour (`skyBody` for sun, moon, stars), then `gradeFrame` over every pixel not sky and not
  glowing (`emis`, set by fires and lit windows in `rastTri`) before the reflections, which see the graded scene.
- Night in the wild: game/combat.ts `NIGHT` (wolves roam round home, notice from further; bandits asleep, notice
  close, `P.running` wakes them sooner); render/people.ts lies sleeping bandits down.

## Art rules on water (showcase only, behind `__SHOWCASE__`)

The art rules (docs/DESIGN.md, combat feel) on water in first person, in both renderers.
- `render/artrules.ts`: the switch (`art.rules`: on in the showcase, off in the game), the water's ramp
  (`FALL_RAMP`: six grey-teals from the director's reference falls, `FW` naming the steps) and the numbers both
  renderers draw from (`FALLS`, `FOAM_DASH`, `FOAM_LUMPS`, `SWELL`, `waterNoise`). The showcase's "Art rules" button (`#artBtn`, app/showcase.ts) flips it, to compare.
- `render/gl/fpvgl.ts` `SSR_FS`: with the rules, `swell()` samples two layers of `waterNoise` (artrules.ts; core.ts
  uploads it filtered, mipmapped and tiling, `u_wnoise` on unit 6) at the pixel's place on the water (from its row and
  column; `u_cxy` the camera), each scrolling its own way (`SWELL`), with `textureGrad` given the water a pixel covers
  (d/f across, d²/(h·f) along) so distant water evens out instead of shimmering. The weighted sum, with an ordered
  dither of `SWELL.DITH` spread, is cut at `TROUGH_AT` and `CREST_AT`; the reflection is fetched a few pixels off by
  the swell. Lily pads (`g_pad`, set by `freshColor`) write no mirror kind.
- `render/gl/glsl.ts`: with the uniform `u_rules` set (render/gl/core.ts), a falls' face is drawn by `fallRules`
  instead of `fallColor` (render/gl/fpvgl.ts passes the face's foot and lip), and foam in `freshFx` is dashes along
  the current's lanes instead of specks. `ramp4` picks a band of the ramp and dithers only within a band's edge. A
  falls' lanes follow the world axis nearest the face: lanes across the bilinear slope turned to noise far from the
  origin (`fallColor` still has that speckle).
- The sea (`SEAW` in render/gl/glsl.ts `seaRules`, render/cpu/water.ts `seaRules`; `BREAKERS`, `SEA_FOAM`): in the
  map's palette (`u_WC`, `u_WLINE`, `u_CALM`; render/cpu/palette.js), by the depth bands the map uses, dithered where
  two meet. Near, depth, the wave phase `wn` (world/chunkgen.ts: it grows out to sea) and the swell's reach are
  interpolated across the square so crests are lines (the reach only from sea neighbours, so the shore keeps the
  sea's); `wavePh` = `wn`·`SPACE` + time·`RATE` brings each crest shoreward. `openK` turns the reach (the sea's
  openness bits, `wf>>5`) into 0–1: none (calm colours, no waves) at `OPEN`, full at `OPEN_FULL`.
  Foam writes no mirror kind (`g_foam`, `foam.on`). The lace's dashes lie along the camera's sideways direction so
  they read level on screen. Far squares (box tops) use the square's own values and no lace.
- The swell's reach (world/chunkgen.ts `EXPOSURE`, `exposure()`; showcase only: the game keeps plain openness in the
  same bits): on the 8-unit grid the openness already uses, open water (openness `SEED`+) passes its openness on
  through wet cells, `FADE` less a step (diagonals √2 more), for `REACH` steps, each step computed from the last; a
  step is blocked where land lies at either centre or between them (the midpoint, or the shared corner for a
  diagonal). The grid reaches `REACH`+2 cells past the chunk, so every path that reaches a cell a square reads lies
  inside and neighbouring chunks agree with no seam. Each square takes the wet cells round it, weighted by nearness
  (dry ones left out; a ring further where none of the four is wet). The map reads the same bits, so it agrees.
  Costs about 0.8 ms a coastal chunk.
- Waves have height: the near ground mesh's sea corners rise by `waveZ` (render/gl/glsl.ts `WAVEZ`, read in
  `GROUND_VS` from the wave phase in `u_fl`; render/cpu/water.ts `waveZ` per square in the CPU march), so a crest
  hides the water behind it. Far box tops stay flat. The sea writes its mirror at the wave's own height (`v_z`), so
  reflections on a raised wave line up instead of breaking into the mesh's triangles.
- The beach (`WET`): low land within `FIND` squares of the sea takes the nearest sea square's wave phase; its distance
  from that square stands for how far up the beach it is; the sheet, then wet and damp shades that dry over the wave.
- `__SHOWCASE__` is defined for the worker build too (build.mjs), for world-generation trials such as `TREE_AGE`,
  `EXPOSURE` and `MARSH`.
- Marshes (world/terrain.ts `MARSH`, showcase): in `height()`, where the broad lie `gE0` is land (smooth from `B0` to
  `B1`) and the relief `e` is low, `e` is floored softly (softplus at `FLOOR`, `SOFT` wide), so a dip stays a dip a
  little above the sea; everything reads `height()`, so rivers, lakes, settlements and roads all see the marsh.
  `gMARSH` (how marshy) and `gINLAND` go to chunkgen.ts (`MR`, `IN`): `marshAt` colours marsh ground, low inland
  ground is not sand, and reeds grow in drifts on marsh. Reeds by the water: the sea counts as water in `LD` (no
  reeds across a river's mouth) and never stand on the sea's floor. Wet-sand and river-shore fades are noise
  patches rather than the ordered pattern (which showed as a checkerboard of whole squares on flat ground).
- Piers (world/plan.ts `addPier`, `openWater`, `OPEN`, showcase): a shore counts only if the water runs out `REACH`
  units, is water `SIDE` radians to either side at `WIDE`, and reaches `DEEP` within `PIER`.
- Trees drawn twice (render/cpu/trees.ts `treeRiver`, from the prototypes in tools/art-proto.ts, which now imports
  them): `treeSprite` (render/cpu/sprites.js) returns them while `art.rules` is on, cached apart from the old ones,
  each with `.far`, its half-size copy (`halve`: each 2×2 block its most common colour, the darker on a tie; clear
  where most of it is). Both renderers draw `.far` once the tree is smaller on screen than `FAR_AT` of its own
  height in pixels: render/cpu/fpv.js `farOf`; in GL the tree list carries a second atlas rect (render/gl/
  nearchunk.ts `billboards`, 32-byte instances, attribute 2 `a_r2`; 0 wide for every other list, set each frame) and
  `BB_VS` picks. Switching the rules rebuilds the near chunks (fpvgl.ts `sweepNear`). A sprite takes about 8 ms to
  draw, the first time it's needed (some sixty in all).
- Everything else drawn twice, for review (render/cpu/twice.ts; tools/art-twice.ts writes the sheet, now beside
  twice, for the review page): people, bandits, the wolf, things and lair litter from `rig`, a puppet of parts
  (`cap` tapered capsules, `ell` ellipses, `face` flat faces, `clip`), each pixel the nearest part, lit as a solid by
  its ramp (`soft` lights a part flatter: faces), a shadow line where a nearer part crosses a farther (`line: false`
  for masses that run together, thin blades), an outline in the parts' own darks; `personTwice` keeps the look
  system (`lookOf`, the same hashes as personSprite). Hedges as the river trees (masses packed with leaf clumps);
  reeds, tufts, puffs, the campfire's flame; `wallTwice` and `roofTwice` the building textures at `TX2` = 24 texels
  a unit (render/cpu/models.js wallTex and roofTex, now exported for the sheet); `iconTwice` doubles an icon by
  Scale2x only (not used).
- In the showcase with the art rules: render/cpu/sprites.js returns them (`twice`: cached apart, `.s` = 2 for the few
  things sized by their pixels, render/people.ts `pxH`; `.far` the half-size copy). Sprites drawn frame by frame
  (people, creatures, puffs, tufts, the flame) are drawn twice within a budget of generation time a frame
  (`twiceFrame`, set by both renderers and render/warm.ts), today's sprite standing in until then; a chunk's lists
  always get theirs. Far copies: GL near-chunk lists carry a second rect (trees, hedges, plants), dynamic billboards
  pick on the CPU side (fpvgl.ts `farRect`), the CPU view `farOf`. wallTex/roofTex return the twice textures and the
  gable's uv follows (`TXA`); switching the rules drops built houses (GL `bldMeshes`, CPU `checkBuildings`). The
  sprite atlas starts again when full (spriteatlas.ts `atlasGen`; fpvgl.ts rebuilds the near chunks' lists).
- `render/spray.ts`: finds falls' feet near you every half second from the loaded chunks (neighbouring fresh-water
  squares whose levels differ by more than `CLIFF_SLOPE`), and keeps a fixed pool of mist puffs (`mistSprite`,
  render/cpu/sprites.js, the smoke's dithered puff in the water's ramp) and droplets; render/people.ts draws them,
  main.ts ticks them while the rules are on.
- `render/cpu/water.ts`: the same for the CPU view, with the same hash: `freshRules` (fresh water's colour by depth,
  streaks, foam dashes, glints, lily pads; `pad.on` where it drew a pad, which then isn't mirrored), `fallLane` and
  `fallAt` (a falls a column at a time), `swellRow` and `swellAt` (the swell a row at a time: the level of detail is
  set once a row; the nearest mipmap level, where GL blends two). render/cpu/fpv.js calls them only for samples it
  draws. A steep face of fresh water is a falls only where its lip and its foot are both water (`sideAt`), as in the
  GL view; else it is drawn as rock. Costs a few milliseconds a frame at the showcase's resolution.

## Lairs (showcase only, behind `__ADVENTURE__`)

- **Placement** (`world/lairs.ts`, pure, both threads): cells of `LAIR.CELL`; each cell tries `TRIES` spots, each kind
  allowed there (`LAIR.share`) scores each spot with its rule in `RULES` (land, cover, distances to settlement
  anchors, to main-road corridors (straight lines between linked anchors: `linksOf`), to the nearest capital), and
  keeps its reasons; the best scoring above `LAIR.min` takes the cell (`rawLair`); `lairAt` lets it give way to a
  stronger one of its kind within `LAIR.apart` (or any within `ANY_APART`). `lairsNear`, and `lairsSoFar` /
  `lairsNearBudget` for working them out a few milliseconds at a time. `tools/lairs-proto.ts` counts and pictures
  them.
- **Built lairs** (dens and camps): `lairLayout(l)` (cached per lair; skipped if its spot is wet, or a road runs
  through a camp) gives the buildings (world/chunk.ts `KIND.TENT`, `DEN`, `CART`, `FIREPIT`: models in
  render/cpu/models.js `buildLairKind`, stamped from above in world/chunkgen.ts), the fire, the stash spot, litter
  (render/people.ts draws it as billboards, `propSprite`), the clearing (no trees) and trodden ground, and where its
  people stand. A camp's wrecked cart goes by the nearest drawn road (`drawnNear`), so chunkgen looks for camps up to
  390 off (`builtNear(…, 390)`).
- **Shapes of the others** (shrines, barrows, warrens; nobody lives in them yet): `lairLayout` → `shapeLayout`: a
  shrine's ring of `KIND.STONE` (a standing stone: its height in the record's wall field) round a `KIND.ALTAR`; a
  barrow's `KIND.BARROW` (a long mound over the ground as it lies, built on a grid with `height()` under it, its stone
  front toward the downhill side); a warren's `KIND.HOLE`s along the slope with `smoke` points. `builtNear` lists all
  of them (further than 16 off, camps only).
- **Far sights:** `render/people.ts lairSights` gives each live camp's fire and its smoke puffs (`smokeSprite`) up to
  `SIGHTS.REACH`, and a thread of smoke from a warren's `smoke` points (`SIGHTS.THIN`); both renderers draw them with
  their own fires and billboards.
- **People and knowledge:** `game/lairlife.ts` wakes a lair within `LIFE.WAKE` (its members as creatures with a
  `home`, resting; who, how many and their stash by `PEOPLE[kind]`; a barrow only by night) and sends them home past
  `LIFE.SLEEP`; creature kinds are tables in game/combat.ts (`WOLF`, `BANDIT`, `GOBLIN`, `CULTIST`, `DEAD`: health,
  speeds, tells, `DAY`/`NIGHT` notice, `ROAM` by night, `TALL`); the people-shaped ones are drawn with the bandit rig
  and their own looks (render/cpu/twice.ts `lookOf`: looks from 2e6 goblins, 3e6 cultists, 4e6 the dead); counts them down on `creatureEvents` and clears the lair
  (`game/lore.ts`, saved) at zero. `game/combat.ts` has the creature kinds (`KINDS`: wolf, bandit), the 'rest' and
  'home' states and the leash. `game/lore.ts` keeps rumours and finds; `ui/lairs.ts` draws the marks (map overlay in
  render/overlays.ts, the atlas in ui/atlas.ts) and the lair layer's switch and info.

## High points (showcase only, behind `__ADVENTURE__`)

- **Placement** (`world/lookouts.ts`, pure, both threads): like the lairs: cells of `LOOKOUT.CELL`, `TRIES` spots each
  walked uphill to a crest (`crest`), scored per kind by `RULES` (the crest's rise over a ring of `LOOKOUT.RING`, and
  the lairs' `spot` facts: roads, anchors, capital), the best above `MIN` takes the cell; `lookoutAt` gives way to a
  stronger one within `APART` and to any lair within `LAIR`. `lookoutsNear`, `lookoutsSoFar`. `over` = the rise plus
  a tower's height (`LOOKOUT.eye`, from world/chunk.ts `STAND`). `tools/lairs-proto.ts` pictures them with the lairs.
- **Built:** `lookoutLayout(o)` (cached; nothing on a wet spot or within 9 of a drawn road): `KIND.WATCH` (door toward
  the nearest road), `KIND.RUIN`, `KIND.CAIRN`, with a clearing and worn ground. world/chunkgen.ts stamps them with
  the lairs (`lookoutsBuilt` joins `builtNear`): the watchtower's walkway walkable inside a square's width of parapet
  (so you can't step off), the ruin's broken floor inside walls as high as `ruinWall` (shared with the model). Models:
  render/cpu/forts.js (watchtower: the keep's `battlement`; ruin: `broken` wall textures cut along `ruinWall`, a plank
  floor with gaps, fallen stones), render/cpu/models.js `buildLairKind` (cairn).
- **Play** (`game/lookouts.ts`): `lookoutAct` (climb a tower from within `LOOK.REACH` of its wall; climb down from its
  top to its door), shown and done by the use button (ui/loot.ts, R or X, when nothing's to search); `tickLookouts`
  (from main.ts's adventure frame): at a tower's top or within `LOOK.CAIRN` of a cairn, once per arrival, `lookOut`
  (game/lore.ts: a pending rumour with its own words) over `LOOK.SIGHT + over × LOOK.PER + scoutReach()`, and the
  first time XP and `lore().looked` (saved), which ui/lairs.ts marks on the map.

## Trade, horses and travel (showcase only, behind `__ADVENTURE__`)

- **The use button** (`game/acts.ts`): parts of the game register a source of what can be done where you stand
  (`actSource(rank, f)`: horse 1, high points 2, market 3); ui/loot.ts asks `actHere()` when there's nothing to search.
- **Markets** (`game/market.ts`): `placeHere()` (the settlement you stand in, as a `Place` with its name from
  world/names.ts `placeName`), `wares(p)` (stock rolled from the place and `daytime.day`, today's purchases kept per
  session), `sellPrice`/`buyPrice` (MARKET shares, haggling, the place's goodwill), `sell`, `buy`. ui/market.ts is the
  window (Sell, Buy, Stable, Carts), opened through `marketHooks.open`.
- **Horses** (`game/horse.ts`, saved as `game.travel`: the horse, riding, `owed`, `goodwill` by place id): `hire`,
  `buyHorse`, `giveBack`, `payOwed`, the ride/get-down act, `horseTakes` (game/combat.ts calls it for every bite),
  `thrown` (beaten), `tickHorse` (follows you, sets `P.eyeUp`; left behind or overdue → `lose`). Drawn by
  render/people.ts (`horseSprite`, render/cpu/twice.ts `horseTwice`), its neck under you by ui/hero.ts `drawMount`.
- **Ground** (`game/ground.ts`): `groundKind(x, y)` from the chunk square's side code (2 road, 4 snow, 3 sand), the
  trees round you and the terrain's marsh; `tickPace` sets `P.pace` (game/player.js multiplies its speed).
- **Journeys** (`game/journey.ts`): `lairsAlong` (budgeted), `plan` (hours, trouble by day and night, from
  `stepRisk` over stretches of `JOURNEY.STEP`), `overLand`, `setOff`, `tickJourney` (on the map: moves `P`, advances
  the clock, rolls trouble per stretch: `trouble` spawns wolves or bandits and drops you in), `halt`; carts:
  `passages(p)` (world/roads.ts `linksOf` from the place's anchor) and `takePassage`. ui/travel.ts: the map-tap panel
  (wraps `mapHooks.tap` after ui/lairs.ts), the bar, the camera following, `journeyHooks.arrive` → `enterFPV`.
- **Ships:** `game/journey.ts ports(p)` (towns and cities near the sea, `coastal`, with a pier, kind 11, within
  `SHIP.REACH`; world/roads.ts `anchorsIn`; the first look plans those settlements, about a second) and `takeShip`
  (the 'ship' pace, no trouble).
- **Standing** (`game/standing.ts`, stored in `travel().goodwill` and `travel().bounty`): `nudge`, `lairCleared`
  (game/lairlife.ts calls it), `collectBounty` (ui/market.ts on opening), `standingWords`.
- **Weather** (`world/weather.ts`): `skyAt(x, y, hours)` (two noises over position and time), `tickWeather` (main.ts,
  eased; `weather.hold` for the showcase) → render/daylight.ts dims, greys and hides the sun under cloud (cached by
  hour and sky), ui/hero.ts `drawRain`, game/ground.ts slows (`GROUND.RAIN`), game/combat.ts `RAIN_HIDES`.
- **Travellers** (render/people.ts): along world/roads.ts `networkNear` roads (not tracks), one to `TRAVEL.EVERY`
  units, ping-ponging at `TRAVEL.SPEED` from a phase hashed from the road and their index.
- **Quests** (`game/quests.ts`, saved as `game.quests`: `taken`, and `over` ids): five tasks (`clear`, `bring`,
  `deliver`, `find`, `scout`), `met(q)`, `take` (a delivery's item into the pack; a find's bundle put out as a
  container, put back after a load), `handIn(placeId)` (ui/market.ts on opening: rewards, standing, deliveries),
  `tickQuests` (fail when late; tell once when met). **Notice boards** (`game/notices.ts`): `TEMPLATES` (data: sizes
  that post it, `bind(place, rng)` finding a real target, word pools with {blanks}, reward and hours), `notices(p)`
  (rolled from the place and the week, without what's taken or over). Quest items in game/items.ts (worth nothing,
  can't be sold). ui/lairs.ts marks quest targets (gold) and tells their text on a tap.
- **Controller in windows** (`input/padmenu.ts`): `padWindow()` (the open window, topmost first: `PADMENU.WINS`)
  and `padMenu` (spatial focus moves, A clicks, B closes); input/gamepad.ts hands it the pad while a window is open.
  Windows redraw themselves (innerHTML), so the highlight is remembered (`mem`: the button's likeness `sig`, its data,
  label and words, and where it was) and put back on the same button or the nearest (`recall`), never the first.
  `padTab(w, ±1)` (the bumpers): the window's `[role=tab]` or `.tabs [data-tab]` buttons. `padAlt(w)` (X): a bubbling
  `padalt` event on the focused button that a window may answer (ui/sheet.ts: wear, eat, take off). `padOn()` for hints.
- **The journal** (`game/journal.ts`, saved as `game.journal`): `note` (every hero-feed line, through `keepJournal`,
  which ui/hero.ts calls once; `JOURNAL.LOG` kept), `notePlace` (game/combat.ts on finding a place: name, kind,
  where). `ui/journal.ts` `journalHtml()` is the sheet's fourth page: quests from game/quests.ts as they stand (what's
  left, `whereFrom` in strides and a compass way, hours left), places nearest first, what happened by day. J or the
  controller's Menu button (`fpvHooks.journal`, ui/sheet.ts `journalKey`).
- **The compass** (`ui/compass.ts`): `compassTick` (a few times a second): bearings relative to `P.yaw` within
  `COMPASS.HALF`, icons from ui/lairs.ts `LAIR_ICON` plus settlement icons, drawn to small data-URL images (cached).
- **Tufts and ground clutter** (`render/tufts.ts`): `tuftsAround` lists what both renderers draw (it was two copies,
  in render/gl/fpvgl.ts and render/cpu/fpv.js): reach, thinning and growing in (`TUFT`, the game's own values
  until the move), two rings (the fine grid to `NEAR`, a coarser one with bigger tufts beyond), clutter kinds 5–8
  (render/cpu/twice.ts `clutterTwice`, drawn only the new way). Bark: render/cpu/trees.ts `barkOf`/`barkPx`.
- **Gear comparison and slots** (ui/sheet.ts): `describe` adds `compare` for wearables (against what's worn in the
  slot); the Equipment tab lists what fits a slot, sorted by `best`. Window sizes and squares from CSS variables
  (`--win`, `--cell`, `--winfont`) that grow on bigger screens.
- **Sorcery** (`game/sorcery.ts`, saved as `game.sorcery`: corruption, pacts, relics taken, deeds): `POWERS` and
  `STAGES` (tables), `powers()` (from relics carried, items' `power`, and pacts), `cast` (game/combat.ts `aimAt` for
  the bolt, which flies as a `Bolt` in `bolts` and lands through `tickBolts` → `sorceryHit` (a hit event with
  `src: 'witchfire'`) and `landHooks`; `fight.ward` with `WARD_LETS`, game/lore.ts `lookOut` for the far eye; prices; witnesses through
  game/market.ts `placeHere`), `corrupt` (stages told), `tickSorcery` (hunger by the hour), `ruinTop` (game/lookouts.ts
  at a ruin's top: the relic), the altar's act and `makePact`, `shunned` (ui/market.ts). ui/sorcery.ts: the power
  buttons, keys and controller hooks, the cast flash, the corruption bar, the pact window; ui/hero.ts the hand,
  ui/icons.ts `figure(stage)`, ui/sheet.ts the Sorcery section.
- **Patrons' demands** (`game/patrons.ts`): `DEMANDS` by patron (data: clear lairs of some kinds, or bring n of an
  item; words), `demandOf(shrine)` (this week's, as a game/quests.ts Quest whose `tpl` is 'patron' and `from` is `fromShrine(l)`, 10¹² + the shrine's id: place and lair ids can both be negative),
  `takeDemand`, `meetDemand` (handIn at the shrine, `favour` +1, corruption). game/sorcery.ts: `GIFTS` (a patron's
  power), `DRAUGHT`, `DREAD`, `FAVOUR_K`; `castHooks` pass the creature drawn from. The altar's act: kneel (a pact) or
  kneel before your patron (`pactHooks.demand`, ui/sorcery.ts).
- **Sorcery on screen** (`render/spells.ts`, `render/cpu/spellart.ts`): `spellShown(t)` lists what to draw (bolts,
  where they landed, the ward's runes and shadows, the far eye) as `Shown` with `emit` (it glows); render/people.ts
  adds it with the people; both renderers draw glowing people unshaded (GL: a second batch with `u_emit`; CPU: kind
  501, which sets `emis`). The sprites (spellart.ts, after pixel-vfx-codex, MIT) are pure functions of their frame:
  `lit`/`solid` resolve light through `RAMP`s with a 4×4 ordered dither; tools/spells-sheet.ts pictures them.
  render/fx.ts `glowBurst` (embers that glow; `px` sets their size). The world's taint: render/daylight.ts `taint.k`
  (set by ui/sorcery.ts from corruption, `TAINT_SHOWS`) tints and greys the light and bruises the sky; `#taintEdge`
  darkens the screen's edges by stage. audio/sound.ts listens to `castHooks` and `landHooks`.
- **Talking** (showcase): `game/folk.ts` says who stands where (`keepersOf(st)`: keepers at stalls, the smithy, the
  inn, the church, the pier, and the board, cached; `ROLES` their titles, hours and offers; `STALLS` the trades round a
  square; `talkableNear()` for the use button, puppets included; `talking` stands the one you talk to still).
  `game/talk.ts` reads `src/talk/folk.talk` (esbuild's text loader; `parse` reports problems, which
  tests/adventure.py checks are none), `say(ctx, node)` picks a line and the choices that may be shown (`COND`,
  `WORDS`, the file's pools, actions only where the speaker offers them), `moodOf`, and who you've met (saved as
  `game.talk`). `game/market.ts` `TRADES` (sells, buys by goods: game/items.ts `GOODS`), `wares(p, trade, who)`,
  `buysIt`. ui/talk.ts the talk window (typing, voice, portrait), ui/market.ts the counter (`openCounter`: one
  person's tabs, Back to the talk). render/cpu/portrait.ts `portrait(look, role, mood, open, blink, cold)`
  (tools/portrait-sheet.ts); audio/voice.ts `voiceOf`, `syllable`. render/people.ts draws keepers and the board.
- **Ambience** (showcase): `audio/ambience.ts` `tickAmbience` (footsteps by game/ground.ts `groundKind`, bells at
  `AMB.BELLS` hours from the nearest church tower, the smithy's hammer, the market's babble through audio/voice.ts,
  dogs at corruption's stage, birds and night sounds), through audio/sound.ts `amb` (placed, panned voices). Barks:
  ui/talk.ts `barkTick` (`BARK`; a script's `bark` node; game/folk.ts `folkAround`). Chimney smoke: render/people.ts
  `CHIMNEY` (`frac` keeps the phase right for negative coordinates).
- **Events** (showcase): `game/events.ts` — `EVENTS` (rate, gap, walk, cell, watch...), `TEMPLATES` (a row each:
  setting, weight, hours, cooldown, once, `when`, `cast` placing its people/props/creatures/lights round you, `do`
  handlers its script's `/do:<name>` choices call, `tick`), `history()` (saved as `game.events`: slots done, what
  fired where and when), `eligible(whereNow())`, `tickEvents` (a slot: cell × watch, hashed), `begin`, `eventDo`,
  `force` (tests), `extraFolk` (game/folk.ts: the event's people are about like anyone). Words: `src/talk/events.talk`
  (game/talk.ts reads it with folk.talk; a Folk's `script` picks it). Drawn: render/people.ts (people, props),
  render/spells.ts (ghost lights, a falling star: spellart `wispTex`, `starTex`). ui/talk.ts calls, talks, ends.
- **Clutter** (showcase, by the art rules): `world/yards.ts` `yardOf(st)` (props round a settlement's buildings by
  kind and role, cached, kept out of buildings and water; `YARD` the odds), drawn by render/people.ts with the people;
  sprites `render/cpu/yard.ts` (`yardTwice`, `YARD_H`; tools/yard-sheet.ts) through sprites.js `propSprite`, which
  draws them only by the art rules. High points' clutter is `props` on world/lookouts.ts layouts (the lairs' prop
  kinds, so it draws either way).
- **Rest and the treasury** (`game/rest.ts`): `sleepAtInn(p)` (the market's Inn tab), and an act at your banner
  that moves `hero.gold` into `game.resources.gold`.
- **Saving the clock:** game/save.ts writes `game.time` from world/daytime.ts (`day`, `hour`) and restores it.

## People

- **Puppets, not agents** (`world/people.ts`): a person is a route (door → destination, flat x,y pairs), what
  they do there (stand, hoe, hammer, or go inside), how long, a while indoors at home, and a phase. `poseAt(p, t)`
  is a pure function of that and the clock: nothing is stored or saved, and only people near the camera are
  posed. The walk frame flips every step of distance, so feet don't slide.
- **Generated settlements:** `puppetsOf(st)` makes one person per house from the plan: each house records the
  street it faces and where along it (`Bld.on`, `Bld.at`; the plan's `fronts`, lanes starting on the main street),
  so routes run door → street → along streets → the square, a field past the last house, the church or smithy, or a
  neighbour. A route that crosses a building or water is dropped for a step outside the door.
- **Keeping off things** (showcase): routes step round the yards' clutter (`around`: world/yards.ts `yardOf`, by
  8-unit square, `KEEP_OFF.WIDE` how wide each kind is) and keep off field hedges (`crossesHedge` / `hedgeSquare`,
  memoised per settlement, with the roads round it binned once): a field spot is tried `KEEP_OFF.TRIES` times, and a
  route through a hedge is dropped like one through a building. The hedges are one rule shared with world/chunkgen.ts
  (world/settlements.ts `fieldAt`, `hedged`), which in the showcase leaves gaps (`hedgeGap`, `HEDGE_GAP`) round
  buildings and before a house's door, so no hedge stands between a door and its street. tests/towns.py checks the
  showcase's people never stand in a drawn hedge or in the clutter.
- **Your settlement:** `game/settlers.ts` makes them from the economy, so what you see matches the panel: a worker
  at every staffed job (hoeing fields, hammering at lumber camps and quarries, inside storehouses and the hall),
  builders hammering at sites, one of each household on errands to the banner. Routes are paths over squares
  (roads cheaper, buildings and deep water blocked), rebuilt when buildings, staffing or households change.
- **Drawing** (`render/people.ts`): both renderers ask `peopleNear` for posed people round the camera (or the close
  view's focus) and draw them as billboards like the tufts: `personSprite` (`render/cpu/sprites.js`, 12×24 pixels:
  front, back, side and its mirror; walking, standing, hoeing, hammering; hooded cloaks in the cold), never
  mirrored for the sun.

