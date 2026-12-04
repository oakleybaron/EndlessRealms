// world/edits.ts — the player's changes to the generated world, applied inside chunk generation (chunkgen.ts)
// so every view and every port reads one source of truth. The world stays a pure function of (seed, edits).
// The list is plain data built by the game rules (game/build.ts) and sent to the generation workers.
import { tempAt } from './terrain';
import { nearX, wrapI, isGlobe, GLOBE } from './shape';

/** a player building: footprint cells [x0,x1)×[y0,y1), facing rot (0..3 quarter turns), levelled at height h */
export interface BuildingEdit {
  id: number; model: number; x0: number; y0: number; x1: number; y1: number; rot: number; h: number;
  /** false while under construction: the site is levelled bare earth and the building is drawn by the renderer */
  done: boolean; roof: number; wall: number;
}
export interface Edits { version: number; buildings: BuildingEdit[]; roads: number[] /* flat x,y cell pairs */ }

/** model codes used by chunk stamping and the building models (0–4 are the generated kinds) */
export const MODEL = { HOUSE: 0, BARN: 3, LUMBER: 5, QUARRY: 6, FIELD: 7, STALL: 8, FORGE: 9, BRIDGE: 10, PIER: 11 } as const;
/** bld[i+9] flags: bit0 snow, bit1 door faces +V, bit2 built by the player, bit3 two storeys, bit4 an inn's sign,
 *  bit5 a city's grand building (its cathedral and bell tower, taller) */
export const BLD_FLAG = { SNOW: 1, DOOR: 2, PLAYER: 4, TALL: 8, SIGN: 16, GRAND: 32 } as const;
/** offset added to player building ids in chunk records, so they never collide with generated ones */
export const PLAYER_ID_BASE = 2_000_000;

let E: Edits = { version: 0, buildings: [], roads: [] };
/** a road cell's key (on a globe, of the cell's one copy) */
const roadKey = (x: number, y: number) => (wrapI(x, GLOBE.C) + 1048576) * 2097152 + (y + 1048576);
let roadSet = new Set<number>();

export function setEdits(e: Edits) { E = e; roadSet = new Set(); for (let i = 0; i < e.roads.length; i += 2) roadSet.add(roadKey(e.roads[i], e.roads[i + 1])); }
export const edits = () => E;
export const isRoadCell = (x: number, y: number) => roadSet.size > 0 && roadSet.has(roadKey(x, y));
/** the player's buildings near a rectangle; on a globe each at its copy nearest the rectangle */
export function buildingsNear(x0: number, y0: number, x1: number, y1: number, margin: number): BuildingEdit[] {
  const l = isGlobe() ? E.buildings.map(b => shifted(b, nearX(b.x0, (x0 + x1) / 2) - b.x0)) : E.buildings;
  return l.filter(b => b.x1 + margin > x0 && b.x0 - margin < x1 && b.y1 + margin > y0 && b.y0 - margin < y1);
}
const shifted = (b: BuildingEdit, d: number) => d ? { ...b, x0: b.x0 + d, x1: b.x1 + d } : b;
export function roadsIn(x0: number, y0: number, x1: number, y1: number): number[] {
  const out: number[] = []; const r = E.roads, mid = (x0 + x1) / 2;
  for (let i = 0; i < r.length; i += 2) { const x = isGlobe() ? nearX(r[i], mid) : r[i]; if (x >= x0 && x < x1 && r[i + 1] >= y0 && r[i + 1] < y1) out.push(x, r[i + 1]); }
  return out;
}

/** chunks whose generation changes between two edit lists (buildings reach 10 cells for shadows, roads 3) */
export function changedChunks(a: Edits, b: Edits, CS: number): [number, number][] {
  const keys = new Map<string, [number, number]>();
  const addRect = (x0: number, y0: number, x1: number, y1: number, m: number) => {
    for (let cy = Math.floor((y0 - m) / CS); cy <= Math.floor((y1 + m) / CS); cy++) for (let cx = Math.floor((x0 - m) / CS); cx <= Math.floor((x1 + m) / CS); cx++) keys.set(cx + ',' + cy, [cx, cy]);
  };
  const byId = (l: BuildingEdit[]) => new Map(l.map(x => [x.id, JSON.stringify(x)]));
  const A = byId(a.buildings), B = byId(b.buildings);
  for (const x of a.buildings) if (B.get(x.id) !== A.get(x.id)) addRect(x.x0, x.y0, x.x1, x.y1, 10);
  for (const x of b.buildings) if (A.get(x.id) !== B.get(x.id)) addRect(x.x0, x.y0, x.x1, x.y1, 10);
  const set = (r: number[]) => { const s = new Set<string>(); for (let i = 0; i < r.length; i += 2) s.add(r[i] + ',' + r[i + 1]); return s; };
  const ra = set(a.roads), rb = set(b.roads);
  for (const k of ra) if (!rb.has(k)) { const [x, y] = k.split(',').map(Number); addRect(x, y, x + 1, y + 1, 3); }
  for (const k of rb) if (!ra.has(k)) { const [x, y] = k.split(',').map(Number); addRect(x, y, x + 1, y + 1, 3); }
  return [...keys.values()];
}

/** a player building as a generated-house-style record (what chunkgen stamps; used for drawing sites too) */
export function houseOf(b: BuildingEdit) {
  const odd = b.rot & 1, W = b.x1 - b.x0, D = b.y1 - b.y0, x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2;
  return { x, y, a: (odd ? D : W) / 2, b: (odd ? W : D) / 2, rot: b.rot * Math.PI / 2, roof: b.roof, wall: b.wall, h: b.h, kind: b.model,
    snow: tempAt(x, y) - b.h / 230 < .3, player: true, site: !b.done, pid: PLAYER_ID_BASE + b.id, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
}
/** the chunk bld record (stride 11) for a player building */
export function recordOf(b: BuildingEdit): number[] {
  const h = houseOf(b);
  return [h.x, h.y, h.a, h.b, h.rot, h.roof, h.wall, h.h, h.kind, (h.snow ? BLD_FLAG.SNOW : 0) | BLD_FLAG.DOOR | BLD_FLAG.PLAYER, h.pid];
}
