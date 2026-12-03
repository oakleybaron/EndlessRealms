// game/build.ts — placing, constructing and demolishing the player's buildings, and their roads.
// Rules only. app/worldsync.ts turns the result into world edits so the world shows it.
import { game, changed, atSettlement } from './state';
import { nearX } from '../world/shape';
import { BUILDING_TYPES } from './buildingTypes';
import type { BuildingKey, BuildingType } from './buildingTypes';
import { groundInfo } from '../world/water';
import { roadsNear, roadDist } from '../world/settlements';
import { chunkAt } from '../world/stream';
import { BLD_STRIDE } from '../world/chunk';
import type { BuildingEdit } from '../world/edits';
import { canAfford, shortOf, pay, people, landQuality, staffing, ECON } from './economy';

export interface Building { id: number; type: BuildingKey; cell: [number, number]; rot: number; h: number; work: number;
  /** how good the land is for it (game/economy.ts landQuality), fixed when placed */
  q?: number;
  /** laid out by the steward in a zone (game/steward.ts) rather than by hand */
  by?: 'steward' }
export interface Verdict { ok: boolean; reason?: string }

export const buildings = () => game.buildings as Building[];
export const roads = () => game.roads as number[];
export const typeOf = (b: Building) => BUILDING_TYPES[b.type];
export const progress = (b: Building) => Math.min(1, b.work / typeOf(b).work);
export const isDone = (b: Building) => b.work >= typeOf(b).work;

/** footprint [x0,x1)×[y0,y1) of a type at a cell (its min corner) and rotation */
export function footprint(t: BuildingType, cell: [number, number], rot: number) {
  const W = rot & 1 ? t.d : t.w, D = rot & 1 ? t.w : t.d;
  return { x0: cell[0], y0: cell[1], x1: cell[0] + W, y1: cell[1] + D };
}
/** the cell just outside the door, where a road starts */
export function doorCell(b: Building): [number, number] {
  const t = typeOf(b), f = footprint(t, b.cell, b.rot), cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2, ang = b.rot * Math.PI / 2;
  const U = [Math.cos(ang), Math.sin(ang)], V = [-Math.sin(ang), Math.cos(ang)];
  const [dx, dy, r] = t.door === 'end' ? [U[0], U[1], (b.rot & 1 ? f.y1 - f.y0 : f.x1 - f.x0) / 2] : [V[0], V[1], (b.rot & 1 ? f.x1 - f.x0 : f.y1 - f.y0) / 2];
  return [Math.floor(cx + dx * (r + .5)), Math.floor(cy + dy * (r + .5))];
}
/** squares kept clear around the banner and its campfire */
function bannerRect() { const s = game.settlement!; return { x0: s.cell[0] - 1, y0: s.cell[1] - 1, x1: s.cell[0] + 4, y1: s.cell[1] + 3 }; }
const overlaps = (a: { x0: number; y0: number; x1: number; y1: number }, b: typeof a) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
function insideClaim(x: number, y: number) { const s = game.settlement!; return Math.hypot(x - (s.cell[0] + .5), y - (s.cell[1] + .5)) <= s.radius; }
const roadSet = () => { const r = roads(), s = new Set<string>(); for (let i = 0; i < r.length; i += 2) s.add(r[i] + ',' + r[i + 1]); return s; };

