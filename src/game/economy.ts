// game/economy.ts — the settlement economy: households, housing, food, jobs, production and builders.
// Rules only, ticked while the game is open (main loop); no offline catch-up. Every number lives in ECON, per
// minute of play unless it says otherwise. See docs/DESIGN.md, "settlement economy, zones and scale".
import { game, changed } from './state';
import { BUILDING_TYPES } from './buildingTypes';
import type { BuildingKey } from './buildingTypes';
import { height, moistAt, tempAt } from '../world/terrain';
import { waterDist } from '../world/water';
import { clamp, smooth } from '../core/math';

export type Res = 'food' | 'wood' | 'stone' | 'gold';
export const RES: Res[] = ['food', 'wood', 'stone', 'gold'];

export const ECON = {
  /** people per household, and how many of them work */
  household: 5, workers: 2,
  /** households the founding party's camp at the banner shelters */
  camp: 1,
  /** food each person eats */
  eat: .2,
  /** gold each person pays in dues */
  dues: .05,
  /** seconds between households arriving while a house stands empty and food isn't short, and between households
   *  leaving while the stores are out of food (the founding household always stays) */
  arriveEvery: 40, leaveEvery: 60,
  /** what the camp keeps of each resource, and what each storehouse adds */
  store: 150, storehouse: 250,
  /** the founding party's supplies */
  start: { food: 60, wood: 80, stone: 20, gold: 20 } as Record<Res, number>,
  /** work a builder puts in per second, how many builders one site takes, and the share of workers kept building
   *  (at least one) while any site is waiting, before jobs are filled */
  buildRate: 1, crew: 3, building: .25,
  /** a demolished building gives back this share of its cost */
  salvage: .5,
  /** the claim's radius when founded, growing with the people: claim + grow × √(people beyond the founding household) */
  claim: 20, grow: 2.5,
};

/** workers a building needs, and what it makes per minute fully staffed on the best land */
export const JOBS: Partial<Record<BuildingKey, { workers: number; makes?: Partial<Record<Res, number>> }>> = {
  field: { workers: 2, makes: { food: 3 } },
  lumber: { workers: 3, makes: { wood: 5 } },
  quarry: { workers: 3, makes: { stone: 3 } },
  storehouse: { workers: 1 },
  hall: { workers: 1 },
};
/** jobs are filled in this order (fields first: people must eat), after the builders' share; idle workers build too */
const JOB_ORDER: BuildingKey[] = ['field', 'hall', 'lumber', 'quarry', 'storehouse'];

/** a player building as the economy sees it (game/build.ts Building, kept structural to avoid a cycle) */
interface B { id: number; type: BuildingKey; cell: [number, number]; rot: number; work: number; q?: number }
const all = () => game.buildings as B[];
const done = (b: B) => b.work >= BUILDING_TYPES[b.type].work;

// ── stores
export const stock = (r: Res) => game.resources[r] || 0;
export const capacity = () => ECON.store + ECON.storehouse * all().filter(b => b.type === 'storehouse' && done(b)).length;
export const canAfford = (cost: Record<string, number>) => Object.entries(cost).every(([r, n]) => stock(r as Res) >= n);
/** what's missing for a cost, as words ("12 more wood"), or '' */
export function shortOf(cost: Record<string, number>) {
  return Object.entries(cost).filter(([r, n]) => stock(r as Res) < n).map(([r, n]) => `${Math.ceil(n - stock(r as Res))} more ${r}`).join(', ');
}
export function pay(cost: Record<string, number>, sign = 1) {
  for (const [r, n] of Object.entries(cost)) { const v = Math.max(0, stock(r as Res) - sign * n); game.resources[r] = r === 'gold' || sign > 0 ? v : Math.min(v, Math.max(capacity(), stock(r as Res))); }
  changed('resources');
}

// ── people
export const people = () => game.households * ECON.household;
export const workers = () => game.households * ECON.workers;
/** households there is shelter for: the camp and every finished house */
export const homes = () => ECON.camp + all().filter(b => b.type === 'house' && done(b)).length;

/** the founding party arrives with its supplies (once per world; moving the banner keeps them) */
export function startEconomy() {
  if (game.households > 0) return;
  game.households = 1;
  for (const r of RES) game.resources[r] = ECON.start[r];
  changed('resources');
}

