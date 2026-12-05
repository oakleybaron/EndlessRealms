// world/lairs.ts — where the dangerous things live (docs/DESIGN.md, lairs): wolf dens, bandit camps, goblin warrens,
// cult shrines and barrows. Like settlements, a pure function of the world seed: the world is cut into cells, each
// cell tries a few spots, each kind scores each spot by its own rules (the reasons are kept, for the map's lair
// layer), the best kind that may live in the cell takes it if it scores well enough, and a lair gives way to a
// stronger one of its kind too near (or to any too close). Only the land, the settlement anchors, the main-road
// corridors between them (straight lines; the drawn roads wander from them a little) and the kingdoms' capitals go
// in, so the map and the worker get the same answer without the water simulation.
import { clamp } from '../core/math';
import { h32 } from '../core/noise';
import { gMM, height, moistAt } from './terrain';
import { groundInfo } from './water';
import { anchorAt, anchorGrid, TIERS } from './settlements';
import type { Tier } from './settlements';
import { linksOf, drawnNear } from './roads';
import { cityIn, capitalOf, KINGDOM } from './kingdoms';
import { gridOf, ringCell, nearX, dX } from './shape';

export type LairKind = 'den' | 'camp' | 'warren' | 'shrine' | 'barrow';
export const LAIR_KINDS: LairKind[] = ['den', 'camp', 'warren', 'shrine', 'barrow'];
export const LAIR_NAMES: Record<LairKind, string> = { den: 'Wolf den', camp: 'Bandit camp', warren: 'Goblin warren', shrine: 'Cult shrine', barrow: 'Barrow' };
export interface Lair { id: number; kind: LairKind; x: number; y: number; h: number; score: number;
  /** 1 to 5: what it is, and how far it lies from a capital's peace */ danger: number;
  /** how far its people roam (units) */ r: number; /** why it's here (the map's lair layer shows these) */ why: string[] }

/** the cell size; spots tried per cell; for each kind: the share of cells it may try at all (how common it is), the
 *  least score to settle, how far it keeps from a stronger one of its kind, how far its people roam, its danger */
export const LAIR = {
  CELL: 400, TRIES: 7, ANY_APART: 260,
  share: { den: .12, camp: .35, warren: .06, shrine: .07, barrow: .08 } as Record<LairKind, number>,
  min: { den: .3, camp: .25, warren: .3, shrine: .3, barrow: .3 } as Record<LairKind, number>,
  apart: { den: 1100, camp: 1400, warren: 1600, shrine: 2200, barrow: 1500 } as Record<LairKind, number>,
  roam: { den: 110, camp: 70, warren: 120, shrine: 60, barrow: 50 } as Record<LairKind, number>,
  danger: { den: 1, camp: 2, warren: 3, shrine: 3, barrow: 4 } as Record<LairKind, number>,
};
const sm = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const R0 = (n: number) => Math.round(n / 10) * 10;

/** what a spot is like: the land, how far from people and roads, how far from a capital (world/lookouts.ts too) */
export interface Spot { x: number; y: number; h: number; slope: number; rise: number; forest: number; mm: number;
  dAny: number; dVillage: number; dTown: number; road: number; traffic: number; roadOf: string; dCap: number }
const TIER_NAME: Record<Tier, string> = { farm: 'farmstead', hamlet: 'hamlet', village: 'village', town: 'town', city: 'city' };

