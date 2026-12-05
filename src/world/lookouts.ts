// world/lookouts.ts — high points (docs/DESIGN.md, high points): hilltops crowned with a cairn, watchtowers on hills
// by the main roads, and ruined towers in the wild. From the top you see the country round: the lairs in sight become
// question marks on the map (game/lookouts.ts). Like the lairs (world/lairs.ts), a pure function of the world seed:
// the world is cut into cells, each cell tries a few spots and walks each uphill to its crest, each kind scores the
// crests by its own rules (the reasons are kept, for the map's review layer), the best takes the cell if it scores
// well enough, and a high point gives way to a stronger one too near, or to a lair beside it.
import { clamp } from '../core/math';
import { h32 } from '../core/noise';
import { height } from './terrain';
import { groundInfo } from './water';
import { drawnNear } from './roads';
import { gridOf, ringCell, nearX, dX } from './shape';
import { surroundings, spot, lairsNear } from './lairs';
import type { Spot, Layout, PropKind } from './lairs';
import { KIND, STAND } from './chunk';

export type LookKind = 'hill' | 'watch' | 'ruin';
export const LOOK_KINDS: LookKind[] = ['hill', 'watch', 'ruin'];
export const LOOK_NAMES: Record<LookKind, string> = { hill: 'Hilltop', watch: 'Watchtower', ruin: 'Ruined tower' };
export interface Lookout { id: number; kind: LookKind; x: number; y: number; h: number; score: number;
  /** how far your eye stands over the land round: the crest's rise over its ring, and a tower's height */ over: number;
  /** why it's here (the map's review layer shows these) */ why: string[] }

/** the cell size; spots tried per cell; the uphill walk to a crest (steps, step length); how far apart high points
 *  keep (any kind); how far from a lair; the least score; the ring the land round is measured on; a tower's half
 *  width; for each kind the share of cells it may try and how high you stand over the crest */
export const LOOKOUT = {
  CELL: 600, TRIES: 6, CLIMB: [10, 5] as [number, number], APART: 700, LAIR: 90, MIN: .3, RING: 120, HALF: { watch: 2.1, ruin: 2.3 },
  share: { hill: 1, watch: .7, ruin: .5 } as Record<LookKind, number>,
  eye: { hill: 0, watch: STAND.WATCH, ruin: STAND.RUIN } as Record<LookKind, number>,
};
const sm = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const R0 = (n: number) => Math.round(n / 10) * 10, far = (d: number) => d > 5e8 ? 'none near' : `${R0(d)} away`;

/** each kind's rules, on a crest standing `o` over the land round: a score from 0 to 1, and the reasons */
type Rule = (s: Spot, o: number) => [number, string[]];
const RULES: Record<LookKind, Rule> = {
  // a crest that stands well over the land round, its top open, away from farms and villages
  hill: (s, o) => { if (s.slope > .3 || s.dVillage < 220 || s.dTown < 380) return [0, []];
    const v = sm(5, 14, o), open = 1 - s.forest * .6, alone = sm(80, 200, s.dAny);
    return [v * open * alone, [`a crest ${o.toFixed(0)} over the land round`, s.forest > .5 ? 'a wooded top' : 'an open top', `the nearest farm ${far(s.dAny)}`]]; },
  // a rise by a main road, watching it: the road in sight, out of the villages and towns
  watch: (s, o) => { if (s.slope > .22 || s.road > 320 || s.dAny < 150 || s.dVillage < 260 || s.dTown < 420) return [0, []];
    const v = .3 + .7 * sm(1, 8, o), by = sm(25, 60, s.road) * (1 - sm(200, 320, s.road)), busy = .55 + .45 * sm(3.5, 6.5, s.traffic);
    return [v * by * busy, [`watches the road between a ${s.roadOf} (${R0(s.road)} off)`, `${o.toFixed(0)} over the land round`]]; },
  // the old wars' towers: high wild ground far from people, more of them far from the capital
  ruin: (s, o) => { if (s.slope > .28) return [0, []];
    const v = sm(3, 11, o), wild = sm(250, 550, s.dAny), frontier = .5 + .5 * sm(1500, 5000, s.dCap);
    return [v * wild * frontier, [`${o.toFixed(0)} over the land round`, `wild: the nearest farm ${far(s.dAny)}`, `the capital ${s.dCap > 5e8 ? 'far off (old wars)' : far(s.dCap)}`]]; },
};

