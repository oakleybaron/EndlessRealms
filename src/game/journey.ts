// game/journey.ts — travelling on the map (docs/DESIGN.md, traversal): pick a place on the map and a pace, and your
// marker goes there across the map while the clock runs (a game hour a heartbeat or so). On foot you walk or hurry;
// with your horse by you, you ride or gallop; a cart's passage (bought at a market: ui/market.ts) goes from a place
// to one its road runs to. Faster is riskier: each stretch of the way may be interrupted, more likely the faster you
// go, by night, and near the lairs along it (known to you or not); an interruption stops the journey and drops you
// in first person where it happened, with what found you (wolves, or bandits by a road). Arriving drops you in at the
// end of the way. Rules only; ui/travel.ts is the panel and the bar.
import { mulberry32 } from '../core/math';
import { dX, nearX } from '../world/shape';
import { advanceHours, hoursNow, isNight } from '../world/daytime';
import { lairsNearBudget } from '../world/lairs';
import type { Lair } from '../world/lairs';
import { P } from './player';
import { travel } from './horse';
import { addCreature, spawnPack, clearCreatures, creatures } from './combat';
import { cleared } from './lore';
import { heroEvents } from './hero';
import { game, changed } from './state';
import { hero } from './hero';
import { anchorAt, anchorGrid, nearSettlements, SITE_R, SPREAD } from '../world/settlements';
import { linksOf, anchorsIn, mainRoad, NET } from '../world/roads';
import { height } from '../world/terrain';
import { placeName } from '../world/names';
import type { Place } from './market';

export type Pace = 'walk' | 'hurry' | 'ride' | 'gallop' | 'cart' | 'ship';
export const PACE_NAMES: Record<Pace, string> = { walk: 'Walk', hurry: 'Hurry', ride: 'Ride', gallop: 'Gallop', cart: 'By cart', ship: 'By ship' };
/** units an hour at each pace (game hours: walking matches your stride in first person); trouble per thousand units
 *  at each pace in quiet country; what each point of danger of a lair within LAIR_R of a stretch adds to its chance
 *  (at walking pace; faster paces as much more as their own risk is); how much more by night; game hours a real
 *  second while the marker moves; a stretch of the way (units) */
export const JOURNEY = {
  SPEED: { walk: 190, hurry: 280, ride: 380, gallop: 560, cart: 300, ship: 480 } as Record<Pace, number>,
  RISK: { walk: .05, hurry: .09, ride: .06, gallop: .11, cart: .015, ship: 0 } as Record<Pace, number>,
  LAIR: .02, LAIR_R: 300, NIGHT: 2, PLAY: 1.5, STEP: 100,
};
/** the chance of trouble on the stretch at (x, y) */
function stepRisk(x: number, y: number, pace: Pace, night: boolean, lairs: Lair[]) {
  const danger = lairs.reduce((s, l) => s + (Math.hypot(dX(l.x - x), l.y - y) < JOURNEY.LAIR_R ? l.danger : 0), 0);
  return Math.min(.9, (JOURNEY.RISK[pace] * JOURNEY.STEP / 1000 + JOURNEY.LAIR * danger * JOURNEY.RISK[pace] / JOURNEY.RISK.walk) * (night ? JOURNEY.NIGHT : 1));
}
export interface Journey { pace: Pace; /** the way, flat x,y pairs (straight, or along the roads for a cart) */ pts: number[]; dist: number; done: number; to: string; /** your horse comes too (led behind a cart) */ horse: boolean;
  /** the dangers along the way (lairs near it), worked out when it starts */ lairs: Lair[]; seed: number }
export let journey: Journey | null = null;
/** something to tell the views (app: switch to first person at the end; ui/travel.ts: the bar) */
export const journeyHooks: { arrive?: (x: number, y: number) => void } = {};
const tell = (t: string) => { for (const f of heroEvents) f(t, 'find'); };

