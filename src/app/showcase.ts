// app/showcase.ts — the showcase: the real game opened on a fixed world with a strip of named views, for reviewing
// assets and scenery without hunting for them. Built as dist/showcase.html (node build.mjs --showcase) and published
// as its own page; nothing is saved. The views are picked with a search script (see docs/ARCHITECTURE.md,
// "Showcase") and listed here: change the list, rebuild, republish.
import {MC} from '../render/mapcam';
import {P,updateFPV} from '../game/player';
import {enterFPV,enterMap} from './modes';
import {closeAt,setZoomNow} from '../input/zoom';
import {app} from './state';
import {scale} from '../render/cpu/display';

export interface View {
  name: string;
  /** what to look at, shown when the view opens */
  note: string;
  /** fpv: standing at (x, y) facing a (radians); close: the map's close view on (x, y) at distance d, turned to a;
   *  map: the overview on (x, y) at zoom, turned to a */
  mode: 'fpv'|'close'|'map'; x: number; y: number; a: number; pitch?: number; d?: number; zoom?: number;
}

export const SHOWCASE: {seed: number; views: View[]} = {seed: 4038400, views: [
  {name: 'Reedy pond', note: 'Reeds and cattails in shallow water by your banner; the bed shows through at the edge.', mode: 'fpv', x: -282.3, y: -451.8, a: 1.374, pitch: -.12},
  {name: 'Reeds, closer', note: 'The same pond from the close view: reed clumps on the wet edge and in the shallows.', mode: 'close', x: -280, y: -440, a: 2.94, d: 24},
  {name: 'Lily pond', note: 'Lily pads on still water, now and then a white or pink flower.', mode: 'fpv', x: -40, y: -62, a: 1.571, pitch: -.18},
  {name: 'Rapids', note: 'Boulders in fast water with foam trailing behind them; stones on the gravel banks.', mode: 'fpv', x: 252.2, y: 197.7, a: .196, pitch: -.1},
  {name: 'Rapids from above', note: 'The rapids in the close view: boulders, foam wakes, cobble banks.', mode: 'close', x: 264, y: 200, a: 1.77, d: 28},
  {name: 'Waterfall', note: 'A single fall into its plunge pool, at the head of the gorge it has cut. You are wading in the stream.', mode: 'fpv', x: -300.5, y: 432.7, a: -1.044, pitch: .25},
  {name: 'Falls from above', note: 'Two falls and their pools in the gorge they have cut, from the close view.', mode: 'close', x: -296, y: 440, a: .5, d: 22},
  {name: 'River mouth', note: 'A stream running into the sea, with no strip of land in between.', mode: 'close', x: -299, y: -475, a: -.904, d: 26},
  {name: 'Village', note: 'A village of about thirty houses (some 150 people) along the road through it: lanes, the square with its church and smithy, fields and a windmill beyond.', mode: 'close', x: -1843, y: -2061, a: .35, d: 110},
  {name: 'Village square', note: 'The square up close: packed earth, the church with its bell tower on one side, houses round it.', mode: 'close', x: -1850, y: -2056, a: .9, d: 44},
  {name: 'Villagers', note: 'People about the square: one to a house, walking to the square, the fields, the church or a neighbour and back, each on a loop of their own. The figures are sprites, like the reeds and trees.', mode: 'fpv', x: -1835, y: -2068, a: 2.42, pitch: -.08},
  {name: 'Villagers from above', note: 'The same village from above: people on the square and the streets. Zoom out to find others hoeing in the fields.', mode: 'close', x: -1843, y: -2061, a: .9, d: 40},
  {name: 'Town', note: 'A market town by the sea (showcase only for now): some 120 houses, two storeys near the middle, main streets meeting at the market square, cross lanes, the church, the inn and a row of forges.', mode: 'close', x: -1977, y: 692, a: .4, d: 110},
  {name: 'Market square', note: 'Stalls in two rows with an aisle between, the streets crossing the square, people at the counters.', mode: 'close', x: -1977, y: 692, a: .9, d: 40},
  {name: 'The inn', note: 'The inn on the square: two storeys, its sign by the door. A stall in front.', mode: 'fpv', x: -1970, y: 688, a: -.61, pitch: -.05},
  {name: 'A forge', note: 'Open to the street under its roof: the hearth glowing at the back, the anvil in front, a chimney up through the roof.', mode: 'fpv', x: -2024.6, y: 755.6, a: .29, pitch: -.05},
  {name: 'Harbour pier', note: "The town's pier: a plank deck on piles out from the shore, a path down to it from the nearest street. Coastal hamlets and villages get one too; ships come later.", mode: 'close', x: -2014, y: 650, a: .4, d: 36},
  {name: 'Lanes meet', note: 'Roads prefer roads: a hamlet\'s lane runs into another lane instead of beside it all the way to the main road. Lanes are narrower than main roads.', mode: 'close', x: 1096, y: -607, a: .35, d: 40},
  {name: 'Farm track', note: 'A farm\'s track to the nearest lane: narrower still, two ruts with grass between, over a stream on a plank bridge.', mode: 'close', x: 1747, y: -1016, a: .35, d: 34},
  {name: 'Hamlet', note: 'A hamlet: half a dozen houses along a lane, no church (too few people to keep one).', mode: 'close', x: -408, y: 637, a: .4, d: 55},
  {name: 'Farmstead', note: 'One household and its hands: farmhouse and cottage in a row, the barn across the yard where the road comes in.', mode: 'close', x: 109, y: -523, a: .6, d: 42},
  {name: 'Your banner', note: 'Your claim from the map: a stream runs just outside it.', mode: 'map', x: -244, y: -419, a: .35, zoom: 3},
  {name: 'The big lake', note: 'The deep lake with the island, kept whole (option C).', mode: 'map', x: 69, y: 59, a: .35, zoom: 2},
]};

/** puts the camera on a view */
export function go(v: View) {
  if (v.mode === 'fpv') { enterFPV(v.x, v.y, false); P.yaw = v.a; P.pitch = v.pitch ?? 0; updateFPV(0); return; }
  if (app.mode !== 'map') enterMap();
  MC.x = v.x; MC.y = v.y; MC.a = v.a;
  if (v.mode === 'close') closeAt(v.d ?? 30); else setZoomNow(Math.min(v.zoom ?? 3, scale.max));
}

/** the strip of view buttons; the note of the chosen view shows in the hint box for a while */
export function showcaseUI(hint: HTMLElement) {
  document.body.classList.add('showcase');
  const bar = document.createElement('nav'); bar.id = 'views'; bar.className = 'px'; bar.setAttribute('aria-label', 'Showcase views');
  let t = 0;
  const pick = (i: number) => {
    const v = SHOWCASE.views[i]; go(v);
    for (const b of bar.children) b.classList.toggle('on', b === bar.children[i]);
    (bar.children[i] as HTMLElement).scrollIntoView({inline: 'center', block: 'nearest', behavior: 'smooth'});
    hint.textContent = v.note; hint.classList.remove('gone'); clearTimeout(t); t = window.setTimeout(() => hint.classList.add('gone'), 6000);
  };
  SHOWCASE.views.forEach((v, i) => { const b = document.createElement('button'); b.textContent = v.name; b.addEventListener('click', () => pick(i)); bar.appendChild(b); });
  document.body.appendChild(bar);
  pick(0);
}