/** from (x, y), a few steps uphill: a hill's crest (or as near it as the steps reach) */
function crest(x: number, y: number): [number, number] {
  const [n, st] = LOOKOUT.CLIMB, e = 3;
  for (let i = 0; i < n; i++) { const gx = height(x + e, y) - height(x - e, y), gy = height(x, y + e) - height(x, y - e), g = Math.hypot(gx, gy);
    if (g < .02) break; const nx = x + gx / g * st, ny = y + gy / g * st; if (height(nx, ny) <= height(x, y)) break; x = nx; y = ny; }
  return [x, y];
}
const RAW = new Map<number, Lookout | null>(), FINAL = new Map<number, Lookout | null>();
const lg = () => gridOf(LOOKOUT.CELL);
/** the high point a cell would hold from its own land, before neighbours have their say */
function rawLookout(gx: number, gy: number): Lookout | null {
  const key = gx * 100003 + gy; let L = RAW.get(key); if (L !== undefined) return L; L = null;
  const G = lg(), hx = ringCell(gx, G), cx = (gx + .5) * G, cy = (gy + .5) * G;
  const kinds = LOOK_KINDS.filter((k, i) => h32(hx, gy, 600 + i) < LOOKOUT.share[k]);
  const S = surroundings(cx, cy); let best = 0;
  for (let t = 0; t < LOOKOUT.TRIES; t++) {
    const [x, y] = crest((gx + .1 + .8 * h32(hx, gy, 610 + t)) * G, (gy + .1 + .8 * h32(hx, gy, 620 + t)) * G), s = spot(x, y, S); if (!s) continue;
    let ring = 0; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; ring += height(x + Math.cos(a) * LOOKOUT.RING, y + Math.sin(a) * LOOKOUT.RING); }
    const o = s.h - ring / 8;
    for (const k of kinds) { const [sc, why] = RULES[k](s, o); if (sc < LOOKOUT.MIN || sc <= best) continue; best = sc;
      L = { id: (hx * 6151 + gy * 92821 + 29) | 0, kind: k, x, y, h: s.h, score: sc, over: Math.max(0, o) + LOOKOUT.eye[k], why }; } }
  RAW.set(key, L); return L;
}
const stronger = (a: Lookout, b: Lookout) => a.score !== b.score ? a.score > b.score : a.id > b.id;
/** the high point of cell (gx, gy), or null: it gives way to a stronger one within LOOKOUT.APART, and to a lair beside it */
export function lookoutAt(gx: number, gy: number): Lookout | null {
  const key = gx * 100003 + gy; let L = FINAL.get(key); if (L !== undefined) return L; L = rawLookout(gx, gy);
  if (L) { const M = Math.ceil(LOOKOUT.APART / lg());
    search: for (let j = -M; j <= M; j++) for (let i = -M; i <= M; i++) { if (!i && !j) continue; const B = rawLookout(gx + i, gy + j);
      if (B && stronger(B, L) && Math.hypot(dX(B.x - L.x), B.y - L.y) < LOOKOUT.APART) { L = null; break search; } }
    if (L && lairsNear(L.x - LOOKOUT.LAIR, L.y - LOOKOUT.LAIR, L.x + LOOKOUT.LAIR, L.y + LOOKOUT.LAIR).some(l => Math.hypot(dX(l.x - L!.x), l.y - L!.y) < LOOKOUT.LAIR)) L = null; }
  FINAL.set(key, L); return L;
}
/** the high points in a rectangle (at their copies nearest it on a round world) */
export function lookoutsNear(x0: number, y0: number, x1: number, y1: number): Lookout[] { return lookoutsSoFar(x0, y0, x1, y1, Infinity).looks; }
/** lookoutsNear, but working out at most `ms` milliseconds of new cells: the ones known so far, and whether that's all */
export function lookoutsSoFar(x0: number, y0: number, x1: number, y1: number, ms: number): { looks: Lookout[]; done: boolean } {
  const G = lg(), out: Lookout[] = [], mx = (x0 + x1) / 2, t0 = performance.now(); let done = true;
  for (let gy = Math.floor(y0 / G); gy <= Math.floor(y1 / G); gy++) for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) {
    const key = gx * 100003 + gy; let L: Lookout | null | undefined = FINAL.get(key);
    if (L === undefined) { if (performance.now() - t0 > ms) { done = false; continue; } L = lookoutAt(gx, gy); }
    if (!L) continue; const x = nearX(L.x, mx); if (x >= x0 && x <= x1 && L.y >= y0 && L.y <= y1) out.push(x === L.x ? L : { ...L, x }); }
  return { looks: out, done };
}