/** the paces open to you now (a horse to ride must be by you) */
export function paces(): Pace[] { return travel().horse && (travel().riding || Math.hypot(dX(travel().horse!.x - P.x), travel().horse!.y - P.y) < 30) ? ['walk', 'hurry', 'ride', 'gallop'] : ['walk', 'hurry']; }
/** the lairs near the way from you to (x, y) (null while they're still being worked out: ask again next frame) */
export function lairsAlong(x: number, y: number): Lair[] | null {
  const R = JOURNEY.LAIR_R, x1 = nearX(x, P.x), got = lairsNearBudget(Math.min(P.x, x1) - R, Math.min(P.y, y) - R, Math.max(P.x, x1) + R, Math.max(P.y, y) + R, 4); if (!got) return null;
  const vx = x1 - P.x, vy = y - P.y, L2 = vx * vx + vy * vy || 1;
  return got.filter(l => { if (cleared(l)) return false; const t = Math.max(0, Math.min(1, ((l.x - P.x) * vx + (l.y - P.y) * vy) / L2)); return Math.hypot(l.x - P.x - vx * t, l.y - P.y - vy * t) < R; });
}
/** whether the way to (x, y) is over land (no sea to cross: ships come later) */
export function overLand(x: number, y: number) {
  const x1 = nearX(x, P.x), n = Math.ceil(Math.hypot(x1 - P.x, y - P.y) / 40);
  for (let i = 1; i <= n; i++) if (height(P.x + (x1 - P.x) * i / n, P.y + (y - P.y) * i / n) < -.5) return false; return true;
}
/** what a journey would be: how far, how long (hours), the chance of trouble on the way by day and by night (along
 *  the way given, or straight there) */
export function plan(x: number, y: number, pace: Pace, lairs: Lair[], way?: number[]) {
  const x1 = nearX(x, P.x), pts = way ?? [P.x, P.y, x1, y], dist = lengthOf(pts), n = Math.max(1, Math.round(dist / JOURNEY.STEP)); let day = 1, night = 1;
  for (let i = 0; i < n; i++) { const [px, py] = alongWay(pts, (i + .5) / n * dist); day *= 1 - stepRisk(px, py, pace, false, lairs); night *= 1 - stepRisk(px, py, pace, true, lairs); }
  return { dist, hours: dist / JOURNEY.SPEED[pace], day: 1 - day, night: 1 - night };
}
// ── on foot or horseback, by road where the roads serve (the director: walking travel follows roads): from the place
// nearest you, along the main roads' links (world/roads.ts) to the place nearest where you're going, then off the road;
// straight where there's no road that way, or the roads wander too far round
/** how far from a place you can be to set out by its road, how much longer than straight the road may be, how far a
 *  journey must be to bother, how many places to look through */
export const BY_ROAD = { NEAR: 700, LONGER: 2.2, MIN: 450, LOOK: 160 };
type Anchor = Parameters<typeof linksOf>[0]; type Link = ReturnType<typeof linksOf>[number];
const sameA = (a: Anchor, b: Anchor) => a.gx === b.gx && a.gy === b.gy;
const ROADS_FROM = new Map<string, { b: Anchor; l: Link }[]>();
/** the main roads out of a place, both ways (its own links, and other places' links to it) */
function roadsFrom(a: Anchor) { const k = `${a.gx},${a.gy}`; let out = ROADS_FROM.get(k); if (out) return out; out = []; const seen = new Set<string>(), R = NET.MAIN_REACH;
  const add = (l: Link) => { if (seen.has(l.key)) return; seen.add(l.key); out!.push({ b: sameA(l.a, a) ? l.b : l.a, l }); };
  for (const l of linksOf(a)) add(l); for (const c of anchorsIn(a.x - R, a.y - R, a.x + R, a.y + R, 1)) for (const l of linksOf(c)) if (sameA(l.a, a) || sameA(l.b, a)) add(l);
  ROADS_FROM.set(k, out); return out; }
function nearestAnchor(x: number, y: number): Anchor | null { const R = BY_ROAD.NEAR; let best: Anchor | null = null, bd = R;
  for (const a of anchorsIn(x - R, y - R, x + R, y + R, 1)) { const d = Math.hypot(dX(a.x - x), a.y - y); if (d < bd) { bd = d; best = a; } } return best; }