export function placementCheck(key: BuildingKey, cell: [number, number], rot: number, ignoreId = -1): Verdict & { h?: number } {
  const s = game.settlement; if (!s) return { ok: false, reason: 'Plant your banner first.' };
  cell = [atSettlement(cell[0]), cell[1]];
  const t = BUILDING_TYPES[key], f = footprint(t, cell, rot);
  if (t.unique && buildings().some(b => b.type === key && b.id !== ignoreId)) return { ok: false, reason: `You already have a ${t.name}.` };
  if (t.people && people() < t.people) return { ok: false, reason: `Needs ${t.people} people (you have ${people()}).` };
  if (!canAfford(t.cost)) return { ok: false, reason: `Needs ${shortOf(t.cost)}.` };
  for (const [x, y] of [[f.x0, f.y0], [f.x1, f.y0], [f.x0, f.y1], [f.x1, f.y1]]) if (!insideClaim(x, y)) return { ok: false, reason: 'Must be inside your claim.' };
  if (overlaps(f, bannerRect())) return { ok: false, reason: 'Too close to your banner.' };
  for (const b of buildings()) if (b.id !== ignoreId && overlaps(f, footprint(typeOf(b), b.cell, b.rot))) return { ok: false, reason: 'Something is already built here.' };
  const rs = roadSet();
  let lo = 1e9, hi = -1e9, sum = 0, n = 0;
  for (let y = f.y0; y < f.y1; y++) for (let x = f.x0; x < f.x1; x++) {
    const g = groundInfo(x + .5, y + .5), h = g.h; if (g.wet || h < .4) return { ok: false, reason: 'Can’t build in water.' };
    lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n++;
    if (rs.has(x + ',' + y)) return { ok: false, reason: 'There’s a road here.' };
  }
  if (hi - lo > t.maxRise) return { ok: false, reason: 'The ground is too steep here.' };
  if (t.minRise && hi - lo < t.minRise) return { ok: false, reason: 'A quarry needs a hillside to cut into.' };
  const segs = roadsNear(f.x0 - 3, f.y0 - 3, f.x1 + 3, f.y1 + 3);
  if (segs.length) for (let y = f.y0; y < f.y1; y++) for (let x = f.x0; x < f.x1; x++) if (roadDist(segs, x + .5, y + .5) < 1.6) return { ok: false, reason: 'There’s a road here.' };
  for (const [x, y] of [[f.x0, f.y0], [f.x1, f.y1]]) { const ch = chunkAt(Math.floor(x), Math.floor(y)); if (!ch) continue; const B = ch.bld;
    for (let i = 0; i < B.length; i += BLD_STRIDE) if (nearX(B[i], f.x0) > f.x0 - 3 && nearX(B[i], f.x0) < f.x1 + 3 && B[i + 1] > f.y0 - 3 && B[i + 1] < f.y1 + 3 && B[i + 10] < 2e6) return { ok: false, reason: 'Too close to a building.' }; }
  const h = key === 'quarry' ? lo - .3 : Math.round(sum / n * 10) / 10;
  return { ok: true, h };
}

export function placeBuilding(key: BuildingKey, cell: [number, number], rot: number, by?: 'steward'): Verdict {
  cell = [atSettlement(cell[0]), cell[1]];
  const v = placementCheck(key, cell, rot); if (!v.ok) return v;
  const id = game.nextId++, t = BUILDING_TYPES[key], f = footprint(t, cell, rot);
  const b: Building = { id, type: key, cell, rot: rot & 3, h: v.h!, work: 0, q: Math.round(landQuality(key, f.x0, f.y0, f.x1, f.y1) * 100) / 100 };
  if (by) b.by = by;
  pay(t.cost);
  buildings().push(b);
  game.settlement!.locked = true;
  if (game.settings.roadMode === 'auto') autoRoad(b);
  changed('buildings');
  return { ok: true };
}
export function demolish(id: number) {
  const i = buildings().findIndex(b => b.id === id); if (i < 0) return;
  const b = buildings()[i], cost = typeOf(b).cost;
  // a site not yet finished gives back what wasn't built in; a finished building some of its materials
  const back = isDone(b) ? ECON.salvage : 1 - progress(b) * (1 - ECON.salvage);
  pay(Object.fromEntries(Object.entries(cost).filter(([r]) => r !== 'gold').map(([r, n]) => [r, Math.floor(n * back)])), -1);
  buildings().splice(i, 1);
  if (!buildings().length && game.settlement) game.settlement.locked = false;
  changed('buildings');
}
export function buildingAt(x: number, y: number): Building | null {
  x = atSettlement(x);
  for (const b of buildings()) { const f = footprint(typeOf(b), b.cell, b.rot); if (x >= f.x0 && x < f.x1 && y >= f.y0 && y < f.y1) return b; }
  return null;
}

/** construction: idle workers build, oldest site first, a crew of at most ECON.crew to a site */
export function tickConstruction(dt: number) {
  let n = staffing().builders;
  for (const b of buildings()) { if (n <= 0) break; if (isDone(b)) continue; const k = Math.min(n, ECON.crew); n -= k;
    b.work = Math.min(typeOf(b).work, b.work + dt * ECON.buildRate * k); if (isDone(b)) changed('building-done'); }
}