/** the people round a cell, worked out once per cell: anchors near, the main-road corridors, the nearest capital */
export function surroundings(cx: number, cy: number) {
  const SG = anchorGrid(), R = 1400, anchors: { x: number; y: number; rank: number }[] = [], segs: { ax: number; ay: number; bx: number; by: number; sum: number; of: string }[] = [], seen = new Set<string>();
  for (let gy = Math.floor((cy - R) / SG); gy <= Math.floor((cy + R) / SG); gy++) for (let gx = Math.floor((cx - R) / SG); gx <= Math.floor((cx + R) / SG); gx++) {
    const a = anchorAt(gx, gy) as { x: number; y: number; tier: Tier } | null; if (!a) continue; const ax = nearX(a.x, cx);
    anchors.push({ x: ax, y: a.y, rank: TIERS[a.tier].rank });
    if (TIERS[a.tier].rank >= 2) for (const l of linksOf(a as Parameters<typeof linksOf>[0])) { const k = `${l.a.gx},${l.a.gy}|${l.b.gx},${l.b.gy}`; if (seen.has(k)) continue; seen.add(k);
      segs.push({ ax: nearX(l.a.x, cx), ay: l.a.y, bx: nearX(l.b.x, cx), by: l.b.y, sum: l.sum, of: `${TIER_NAME[l.a.tier]} and ${TIER_NAME[l.b.tier]}` }); } }
  let cap = Infinity;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = cityIn(cx + i * KINGDOM.CITY, cy + j * KINGDOM.CITY), k = c && capitalOf(c);
    if (k) cap = Math.min(cap, Math.hypot(dX(k.x - cx), k.y - cy)); }
  return { anchors, segs, cap };
}
export function spot(x: number, y: number, S: ReturnType<typeof surroundings>): Spot | null {
  const h = height(x, y), mm = gMM; if (h < 1.6) return null;
  const e = 8, slope = (Math.abs(height(x + e, y) - height(x - e, y)) + Math.abs(height(x, y + e) - height(x, y - e))) / (4 * e);
  let ring = 0; for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; ring += height(x + Math.cos(a) * 40, y + Math.sin(a) * 40); }
  const forest = sm(.47, .53, moistAt(x, y));
  let dAny = 1e9, dVillage = 1e9, dTown = 1e9;
  for (const a of S.anchors) { const d = Math.hypot(a.x - x, a.y - y); dAny = Math.min(dAny, d); if (a.rank >= 2) dVillage = Math.min(dVillage, d); if (a.rank >= 3) dTown = Math.min(dTown, d); }
  let road = 1e9, traffic = 0, roadOf = '';
  for (const s of S.segs) { const vx = s.bx - s.ax, vy = s.by - s.ay, L2 = vx * vx + vy * vy || 1, t = clamp(((x - s.ax) * vx + (y - s.ay) * vy) / L2, 0, 1), d = Math.hypot(x - s.ax - vx * t, y - s.ay - vy * t);
    if (d < road) { road = d; traffic = s.sum; roadOf = s.of; } }
  return { x, y, h, slope, rise: h - ring / 6, forest, mm, dAny, dVillage, dTown, road, traffic, roadOf, dCap: S.cap };
}