/** the way to (x, y) by road, or null (go straight) */
export function roadRoute(x: number, y: number): number[] | null {
  const x1 = nearX(x, P.x), straight = Math.hypot(x1 - P.x, y - P.y); if (straight < BY_ROAD.MIN) return null;
  const A = nearestAnchor(P.x, P.y), B = nearestAnchor(x1, y); if (!A || !B || sameA(A, B)) return null;
  // the shortest way between them over the road links (Dijkstra, by straight lengths)
  const key = (a: Anchor) => `${a.gx},${a.gy}`, dist = new Map<string, number>([[key(A), 0]]), prev = new Map<string, { a: Anchor; l: Link }>(), open: Anchor[] = [A], done = new Set<string>(); let n = 0, found = false;
  while (open.length && n++ < BY_ROAD.LOOK) { open.sort((p, q) => dist.get(key(p))! - dist.get(key(q))!); const a = open.shift()!, ka = key(a); if (done.has(ka)) continue; done.add(ka); if (sameA(a, B)) { found = true; break; }
    for (const { b, l } of roadsFrom(a)) { const kb = key(b), d = dist.get(ka)! + l.len; if (d < (dist.get(kb) ?? 1e12)) { dist.set(kb, d); prev.set(kb, { a, l }); open.push(b); } } }
  if (!found) return null;
  const chain: { a: Anchor; b: Anchor; l: Link }[] = []; for (let k = key(B); k !== key(A);) { const p = prev.get(k)!; const b = chain.length ? chain[0].a : B; chain.unshift({ a: p.a, b, l: p.l }); k = key(p.a); }
  const at = (a: Anchor) => { const st = settledNear(a.id, a.x, a.y); return st ? [st.x, st.y] : [a.x, a.y]; };
  const way = [P.x, P.y]; for (const c of chain) { const [ax, ay] = at(c.a), [bx, by] = at(c.b), w = roadWay(c.l, ax, ay, bx, by); for (let i = 0; i < w.length; i += 2) way.push(nearX(w[i], way[way.length - 2]), w[i + 1]); }
  way.push(nearX(x1, way[way.length - 2]), y); return lengthOf(way) <= straight * BY_ROAD.LONGER ? way : null;
}
/** sets off (the marker moves from the next frame), straight there or along the way given */
export function setOff(x: number, y: number, pace: Pace, lairs: Lair[], to: string, way?: number[]) {
  const x1 = nearX(x, P.x); clearCreatures(); const pts = way ?? [P.x, P.y, x1, y];
  const T = travel(), horse = !!T.horse && (T.riding || Math.hypot(dX(T.horse.x - P.x), T.horse.y - P.y) < 30);
  T.riding = pace === 'ride' || pace === 'gallop';
  journey = { pace, pts, dist: lengthOf(pts), done: 0, to, horse, lairs, seed: (game.seed ^ Math.floor(hoursNow() * 997)) >>> 0 };
}
/** a way's length, and the point s along it (with the way it runs there) */
const lengthOf = (p: number[]) => { let L = 0; for (let i = 0; i + 3 < p.length; i += 2) L += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return L; };
function alongWay(p: number[], s: number): [number, number, number] {
  for (let i = 0; i + 3 < p.length; i += 2) { const vx = p[i + 2] - p[i], vy = p[i + 3] - p[i + 1], l = Math.hypot(vx, vy); if (s <= l || i + 4 >= p.length) { const f = l ? Math.min(1, s / l) : 1; return [p[i] + vx * f, p[i + 1] + vy * f, Math.atan2(vy, vx)]; } s -= l; }
  return [p[0], p[1], 0];
}
/** stops where you are */
export function halt() { const j = journey; journey = null; if (j) journeyHooks.arrive?.(P.x, P.y); }
/** each frame on the map: the marker moves on, the clock with it; a stretch may bring trouble */
export function tickJourney(dt: number) {
  const j = journey; if (!j) return; const rng = mulberry32(j.seed + Math.floor(j.done / JOURNEY.STEP) * 7919);
  const hours = dt * JOURNEY.PLAY, step = Math.min(j.dist - j.done, hours * JOURNEY.SPEED[j.pace]), before = Math.floor(j.done / JOURNEY.STEP);
  j.done += step; advanceHours(step / JOURNEY.SPEED[j.pace]);
  const at = alongWay(j.pts, j.done); P.x = at[0]; P.y = at[1]; P.yaw = at[2];
  const H = travel().horse; if (H && j.horse) { H.x = P.x; H.y = P.y; H.yaw = P.yaw; }
  if (Math.floor(j.done / JOURNEY.STEP) > before && j.done < j.dist - 30) { // a new stretch: trouble?
    if (rng() < stepRisk(P.x, P.y, j.pace, isNight(), j.lairs)) { trouble(j.lairs.filter(l => Math.hypot(dX(l.x - P.x), l.y - P.y) < JOURNEY.LAIR_R), rng); return; } }
  if (j.done >= j.dist) { journey = null; tell(j.to ? `You reach ${j.to}` : 'You arrive'); journeyHooks.arrive?.(P.x, P.y); }
}
/** an interruption: what lives near (a den's wolves, a camp's bandits), else wolves by night and highwaymen by day */
function trouble(near: Lair[], rng: () => number) {
  const j = journey!; journey = null; travel().riding = j.pace === 'ride' || j.pace === 'gallop';
  const l = near.sort((a, b) => Math.hypot(dX(a.x - P.x), a.y - P.y) - Math.hypot(dX(b.x - P.x), b.y - P.y))[0];
  const bandits = l ? l.kind === 'camp' : !isNight() && rng() < .5;
  tell(bandits ? 'Ambushed! Bandits on the way.' : 'Wolves! They’ve caught your scent.');
  journeyHooks.arrive?.(P.x, P.y);
  if (bandits) { const n = 2 + (rng() < .4 ? 1 : 0); for (let i = 0; i < n; i++) { const a = P.yaw + (i - (n - 1) / 2) * .7, d = 14 + rng() * 4;
    const c = addCreature('bandit', P.x + Math.cos(a) * d, P.y + Math.sin(a) * d, a + Math.PI, null, 101 + Math.floor(rng() * 16) * 257); c.state = 'chase'; } }
  else spawnPack(2 + (rng() < .35 ? 1 : 0), 22);
  void creatures;
}

