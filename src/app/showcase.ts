// app/showcase.ts — the showcase: the real game opened on a fixed world with a strip of named views, for reviewing
// assets and scenery without hunting for them. Built as dist/showcase.html (node build.mjs --showcase) and published
// as its own page; nothing is saved. The views are picked with a search script (see docs/ARCHITECTURE.md,
// "Showcase") and listed here: change the list, rebuild, republish.
import {MC} from '../render/mapcam';
import {P,updateFPV} from '../game/player';
import {enterFPV,enterMap} from './modes';
import {closeAt,setZoomNow} from '../input/zoom';
import {app} from './state';
import {art} from '../render/artrules';
import {daytime,nightness,clockText} from '../world/daytime';
import {clearSpray} from '../render/spray';
import {weather} from '../world/weather';
import type {Sky} from '../world/weather';
import {scale} from '../render/cpu/display';
import {clearCreatures,spawnPack,fight} from '../game/combat';
import {addContainer,clearContainers,rolled} from '../game/loot';
import {sleepAll} from '../game/lairlife';
import {clearFx} from '../render/fx';
import {clearSpells} from '../render/spells';
import {end as endEvent} from '../game/events';
import type {ContainerKind} from '../game/loot';
import {hero,maxHp,maxStamina} from '../game/hero';
declare const __ADVENTURE__:boolean;

export interface View {
  name: string;
  /** the bucket it's listed under in the strip (GROUPS: their order) */
  group: string;
  /** what to look at, shown when the view opens */
  note: string;
  /** fpv: standing at (x, y) facing a (radians); close: the map's close view on (x, y) at distance d, turned to a;
   *  map: the overview on (x, y) at zoom, turned to a */
  mode: 'fpv'|'close'|'map'; x: number; y: number; a: number; pitch?: number; d?: number; zoom?: number;
  /** fpv: a pack of this many wolves out ahead (the adventure; you're healed first) */
  wolves?: number;
  /** fpv: something to search a few steps ahead and to the left (game/loot.ts): its kind, name, loot table, seed */
  find?: [ContainerKind, string, string, number];
  /** the hour to show it at (world/daytime.ts; the clock keeps running from there); otherwise it's left as it is */
  hour?: number;
  /** the sky to hold it under (world/weather.ts); clear if not said (the Weather button lets it run) */
  weather?: Sky;
}