/** each kind's rules: a score from 0 to 1, and the reasons */
type Rule = (s: Spot) => [number, string[]];
const far = (d: number) => d > 5e8 ? 'none near' : `${R0(d)} away`;
export const RULES: Record<LairKind, Rule> = {
  // wolves: wild country with cover, away from farms and roads
  den: s => { if (s.h > 34 || s.mm > .5) return [0, []];
    const wild = sm(140, 380, s.dAny), cover = Math.max(s.forest, sm(.1, .3, s.slope)), quiet = sm(50, 200, s.road);
    return [wild * (.4 + .6 * cover) * (.55 + .45 * quiet), [`wild: the nearest farm ${far(s.dAny)}`, s.forest > .5 ? 'in forest' : s.slope > .2 ? 'rocky slope' : 'open ground, little cover', `${s.road > 200 ? 'far from' : 'near'} a road (${far(s.road)})`]]; },
  // bandits: hidden in cover a short walk off a busy road, out of the towns' and the capital's reach
  camp: s => { if (s.h > 30 || s.mm > .4) return [0, []];
    const near = s.road < 50 ? 0 : 1 - sm(160, 360, s.road), busy = sm(3.5, 6.5, s.traffic), cover = Math.max(s.forest, sm(.1, .3, s.slope));
    const unseen = sm(300, 600, s.dTown) * sm(120, 260, s.dVillage), lawless = .5 + .5 * sm(1200, 4500, s.dCap);
    return [near * (.45 + .55 * busy) * (.35 + .65 * cover) * unseen * lawless, [`${R0(s.road)} off the road between a ${s.roadOf}${s.traffic >= 6 ? ' (busy)' : ''}`,
      s.forest > .5 ? 'hidden in forest' : s.slope > .2 ? 'hidden among slopes' : 'in the open', `nearest town ${far(s.dTown)}`, `the capital ${s.dCap > 5e8 ? 'far off' : far(s.dCap)}`]]; },
  // goblins: caves in steep hills, wild, but with farms in raiding reach
  warren: s => { if (s.h < 7 || s.h > 60) return [0, []];
    const rough = Math.max(sm(.18, .45, s.slope), sm(3, 8, s.rise) * .8), wild = sm(300, 600, s.dAny), raid = s.dAny < 1300 ? 1 : .4;
    return [rough * wild * raid, [`steep hills (slope ${s.slope.toFixed(2)})`, `wild: the nearest farm ${far(s.dAny)}`, raid === 1 ? 'farms within raiding reach' : 'no farms to raid']]; },
  // cultists: remote high open ground, an uneasy village within a walk, no town near
  shrine: s => { if (s.h < 5 || s.h > 45 || s.slope > .2) return [0, []]; // (a ring of stones wants level ground)
    const high = Math.max(sm(1, 5, s.rise), sm(14, 28, s.h)), open = 1 - s.forest * .7, uneasy = sm(250, 400, s.dVillage) * (1 - sm(900, 1400, s.dVillage)), quiet = sm(600, 1200, s.dTown);
    return [high * open * uneasy * quiet, [s.rise > 2 ? 'a hilltop' : 'high ground', s.forest > .5 ? 'among trees' : 'open moor', `a village ${far(s.dVillage)} (uneasy)`, `nearest town ${far(s.dTown)}`]]; },
  // the old dead: ridges and hilltops, open ground, far from the capital where wars were fought
  barrow: s => { if (s.h < 3 || s.h > 40 || s.slope > .25) return [0, []];
    const crest = sm(1.5, 5, s.rise), open = 1 - s.forest * .8, frontier = .35 + .65 * sm(1800, 5000, s.dCap), alone = sm(150, 350, s.dAny);
    return [crest * open * frontier * alone, [`on a crest (${s.rise.toFixed(1)} above its ground)`, s.forest > .5 ? 'among trees' : 'open ground', `the capital ${s.dCap > 5e8 ? 'far off (old wars)' : far(s.dCap)}`]]; },
};

const RAW = new Map<number, Lair | null>(), FINAL = new Map<number, Lair | null>();
const lg = () => gridOf(LAIR.CELL);
/** the lair a cell would hold from its own land, before neighbours have their say */
function rawLair(gx: number, gy: number): Lair | null {
  const key = gx * 100003 + gy; let L = RAW.get(key); if (L !== undefined) return L; L = null;
  const G = lg(), hx = ringCell(gx, G), cx = (gx + .5) * G, cy = (gy + .5) * G;
  const kinds = LAIR_KINDS.filter((k, i) => h32(hx, gy, 300 + i) < LAIR.share[k]);
  if (kinds.length) {
    const S = surroundings(cx, cy); let best = 0;
    for (let t = 0; t < LAIR.TRIES; t++) { const x = (gx + .1 + .8 * h32(hx, gy, 310 + t)) * G, y = (gy + .1 + .8 * h32(hx, gy, 320 + t)) * G, s = spot(x, y, S); if (!s) continue;
      for (const k of kinds) { const [sc, why] = RULES[k](s); if (sc < LAIR.min[k] || sc <= best) continue; best = sc;
        const danger = clamp(Math.round(LAIR.danger[k] + 1.6 * sm(1500, 6000, s.dCap) + (s.dAny > 900 ? .6 : 0)), 1, 5);
        L = { id: (hx * 7919 + gy * 104729 + 17) | 0, kind: k, x, y, h: s.h, score: sc, danger, r: LAIR.roam[k], why }; } } }
  RAW.set(key, L); return L;
}
const stronger = (a: Lair, b: Lair) => a.score !== b.score ? a.score > b.score : a.id > b.id;
/** the lair of cell (gx, gy), or null: a lair gives way to a stronger one of its kind within that kind's spacing, or
 *  to any stronger lair right beside it */
