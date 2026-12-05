# Design notes

Decisions made with the game director, newest last. Keep this file current; it is the source of truth when
the chat history is gone.

## Vision

A kingdom-building game in an endless pixel-art medieval world. You explore freely, choose a place to found a
settlement, build it up, and fund it with treasure from dungeons and quests. Immersion matters: small
surprising details, rich lighting, long view distance, an interactive world and believable NPCs.

**The arc (2026-12-02):** you start as an adventurer travelling between villages, towns and cities, gathering
resources and gear, which is what draws you out into the endless world; in time you pick a place and settle down.
The setting was **low fantasy** (since 2026-12-04: **sword and sorcery**, see the tone below), and the world is **unleveled**: places are as dangerous and as rewarding as they are,
whoever walks in, never scaled to you. The pieces needn't be built in that order. Villages, towns and cities come
from a settlement generator (concept: a walled river-mouth city with a castle on the cliff, a rich quarter below it,
the commoners' quarter with temple and square inside the walls, market and port on the harbour, an island quarter
with an old lighthouse, and villages outside the walls).

## Decisions (2026-12-02)

- **Roles.** The director owns the game design; engineering owns the codebase and raises design questions
  before building. Ideas are talked through, with maintainability in mind, before code is written.
- **Godot port is likely later.** Architecture keeps rules, data, saves and world generation portable and
  isolates the renderer (see ARCHITECTURE.md).
- **Renderer: WebGL2 next**, replacing the CPU renderer once a side-by-side test page matches or beats the
  current look. WebGPU was considered; WebGL2 runs everywhere, its shader language is close to Godot's, and we
  don't need compute shaders yet. The renderer boundary keeps a later switch contained.
- **Look: HD-2D** — pixel textures and sprites with modern lighting (dynamic lights, glow, shallow depth of
  field for a miniature feel). Planned immersion features: day/night cycle (first), volumetric-looking clouds
  and light shafts, firelight from windows and hearths, water reflections, wind in trees and grass, chimney
  smoke, birds, ambient sound.
- **Settlements.** Start small. Players explore until they find a spot and plant a settlement there, which
  claims an area that grows with the settlement. Generated villages are **neighbours** for now; takeover and
  hostile neighbours may come later.
- **Building placement** happens from the map view on the world's one-unit grid, with four rotations.
  Placement flattens the footprint and clears trees, using the same code path as generated villages.
- **Roads:** a player setting chooses between drawing roads by hand and automatic connection. Both store
  roads the same way (a list of road squares).
- **Resources:** start simple (wood, stone, food, gold). Production depends on surrounding terrain.
  Production runs **only while the game is open** (no offline catch-up).