// ── roads
function blockedForRoad(x: number, y: number, rs?: Set<string>) {
  if (!game.settlement) return 'no settlement';
  if (!insideClaim(x + .5, y + .5)) return 'Roads stay inside your claim for now.';
  const g = groundInfo(x + .5, y + .5); if (g.wet || g.h < .4) return 'Can’t lay a road in water.';
  const c = { x0: x, y0: y, x1: x + 1, y1: y + 1 };
  if (overlaps(c, bannerRect())) return 'Too close to your banner.';
  for (const b of buildings()) if (overlaps(c, footprint(typeOf(b), b.cell, b.rot))) return 'A building is in the way.';
  return rs && rs.has(x + ',' + y) ? 'There’s already a road here.' : '';
}
/** manual road tool: lay or lift a road square */
export function toggleRoad(x: number, y: number): Verdict {
  x = atSettlement(x);
  const r = roads();
  for (let i = 0; i < r.length; i += 2) if (r[i] === x && r[i + 1] === y) { r.splice(i, 2); changed('roads'); return { ok: true }; }
  const why = blockedForRoad(x, y); if (why) return { ok: false, reason: why };
  r.push(x, y); changed('roads'); return { ok: true };
}
/** automatic roads: the shortest gentle path from a door to an existing road, or to the banner */
export function autoRoad(b: Building): boolean {
  const s = game.settlement!, [sx, sy] = doorCell(b), rs = roadSet(), R = Math.ceil(s.radius) + 2;
  if (blockedForRoad(sx, sy)) return false;
  const ox = s.cell[0] - R, oy = s.cell[1] - R, N = R * 2 + 1, idx = (x: number, y: number) => (y - oy) * N + (x - ox);
  const ban = bannerRect(), segs = roadsNear(ox, oy, ox + N, oy + N);
  const isGoal = (x: number, y: number) => rs.has(x + ',' + y) || (x >= ban.x0 - 1 && x < ban.x1 + 1 && y >= ban.y0 - 1 && y < ban.y1 + 1) || (segs.length > 0 && roadDist(segs, x + .5, y + .5) < 1);
  const cost = new Float64Array(N * N).fill(Infinity) /* full precision: queue entries are compared with these */, from = new Int32Array(N * N).fill(-1), open: [number, number][] = [];
  cost[idx(sx, sy)] = 0; open.push([0, idx(sx, sy)]);
  let goal = -1;
  while (open.length) {
    open.sort((a, b) => b[0] - a[0]); const [c0, k] = open.pop()!; if (c0 > cost[k]) continue;
    const x = ox + (k % N), y = oy + Math.floor(k / N);
    if (isGoal(x, y)) { goal = k; break; }
    const hz = groundInfo(x + .5, y + .5).h;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < ox || ny < oy || nx >= ox + N || ny >= oy + N) continue;
      if (!isGoal(nx, ny) && blockedForRoad(nx, ny)) continue;
      const dh = Math.abs(groundInfo(nx + .5, ny + .5).h - hz); if (dh > 1.3) continue;
      const nk = idx(nx, ny), nc = c0 + Math.hypot(dx, dy) + dh * 2; if (nc < cost[nk]) { cost[nk] = nc; from[nk] = k; open.push([nc, nk]); }
    }
  }
  if (goal < 0) return false;
  const r = roads(); let k = goal, added = 0;
  while (k >= 0) { const x = ox + (k % N), y = oy + Math.floor(k / N); if (!rs.has(x + ',' + y) && !isGoalBanner(x, y)) { r.push(x, y); rs.add(x + ',' + y); added++; } k = from[k]; }
  function isGoalBanner(x: number, y: number) { return x >= ban.x0 && x < ban.x1 && y >= ban.y0 && y < ban.y1; }
  if (added) changed('roads');
  return true;
}

/** a building as a world edit (world/edits.ts) */
export function editOf(b: Building): BuildingEdit {
  const t = typeOf(b), f = footprint(t, b.cell, b.rot);
  return { id: b.id, model: t.model, x0: f.x0, y0: f.y0, x1: f.x1, y1: f.y1, rot: b.rot, h: b.h, done: isDone(b), roof: t.roof, wall: t.wall };
}