export function lairAt(gx: number, gy: number): Lair | null {
  const key = gx * 100003 + gy; let L = FINAL.get(key); if (L !== undefined) return L; L = rawLair(gx, gy);
  if (L) { const M = Math.ceil(LAIR.apart[L.kind] / lg());
    search: for (let j = -M; j <= M; j++) for (let i = -M; i <= M; i++) { if (!i && !j) continue; const B = rawLair(gx + i, gy + j); if (!B || !stronger(B, L)) continue;
      const d = Math.hypot(dX(B.x - L.x), B.y - L.y); if (d < LAIR.ANY_APART || (B.kind === L.kind && d < LAIR.apart[L.kind])) { L = null; break search; } } }
  FINAL.set(key, L); return L;
}
/** the lairs in a rectangle (at their copies nearest it on a round world) */
export function lairsNear(x0: number, y0: number, x1: number, y1: number): Lair[] {
  const G = lg(), out: Lair[] = [], mx = (x0 + x1) / 2;
  for (let gy = Math.floor(y0 / G); gy <= Math.floor(y1 / G); gy++) for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) {
    const L = lairAt(gx, gy); if (!L) continue; const x = nearX(L.x, mx); if (x >= x0 && x <= x1 && L.y >= y0 && L.y <= y1) out.push(x === L.x ? L : { ...L, x }); }
  return out;
}
/** lairsNear, but working out at most `ms` milliseconds of new cells: the lairs (all of them once every cell is known,
 *  else the ones known so far) and whether that's all of them. Call it again next frame to carry on */
export function lairsNearBudget(x0: number, y0: number, x1: number, y1: number, ms: number): Lair[] | null { const r = lairsSoFar(x0, y0, x1, y1, ms); return r.done ? r.lairs : null; }
export function lairsSoFar(x0: number, y0: number, x1: number, y1: number, ms: number): { lairs: Lair[]; done: boolean } {
  const G = lg(), out: Lair[] = [], mx = (x0 + x1) / 2, t0 = performance.now(); let done = true;
  for (let gy = Math.floor(y0 / G); gy <= Math.floor(y1 / G); gy++) for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) {
    const key = gx * 100003 + gy; let L: Lair | null | undefined = FINAL.get(key);
    if (L === undefined) { if (performance.now() - t0 > ms) { done = false; continue; } L = lairAt(gx, gy); }
    if (!L) continue; const x = nearX(L.x, mx); if (x >= x0 && x <= x1 && L.y >= y0 && L.y <= y1) out.push(x === L.x ? L : { ...L, x }); }
  return { lairs: out, done };
}

// ── what a lair is made of: its buildings (world/chunk.ts KIND: tents, the den's boulders, the fire pit, a
// shrine's ring of standing stones round its altar, a barrow's mound, a warren's holes in the hillside), where its
// fire burns or its smoke rises, its stash or the remains of what it ate, the litter round it (bones, a carcass, logs
// to sit on, barrels), the ground trodden bare and the trees cleared, and where its people stand (dens and camps
// only: the others are shapes on the land for now). Worked out the same on every thread from the lair and the land (a
// spot under water is skipped).
export interface LairHouse { x: number; y: number; a: number; b: number; rot: number; roof: number; wall: number; h: number; kind: number }
export type PropKind = 'bones' | 'skull' | 'carcass' | 'log' | 'barrel' | 'crate' | 'remains';
export interface Layout { houses: LairHouse[]; fire: [number, number, number] | null; stash: [number, number] | null;
  props: { x: number; y: number; kind: PropKind }[]; clear: number; ground: number; spawn: [number, number][];
  /** thin smoke rising out of the ground (a warren's holes) */ smoke?: [number, number, number][] }