// ── how good the land is for a building, 0.2–1.2 (1: as good as it usually gets); fixed when it's placed
export function landQuality(type: BuildingKey, x0: number, y0: number, x1: number, y1: number): number {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, h = height(cx, cy);
  if (type === 'field') { // moist, mild, low ground; river valleys best
    const m = moistAt(cx, cy), warm = smooth(.22, .42, tempAt(cx, cy) - h / 230), wet = smooth(.3, .46, m) * (1 - smooth(.62, .75, m) * .5);
    const valley = waterDist(cx, cy) < 70 ? .15 : 0;
    return clamp(.3 + .85 * warm * wet + valley - Math.max(0, h - 18) * .02, .2, 1.2);
  }
  if (type === 'lumber') { // forest round the camp (where the world grows trees, world/chunkgen.ts)
    let f = 0, n = 0;
    for (let k = 0; k < 12; k++) for (const r of [6, 14]) { const a = k / 12 * Math.PI * 2, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; f += smooth(.44, .53, moistAt(x, y)); n++; }
    return clamp(.2 + f / n * 1.1, .2, 1.2);
  }
  if (type === 'quarry') { // the more rock the cut exposes, the better
    let lo = 1e9, hi = -1e9;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const q = height(x, y); lo = Math.min(lo, q); hi = Math.max(hi, q); }
    return clamp(.35 + (hi - lo) * .12 + (h > 20 ? .2 : 0), .2, 1.2);
  }
  return 1;
}
/** a word for land quality, for prompts */
export const qualityWord = (q: number) => q >= 1 ? 'excellent' : q >= .8 ? 'good' : q >= .55 ? 'fair' : q >= .35 ? 'poor' : 'very poor';

// ── staffing and rates
export interface Staffing { /** workers at each building */ at: Map<number, number>; builders: number; idle: number; sites: number }
export function staffing(): Staffing {
  let free = workers();
  const at = new Map<number, number>(), bs = all(), sites = bs.filter(b => !done(b)).length;
  const fill = (types: BuildingKey[]) => { for (const t of types) for (const b of bs) if (b.type === t && done(b) && !at.has(b.id)) { const n = Math.min(free, JOBS[t]!.workers); at.set(b.id, n); free -= n; } };
  // while anything is going up, a share of the workers (at least one) builds before any job is filled, so building
  // never stalls behind full fields
  const keep = sites ? Math.min(free, sites * ECON.crew, Math.max(1, Math.round(workers() * ECON.building))) : 0; free -= keep;
  fill(JOB_ORDER);
  free += keep;
  const builders = Math.min(free, sites * ECON.crew);
  return { at, builders, idle: free - builders, sites };
}
/** per-minute change of each resource, and the parts (made, eaten) */
export function rates(s = staffing()) {
  const made: Record<Res, number> = { food: 0, wood: 0, stone: 0, gold: 0 };
  for (const b of all()) { const j = JOBS[b.type], n = s.at.get(b.id) || 0; if (!j?.makes || !n) continue;
    for (const [r, v] of Object.entries(j.makes)) made[r as Res] += v! * (b.q ?? 1) * n / j.workers; }
  made.gold += people() * ECON.dues;
  const eaten = people() * ECON.eat;
  return { made, eaten, net: { ...made, food: made.food - eaten } as Record<Res, number> };
}

// ── the clock
export function tickEconomy(dt: number) {
  if (!game.settlement) return;
  if (game.households <= 0) startEconomy(); // a settlement from a save made before the economy
  const s = staffing(), r = rates(s), cap = capacity();
  // stores fill up to their capacity (gold has no limit); a store above it (a storehouse came down) only drains
  for (const k of RES) { let v = stock(k) + r.net[k] * dt / 60; if (k !== 'gold') v = Math.min(v, Math.max(cap, stock(k))); game.resources[k] = Math.max(0, v); }
  const T = game.timers;
  // newcomers while a house stands empty and the food holds; leavers while the stores are empty
  const short = stock('food') <= 0 && r.net.food < 0;
  if (game.households < homes() && !short && (r.net.food >= 0 || stock('food') > people() * ECON.eat * 3)) {
    T.arrive += dt; if (T.arrive >= ECON.arriveEvery) { T.arrive = 0; game.households++; grow(); changed('people'); }
  } else T.arrive = 0;
  if (short && game.households > 1) { T.leave += dt; if (T.leave >= ECON.leaveEvery) { T.leave = 0; game.households--; changed('people'); } }
  else T.leave = 0;
}
/** the claim grows with the people (it never shrinks: buildings stay inside it) */
function grow() {
  const st = game.settlement!, r = ECON.claim + ECON.grow * Math.sqrt(Math.max(0, people() - ECON.household));
  if (r > st.radius + .5) { st.radius = Math.round(r * 2) / 2; changed('claim'); }
}