/** where two of the views stand, shown again at other hours */
const VS = { x: -29923, y: 4542, a: -1.14, pitch: -0.05 }, CAMP = { x: -27404.2, y: 2457.5, a: 1.62, pitch: -0.08 };
// a round world (since 2026-12-03), round the kingdom of Elamark: its capital is near (-30048, 2208), by the date line
export const SHOWCASE: {seed: number; views: View[]} = {seed: 4038400, views: [
  {name: "Reedy pond", group: "Water", note: "Reeds and cattails in shallow water, lily pads beyond, and the far shore mirrored in the lake.", mode: 'fpv', x: -27644.1, y: 4273.7, a: 3.142, pitch: -0.12},
  {name: "Reeds, closer", group: "Water", note: "A reed bed from the close view: clumps on the wet edge and in the shallows.", mode: 'close', x: -27586, y: 4355, a: 0.35, d: 20},
  {name: "Lily pond", group: "Water", note: "Lily pads on still water, now and then a white or pink flower.", mode: 'fpv', x: -27242, y: 1976.5, a: 3.142, pitch: -0.18},
  {name: "Rapids", group: "Water", note: "Fast water over boulders, foam trailing behind them; stones on the gravel banks.", mode: 'fpv', x: -27411, y: 765.9, a: -0.863, pitch: -0.1},
  {name: "Rapids from above", group: "Water", note: "The rapids in the close view: boulders, foam wakes, cobble banks.", mode: 'close', x: -27406, y: 760, a: 0.35, d: 28},
  {name: "Waterfall", group: "Water", note: "A fall into its plunge pool, at the head of the gorge it has cut. You are wading in the stream.", mode: 'fpv', x: -27738.1, y: 226.4, a: -0.778, pitch: 0.25},
  {name: "Falls from above", group: "Water", note: "Falls and their pools in the gorge they have cut, from the close view.", mode: 'close', x: -28026, y: 2023, a: 0.5, d: 22},
  {name: "River mouth", group: "Water", note: "A river running out into open water: the reeds keep to its banks and stop where the sea begins.", mode: 'close', x: -28191, y: 14, a: 0.35, d: 30},
  {name: "Breakers", group: "Water", note: "Waves rolling in over a shallow shelf: each breaks into a band of foam, white in front, and leaves a lace of foam behind as it passes (after the director's beach reference; the Art rules button switches it off).", mode: 'fpv', x: -8338, y: 5459, a: 4.2, pitch: -0.05},
  {name: "A beach", group: "Water", note: "Shallows over sand, the open sea darker beyond, in the map's own muted colours; a sheet of foam runs up the beach as each wave arrives, and the sand stays dark where it reached, drying before the next.", mode: 'fpv', x: -5469, y: 5495, a: 3.6, pitch: -0.05},
  {name: "Village", group: "Villages", note: "A village of about thirty houses (some 150 people), one of several round the market towns: lanes, the square with its church and smithy, fields and a windmill beyond.", mode: 'close', x: -29920, y: 4535, a: 0.35, d: 70},
  {name: "Village square", group: "Villages", note: "The square up close: packed earth, the church with its bell tower on one side, houses round it.", mode: 'close', x: -29920, y: 4535, a: 0.9, d: 44},
  {name: "Villagers", group: "Villages", note: "People about the square: one to a house, walking to the square, the fields, the church or a neighbour and back, each on a loop of their own.", mode: 'fpv', ...VS, hour: 12.5},
  {name: "Villagers from above", group: "Villages", note: "The same village from above: people on the square and the streets. Zoom out to find others hoeing in the fields.", mode: 'close', x: -29920, y: 4535, a: 0.9, d: 60},
  {name: "Town", group: "Villages", note: "A market town by the sea: some 180 buildings, two storeys near the middle, main streets meeting at the market square, cross lanes, the church, the inn and forges.", mode: 'close', x: -29522, y: 4175, a: 0.35, d: 120},
  {name: "Market square", group: "Villages", note: "Stalls in rows, the streets crossing the square, people at the counters.", mode: 'close', x: -29522, y: 4175, a: 0.9, d: 40},
  {name: "The inn", group: "Villages", note: "The inn on the square: two storeys, its sign by the door.", mode: 'fpv', x: -29515.9, y: 4185.9, a: 1.044, pitch: -0.05},
  {name: "A forge", group: "Villages", note: "Open to the street under its roof: the hearth glowing at the back, the anvil in front, a chimney up through the roof.", mode: 'fpv', x: -29567.2, y: 4162.1, a: 2.008, pitch: -0.05},
  {name: "Harbour pier", group: "Villages", note: "The town's pier: a plank deck on piles out from the shore into open water (not over the flats or into a lagoon behind a bar), a path down to it from the nearest street. Coastal hamlets and villages get one too; ships come later.", mode: 'close', x: -29465, y: 4092, a: 0.35, d: 36},
  {name: "Walled city", group: "Cities", note: "Elamark's capital from above: a wall that follows the land and lets the streams through, towers along it, a gatehouse where each road comes in; ring streets and lanes, some 330 houses (about 1,650 people), the castle on the high ground with the rich quarter round it.", mode: 'map', x: -29963, y: 2290, a: 0, zoom: 2},
  {name: "City streets", group: "Cities", note: "The capital closer: two-storey houses packed along the ring streets and lanes, the market square and the cathedral, the wall and its towers beyond.", mode: 'close', x: -29963, y: 2290, a: 0.35, d: 110},
  {name: "City gate", group: "Cities", note: "In through the south-east gate: two towers over the arch the road runs through, houses along the road outside the walls.", mode: 'fpv', x: -29862, y: 2394, a: 3.927, pitch: 0.12},
  {name: "City wall", group: "Cities", note: "The wall from outside: a walkway behind the crenellated parapet, stepping with the ground; a round tower; the keep above the roofs.", mode: 'fpv', x: -29790, y: 2300, a: 3.142, pitch: 0.1},
  {name: "Cathedral square", group: "Cities", note: "The market square: stalls, and the cathedral with its tall bell tower fronting it (nothing is built before its door); the guildhall and an inn round it.", mode: 'fpv', x: -29959.1, y: 2266.8, a: 1.925, pitch: 0.08},
  {name: "The castle", group: "Cities", note: "A capital's castle (a military city gets one too): a curtain wall with towers round its yard, the keep with corner turrets at the back, the great hall and the barracks along the sides, a chapel and stables by the gate.", mode: 'close', x: -29877, y: 2296, a: 0.6, d: 80},
  {name: "Castle gate", group: "Cities", note: "The way up from the square to the castle gate, past the stone houses of the rich quarter.", mode: 'fpv', x: -29928.6, y: 2285.2, a: 0.2, pitch: 0.15},
  {name: "Rich quarter", group: "Cities", note: "Round the castle: big stone townhouses under slate and tile, with gardens between them and fewer lanes (a noble city gets one too).", mode: 'close', x: -29880, y: 2330, a: 2.5, d: 45},
  {name: "Cathedral close", group: "Cities", note: "A capital's (or a religious city's) cathedral has its close beside it: a lawn with the cloister's ranges round a green, and the bishop's palace.", mode: 'close', x: -29984.2, y: 2334.5, a: 0.6, d: 45},
  {name: "Guild quarter", group: "Cities", note: "A crafters' city's guild quarter, toward the streams: workshops in timber and plank under shingle, forges open to the street, the guildhall in stone.", mode: 'close', x: -6230, y: 5760, a: 0.6, d: 45},
  {name: "Market quarter", group: "Cities", note: "A mercantile city (or this capital) gets a second market just inside its main gate: stalls either side of the street, the market hall, warehouses.", mode: 'close', x: 6517.8, y: -4363.3, a: 0.6, d: 50},
  {name: "Harbour", group: "Cities", note: "A coastal city's port: a street down through a water gate to a quay along the shore, piers out into the sea.", mode: 'close', x: -6444.5, y: 5829.9, a: 1.0, d: 50},
  {name: "A city's keep", group: "Cities", note: "Every city without a castle has a keep: a square keep with corner turrets in a small walled bailey, with its great hall. This is the crafters' city east of the capital (its guild quarter comes next).", mode: 'close', x: -24951, y: 2175, a: 0.6, d: 40},
  {name: "A first fight", group: "The wild", note: "Out in the wild, a pair of wolves coming. A wolf crouches before it lunges: block or dodge, then cut while it staggers. Touch: tap to cut, hold to block, flick to dodge. Keys: click or F cuts, right button or V blocks, Q E C dodge. Controller: RT cuts, LT blocks, B dodges, Y your sheet. The village east of here counts as a place found.", mode: 'fpv', x: -28579, y: -601, a: -0.07, pitch: 0, wolves: 2, find: ['pack', 'A torn travelling pack', 'traveller', 155]},
  {name: "A wolf den", group: "The wild", note: "A den in the woods west of the capital, seen from its mouth: boulders round a dark hollow, bones scattered about, a carcass nearby. The pack rests there; come within about twenty strides and they'll notice you. The bones in the den hold what's left of their last meal. Kill them all and the den is cleared (it stays cleared).", mode: 'fpv', x: -30966.4, y: 2004.6, a: 1.76, pitch: -0.06},
  {name: "A bandit camp", group: "The wild", note: "Tents round a fire in the forest off the road, bandits about it, their stash beside a tent. They'll come for you when they see you: watch for a raised sword. Clear the camp and its fire goes out.", mode: 'fpv', ...CAMP, hour: 12.5},
  {name: "Smoke over the trees", group: "The wild", note: "The plain sign of a camp: its smoke, seen across the river over the trees.", mode: 'fpv', x: -27454, y: 2598, a: -1.17, pitch: 0.12},
  {name: "A wrecked cart", group: "The wild", note: "On the road nearest a bandit camp: a cart turned over, a wheel off. The camp is a short walk into the trees.", mode: 'fpv', x: -27396, y: 2562.5, a: -2.6, pitch: -0.12},
  {name: "Lanes meet", group: "Villages", note: "Roads prefer roads: a hamlet's lane runs into another lane instead of beside it all the way to the main road. Lanes are narrower than main roads.", mode: 'close', x: -30607, y: 592, a: 0.35, d: 40},
  {name: "Farm track", group: "Villages", note: "A farm's track: narrower still, two ruts with grass between, over a stream on a plank bridge.", mode: 'close', x: -29166, y: -518, a: 0.35, d: 34},
  {name: "Hamlet", group: "Villages", note: "A hamlet: half a dozen houses along a lane, no church (too few people to keep one).", mode: 'close', x: -29595, y: 5420, a: 0.4, d: 55},
  {name: "Farmstead", group: "Villages", note: "One household and its hands: farmhouse and cottages, the barn across the yard where the track comes in.", mode: 'close', x: -29639, y: 4899, a: 0.6, d: 42},
  {name: "Dusk in the village", group: "Hours and weather", note: "The light warms and drains toward evening; windows begin to glow as the sky goes orange at the horizon.", mode: 'fpv', x: VS.x, y: VS.y, a: VS.a, pitch: VS.pitch, hour: 19.7},
  {name: "Night in the village", group: "Hours and weather", note: "Night: a moonlit blue, readable, stars out; lit windows and fires glow. (The Time button holds an hour or lets the clock run: a day is 24 minutes.)", mode: 'fpv', x: VS.x, y: VS.y, a: VS.a, pitch: VS.pitch, hour: 23},
  {name: "A camp asleep", group: "Hours and weather", note: "By night a bandit camp sleeps round its fire: walk up quietly and they wake only when you're close; come running and they hear you sooner. A den's wolves range round it instead, and notice you from further.", mode: 'fpv', x: CAMP.x, y: CAMP.y, a: CAMP.a, pitch: CAMP.pitch, hour: 23.5},
  {name: "Rain in the village", group: "Hours and weather", note: "Weather: fronts of cloud and rain drift over the world and pass in a few hours. Under cloud the light greys and dims; in rain you go a little slower in the mud, and it hides you a little from things resting at their lairs. The Weather button holds clear, overcast or rain, or lets it run.", mode: 'fpv', x: VS.x, y: VS.y, a: VS.a, pitch: VS.pitch, hour: 12.5, weather: 'rain'},
  {name: "A watchtower", group: "High points", note: "A high point: a watchtower on a rise by the main road, its door toward the road. Walk to its foot and the use button (R, or X on a controller) climbs it; from the top it climbs down again.", mode: 'fpv', x: -29120.6, y: 4107.2, a: 1.375, pitch: 0.2, hour: 12.5},
  {name: "From the watchtower", group: "High points", note: "On top of the watchtower. From a high point you see signs of the lairs round it: they become question marks on the map, further the higher you stand over the land and the better a scout you are. The first look from each gives a little XP, and the map marks it.", mode: 'fpv', x: -29116.3, y: 4128.8, a: 1.0, pitch: -0.12, hour: 12.5},
  {name: "A hilltop cairn", group: "High points", note: "A hilltop that stands well over the land round, a cairn on its crest. Walk up to the cairn to look out from it.", mode: 'fpv', x: -30388.7, y: 4180.1, a: 5.105, pitch: 0.05, hour: 12.5},
  {name: "A ruined tower", group: "High points", note: "A tower from the old wars on wild high ground, its walls broken to ragged tops, fallen stones at its foot. Climb it to its broken floor; where the wall has fallen you can drop off.", mode: 'fpv', x: -24804.7, y: 1510.5, a: -0.196, pitch: 0, hour: 12.5},
  {name: "A shrine", group: "The wild", note: "A cult shrine: standing stones in a ring round an altar on level high ground, skulls at its foot. Its cultists stand inside the ring, awake day and night; the offerings at the altar are theirs.", mode: 'fpv', x: -27422.9, y: -474.9, a: 1.375, pitch: 0, hour: 12.5},
  {name: "A barrow", group: "The wild", note: "A barrow on a crest: a long grassy mound, a row of great stones across its end and a dark door between them, facing down the slope. By day its dead keep inside; come back at night.", mode: 'fpv', x: -27524.8, y: 5106, a: 0.197, pitch: 0.04, hour: 12.5},
  {name: "A goblin warren", group: "The wild", note: "A goblin warren: burrows dug along a steep hillside, the earth spilled down in front, a thread of smoke from two of them, bones and stolen crates about. The goblins sleep by day (go softly) and are out at night: small, quick, many, quick to run.", mode: 'fpv', x: -30274.5, y: 1672.8, a: 3.927, pitch: 0.22, hour: 12.5},
  {name: "A barrow by night", group: "The wild", note: "The same barrow at night: its dead walk, slow and tough, a long tell before each blow, and they never run. Lay them to rest and the grave goods at the door are yours: the richest finds there are.", mode: 'fpv', x: -27524.8, y: 5106, a: 0.197, pitch: 0.04, hour: 23},
  {name: "A city's market", group: "Cities", note: "The capital's square. Anywhere in a place the use button (R, or X) trades: sell what you carry (bigger places pay more), buy what a place that size sells; in a town or city hire or buy a horse at the stable, or take a cart to the places the roads run to. On the map, tap a place to travel there at the pace you choose (faster is riskier).", mode: 'fpv', x: -30048, y: 2208, a: 0.3, pitch: 0, hour: 12.5},
  {name: "A marsh", group: "Water", note: "Inland, where the land dips to the sea's level: low wet ground, not a sheet of shallow sea. Sedge in patches, mud, reeds in drifts; the rivers run into it and wind across it.", mode: 'map', x: -26069, y: 3592, a: 0, zoom: 2},
  {name: "In the marsh", group: "Water", note: "The marsh at eye level: reeds and cattails standing in drifts over the sedge.", mode: 'fpv', x: -26020, y: 3560, a: 3.9, pitch: -0.08},
  {name: "The big lake", group: "Water", note: "A deep lake with islands, kept whole; the trees round it mirrored in the water.", mode: 'map', x: -27928, y: -558, a: 0.35, zoom: 2},
]};