const LAYOUTS = new Map<number, Layout | null>();
const TENTS = [0xb8a880, 0x9a8a68, 0x7a4a3a, 0x8a8470, 0x6e6a5a];
export function lairLayout(l: Lair): Layout | null {
  let L = LAYOUTS.get(l.id); if (L !== undefined) return L; L = null;
  if (l.kind === 'den' || l.kind === 'camp') {
    const g0 = groundInfo(l.x, l.y);
    if (!g0.wet && Math.abs(g0.h - l.h) < .5) {
      const r = (k: number) => h32(l.id, k, 401), out: Layout = { houses: [], fire: null, stash: null, props: [], clear: 0, ground: 0, spawn: [] };
      const dry = (x: number, y: number) => { const g = groundInfo(x, y); return g.wet || Math.abs(g.h - height(x, y)) > .4 ? null : g.h; };
      const at = (a: number, d: number) => [l.x + Math.cos(a) * d, l.y + Math.sin(a) * d] as [number, number];
      if (l.kind === 'den') {
        const face = r(1) * Math.PI * 2; out.clear = 13; out.ground = 6;
        out.houses.push({ x: l.x, y: l.y, a: 2.2, b: 1.8, rot: face - Math.PI / 2, roof: 0x7a776e, wall: 0x5a5650, h: g0.h, kind: 17 });
        out.stash = at(face, 2.6); // the remains in its mouth
        for (let i = 0; i < 9; i++) { const [x, y] = at(r(10 + i) * Math.PI * 2, 3 + r(20 + i) * 5); if (dry(x, y) !== null) out.props.push({ x, y, kind: i < 2 ? 'skull' : 'bones' }); }
        { const [x, y] = at(r(2) * Math.PI * 2, 10 + r(3) * 5); if (dry(x, y) !== null) out.props.push({ x, y, kind: 'carcass' }); }
        for (let i = 0; i < 6; i++) out.spawn.push(at(face + (r(30 + i) - .5) * 2.4, 3.2 + r(40 + i) * 3));
      } else {
        out.clear = 18; out.ground = 11; out.fire = [l.x, l.y, g0.h];
        out.houses.push({ x: l.x, y: l.y, a: .85, b: .85, rot: 0, roof: 0x3a3430, wall: 0x3a3430, h: g0.h, kind: 19 });
        const n = 3 + (l.danger >= 3 ? 1 : 0), a0 = r(1) * Math.PI * 2;
        for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2 + (r(50 + i) - .5) * .5, [x, y] = at(a, 5.6 + r(60 + i)), h = dry(x, y); if (h === null) continue;
          out.houses.push({ x, y, a: 1.4 + r(70 + i) * .3, b: 1.1, rot: a + Math.PI, roof: TENTS[Math.floor(r(80 + i) * TENTS.length)], wall: 0, h, kind: 16 });
          if (!out.stash) { const s = at(a + .42, 6.6); if (dry(s[0], s[1]) !== null) out.stash = s; } }
        for (let i = 0; i < 2; i++) { const [x, y] = at(a0 + Math.PI / n + i * Math.PI, 2.1); out.props.push({ x, y, kind: 'log' }); }
        for (let i = 0; i < 3; i++) { const [x, y] = at(a0 + (i + .5) * 2.1, 8.3); if (dry(x, y) !== null) out.props.push({ x, y, kind: i ? 'barrel' : 'crate' }); }
        for (let i = 0; i < 6; i++) out.spawn.push(at(a0 + (i + .5) / 6 * Math.PI * 2, 2.8 + r(90 + i) * .8));
        // the road it preys on: a wrecked cart by the nearest stretch (and no camp where a road runs through it)
        let best = 1e9, bx = 0, by = 0, ba = 0;
        for (const q of drawnNear(l.x - 380, l.y - 380, l.x + 380, l.y + 380)) for (let i = 0; i + 3 < q.pts.length; i += 2) {
          const ax = nearX(q.pts[i], l.x), ay = q.pts[i + 1], vx = nearX(q.pts[i + 2], l.x) - ax, vy = q.pts[i + 3] - ay, L2 = vx * vx + vy * vy || 1, t = clamp(((l.x - ax) * vx + (l.y - ay) * vy) / L2, 0, 1);
          const px = ax + vx * t, py = ay + vy * t, d = Math.hypot(l.x - px, l.y - py); if (d < best) { best = d; bx = px; by = py; ba = Math.atan2(vy, vx); } }
        if (best < out.clear + 3) { LAYOUTS.set(l.id, null); return null; }
        if (best < 380) { const nx = (l.x - bx) / best, ny = (l.y - by) / best, cx = bx + nx * 3.2, cy = by + ny * 3.2, h = dry(cx, cy);
          if (h !== null) { out.houses.push({ x: cx, y: cy, a: 1.3, b: .8, rot: ba, roof: 0, wall: 0, h, kind: 18 });
            for (const [k, du, dv] of [['barrel', 2.4, 1.6], ['crate', -2.2, 2.1], ['crate', 1.1, 2.9]] as [PropKind, number, number][])
              out.props.push({ x: cx + Math.cos(ba) * du + nx * dv, y: cy + Math.sin(ba) * du + ny * dv, kind: k }); } }
      }
      L = out; } }
  else if (l.kind === 'shrine' || l.kind === 'barrow' || l.kind === 'warren') L = shapeLayout(l);
  LAYOUTS.set(l.id, L); return L;
}
/** which way the land falls at (x, y) (an angle), and how steeply */
function downhill(x: number, y: number): [number, number] {
  const e = 4, gx = height(x + e, y) - height(x - e, y), gy = height(x, y + e) - height(x, y - e);
  return [Math.atan2(-gy, -gx), Math.hypot(gx, gy) / (2 * e)];
}
const STONES = [0x8e8b82, 0x9a968a, 0x7e7b74, 0xa49f92];
/** a shrine: standing stones in a ring round a flat altar stone, skulls and bones at its foot; a barrow: a long
 *  grassy mound with a row of great stones across its end and a dark door in them, facing down the slope; a warren:
 *  holes dug into the hillside along the slope, a thread of smoke out of two of them, bones and stolen goods about */