// ── a cart's passage: from a place to the places its roads run to (world/roads.ts linksOf), for a fare by the distance
/** gold for each CART_PER units, and at least CART_MIN */
export const CART = { PER: 150, MIN: 3 };
export interface Passage { id: number; name: string; tier: string; x: number; y: number; dist: number; hours: number; fare: number; /** the way (a cart's: along the road) */ way?: number[] }
/** the settlement of anchor id, sited up to SITE_R + SPREAD from its anchor (world/settlements.ts) */
const settledNear = (id: number, x: number, y: number) => { const R = SITE_R + SPREAD + 20; return nearSettlements(x - R, y - R, x + R, y + R).find(s => s.id === id) ?? null; };
/** the way along a link's main road from (x0, y0) to (x1, y1): its pieces chained end to end from the nearer end,
 *  straight between where they don't meet (world/roads.ts mainRoad) */
function roadWay(l: Parameters<typeof mainRoad>[0], x0: number, y0: number, x1: number, y1: number): number[] {
  const left = mainRoad(l).map(r => r.pts), out = [x0, y0]; let cx = nearX(x0, x0), cy = y0;
  while (left.length) { let bi = -1, bd = 1e9, rev = false;
    left.forEach((q, i) => { const n = q.length, d0 = Math.hypot(dX(q[0] - cx), q[1] - cy), d1 = Math.hypot(dX(q[n - 2] - cx), q[n - 1] - cy); if (d0 < bd) { bd = d0; bi = i; rev = false; } if (d1 < bd) { bd = d1; bi = i; rev = true; } });
    if (bd > 600) break; const q = left.splice(bi, 1)[0], n = q.length;
    for (let k = 0; k < n; k += 2) { const i = rev ? n - 2 - k : k; out.push(nearX(q[i], cx), q[i + 1]); } cx = out[out.length - 2]; cy = out[out.length - 1]; }
  out.push(nearX(x1, cx), y1); return out;
}
const PASS = new Map<number, Passage[]>();
export function passages(p: Place): Passage[] {
  let out = PASS.get(p.id); if (out) return out; out = [];
  const G = anchorGrid(), gx = Math.floor(p.ax / G), gy = Math.floor(p.ay / G); let a = null;
  for (let j = -1; j <= 1 && !a; j++) for (let i = -1; i <= 1 && !a; i++) { const b = anchorAt(gx + i, gy + j) as { id: number } | null; if (b && b.id === p.id) a = b; }
  if (a) for (const l of linksOf(a as Parameters<typeof linksOf>[0])) { const b = l.a.id === p.id ? l.b : l.a; if (b.tier === 'farm') continue;
    const st = settledNear(b.id, b.x, b.y); if (!st) continue; const x = st.x, y = st.y, way = roadWay(l, p.x, p.y, x, y), dist = lengthOf(way);
    out.push({ id: b.id, name: placeName(b.id, b.tier), tier: b.tier, x, y, dist, hours: dist / JOURNEY.SPEED.cart, fare: Math.max(CART.MIN, Math.round(dist / CART.PER)), way }); }
  PASS.set(p.id, out); return out;
}
/** pays for passage k and sets off (the lairs along the way are left out: a carter keeps to the road); why not, if not */
export function takePassage(p: Place, k: number): string | null {
  const q = passages(p)[k], h = hero(); if (!q) return 'No cart goes there'; if (h.gold < q.fare) return `You need ${q.fare} gold`;
  h.gold -= q.fare; changed('hero'); setOff(q.x, q.y, 'cart', [], q.name, q.way); return null;
}