// ── what a high point is made of: a watchtower (its door toward the road it watches), a ruined tower, or a cairn on
// the crest; the trees cleared round it and the ground worn where people come. A spot under water, or with a road
// through it, has nothing built (and nothing to climb).
const LAYOUTS = new Map<number, Layout | null>();
export function lookoutLayout(o: Lookout): Layout | null {
  let L = LAYOUTS.get(o.id); if (L !== undefined) return L; L = null;
  const g0 = groundInfo(o.x, o.y), r = (k: number) => h32(o.id, k, 611);
  if (!g0.wet && Math.abs(g0.h - o.h) < .5) {
    const out: Layout = { houses: [], fire: null, stash: null, props: [], clear: 0, ground: 0, spawn: [] };
    // the nearest stretch of road: a tower faces it, and none is built on it
    let best = 1e9, bx = 0, by = 0;
    for (const q of drawnNear(o.x - 400, o.y - 400, o.x + 400, o.y + 400)) for (let i = 0; i + 3 < q.pts.length; i += 2) {
      const ax = nearX(q.pts[i], o.x), ay = q.pts[i + 1], vx = nearX(q.pts[i + 2], o.x) - ax, vy = q.pts[i + 3] - ay, L2 = vx * vx + vy * vy || 1, t = clamp(((o.x - ax) * vx + (o.y - ay) * vy) / L2, 0, 1);
      const px = ax + vx * t, py = ay + vy * t, d = Math.hypot(o.x - px, o.y - py); if (d < best) { best = d; bx = px; by = py; } }
    if (best > 9) {
      if (o.kind === 'hill') { out.clear = 5;
        out.houses.push({ x: o.x, y: o.y, a: 1.05, b: 1.05, rot: r(1) * Math.PI, roof: 0x8e8b82, wall: 0, h: g0.h, kind: KIND.CAIRN }); }
      else { const A = LOOKOUT.HALF[o.kind], watch = o.kind === 'watch', rot = watch && best < 400 ? Math.atan2(by - o.y, bx - o.x) : r(2) * Math.PI * 2;
        out.clear = A + (watch ? 10 : 6); out.ground = watch ? A + 2.5 : 0; // (a watchtower keeps its view clear)
        out.houses.push({ x: o.x, y: o.y, a: A, b: A, rot, roof: 0, wall: 0, h: g0.h, kind: watch ? KIND.WATCH : KIND.RUIN });
        // the clutter (the director's clutter pass): a watch's stores at its foot, away from its door; a ruin's old
        // bones and fallen beams
        const at = (a: number, d: number): [number, number] => [o.x + Math.cos(rot + a) * d, o.y + Math.sin(rot + a) * d], dry = (x: number, y: number) => !groundInfo(x, y).wet;
        const stuff: [number, number, PropKind][] = watch ? [[Math.PI - .5, A + 1.3, 'barrel'], [Math.PI - .2, A + 1.4, 'barrel'], [Math.PI / 2, A + 1.5, 'crate'], [-Math.PI / 2, A + 2.2, 'log'], [-Math.PI / 2 + .25, A + 2.4, 'log']]
          : [[r(3) * 6.28, A + 2 + r(4) * 2, 'skull'], [r(5) * 6.28, A + 2 + r(6) * 2, 'bones'], [r(7) * 6.28, A + 1.5 + r(8) * 2, 'log'], [r(9) * 6.28, A + 2.5 + r(10) * 2, 'log'], [r(11) * 6.28, A + 3 + r(12) * 2, 'remains']];
        for (const [a, d, kind] of stuff) { const [x, y] = at(a, d); if (dry(x, y)) out.props.push({ x, y, kind }); } }
      L = out; } }
  LAYOUTS.set(o.id, L); return L;
}
/** high points with something built near a rectangle, with their layouts */
export function lookoutsBuilt(x0: number, y0: number, x1: number, y1: number, m = 16): { l: Lookout; L: Layout }[] {
  const out: { l: Lookout; L: Layout }[] = [];
  for (const l of lookoutsNear(x0 - m, y0 - m, x1 + m, y1 + m)) { const L = lookoutLayout(l); if (L) out.push({ l, L }); } return out;
}
/** how high a ruined tower's wall still stands over its ground at side k (0–3, round from +U) and t (0–1 along it):
 *  each side broken to its own height, ragged along its top (the stamp and the model agree) */
export function ruinWall(x: number, y: number, k: number, t: number): number {
  const sx = Math.floor(x * 7), sy = Math.floor(y * 13), lo = STAND.RUIN - 1.8, hi = STAND.RUIN_WALL;
  const base = lo + (hi - lo) * h32(sx, sy, 640 + k), next = lo + (hi - lo) * h32(sx, sy, 640 + ((k + 1) & 3));
  const s = t * 4, i = Math.floor(s), f = s - i, jag = (j: number) => (h32(sx + k * 31, sy + j, 650) - .5) * 1.6;
  return Math.max(1.2, base + (next - base) * t * t + jag(i) + (jag(i + 1) - jag(i)) * f);
}