function shapeLayout(l: Lair): Layout | null {
  const g0 = groundInfo(l.x, l.y); if (g0.wet || Math.abs(g0.h - l.h) > .5) return null;
  const r = (k: number) => h32(l.id, k, 402), out: Layout = { houses: [], fire: null, stash: null, props: [], clear: 0, ground: 0, spawn: [] };
  const dry = (x: number, y: number) => { const g = groundInfo(x, y); return g.wet || Math.abs(g.h - height(x, y)) > .4 ? null : g.h; };
  const at = (a: number, d: number) => [l.x + Math.cos(a) * d, l.y + Math.sin(a) * d] as [number, number];
  if (l.kind === 'shrine') {
    out.clear = 9; out.ground = 6.5;
    out.houses.push({ x: l.x, y: l.y, a: 1.1, b: .62, rot: r(1) * Math.PI, roof: 0x9e988a, wall: 0, h: g0.h, kind: 24 });
    const n = 7, a0 = r(2) * Math.PI * 2, gone = Math.floor(r(3) * 10);
    for (let i = 0; i < n; i++) { if (i === gone) continue; // (one has fallen, now and then)
      const a = a0 + i / n * Math.PI * 2, [x, y] = at(a, 5.2), h = dry(x, y); if (h === null) continue;
      out.houses.push({ x, y, a: .42 + r(20 + i) * .18, b: .28, rot: a + Math.PI / 2, roof: STONES[Math.floor(r(30 + i) * 4)], wall: 1.9 + r(40 + i) * 1.1, h, kind: 23 }); }
    for (let i = 0; i < 5; i++) { const [x, y] = at(r(50 + i) * Math.PI * 2, 1.6 + r(60 + i) * 1.8); if (dry(x, y) !== null) out.props.push({ x, y, kind: i < 2 ? 'skull' : 'bones' }); }
    out.stash = at(a0 + .3, 3.7); for (let i = 0; i < 6; i++) out.spawn.push(at(a0 + (i + .5) / 6 * Math.PI * 2, 3)); // (the faithful stand inside the ring)
  } else if (l.kind === 'barrow') {
    const [face] = downhill(l.x, l.y), A = 7, B = 3.4; out.clear = 11;
    for (const [u, v] of [[A, 0], [-A, 0], [0, B], [0, -B]]) { const x = l.x + Math.cos(face) * u - Math.sin(face) * v, y = l.y + Math.sin(face) * u + Math.cos(face) * v; if (dry(x, y) === null) return null; }
    out.houses.push({ x: l.x, y: l.y, a: A, b: B, rot: face, roof: 0, wall: 0, h: g0.h, kind: 25 });
    for (let i = 0; i < 3; i++) { const [x, y] = at(face + (r(70 + i) - .5) * 1.2, A + 1.2 + r(80 + i) * 2); if (dry(x, y) !== null) out.props.push({ x, y, kind: i ? 'bones' : 'skull' }); }
    out.stash = at(face, A * .8 + 1); for (let i = 0; i < 5; i++) out.spawn.push(at(face + (i - 2) * .3, A + 2.5 + (i & 1) * 1.5)); // (the dead come out at its door)
  } else {
    const [face] = downhill(l.x, l.y), cx = Math.cos(face), sy = Math.sin(face); out.clear = 12; out.ground = 9; out.smoke = [];
    // along the slope (across the fall), and one further up
    for (const [k, along, up] of [[0, 0, 0], [1, 5.5, .8], [2, -5.2, .5], [3, 1.5, 4.5]] as [number, number, number][]) {
      const x = l.x - sy * along - cx * up, y = l.y + cx * along - sy * up, h = dry(x, y); if (h === null) continue;
      out.houses.push({ x, y, a: 1.5, b: 1.2, rot: face, roof: 0x6e6a5a, wall: 0, h, kind: 26 });
      if (k < 2 || (k === 2 && !out.smoke.length)) out.smoke.push([x + cx * .5, y + sy * .5, h + .4]); }
    if (!out.houses.length) return null;
    for (const hs of out.houses) out.spawn.push([hs.x + cx * 2, hs.y + sy * 2]); out.spawn.push(at(face, 3), at(face + .8, 5), at(face - .8, 5));
    { const h0 = out.houses[0]; out.stash = [h0.x + cx * 1.2 - sy * 1.3, h0.y + sy * 1.2 + cx * 1.3]; }
    for (let i = 0; i < 7; i++) { const [x, y] = at(face + (r(90 + i) - .5) * 2.4, 2.5 + r(100 + i) * 5); if (dry(x, y) !== null) out.props.push({ x, y, kind: i < 1 ? 'skull' : i < 5 ? 'bones' : 'crate' }); }
  }
  return out;
}
/** built lairs near a rectangle with their layouts (further than 16 off, only camps: their wrecked cart lies up to
 *  380 off by the road) */
export function builtNear(x0: number, y0: number, x1: number, y1: number, m = 16): { l: Lair; L: Layout }[] {
  const out: { l: Lair; L: Layout }[] = [];
  for (const l of lairsNear(x0 - m, y0 - m, x1 + m, y1 + m)) { if (m > 16 && l.kind !== 'camp') continue; const L = lairLayout(l); if (L) out.push({ l, L }); } return out;
}