- **Economy** includes treasure brought back from dungeons and sold for gold.
- **Adventure:** start with abstract expeditions (send a party, auto-battle over real time, loot returns).
  First-person dungeon combat comes later; dungeon definitions are shared so the auto-battle can remain as
  an auto-resolve option. *(Superseded 2026-12-03: you play the adventurer yourself, see "the adventurer" below;
  expeditions may come back for once you've settled.)*
- **No character stats or inventory yet**; revisit when first-person combat becomes playable. *(Superseded
  2026-12-03.)*
- **NPCs (later):** believable daily routines and reactions to the player. This needs a world clock and an
  agent system in the game rules (homes, jobs, schedules, perception).
- **Platforms:** desktop browser first; phone is nice to have. Saves are local to the device, with
  export/import as a backup.

## Roadmap

0. Code cleanup into modules, TypeScript build, regression tests — **done**
1. WebGL2 renderer — **done**: default since 2026-12-02, 60 fps in both views on the director's phone
2. Save system and founding a settlement — **done** (2026-12-02)
3. Build mode with five starter buildings (+ roads toggle) — **done** (2026-12-02)
4. Resources and production
5. Expeditions, loot and the market
6. Later: first-person dungeons and combat, neighbour relations, NPC routines, day/night and lighting

## Decisions (2026-12-02, later)

- WebGL2 is the default renderer; the software renderer stays as a fallback and as the pixel reference.
- Lesson: avoid sub-pixel geometry on the GPU. The map view runs its column march per pixel instead.

## Decisions: saving and founding (2026-12-02)

- **Claim:** the first claim is a circle 40 squares across (radius 20), shown as a dashed border on the map.
  It will grow with the settlement's level.
- **Moving:** the banner can be moved until the first building goes down; then the settlement is fixed.
- **Founding rules:** dry land (not water or the water's edge), not steep (≤ 2.2 height difference within two
  squares), below the snowy peaks, no tree within reach of the banner, not on a road, at least 8 squares from any
  generated building and **100 squares from the centre of any generated village or farm**.
- **Worlds:** each new game gets a random seed; "New world" in the menu takes an optional seed to replay or share
  a world. A `#seed=N` link opens that world as a visit (nothing saved) unless your save is on that seed.
- **Saves:** one realm per player. Saved every 5 s when something changed and when the page is hidden, to this
  browser and — when the game runs inside Claude — to the player's private cloud space, so a realm follows the
  player between devices (newest wins on start; if another device saves meanwhile, this one stops writing and
  asks for a reload). Export/import of a save file as a backup.
- In first person the settlement is a blue-and-gold banner on a pole beside a campfire.

## Decisions: build mode (2026-12-02)

- **Starter buildings** (data table `game/buildingTypes.ts`): house 4×3, farm field 8×6, lumber camp 5×4,
  quarry 6×6 (needs a hillside), storehouse 5×4. Placed from the map (now its close view) on the one-square grid with four rotations,
  fully inside the claim, not in water or on steep ground, not on roads, the banner or other buildings. Trees in the
  way are cleared. The first building fixes the settlement; demolishing the last one frees the banner again.
- **Free for now.** Costs are in the table and switch on with resources. Demolishing is free.
- **Look:** same style as the villages, with the banner's blue on doors and shutters.
- **Construction takes work, not time.** Each building stores the work it has received; the table says how much
  each type needs. For now a placeholder crew adds 1 work per second (houses take ~3 s); later NPC builders add the
  work, so build time grows with size and value without changing saves. Work only advances while the game is open.
  While building: a levelled bare-earth site, the building rising inside scaffolding (walls first, roof last).
- **Roads:** menu setting Automatic (each new building gets a path from its door to the nearest road or the banner,
  following gentle ground) or Manual (road tool: tap squares to lay or lift). Both store road squares the same way.
- **World integration:** player buildings and roads are world edits applied inside chunk generation, so the map,
  first person and a future port all read one source of truth.

## Decisions: close view for building (2026-12-02)

- **The overview was too far out to see buildings.** Zooming in past the map's closest level hands over to a
  **close view**: the first-person renderer, hovering over the same spot and looking down at 34°–42° (steeper
  further out), so buildings, scaffolding, fences and grass show as they do on foot. Walls stay upright on screen.
- **One zoom.** Wheel, pinch and the +/− buttons run from the farthest map zoom through to 14 squares from the
  focus. Zooming in from the closest map level glides down to a comfortable working distance (42); zooming out
  past 80 glides back up to the map. Same controls as the map: drag to pan, Q/E or the buttons to rotate, tap to
  drop in. The map button in first person returns to whichever map camera you left.
- **Building happens in the close view.** Picking a building, the road tool or demolish glides you there, over
  the settlement if you're away from it. Zooming back out to the overview puts the tool away. The overview stays
  the place to look around, found the settlement and see sites going up.
- **Readability up close:** footprints get a light wash as well as an outline; trees between the camera and the
  ground in view are cut away; the planted banner is the 3D model rather than the map's flag icon.
- The close view's distance is saved with the view, so a reload comes back to it.

## Decisions: world look fixes (2026-12-02)

- **No terraces on snowy steppe.** Steppe terraces (stepped escarpments) belong to the dry grassland. Where the
  steppe is snowy they fade out and the land rolls, because their risers read as stripes on snow. Warm steppe
  and the hill mesas (snow-capped ones included) keep their terraces. This reshapes snowy steppe in existing
  worlds; nothing else moves.

## Decisions: eye-level fixes (2026-12-02)

- **Roofs are slabs:** every roof slope has a dark plank underside and an edge strip, and the windmill cap has a
  floor, so from below you see eaves rather than a sliver or nothing.
- **Rock faces:** near ground steeper than 1.3 is drawn as rock (or pale steppe cliff, snow, sand) with strata fixed
  in the world, so a cliff looks the same from any distance. Distant terrain keeps the old block-wall look.
- **Rivers carve valleys:** where a river runs into higher ground its banks widen with the height they cut, instead
  of narrowing into a slot canyon.
- **Bridges at most 24 squares:** a road between villages that would cross more water than that goes round it
  (road networks, below). Bridges are still only built over rivers.
- **Paths read at eye level:** packed-earth brown, village squares too, and no grass tufts on them.

## Decisions: trees and terraces (2026-12-02)

- **Bigger trees everywhere** (map and first person alike): heights ×1.4, crowns ×1.3, leafy trees on a 2-unit
  trunk, conifers with bare trunk below the lowest branches. At eye level you walk under the crowns. Trees and
  hedges right at the camera dissolve (1.2–3 units) so one you walk up to doesn't fill the screen.
- **Softer steppe terraces:** each steppe step now rises over about a third of its height range, so the steps
  are steep grassy banks a few squares wide instead of one-square walls. Mesas and mountains keep sheer cliffs.
- **Water never colours a cliff:** where a river runs along the foot of a wall, the face is drawn as rock.
- **Shores ramp up:** terraces fade out over roughly the first 30 squares from the sea, so land rises from the beach
  and the steps start inland; a terrace step never pulls land below the shoreline (it used to carve moats of water
  along the foot of a step). Mountains still meet the sea as rocky coasts.
- **No grass tufts on ground drawn as rock.**
- **Rivers fade by the smooth underlying height**, not the height after mountain crests and the steppe uplift are
  added; otherwise a river reaching that steep added ground stopped within a few squares and its valley ended in
  a cliff (the ridge along the shore at seed 4038400). Rivers now also run a little way into hills and mountains.
  `tests/terrain.py` fails if more than a few sudden steps appear outside mountains and mesas.
- **Sandbars stay in the water.** The ridges in the shallows peaked right at the waterline and stood up to 3.4 above
  the sea, a ridge in front of the beach with a trough behind it. That was the "bands along the shore" reported
  since the first snowy coast. They now fade to nothing at the waterline and surface at most 0.35 as low sand
  spits. Land that stood on raised seabed (some coastal strips and islets) is now shallows. `tests/terrain.py`
  checks the highest seabed.

## Decisions: rivers and lakes (2026-12-02)

- **Rivers run downhill (option B).** They are simulated from the land: water collects in valleys, pits fill into
  lakes at their spill level, and the level only ever falls toward the sea. Steep drops become waterfalls, smaller
  ones rapids. They replace the noise rivers, which ignored the hills and looked painted on. Exploration should find
  rivers, waterfalls and rapids as points of interest.
- **The in-between amount of water:** a river starts where about 3,500 square units drain to one spot.
- **Lakes, option C:** deep basins keep their lake (up to ~190,000 square units, enough for the big lake with the
  island by the banner on 4038400); broad, shallow basins, which would drown a forested valley floor, drain through a
  gorge cut in their rim and keep only a pond. The prototype showed this keeps the big lake and dries most valleys.
- **Villages are drawn to water, never on it:** generated villages and farms prefer sites beside rivers and lakes
  (where real villages grow; later mills, docks and bridges), and no house, field or road square sits in water.
  Roads cross rivers on bridges at narrow, slow spots. You can't found or build on water. Where a river now runs
  through something you already built, your building or road wins locally (a raised footing, a bridge); the rivers
  themselves stay a function of the seed alone.
- **Banks and beds:** a shore band instead of grass up to the water: the bed shows through shallow water (cobbles
  in mountain streams, gravel in middle reaches, sand and silt in slow rivers and lakes), a wet strip at the edge
  widening into gravel bars on the inside of bends, then bare bank fading into the normal ground. Steep banks and
  gorges stay rock.
- **Life around water:** cattails and reeds in clumps along shallow, slow, temperate edges; lily pads (and the odd
  flower) drawn by the water shader on still shallow water; boulders in rapids with foam trailing behind them, stones
  on banks and gravel bars, stepping stones at shallow crossings, more in the mountains. Boulders block you like
  trees; reeds and lilies don't.
- **Waterfalls:** a steep run of river drops in one fall at its top into a plunge pool, and the river below runs in a
  gorge cut down to the run's bottom (as real falls wear back into the rock); runs dropping more than 14 become
  several falls. Falls are 5–14 units high and a point of interest.
- **Wading:** you walk on the bed of rivers and lakes, at most chest deep, slower above the knee and slower still
  above the waist.
- **Rivers reach the sea and lakes:** a river runs on into the sea (its bed cut below sea level, its banks sloping
  down to a beach) or into the lake it feeds, with no strip of land between.
- **Life by the water (step 5):** reeds and cattails grow in clumps along shallow, slow, mild-climate edges and in
  the shallows within a few squares of the shore (never across a whole pond); lily pads (round leaves with a notch,
  the odd white or pink flower) float on still water 0.4–1.6 deep; boulders stand in rapids with foam trailing
  behind them and on gravel and cobble banks, and block you; small stones lie on gravel shores; now and then a row
  of stepping stones crosses a shallow stream. Plants stand on the bed, so the water hides their feet.
- **Showcase for feedback:** a separate page, the real game on a fixed world with a strip of named views ("Reedy
  pond", "Rapids", "Waterfall"…), used to show new assets and scenery before they go into the game.
- **Your realm on 4038400:** your claim is dry; the nearest stream runs about 30 units from the banner.
- **Plan:** (1) the water layer for the whole world, with tests — **done**; (2) terrain fits the rivers, banks and
  beds — **done**; (3) water drawn in both renderers, wading, and the settlement, road, bridge and building rules —
  **done** (your own roads can't cross water yet: bridges you build come later); (4) the water shader — depth, flow,
  foam, falls, the bed showing through and lily pads — **done**; (5) rocks, reeds and cattails — **done**, shown in the
  showcase first.

## Decisions: settlement generator (2026-12-02)

- **One layout model for every settlement** (`world/plan.ts`): streets, a square, plots and buildings. Farms and
  villages first, then towns, then walled cities, then the player's own settlement on the same model. Buildings fill
  plots along streets, so they never overlap.
- **Density to start:** villages about as common as before, a town about every 1–1.5 km, a walled city about every
  4 km (a landmark you set out for). Points of interest are scattered in between later.
- **Cities** follow the concept sketch: sited at a harbour or river mouth, a river crossing or high ground by water;
  roads into town become gates and main streets; a square; walls along high ground and the water's edge; districts
  (castle on the high point and the rich quarter beside it; the commoners inside the walls with the temple on the
  square; market and port on the water; villages along the roads outside); blocks split into plots built in their
  district's style. New models (walls, towers, gates, keep, temple, market stalls, piers, lighthouse, inn, smithy)
  are shown in the showcase before they go into the game.
- **Villages (step 1, done):** a village grows along the road through it when there is one, otherwise along a
  street of its own that follows the land (with a side lane or two in bigger villages); a square with the church
  on one side; houses facing the street (doors towards it) with gardens behind; fields beyond. Farms are a farmhouse
  with cottages in a row and a barn across the yard, where the road arrives.
- **Roads stay clear:** no building, roof or windmill reaches a road, street or spur; a strip of grass is left
  between the road's edge and the eaves (fixed after "Village on a road" showed houses on the road).
- **Proportionate tiers (done, 2026-12-02 night):** farmsteads (a household and its hands), hamlets (5–10
  houses, no church), villages (25–45 houses with a square, a church and a smithy, side lanes, a windmill, fields
  reaching about 100 units). Villages are rarer and keep the land round them; towns and cities come next.
- **Towns (step 2, in the showcase for review, 2026-12-03):** a market town about every km: main streets meeting
  at a market square with stalls, the church with its tower and the inn (two storeys, a sign) on the square, cross
  and back lanes, a row of forges on the way out, some 110–140 houses packed along the streets, two storeys near
  the middle. After review: cobbled main streets and market square, farmsteads out among a town's fields and others
  allowed close round it, bridges as wooden models wherever a road crosses water. **In the game since 2026-12-03**
  (worlds saved before then change round their towns).
- **Gameplay hooks:** districts will carry their shops and services (smith, market, inn, temple); in the unleveled
  world, danger and reward belong to places (a wildness that rises away from roads and towns and in rough country).

## Decisions: settlement economy, zones and scale (2026-12-02, night)

- **First gameplay pass: the settlement economy.** People, food and housing, wood and stone, production that
  depends on the land, and builders who use real materials from your stockpile. The adventurer loop comes next.
- **People:** households of 5 (2 workers, 3 dependants), one per house. Your founding party is one household
  camping at the banner. Settlers arrive while there is a free house and food is not running short; when food runs
  out, households leave. The claim grows with the population.
- **Jobs:** fields, lumber camps and quarries need workers; idle workers are builders. Production depends on the
  land: fields on fertile, moist, mild ground; lumber camps on the trees around them; quarries on rock and slope.
  Storehouses raise how much can be kept. All numbers in one table (`game/economy.ts`), per minute of play; the
  game only runs while open.
- **Building costs are paid when a site is laid out**; builders then put in the work (a crew of idle workers).
- **The Steward's Hall** (the admin building) unlocks zones: once it stands, you paint zones and the steward's
  builders put up the right buildings in them by themselves, as materials and workers allow.
- **Zones are painted** with a round brush in the close view, inside the claim: homes (houses), farmland (fields),
  and work (lumber camps by trees, quarries on hillsides, storehouses). The steward builds what the settlement is
  shortest of: houses when homes are full, fields when food is short, storehouses when stores are nearly full.
- **Scale is proportionate** (about 5 people per house; a church or a smith needs a few hundred people): a farmstead
  is one household and its hands; a hamlet 5–10 houses with no church; a village 25–50 houses with a church and a
  smithy; a town 150–300 houses with a market and an inn; a city 800+ buildings in a walled core. Fields and
  distances are shortened so the world stays walkable.

## Decisions: who works where (2026-12-03)

- **You set how many workers each trade gets** (fields, lumber camps, quarries, storehouses, the hall, builders)
  with − and + in the settlement panel. Trades you've set are staffed first; the rest share what's left in the
  usual order (fields first). Unset builders are a quarter of the workers while sites wait.

## Decisions: roads, ports and the map (2026-12-03)

- **Roads follow the land:** round hills and along valleys, over a pass only when there's no lower way, across
  rivers where they're narrow (wooden bridges), never across the sea.
- **Ports:** coastal hamlets, villages and towns get piers (towns a harbour); ships between them come later.
- **The map, zoomed out:** an atlas that fills in as you explore (fog of war), its shape depending on the world
  question below.
- **The world's shape: round.** New worlds wrap east–west, about 61 km round (5 h 20 min on foot), 31 km from ice
  to ice, with climate by latitude, ice caps, and a sheer ice wall at the world's end. Size is one number
  (`GLOBE.C`). Still to come: sea ice you can walk on, fog of war on the atlas.
- **Flat worlds are no longer made (2026-12-03):** #seed visits, new worlds, the showcase and the tests are all round.
  A flat world saved before still opens flat. New games start on a coast in the temperate band (before, a round
  world could start you at sea or at the ice wall). Round worlds have hardly any snowy settlements: climate follows
  latitude, and the cold latitudes are mostly ice.

## Decisions: kingdoms and the atlas (2026-12-03)

- **Roads:** roads prefer roads (option B) chosen; built after the kingdoms prototype (Decisions: road networks).
- **Kingdoms, a prototype to look at first:** 10–20 per round world (about 6 km apart), borders by travel over
  the land, wild land between. Generation gives the starting map; anything that changes in play will live in the
  save. Size and whether kingdoms act on their own are still open.
- **The atlas:** zooming out past the map shows the whole world, and further out the globe. Shows everything for
  now; fog of war (explored only) comes later.

## Decisions: road networks (2026-12-03)

- **Roads prefer roads** (chosen from the prototypes, tools/roads-proto.ts): main roads between villages and towns,
  lanes from hamlets, tracks from farms; later roads join earlier ones and fork off, so the land gets trunks, forks
  and crossroads instead of roads side by side. Isolated farms may have no track. Not yet: a lane cut where the
  way round by road is far longer than the way across (the prototype's shortcut rule), and king's roads between
  capitals (kingdoms).
- **Roads go round water they can't bridge:** a road that would cross a lake or a cove leaves before the shore and
  goes round, keeping clear of the houses there. Roads are still planned over the land alone (planning over the
  water was ten times slower); the way round is found where the road is drawn. A crossing longer than 320 squares,
  or with no way round close by, still stops at both shores (a ferry there is an idea for later).

## Decisions: water (2026-12-03)

- **Clearer water, toward the source video:** fresh water is a light grey teal, with the bed showing further out
  from the shore, instead of a deep blue a few squares out. Next, in steps shown in the showcase first:
  reflections of trees, houses, ships and banks in the map view; then sun glitter and a sky sheen; later
  reflections in the first-person view.
- **Lakes and rivers mirror their shores in the map view** (step 2): trees, houses and banks show in the water below
  them, darker and wavering, with short light ripples; still water mirrors more than running water, and lily pads
  float above it. Not yet: ships and mills in the water.
- **A sky sheen in the map view** (step 3): the far water lighter with the sky. Sun glitter (patches of bright dashes)
  was tried and dropped: it didn't look right.
- **Reflections in first person and the close view** (step 4), screen-space: what's on screen above the water shows
  in it, mirrored, wavering a little (more on rivers and the sea); strongest looking across the water, faint
  looking down into it. Chosen over drawing the world twice upside down (complete, but double the work and one
  water level at a time). Things off the top of the screen or hidden behind others can't show in the water.

## Decisions: people (2026-12-03)

- **Little people move about,** drawn as pixel sprites (like the reeds and trees): one per house in generated
  settlements, going to the square, the fields, the church or a neighbour and back; in your settlement they follow
  the economy (workers at their jobs, builders at the sites, errands to the banner).
- **Puppets on loops, not simulated people:** cheap, deterministic, nothing saved. Each has a stable id (settlement
  and number) for when we can talk and trade with them.

## Decisions: walled cities and capitals (2026-12-03)

- **Before the adventure loop:** walled cities and capitals round out the first pass of civilisation.
- **Where:** about one city every 3–4 km on good city ground (low, flat, land round about, the sea near), the
  same ground kingdoms choose capitals on; each kingdom's capital is one of its cities. Chosen locally, so the
  kingdoms came out nearly the same (Elamark's capital didn't move). A city sits where its wall has most room.
- **Size:** aim was 800 buildings in the walled core; the land gives most cities 260–550 houses inside the wall
  (Elamark's capital: about 360, 500 buildings in all, nearly 1,800 people). The director's first look at ~380:
  "that might be plenty". A city with too little room is a town instead.
- **Every city has at least a keep:** a square keep with corner turrets in a walled bailey on the highest ground,
  with a great hall. Capitals get a bigger castle later.
- **The wall** follows the land: it keeps to high ground, runs along the water's edge, lets streams through under
  it, towers along it, a gatehouse wherever a road comes in (you walk through the arch). Inside: a cobbled market
  square with the cathedral (taller than a church), guildhall, an inn and stalls; ring streets, a street along
  the wall and lanes between, houses two storeys high packed along them; forges and an inn by the first gate.
  Outside: houses along the roads beyond the gates, farmsteads among the fields.
- **In the showcase for review** (Elamark's capital and a second city 3 km east); not in the game yet.
- **Next steps (not built):** districts (a rich quarter by the castle, a market and port on the water, a harbour
  for coastal cities), capitals' bigger castle and the kingdom's colours, king's roads between capitals.
- **Performance:** a city puts ~300 buildings in view in first person; for now the model cache grows to fit. The
  lasting fix is shared building textures and merged meshes per chunk (docs/ARCHITECTURE.md, Known debt). The
  director saw no big slowdown on a phone, so it waits until a full-size capital shows one.
- **First look:** "feels awesome"; it felt like a big city but not a capital without the other districts. So
  capitals get the districts (castle, rich quarter, cathedral close, market and craft quarter, port), planned as
  one district map up front (districts claim land before streets and houses), then filled in steps.
- **Settlement pyramid (with the city update, showcase first):** before, villages were barely more common than
  towns (towns and cities kept them a kilometre away) and towns came every ~2.4 km. Now villages keep only out of
  a town's or city's fields, so they gather round it, and a few more anchors become villages and towns. Per 100 km²
  of land: about 58 farmsteads, 36 hamlets, 28 villages (was 11–13), 11 towns (was 8), 5 cities; roughly two towns
  to a city and two or three villages to a town. Villages outnumbering hamlets would break the pyramid, so not
  further. Most people still live in towns and cities (they are much bigger).

## Decisions: city types and districts (2026-12-03)

- **Every city has a base:** walls and gates, a keep in its bailey, a market square with stalls, a parish church.
- **A city's type adds one district:** military a castle, noble a rich quarter, religious the cathedral (its close
  later), mercantile a market quarter, crafters a guild quarter; coastal cities a port as well. The type comes from
  the site (high ground leans military, many roads in mercantile, streams crafters, being near the capital noble)
  with chance weighing most. Capitals get the castle, the rich quarter and the cathedral, and a market or guild
  quarter. Each city records its type and districts so culture or gameplay can change them later.
- **Districts are planned together, built in steps:** the district map is laid out first (districts claim their
  ground before the streets), then each district is filled. Built so far: the castle (curtain wall with towers, the
  keep, great hall, barracks, chapel, stables, a cobbled yard) and the rich quarter (stone townhouses with gardens
  between them, bigger blocks), then the cathedral close (a lawn beside the cathedral with the cloister and the
  bishop's palace), the market quarter (a second market inside the main gate with its hall and warehouses), the
  guild quarter (workshops and forges toward the streams, a guildhall) and the port (a street down through a water
  gate to a quay, piers, warehouses; only where the street can reach the sea).
- **Cities are 200+ houses** (a castle and a rich quarter take room); city ground must be buildable lowland some
  130 units round, so fewer sites (24 on the showcase world, 19 of them cities, the rest cramped towns).
- **Testing:** the full suite runs only before something moves from the showcase into the game.

## Decisions: the adventurer, first pass (2026-12-03)

- **You play the adventurer** in first person: travel, find places, fight what lives in the wild. XP comes from fights
  and from finding places (by their size, a capital more).
- **Four stats:** Might (how hard you hit), Finesse (quickness, a light hand), Grit (health, stamina, taking a blow),
  Wits (noticing, talking, learning); all start at 3. **Levels give 2 points** to spend on them.
- **Nine skills in four groups,** each leaning on a stat: Fighting (swordplay, block, archery), Exploring (survival,
  scouting), Sneaking (stealth, lockpicking), Talking (persuasion, haggling). **Skills grow only by use,** damped so
  that repeating one action quickly teaches little.
- **Beaten:** you wake in a nearby settlement at half health, a quarter of your gold gone. With bandits, goblins and
  cults (next): the enemy who beat you gets stronger, remembers you and may rise in its organisation (a nemesis),
  and you may lose gear.
- **Low fantasy:** undead, dragons and strong magic exist, but ordinary people have no easy access to magic and are
  superstitious; the player may still come across powerful magical forces.
- **Combat is real time, made for a phone:** the right thumb taps to cut, holds to raise the shield, flicks to dodge
  (left, right, or down to step back); a slow drag still looks round. A flick dodges only in a fight, and only if
  it's quick and released (a fifth of a second, 60 px, mostly along one axis). With a mouse: left click cuts, right button
  blocks; Q, E and C dodge, F cuts, V blocks. The sword and shield show only when there's a fight.
- **Controllers (2026-12-04):** any standard game controller works (showcase for now). First person: left stick
  walks (click it to run), right stick looks, RT or RB cuts, LT or LB blocks, B dodges the way the stick leans (back
  when centred), A jumps, Y the sheet, View the map, D-pad up flies. The map: left stick pans, right stick turns and
  zooms, A drops in at the middle, View walks again. Touch flicks no longer hold the view back (that felt like a
  hitch): the view turns as you swipe, and a flick that dodges puts it back.
- **Clear thumbs (2026-12-04):** the bars and the Level button sit top left; in first person the buttons on the
  right move up out of the right thumb's way.
- **No safe backpedalling (2026-12-04):** in a fight you step back at about half your walking pace; a crouched wolf
  creeps after you, and its lunge leads you and runs on until it reaches you (turning a little, so a dodge still
  takes you out of it). What it does after depends on how it went: blocked, a long stumble (the best moment to cut);
  dodged, a good one; bitten you, a short one; fell short, hardly any, and it comes straight back.
- **First enemy: wolves** in the wild (no settlement within 240 units): now and then a pack of two or three. A wolf
  holds off a few strides (about 4 units) and gives ground if you come at it, crouches there (the tell: block or
  dodge), lunges across the gap, staggers beside you for a moment (the moment to cut; longer if you blocked), then
  bounds back out. It runs when badly hurt (less XP if it gets away). The pack takes turns, one coming in at a time
  while the others circle further out.
- **Built so far (showcase only):** the hero and the sheet, health/stamina/XP bars, messages, sword and shield,
  wolves, finding places. Not yet: bandits and the nemesis, loot and using gear, archery and the other skills' uses,
  the hero's own look, rests and inns.

## Decisions: loot (2026-12-04)

- **The dead stay to be searched:** a beast you kill lies where it fell until you've taken what you want and walked
  off. Beasts carry only what they are (a wolf: its pelt, fangs, meat); people carry what people carry (a lost
  traveller's pack: coins, bread, a piece of gear or two, rarely something better). Believable first.
- **A loot window on any container** (a body, a pack, a dropped bundle; chests and camp stashes with places): tap a
  thing to see it, tap again to take it, or Take all. R (keyboard) or X (controller) searches; again takes all.
- **Pack: a grid of squares with a weight limit.** Pockets give a few squares, a belt's pouches two more, the bag on
  your back the most (a satchel 12, a rucksack 18). Like things stack (pelts by five, fangs by thirty). Weight is
  everything worn and packed; past your limit (from might and grit, plus belt and bag) you can't run, and past half
  as much again you trudge.
- **Grounded quality:** crude, plain, fine and masterwork change a thing's damage or protection and its price. Named
  finds are rare, always masterwork, with a small blessing on a stat (a ring that makes people listen); magic stays
  scarce.
- **Layered equipment:** head, cloak, body, hands, belt, feet, neck, back, weapon, off hand and two rings, round a
  figure of you on the Equipment tab, with what it all adds up to (damage, shield, protection).
- **Not yet:** selling (merchants in towns), crafting from pelts and fangs, chests placed with locations, saving
  what's lying in the world.

## Decisions: lairs (2026-12-04)

- **Every danger has a home, placed for a reason** (world/lairs.ts): wolf dens in wild country with cover, away from
  farms and roads; bandit camps hidden in cover a short walk off a busy road, out of the towns' and the capital's
  reach; goblin warrens in steep hills with farms in raiding reach; cult shrines on remote high ground with an
  uneasy village within a walk; barrows on crests far from the capital (old wars). Danger 1–5 by kind and by
  distance from a capital (unleveled: the place decides, not you). Roughly, per 100 km² of land: 35 dens, 12 camps,
  8 warrens, 3 shrines, 4 barrows.
- **First built: wolf dens and bandit camps.** Others show only on the lair layer for now.
- **Plain signs, because the world is unleveled:** a den sits in a clearing, boulders round a dark hollow, bones and
  a carcass about; a camp's smoke rises in a column above the trees, seen from far off, and a wrecked cart lies on
  the road nearest it. A cleared camp's fire is out.
- **What you know:** places you find tell of dangers near them (question marks: a village a short way, a city a wide
  country); scouting (skill and wits) adds question marks as you travel; coming within sight finds a lair (its icon).
  The lair layer (showcase) shows every lair with the reasons it's there.
- **Lairs have people:** they rest at home until you come close (or one is hurt), then turn on you together; they
  won't follow you far from home. Bandits fight like wolves with swords: a raised sword is the tell. Kill or drive
  off the last of them and the lair is cleared: **cleared stays cleared**, for now (a proof of concept).
- **No more wolves out of nowhere:** wolves live in dens.
- **Not yet:** lairs refilling; the nemesis (a camp's ranks); saving how many are left in a half-cleared lair.
  *(Goblins, cultists and the dead came 2026-12-04: see the lairs' people.)*

## Decisions: how a fight feels (2026-12-04)

- **Hit feedback:** tiered hit-stop (2 frames for a plain cut, 4 for a heavy one, i.e. a cut on a stumbling enemy,
  6 for a finisher; 3 for a blocked bite), the struck creature flashing white then pale and knocked back the way
  the cut went (eased, further for heavy cuts), a whole-pixel camera shake that dies away in a third of a second, a
  slight push forward on a finisher, sparks and debris (fur, cloth, dust; white core, main colour, dark edge) and a
  damage number rising off it.
- **Sound** (generated in code, no files): hits in two layers, a low punch and a high crack; a shield's clang; swing
  and dodge whooshes; the tells as sounds (a wolf's growl, a blade drawn), panned to where they are; a quiet music
  bed (a slow chord loop, a sparse melody) that gains drums in a fight; it dips half a beat before a heavy cut lands
  and goes muffled for a moment when you're hurt; a heartbeat at low health. ♪ button or N to mute.
- **Smooth controls:** a cut or dodge pressed a moment too soon comes out as soon as it can (no eaten inputs); you
  speed up from a standstill and slow to a stop over a moment (turning has a little weight); coyote time on jumps,
  a jump pressed just before landing comes out on landing, and letting go early makes a short hop.
- **The combo ladder** (no runs, no waves, no pick-one-of-three: an open world): cuts in a row without being hurt
  make a combo; each plays a note a step higher; from three, drums join the music and the sparks grow brighter. Each
  thing picked up in a row plays a rising note too.
- **Quiet advantages for the player:** your cut reaches a little further and wider than it looks; bites a little
  less far; the last fifth of your health takes half damage. **No hidden difficulty adjustment**: the world stays
  honest (unleveled).
- **Tension without stealing control:** no full-screen red flash: the edge of the screen on the side a blow came
  from flares red, and an amber edge brightens where something out of sight is about to strike; at low health the
  world drains of colour (from two fifths of your health down). News (XP, levels, finds) goes in a small banner in the corner; nothing takes control.
  The weapon wheel (slow motion) waits for bows and a second weapon; stamina already works like an overheat bar.
- **Steady frame rate:** the fight steps at a fixed 60 a second with creatures drawn between steps; sparks and
  numbers come from fixed pools with hard caps; three quality tiers chosen as you play (resolution, spark count,
  smoke); the fight's sprites are made ahead, a little each frame after loading.
- **Art rules** (from codixel and pixel-vfx-codex): one light direction; few colours in bands, dither only where
  bands meet and never random grain; outlines take their colour from the sprite; effects are a few big shapes and
  10–40 crisp particles; impacts are biggest in their first frames; things collapse rather than fade.
  Tried first on water in first person (showcase only, GL renderer; the "Art rules" button switches them off to
  compare): a falls after the director's reference (six grey-teals; the sheet in two-pixel clumps that fall and
  stretch as they speed up, each its own tone, darker at the lip and paler as it falls; a white curl at the lip and a
  lumpy white churn at the foot; round lumps of foam carried off where it lands; mist and droplets); foam elsewhere as
  dashes carried along the current; the sea after the director's beach reference (in the map's own muted grey-greens,
  calm grey-blue where the sea is shut in; waves only where the open sea's swell reaches, carried in through the water
  and fading into bays, so a pool or lagoon cut off by land stays calm, as on the map; slow, about eight seconds
  apart; waves rolling in along the wave phase, a light crest line and a dark trough out deep, breaking into a
  lumpy band of foam over the shallows and leaving a lace of level dashes; the waves stand up off the water, a long
  back and a steep face that builds as they reach the shallows, dark below a white lip; a sheet of foam runs up the
  beach with each wave and the sand it covered stays dark, drying back before the next); a swell on the water: two layers
  of smooth noise, a big slow one and a small quicker one, scrolling different ways across the surface (so they
  shrink into the distance and give it depth), cut into three bands (darker, less mirroring troughs; crests lit with
  the water's light colour), dithered only where they meet, the reflections wobbling with them; lily pads not
  mirrored. Both renderers draw it. Next: the game build (after the full test suite and the director's word).
- **Sprites by the rules** (review, not in the game yet; tools/art-proto.ts, tools/hires): trees and hedges shaded in
  leaf clusters lit from the upper left with one five-step ramp and sel-out; people and things outlined on their shadow
  side; people, creatures and trees drawn at twice the resolution for near (the director prefers them).
- **Trees drawn twice** (the showcase's trees, with the art rules; render/cpu/trees.ts): after the director's river
  reference, broad lumpy crowns of overlapping masses packed with small leaf clumps, six greens from blue-black to
  yellow-green, dark grey-brown trunks forking into thick limbs; conifers in rows of needles. Each has a half-size
  copy, drawn once the tree is smaller on screen than its own pixels, so distant woods keep the look without
  shimmering. The Art rules button brings back the old ones to compare.
- **Everything drawn twice** (in the showcase with the art rules since 2026-12-04; render/cpu/twice.ts): people, bandits and the wolf built from
  one rig of lit parts, so every view, act and frame comes from the same shapes and new poses are cheap; hedges as
  the river trees; reeds, tufts, things, smoke, spray and the campfire; building walls and roofs at twice the
  texels; the campfire, smoke and spray. Far off, each is drawn from its half-size copy. Icons stay as they are until
  they're drawn by hand. References asked of the director: the villagers' dress, a wolf, the houses' region and period.
- **Trees of every age** (showcase only for now, world/chunkgen.ts TREE_AGE): woods grow in stands of about the same
  age, and within a stand there are saplings, young trees, mature ones and the odd giant (about half to one and two
  thirds of today's heights), so the canopy isn't one flat line; field-edge trees vary a little too. The rules on detail: small by default, detail at least two pixels where
  it's seen, few big shapes, the brightest part small, a clear silhouette, simpler drawings far off.

## Decisions: marshes, piers and reeds (2026-12-04, showcase only)

- **Inland dips are marshes, not shallow sea.** Where the land's broad lie says land but its fine relief dips to the
  sea or below, the dip is low wet ground a little above the sea (lowest in the middle): sedge in patches, darker
  where wettest, bare mud here and there, reeds and cattails in drifts. Rivers run into it and wind across it.
  Low ground inland is no longer drawn as beach sand. Before, these were sheets of sea a hand-span deep that
  harbours, rivers and reeds all took for the coast (the director's screenshots).
- **Piers only reach open water:** water all the way out and to either side of the way out, deep enough for a boat
  within the pier's length; a town on a lagoon behind a bar looks for another shore, or has no pier.
- **Reeds keep to fresh water's edges:** never on the sea's floor, and a river running out into the sea (or flats)
  is no edge, so no reeds stand across its mouth.

## Decisions: traversal, landmarks and the order of work (2026-12-04)

From the director's open-world principles (traversal that's engaging, no tedious backtracking, sightlines and
landmarks, a varied horizon, mechanics that interact, stories told by the world):
- **Order:** first day and night (lit windows; wolves hunt at night, bandits sleep round the fire) with high points
  and lair shapes (climb a tower or crest to see the question marks round it; each kind of lair its own silhouette
  from afar). Then the horse, ground that matters (roads quick; woods, snow and marsh slow) and selling in every
  settlement. Then standing with settlements, sights along the roads (ruins, shrines, travellers), weather.
- **Travel on the map is allowed, at speeds you choose, and faster is riskier.** It plays on the map: your marker
  moves along the way, the clock runs, and the way can be interrupted (an ambush, wolves at night) by what's near the
  route, the hour and the pace; an interruption drops you in first person where it happens.
- **Carts and ships:** hired passage between settlements on roads and between ports, also shown moving on the map;
  they cost coin, are slower than riding hard, and are safer.
- **Horses: rent or buy** at a town's stable. Losing a rented horse (killed, left behind, not brought back) costs
  dearly: the deposit, what's owed for the horse, and the stable's and the town's goodwill.

## Decisions: day and night (2026-12-04, showcase first)

- **A day is 24 minutes of real time** (a game hour a real minute: about 16 minutes of day, 8 of night); the clock
  runs while you play, and travel and rest will move it on.
- **The light keeps its direction** (from the upper left, as the sprites and the ground are drawn) and changes its
  colour: warm at dawn and dusk with the sky glowing at the horizon, plain by day, a **moonlit blue at night that stays
  readable**, stars out, the moon where the light comes from (the sun by day). Lit windows (most of them) and fires
  glow and aren't darkened.
- **Night in the wild:** a den's wolves range round it and notice you from further off; a bandit camp sleeps round its
  fire, lying down, and wakes only when you're close, sooner if you come running.
- **Showcase:** a Time button (in first person) holds morning, noon, dusk or night, or lets the clock run; views
  "Dusk in the village", "Night in the village", "A camp asleep".
- **Not yet:** the map by night, firelight falling on the ground round a fire, lanterns, windows lit on far houses,
  saving the hour, people going home at night.

## Decisions: high points and lair shapes (2026-12-04, showcase first)

- **High points** stand where the land rises well over its surroundings, about one to a square kilometre of hilly
  country (fewer on flat land): **hilltops** crowned with a cairn, **watchtowers** on rises by the main roads (their
  door toward the road), and **ruined towers** on wild high ground, more of them far from the capital (old wars).
  None in villages, on roads or beside a lair. Church and castle towers wait for interiors.
- **Climbing:** at a tower's foot the use button (R, X) climbs it, and from the top climbs down to its door. There
  are no stairs to walk: climbing is the action. A watchtower's walkway is walled all round; a ruin's broken floor
  isn't, and you can drop off where the wall has fallen.
- **Looking out:** reaching a tower's top or a hill's cairn shows signs of the lairs round it as question marks on
  the map. How far: by how high you stand over the land round (a tower adds its height) and by your scouting, about
  half a kilometre to the better part of one. The first look from each gives a little XP, and the high point is
  marked on the map. You can look again later (a better scout sees further).
- **Each lair its own shape from afar:** a cult shrine is a ring of standing stones round an altar on level high
  ground, skulls at its foot; a barrow is a long grassy mound with a row of great stones across its end and a dark door
  between them, facing down the slope; a goblin warren is holes dug along a steep hillside, framed with stones, dug
  earth spilled in front, a thread of smoke from two of them. Nobody lives in them yet (that comes with their
  people).
- **Showcase:** views "A watchtower", "From the watchtower", "A hilltop cairn", "A ruined tower", "A shrine",
  "A barrow", "A goblin warren"; the map's All lairs switch also shows every high point (faded where you haven't been).

## Decisions: trade, horses, ground and travel (2026-12-04, showcase first; the director: "make it exist, then make it good")

Numbers are first guesses, in one table each (game/market.ts MARKET, game/horse.ts STABLE, game/ground.ts GROUND,
game/journey.ts JOURNEY), to be tuned in play.
- **Every place has a market** (the use button anywhere in it). Its merchant buys anything, paying a share of its
  worth by the place's size (a farm 30%, a city 50%), and sells what a place that size would have (bread and a belt on
  a farm; arms, shields and mail in a town; finer grades in a city); new stock each day. Haggling (skill, wits) moves
  both prices your way, up to a quarter, and grows as you trade. **Places have names** now (Lynchester, Penby).
- **Horses at a town's or a city's stable:** hire one (40 gold deposit and 5 a day, paid a day ahead; back at any
  stable for the deposit, less days overdue) or buy one (150; the stable gives 60 for it). Riding is about twice as
  quick, you sit higher, and a bite mostly finds the horse. Get down and it stands where you left it.
- **Losing a hired horse** (killed under you, left far off for half a day, or kept three days past its day): the
  deposit's gone, you owe that stable the rest of its price (110), and that town's prices are a quarter worse until you
  pay (paying back mends most of it). A horse of your own is simply gone. *(The first piece of standing with a place.)*
- **Ground that matters:** roads quicker (a horse most of all), woods, snow, sand and marsh slower (a horse slowest in
  woods and marsh).
- **Travel on the map:** tap a place on the map for its paces (walk or hurry; ride or gallop with your horse), the
  time each takes and the chance of trouble on the way by day and by night; the marker crosses the map with the clock
  running (a game hour about two-thirds of a second). Trouble is likelier the faster you go, by night, and near the
  lairs along the way (known to you or not); it drops you in first person with what found you (a den's wolves, a
  camp's bandits; else wolves by night, highwaymen by day). No crossing the sea on foot.
- **Carts:** from a place's market to the places its roads run to, a fare by the distance; slower than riding hard,
  and much safer. *Ships come next (ports need a list of their own).*
- **The clock is saved** with the game.

## Decisions: the lairs' people (2026-12-04, showcase first)

- **Every lair has its people now** (game/lairlife.ts PEOPLE, game/combat.ts kinds): goblins in warrens (small,
  quick and weak, two more than a den has, quick to run; asleep in their holes by day, out by night), cultists at
  shrines (like bandits, fiercer, never run; awake day and night), the dead in barrows (slow, tough, a long tell before
  each blow, never run; they come out only by night: by day the barrow is quiet). Each has its stash: a goblin hoard,
  the offerings at the altar, the grave goods at a barrow's door (the richest).
- They fight with the bandits' moves for now (each kind its own numbers); their own ways of fighting come later.

## Decisions: inns and the treasury (2026-12-04, showcase first)

- **A bed at an inn** (a hamlet or bigger: its market's Inn, 2 to 8 gold by size) sleeps you to seven the next
  morning; you wake with full health and stamina. The clock runs on while you sleep (a hired horse's day too).
- **Treasure funds your settlement:** at your own banner the use button pays the gold you carry into its treasury
  (the gold that building costs). The loop exists end to end: adventure, sell, found, build.

## Decisions: the showcase's strip (2026-12-04)

- **Views in buckets:** the strip shows one button per bucket (Water, Villages, Cities, The wild, High points, Day and
  night), the one holding the view you're on lit; tapping a bucket drops its views down in a list, and picking one
  folds it away. The note that opens with a view now starts with its name. Each view names its bucket.

## Decisions: ships, standing, weather and travellers (2026-12-04, showcase first)

- **Ships:** a town or city on the coast with a pier is a port; its market's Ships tab sails to the other ports
  within about three thousand strides, for a fare by the distance (quicker than a cart; the sea is quiet for now:
  pirates later). The way is drawn straight on the map.
- **Standing with places:** each place thinks something of you. Clearing a lair raises it with every place within
  about twelve hundred strides, and each owes you a bounty (ten gold a point of the lair's danger), paid at its
  market; trading there raises it a little; losing a horse hired there lowers it. Its market's prices follow it (up to
  a quarter better or worse), and the market says how they see you.
- **Weather:** fronts of cloud and rain drift over the world and pass in a few hours, the same for everyone at a
  place and an hour. Under cloud the light greys and dims and the sun hides; rain falls in streaks, slows you a little
  (mud) and hides you a little from things resting at their lairs. The showcase holds a clear sky in its views; its
  Weather button holds clear, overcast or rain, or lets it run. *Not yet: fog, snow, storms, rain on the map.*
- **Travellers on the roads:** people walk the main roads and lanes between places, each its own way and back.
  *Not yet: talking to them, merchants' carts, pilgrims, wayside shrines and milestones.*

## Decisions: the real game's start (2026-12-04)

- A new game starts on foot in a village with the wanderer's gear. In the real game a tap on the map shows what's
  there (a lair, a high point) or offers fast travel; no dropping in. **The banner (founding a settlement) is a quest
  reward.** Being talked through: the quest system (how quests come from a world this big without writing thousands).
- To fix: grass tufts pop in at their reach (a hard edge 17 units out): thin them out and grow them in over a band
  instead, in both renderers.

## Decisions: quests (2026-12-04)

- **No main quest line, and no thousands of hand-written quests.** Quests come from what the world really holds
  (lairs and their reasons, high points, roads and ports, places and what they think of you): a few kinds of task in
  code, templates as data, words with blanks. No vector database or language model in the core: deterministic,
  testable, offline, portable. Three sources:
  1. **Notice boards** (every place's market): bounties on the lairs round it and local favours (pelts for the
     tanner, meat for a feast, a letter or parcel to a place the road runs to, a bundle lost in the wild, climbing a
     high point to look out). New each week; most with a sensible time limit (the walk there and back, three times
     over, and half a day); no limit on how many you take. Done, they're handed in at the board's market (deliveries
     where they're going); late, they fail and the place thinks a little less of you.
  2. **Guilds** (named people in towns and cities): their own quests, ranks and rewards. **The banner (founding a
     settlement) is a high guild rank's reward.** *(Drafts below, for the director.)*
  3. **Situations** (later): short hand-written stories of a few steps with a choice in them, placed wherever their
     needs are met in the world (a feud between two villages, a mill that won't turn).
- **Engineering drafts the words; the director edits them** (game/notices.ts for the boards).
- Taking a bounty puts a question mark on its lair; every quest's place shows on the map as a gold mark.

**Guild drafts (for the director):**
- *The Wardens' Lodge* (hunters and slayers; in towns): the lairs and what lives in them, the dead and the cults;
  ranks by lairs cleared; rewards: arms, the lodge's prices, word of lairs further off.
- *The Carters' Company* (merchants and carriers; towns and cities): carrying, escorting carts and cargo by ship,
  buying cheap here to sell dear there; rewards: horses and carts at cost, a share of trade.
- *The Wayfinders* (mapmakers and surveyors; cities): high points, ruins, the edges of the map, finding sites fit to
  settle; their highest rank brings **the charter: the banner** (the right to found a settlement where you choose).
- (Perhaps later: a temple order against the cults and the dead; thieves.)

## Decisions: the director's play notes (2026-12-04, evening)

- **Controller in every window:** with a market, a find, your sheet, the travel panel or the showcase's list open,
  the D-pad or the left stick moves between its buttons, A presses, B closes. On the map, A at the middle of the
  screen does what a tap does (what's there, or travel).
- **Carts keep to the roads** (their way follows the main road between the two places) **and set you down in the
  place's middle** (the place was looked for too near its anchor before, so a cart could end in a forest).
- **A compass along the top** in first person, Skyrim's way: the quarters, and icons on the bearings of places near
  (grey until found, then in colour), lairs you know of, high points (in colour once looked out from) and your quests'
  places (gold, from any distance).
- **Grass without the pop:** it reaches further (28 units), thinning to a quarter and growing in from small over the
  outer band, so there's no edge. **Ground clutter:** pebbles, twigs and mushrooms in woods, flowers in meadows,
  pebbles on stony and sandy ground. (Showcase; the game's grass as before until the move.)
- **Normal maps for pixel art:** worth doing; the sprites drawn twice already know each pixel's facing, so the
  normal maps come free. **The light will move** in the end (the director, 2026-12-04): normal maps come with that and
  with firelight, later. Bark variety now.

## Decisions: the director's play notes, round two (2026-12-04, night)

- The camp's smoke drew the director in, a watchtower showed up on the way, and the bandits won: the lairs, sights
  and high points work together as meant.
- **A look out never says "nothing new":** it tells what's in sight: new dangers (or none new), the nearest places by
  name, and the other high points, which are marked on the map (faded until climbed): the next ones to make for.
- **Windows scale with the screen** (the market, the sheet, a find): wider, bigger squares and type on big screens.
- **Comparing gear:** anything wearable tells what it would change against what you wear in its place (green better,
  red worse: damage, the shield's share, protection, pack squares, blessings), in the market, a find and the sheet.
- **A slot on the Equipment tab lists what in your pack fits it, best first;** tap to see it, again to wear it.
- **Controller on the map:** the left stick pans faster and speeds up as you hold it; X (as A) at the middle of the
  screen shows what's there or offers travel.
- **Grass twice as far again** (56 units): past 22 a coarser grid of fewer, bigger tufts carries it out, thinning and
  growing in toward the edge, so it reads from far off as the reeds do.
- **Bark:** broadleaves are dark and furrowed (oak-like), smooth grey with pale marks (beech-like), plain brown, or
  white with black bands (birch-like), some with moss on the shaded side; conifers red-brown plates (pine) or
  grey-brown (spruce).

## Decisions: the tone, sword and sorcery (2026-12-04, the director)

*Supersedes "low fantasy" in the Vision and the adventurer's notes.*
- **Setting: sword and sorcery.** Magic is rare, powerful and feared; commoners rarely have it.
- **Player magic** is gained from ruins, relics, old gods and pacts. **Every use has a price.** Commoners react to open
  sorcery, and corruption shows on the sprite. **The player can become the villain;** the settlement can become a
  sorcerer-king's hold.
- **Redemption:** a quest line that starts from the player's own deeds: a turning point, then severing the pact (the
  patron fights back), then making amends (some NPCs never forgive). The deeper the fall, the longer the road back.
- **Remnant:** after redemption one echo of the old power remains: strong enough to save you in a pinch; each use
  feeds the patron, and overuse restarts the fall.
- **Settled (2026-12-04, night):**
  - **Corruption** is one number on you, in stages (clean, marked, tainted, corrupt, sorcerer), and everything reads
    it: how you look, how people treat you, how strong your powers are. **It can creep** (a relic carried, a pact's
    hunger) **as long as it's telegraphed** (a word at each stage, your hands changing, the bar), and **you grow more
    powerful as you sink.**
  - **Sources:** relics in ruined towers' rubble (and grave relics in barrows); pacts with old gods at the cult
    shrines (each patron a name, a domain, an appetite). **Patrons give quests** (the quest system's tasks, their
    own words): a dark guild.
  - **Powers** are a table like items and creatures: what each does (bolt, ward, fear, sight, drain, raise), what it
    costs (always corruption, plus one of health, hours, standing with a place, a possession), how openly it shows.
  - **It shows** on your hands and arms in first person, on your figure in the sheet, and in how people take you.
    Open sorcery seen in a place costs you dearly there; further down, people flee, won't trade, call the guards;
    bounties are posted on you.
  - **The road back** is built from your deeds (pacts, prices paid with others' lives, places terrified): a turning
    point from the worst of them, severing the pact (the patron's avatar at its shrine), amends at the places you
    harmed (more the deeper you fell; some never forgive). **The remnant:** one power kept; each use feeds the patron's
    hunger; past a threshold the fall begins again.
  - **Guilds under this tone:** the Wardens hunt sorcerers (they turn on you as you fall); the Wayfinders lead to
    ruins and relics; a temple order stands with you on the road back. The banner: by charter (clean) or seized
    (the sorcerer-king's hold).
  - **First slice (built 2026-12-04, showcase):** corruption in five stages, told as you reach each (a purple bar
    under the others; your sword hand greys toward violet, veins dark from tainted, a glow from corrupt; your figure on
    the sheet greys and, corrupt, its eyes burn); **relics** in ruined towers' rubble (the ember brand: witchfire; the
    far-eye stone: the far eye), each feeding corruption while carried; **a pact** at a shrine's altar (kneel: its
    patron offers the black ward and the far eye for corruption now and its hunger every hour); three powers
    (**witchfire** a bolt at what's in front, **the black ward** most of a blow passes you, **the far eye** the lairs
    round you show themselves, further from high ground), each stronger the deeper you are; open sorcery seen in a
    place costs you there; **corrupt, a place bars its doors** unless it thinks well of you. Keys 1–3, the buttons on
    the right, a controller's D-pad left (cast) and right (choose). Next: patrons' quests, the road back, the remnant,
    the sorcerer-king's hold.
  - **Effects (built 2026-12-04, night; the director approved porting from pixel-vfx-codex, MIT, credited):**
    witchfire is a bolt that flies from your hand (an ember at the heart of black fire, violet rim, a trail of embers)
    and strikes when it reaches its target; where it lands, a ring of black fire is thrown out and breaks up. The black
    ward lights a ring of runes round you at your waist, one after another, with three hooded shadows circling at your
    knees; the runes go out one by one as it ends. The far eye opens in the sky ahead, looks about, and closes. All of
    it glows (not darkened by night). As you fall, **the world shows it**: from tainted on, the light drains greyer and
    toward violet and the sky's top bruises; corrupt, the edges of your sight darken; a sorcerer's darkness pulses.
    Sounds for each (a roar and a dark boom, a low drone, a slow swell).
  - **Second round (built 2026-12-04, night):** two more powers: **the red draught** (draws the life out of what's in
    front of you and into you; costs stamina) from **the grave cup**, a relic in a barrow's grave goods, and **the
    dread** (everything before you runs; word of it reaches the nearest place: standing). **Each patron gives the ward
    and a gift of its own:** Ashvar witchfire, the Pale Rider the dread, Ninefold the draught, Mother Below and the
    Antlered One the far eye. **Patrons' demands** (the dark guild): kneel again at your patron's altar and it asks
    something of you this week, in its own words (clear a camp or a warren near; bring meat, fangs or pelts); meet it
    and kneel again: gold from the offerings, a **favour owed** (every power a tenth stronger for each), and its due
    in corruption. The draught streams red motes from what you drew from into you; the dread opens a blood-red eye
    close over you. Next: the road back, the remnant, the sorcerer-king's hold.

## Decisions: places to talk (2026-12-04, night; the director)
- **Interactions move out of the one town menu into places.** Each service is someone standing somewhere: a merchant
  of one trade behind each stall on the square (butcher, baker, clothier, tanner, pedlar; a jeweller in a city), the
  smith at the smithy's door, the innkeeper at the inn's door with the notice board on the wall beside it, the
  stablemaster and the carter out in front of the inn (a coaching inn), the ferryman at the pier, the priest at the
  church door. Keepers keep hours (the innkeeper always). The use button talks to whoever's nearest in front of you.
- **People sell when you talk to them** (the director): in a farm, a hamlet or a village anyone out and about sells
  what their household has, finds you a bed and shows you what work is going; in a town or a city they chat and send
  you to the stalls.
- **Merchants trade only their own goods** (the director: like Skyrim): each sells its trade's goods and buys only
  goods of its trade; the pedlar buys anything, for less.
- **Dialogue is data:** one script a role, written as plain text (src/talk/folk.talk; I write them, the director edits),
  used by everyone in that role with their own name, face and voice. Lines and choices can ask about the moment (first
  meeting, the hour, the weather, standing, corruption, what they saw you do) and fill in words (names, the place, a
  rumour of a lair near: telling it puts it on your map). Choices go on in the talk or do something (trade, notices,
  a bed, the stable, carts, ships). Corrupt enough, they won't deal with you, and say so.
- **Portraits** are grown from the same look as the figure in the street, dressed by trade, in three moods (friendly,
  wary, afraid: from your corruption and what they've seen), the mouth moving as they speak, a blink.
- **Voices:** babble in the manner of Animal Crossing's "Animalese": a blip a syllable shaped like its vowel, pitch and
  speed from the speaker; the same line always sounds the same. No sound files.
- Later: named people with their own scripts (guild masters, patrons), going inside, travellers on the road who talk.

## Decisions: the clutter pass (2026-12-05, night; the director)
- **Lived-in places get their clutter** (showcase, by the art rules): a house's door has a barrel, a pot of flowers, a
  bench or a basket, and often a woodpile against a wall; a barn has hay and sacks, and on a farm a handcart; stalls
  have crates and baskets either side; the smithy a trough, a barrel and a woodpile; the inn barrels and a bench by its
  door, its notice board on the wall; the mill sacks; the church its graves and a wooden cross or two; a square its
  well; a pier crates and barrels at its foot; a farm's or a hamlet's field a scarecrow. A watchtower has stores at its
  foot (barrels, a crate, logs); a ruined tower old bones and fallen beams. Nothing lands in a building or in water.
  Clutter is for the eye (you walk through it), worked out from the plan like the people, so it costs nothing to keep.

## Decisions: events, needs, camping, creatures (2026-12-05; the director's answers to the brainstorm)
- **Events: about one every five minutes of play to start.** A slot (a cell, one watch of one day) decides whether
  something happens near you and roughly where (pure: reloading can't fish for a better one); what happens is picked
  from the templates that fit, weighed against your saved history: cooldowns (the pickpocket at most once a town in ten
  days; never the same event twice running), one-offs (once ever), repeats that escalate (a second thief is a gang's,
  and a quest), the world reacting (catch a thief and word spreads). The director worried a slot-fixed event would
  repeat at the same spot; this split is the answer. Sixteen templates to start, four a setting.
- **Needs are in, and gentle** (tired, hungry, cold: told when they start, shown on the bars, none kills alone).
- **Making camp is from the inventory** (use the bedroll in your pack), not the use button; walking fast travel
  already serves as travel to camps.
- **Words are written by engineering** (me or another agent) in text files; the director edits.
- **New creatures: the bear, a brawler (fists, not lethal), the Wardens who hunt sorcerers; and deer, with a bow and
  quiver** (ranged combat: its own piece of work).
- Order: the immersion quick wins, then the event system.
- **Built (2026-12-05): the immersion quick wins.** Footsteps by ground (road, grass, snow, sand, marsh; a horse's
  hooves when you ride); church bells at six, noon and six, heard across the fields; the smithy's hammer while the smith
  works; the market's babble in the sellers' own voices; dogs barking at one whose corruption shows; birds by day in
  the wild, crickets and an owl by night; folk saying something as you pass (barks: a line from their script, by your
  standing and corruption, in their voice); chimney smoke morning and evening (all day where it's cold). Lamps lit one
  by one at dusk wait for a change to how window glass is marked.
- **Built (2026-12-05): the event system, sixteen templates.** Towns: a pickpocket (catch the thief: your gold back,
  or the reeve's reward too; once a town, then the gang's den as a quest), the crier (news of a lair), a street
  preacher (where a shrine stands, or a denunciation). Villages: wolves at the fold at dusk, an accused witch (speak for
  her or not; whether she's pledged is the patrons' business), help with the harvest, a missing farmhand (a quest to
  clear a lair). Roads: an overturned cart (sometimes a bandit lure), a toll (pay, or fight; a sorcerer's sight
  scatters them), a messenger's letter (a delivery), a dying knight (his sword, and where they came from). The wild: a
  falling star (star-iron where it lands, and bandits after it), a lost camp (a torn pack, a note naming a lair),
  ghost lights leading to a barrow by night, a whisper offering power to the tainted. Things happen as you go about:
  you must have walked a little since the last (WALK), a few game hours apart (GAP).
- **Sprites no longer mirror with the sun in the showcase** (the director's note: everything flipped at once as the sun
  crossed the middle of the view). The game build still does until approved; moving light will shade them properly.

## Decisions: the director's morning notes (2026-12-05)
- **Fixed: the freeze** (a sound's loudness went NaN past its reach and stopped the frame loop); sounds are clamped
  and the ambience can no longer stop a frame.
- **Chimney smoke rises higher, and every settlement keeps one hearth going at all hours** (the inn's, else the
  smithy's, else a house's), its column seen from far off and drawn over the place on the map.
- **Props and keepers stand on the ground, never on a roof** (the notice board was on the inn); every smithy and
  church has its keeper.
- **Townsfolk keep off hedges and walk round wells, carts, hay and the rest of the clutter.** Hedges now leave a gap
  before a house's door and round buildings (no hedge between a door and its street), and hay stands to one side of a
  barn's door.
- **Walking and riding journeys follow the roads** from the place nearest you to the one nearest where you're going.
- **Map zoom on the controller:** the triggers (right in, left out).
- **Events no longer start in your face:** they begin out of sight and their people walk up; none straight after a
  journey or a jump; the thief brushes past you and is marked red over his head and on the compass.
- **The controller in your sheet:** the highlight stays where it was when the window redraws (it used to jump to
  the top); the bumpers turn the pages; X wears or eats the thing highlighted (or takes off what's worn); hints show
  when a controller is in.
- **A journal** (the sheet's fourth page; J, or the controller's Menu button): your quests with what's left to do,
  which way and how far it is and how long you have; the places you've found, nearest first, with which way; and
  what happened lately, by day and hour (every line the feed shows, saved).
- **Biomes (decided, not yet scheduled):** the director's ideas (grasslands, a mushroom forest, kingdoms whose culture
  follows their biome), talked through and settled:
  - **The mundane ones are common** (swamps, larger marshes, grasslands and the like); **the fantastical ones are
    fairly rare** (a mushroom forest is a find).
  - **A kingdom's culture leans toward its biome, not bound by it** (for now).
  - How: a biome is a named band of terrain's temperature and moisture (world/terrain.ts `tempAt`, `moistAt`, which
    already pick trees, ground and snow), with a rarity noise gating the strange ones. It chooses the ground palette,
    tree kinds and density, plants and clutter, creatures and lair kinds; through the kingdom whose seat stands in it,
    leanings for building materials and roofs, names, dress, goods and trades, patrons. Grasslands are the cheapest
    (few trees, tall grass, horses and herders); swamps and big marshes grow from the showcase's marshes; a mushroom
    forest needs new trees (caps, not crowns) and its own light (a glow at night).

## Open questions
- **Brainstorm (2026-12-05, night, for the director to pick from):** random events (deterministic slots, templates
  as data, by setting), new places to spread (roadhouse, wayside shrine, hermit's hut and more, one placement pattern),
  camping (bedroll, fire, sleep with risk, cooking, gentle needs) and immersion (bells, chimney smoke, barks, footsteps,
  lamps, beasts, a journal): the doc "Endless Realm — brainstorm: random events, new places, camping and immersion"
  (https://claude.ai/artifact/8Y7aVbYQMC1tsZWgM1PGib), its questions at the end.

- References for settlements: Watabou's generators (Medieval Fantasy City Generator, Village Generator) for wards,
  walls, organic streets and farmland round towns.
- References for later: dungeon generation, https://github.com/majidmanzarpour/threejs-procedural-dungeon (when we
  reach dungeons).



- How does the claim grow (by level, by population, by buildings)?
- What do NPC builders look like, and how many work on a building at once?
- Expedition length and risk: minutes or hours of real time? Can parties fail or die?