/** the hours the time button holds, in turn (then it runs again) */
const HOLDS: [string, number][] = [['Morning', 8], ['Noon', 12.5], ['Dusk', 19.6], ['Night', 23]];
/** the skies the weather button holds, in turn (then it runs: world/weather.ts) */
const SKIES: [Sky, string][] = [['clear', '☀ Clear'], ['overcast', '☁ Overcast'], ['rain', '☂ Rain']];
let skyBtn: HTMLElement | null = null;
function showSky() { if (skyBtn) skyBtn.textContent = weather.hold ? SKIES.find(k => k[0] === weather.hold)![1] : '≈ Weather runs'; }
let timeBtn: HTMLElement | null = null;
function showTime() { if (!timeBtn) return; const h = HOLDS.find(h => !daytime.running && Math.abs(daytime.hour - h[1]) < .01);
  timeBtn.textContent = `${nightness() > .5 ? '☾' : '☀'} ${h ? h[0] : clockText()}`; timeBtn.setAttribute('aria-label', `Time of day: ${h ? h[0] + ', held' : clockText() + ', running'}`); }
/** puts the camera on a view */
export function go(v: View) {
  clearSpray();if (v.hour !== undefined) { daytime.hour = v.hour; showTime(); } weather.hold = v.weather ?? 'clear'; showSky();
  if (v.mode === 'fpv') { enterFPV(v.x, v.y, false); P.yaw = v.a; P.pitch = v.pitch ?? 0; updateFPV(0);
    if (__ADVENTURE__) { sleepAll(); clearCreatures(); clearContainers(); clearFx(); clearSpells(); endEvent(); fight.since = 99;
      if (v.find) { const [kind, name, table, seed] = v.find, a = v.a + .6; addContainer(kind, name, v.x + Math.cos(a) * 5, v.y + Math.sin(a) * 5, rolled(table, seed)); }
      if (v.wolves) { const h = hero(); h.hp = maxHp(h); h.stamina = maxStamina(h); spawnPack(v.wolves, 38); } }
    return; }
  if (app.mode !== 'map') enterMap();
  MC.x = v.x; MC.y = v.y; MC.a = v.a;
  if (v.mode === 'close') closeAt(v.d ?? 30); else setZoomNow(Math.min(v.zoom ?? 3, scale.max));
}