// ── a ship's passage: from a port (a town or city with a pier) to the other ports within SHIP.REACH, for a fare by the
// distance (the sea is no trouble yet: pirates come later). The way is drawn straight on the map
export const SHIP = { REACH: 3000, PER: 120, MIN: 8, COAST: 160 };
const coastal = (x: number, y: number) => { for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; if (height(x + Math.cos(a) * SHIP.COAST, y + Math.sin(a) * SHIP.COAST) < -1) return true; } return false; };
const piered = (id: number, x: number, y: number) => { const st = settledNear(id, x, y); return st && st.houses.some((h: { kind: number }) => h.kind === 11) ? st : null; };
const PORTS = new Map<number, Passage[]>();
/** the ports a ship sails to from here (none if this isn't a port) */
export function ports(p: Place): Passage[] {
  let out = PORTS.get(p.id); if (out) return out; out = [];
  if ((p.tier === 'town' || p.tier === 'city') && coastal(p.x, p.y) && piered(p.id, p.ax, p.ay)) { const R = SHIP.REACH;
    for (const b of anchorsIn(p.x - R, p.y - R, p.x + R, p.y + R, 3)) { if (b.id === p.id || !coastal(b.x, b.y)) continue; const st = piered(b.id, b.x, b.y); if (!st) continue;
      const dist = Math.hypot(dX(st.x - p.x), st.y - p.y); if (dist > R) continue;
      out.push({ id: b.id, name: placeName(b.id, b.tier), tier: b.tier, x: st.x, y: st.y, dist, hours: dist / JOURNEY.SPEED.ship, fare: Math.max(SHIP.MIN, Math.round(dist / SHIP.PER)) }); }
    out.sort((a, b) => a.dist - b.dist); }
  PORTS.set(p.id, out); return out;
}
export function takeShip(p: Place, k: number): string | null {
  const q = ports(p)[k], h = hero(); if (!q) return 'No ship sails there'; if (h.gold < q.fare) return `You need ${q.fare} gold`;
  h.gold -= q.fare; changed('hero'); setOff(q.x, q.y, 'ship', [], q.name); return null;
}
