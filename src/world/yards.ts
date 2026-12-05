// world/yards.ts — the clutter of lived-in places (the director's clutter pass; showcase, by the art rules): what
// stands about a settlement's buildings, worked out from its plan like the puppets (a pure function of the settlement,
// cached; render/people.ts draws it, render/cpu/yard.ts paints it). By what a building is: a house's door has a barrel,
// a pot of flowers or a bench, and a woodpile against a wall; a barn has hay and sacks and, on a farm, a cart; a
// stall has crates and baskets either side; the smithy a trough, a barrel, a woodpile; the inn barrels and a bench
// by its door; the mill sacks; the church its graves; a square its well; a pier crates and barrels at its foot; a
// farm's field a scarecrow. Nothing lands in a building or in water. Props are for the eye only (you walk through them).
import { h32 } from '../core/noise';
import { dX } from './shape';
import { groundInfo } from './water';

export type YardKind = 'barrel' | 'crate' | 'sack' | 'hay' | 'woodpile' | 'cart' | 'bench' | 'pot' | 'grave' | 'cross' | 'scarecrow' | 'basket' | 'trough' | 'well';
export interface YardProp { x: number; y: number; kind: YardKind }
/** how likely each building gets its things; how many graves at most by a church; how far a scarecrow stands out in
 *  the fields (units); how far clear of a building's walls a prop must be (past its eaves) */
export const YARD = { HOUSE: .7, WOODPILE: .45, GRAVES: 9, SCARECROW: [9, 16], CLEAR: .6 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type St = any; type H = { x: number; y: number; a: number; b: number; rot: number; kind: number; role?: string; door?: boolean };
const CACHE = new Map<number, YardProp[]>();
/** whether (x, y) is inside a building (with a margin) */
const inside = (H: H[], x: number, y: number, m: number) => H.some(h => { const c = Math.cos(h.rot), s = Math.sin(h.rot), ox = dX(x - h.x), oy = y - h.y, u = ox * c + oy * s, v = -ox * s + oy * c; return Math.abs(u) < h.a + m && Math.abs(v) < h.b + m; });
export function yardOf(st: St): YardProp[] {
  let out = CACHE.get(st.id); if (out) return out; out = [];
  const H = st.houses as H[], O = out, put = (x: number, y: number, kind: YardKind) => { if (inside(H, x, y, YARD.CLEAR) || groundInfo(x, y).wet) return false; O.push({ x, y, kind }); return true; };
  H.forEach((h, i) => { const q = (k: number) => h32(st.id * 1024 + i, k, 431), U = [Math.cos(h.rot), Math.sin(h.rot)], V = [-U[1], U[0]];
    const at = (u: number, v: number): [number, number] => [h.x + U[0] * u + V[0] * v, h.y + U[1] * u + V[1] * v], side = q(1) < .5 ? -1 : 1;
    if (h.kind === 0 && !h.role) { // a house: something by the door, a woodpile against a wall
      if (q(2) < YARD.HOUSE) { const [x, y] = at(side * h.a * (.45 + q(3) * .3), h.b + .85), k = q(4); put(x, y, k < .4 ? 'barrel' : k < .7 ? 'pot' : k < .85 ? 'bench' : 'basket'); }
      if (q(5) < YARD.WOODPILE) { const [x, y] = at(-side * (h.a + .9), (q(6) - .5) * h.b); put(x, y, 'woodpile'); } }
    else if (h.kind === 3) { // a barn: hay and sacks by its door, a cart on a farm
      for (let k = 0; k < 2 + Math.floor(q(7) * 2); k++) { const [x, y] = at((1.6 + k * 1.5) * side, h.b + .9 + (k & 1) * .4); put(x, y, k === 2 ? 'sack' : 'hay'); } // (to one side: the door's kept clear)
      if (st.tier === 'farm' || q(8) < .3) { const [x, y] = at(side * (h.a + 1.6), h.b * .3); put(x, y, 'cart'); } }
    else if (h.kind === 8) { const [x, y] = at(side * (h.a + .45), -h.b * .3), [x2, y2] = at(-side * (h.a + .4), h.b * .2); put(x, y, q(9) < .5 ? 'crate' : 'basket'); put(x2, y2, q(10) < .5 ? 'crate' : 'sack'); }
    else if (h.role === 'smithy') { const [x, y] = at(side * (h.a * .6), h.b + 1.3), [x2, y2] = at(-side * (h.a + .5), 0), [x3, y3] = at(-side * h.a * .5, h.b + 1); put(x, y, 'trough'); put(x2, y2, 'woodpile'); put(x3, y3, 'barrel'); }
    else if (h.role === 'inn') { for (const [u, k] of [[-.75, 'barrel'], [-.6, 'barrel'], [.65, 'bench']] as [number, YardKind][]) { const [x, y] = at(u * h.a + (k === 'barrel' ? (u + .675) * 3 : 0), h.b + .85); put(x, y, k); } }
    else if (h.kind === 4) { for (let k = 0; k < 3; k++) { const [x, y] = at((k - 1) * .6, h.a + .6 + (k & 1) * .3); put(x, y, 'sack'); } }
    else if (h.kind === 1) { // the churchyard: graves in rows behind and beside the church
      const n = 4 + Math.floor(q(11) * (YARD.GRAVES - 3)); let k = 0;
      for (let row = 0; row < 3 && k < n; row++) for (let col = -3; col <= 3 && k < n; col++) { if (q(20 + row * 7 + col) < .35) continue; const [x, y] = at(col * 1.6 + (row & 1) * .8, -h.b - 2 - row * 1.8); if (put(x, y, q(40 + k) < .3 ? 'cross' : 'grave')) k++; } }
    else if (h.kind === 11) { const [x, y] = at(-h.a - .8, side * .9), [x2, y2] = at(-h.a - 1.4, -side * .7); put(x, y, 'crate'); put(x2, y2, 'barrel'); put(x2 + .5, y2 + .4, 'barrel'); }
  });
  // a well on the square (its middle, or beside the stalls)
  const sq = st.square; if (sq) { const r = h32(st.id, 1, 432) * Math.PI * 2; for (const d of [0, sq.r * .55, sq.r * .75]) if (put(sq.x + Math.cos(r) * d, sq.y + Math.sin(r) * d, 'well')) break; }
  // a farm's scarecrow out in its field
  if (st.tier === 'farm' || st.tier === 'hamlet') { const a = h32(st.id, 2, 432) * Math.PI * 2, d = YARD.SCARECROW[0] + h32(st.id, 3, 432) * (YARD.SCARECROW[1] - YARD.SCARECROW[0]); put(st.x + Math.cos(a) * d, st.y + Math.sin(a) * d, 'scarecrow'); }
  CACHE.set(st.id, out); return out;
}
export function forgetYards() { CACHE.clear(); }