/** the strip's buckets, in order (each view names its own) */
export const GROUPS = ['Water', 'Villages', 'Cities', 'The wild', 'High points', 'Hours and weather'];
/** opens a view by name, as tapping it would (tests, the console) */
export let pickView: (name: string) => void = () => {};
/** the strip: a button per bucket (the one holding the view you're on lit); tapping one drops its views down in a
 *  list, and picking one (or tapping the bucket again) folds it away. The note of the chosen view shows in the hint
 *  box for a while */
export function showcaseUI(hint: HTMLElement) {
  document.body.classList.add('showcase');
  const bar = document.createElement('nav'); bar.id = 'views'; bar.className = 'px'; bar.setAttribute('aria-label', 'Showcase views');
  const menu = document.createElement('div'); menu.id = 'viewMenu'; menu.className = 'px'; menu.hidden = true;
  let t = 0, open = '', cur = -1;
  const btns: HTMLButtonElement[] = [], heads = new Map<string, HTMLButtonElement>();
  const fold = (g: string) => { open = g; menu.hidden = !g; menu.replaceChildren(...btns.filter((_, i) => SHOWCASE.views[i].group === g));
    for (const [k, h] of heads) { h.setAttribute('aria-expanded', String(k === g)); h.textContent = `${k} ${k === g ? '▴' : '▾'}`; }
    if (g) { const h = heads.get(g)!; menu.style.left = Math.max(8, Math.min(innerWidth - 240, h.getBoundingClientRect().left)) + 'px'; } };
  const pick = (i: number) => {
    const v = SHOWCASE.views[i]; go(v); cur = i; fold('');
    btns.forEach((b, k) => b.classList.toggle('on', k === i)); for (const [k, h] of heads) h.classList.toggle('on', k === v.group);
    heads.get(v.group)?.scrollIntoView({inline: 'center', block: 'nearest', behavior: 'smooth'});
    hint.innerHTML = ''; const b = document.createElement('b'); b.textContent = v.name + '. '; hint.append(b, v.note);
    hint.classList.remove('gone'); clearTimeout(t); t = window.setTimeout(() => hint.classList.add('gone'), 6000);
  };
  SHOWCASE.views.forEach((v, i) => { const b = document.createElement('button'); b.textContent = v.name; b.dataset.view = String(i); b.addEventListener('click', () => pick(i)); btns.push(b); });
  for (const g of [...GROUPS, ...new Set(SHOWCASE.views.map(v => v.group).filter(g => !GROUPS.includes(g)))]) {
    const h = document.createElement('button'); h.className = 'grp'; h.dataset.group = g; heads.set(g, h);
    h.addEventListener('click', () => fold(open === g ? '' : g)); bar.appendChild(h); }
  fold(''); void cur;
  pickView = (name: string) => { const i = SHOWCASE.views.findIndex(v => v.name === name); if (i >= 0) pick(i); };
  document.body.appendChild(bar); document.body.appendChild(menu);
  // the art rules (render/artrules.ts) on or off, to compare: in first person, top right
  const art_ = document.createElement('button'); art_.id = 'artBtn'; art_.className = 'px'; art_.textContent = 'Art rules';
  const show = () => art_.setAttribute('aria-pressed', String(art.rules)); show();
  art_.addEventListener('click', () => { art.rules = !art.rules; clearSpray(); show(); }); document.body.appendChild(art_);
  // the hour (world/daytime.ts): tap to hold it at morning, noon, dusk or night, and again to let it run
  const time = document.createElement('button'); time.id = 'timeBtn'; time.className = 'px';
  time.addEventListener('click', () => { const k = HOLDS.findIndex(h => !daytime.running && Math.abs(daytime.hour - h[1]) < .01);
    if (k === HOLDS.length - 1) daytime.running = true; else { const n = HOLDS[k + 1]; daytime.hour = n[1]; daytime.running = false; } showTime(); });
  document.body.appendChild(time); timeBtn = time; showTime(); setInterval(showTime, 1000);
  // the weather (world/weather.ts): tap to hold it clear, overcast or raining, and again to let it run
  const sky = document.createElement('button'); sky.id = 'skyBtn'; sky.className = 'px';
  sky.addEventListener('click', () => { const k = SKIES.findIndex(s => s[0] === weather.hold); weather.hold = k < 0 ? 'clear' : k === SKIES.length - 1 ? null : SKIES[k + 1][0]; showSky(); });
  document.body.appendChild(sky); skyBtn = sky; showSky();
  pick(0);
}
