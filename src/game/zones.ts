// game/zones.ts — zones painted in the settlement: which squares are for homes, farmland or work. Once the
// Steward's Hall stands, the steward's builders fill them (game/steward.ts). Rules and data only; the brush tool is
// ui/zones.ts. Stored in the save as flat x,y pairs per kind; a map from square to kind is kept alongside.
import { game, changed, atSettlement } from './state';
import { BUILDING_TYPES } from './buildingTypes';
import type { BuildingKey } from './buildingTypes';
import { groundInfo } from '../world/water';

export type ZoneKind = 'homes' | 'farm' | 'work';
export const ZONE_KINDS: ZoneKind[] = ['homes', 'farm', 'work'];
export const ZONES: Record<ZoneKind, { name: string; color: number; builds: BuildingKey[] }> = {
  homes: { name: 'Homes', color: 0xe0a64a, builds: ['house'] },
  farm: { name: 'Farmland', color: 0x9cc24e, builds: ['field'] },
  work: { name: 'Work', color: 0x6c9bd0, builds: ['lumber', 'quarry', 'storehouse'] },
};
/** the zone a building type goes in */
export const zoneFor = (k: BuildingKey): ZoneKind | null => ZONE_KINDS.find(z => ZONES[z].builds.includes(k)) || null;

const key = (x: number, y: number) => (x + 1048576) * 2097152 + (y + 1048576);
let cache: Map<number, ZoneKind> | null = null, cachedFrom: Record<string, number[]> | null = null;
function map() {
  if (cache && cachedFrom === game.zones) return cache;
  cache = new Map(); cachedFrom = game.zones;
  for (const z of ZONE_KINDS) { const c = game.zones[z] || []; for (let i = 0; i < c.length; i += 2) cache.set(key(c[i], c[i + 1]), z); }
  return cache;
}
export const zoneAt = (x: number, y: number): ZoneKind | null => map().get(key(atSettlement(x), y)) || null;
export const zoneCells = (z: ZoneKind) => (game.zones[z] || []) as number[];
export const hasZones = () => ZONE_KINDS.some(z => zoneCells(z).length > 0);

/** zones can be painted once the Steward's Hall is finished */
export const zonesUnlocked = () => (game.buildings as { type: BuildingKey; work: number }[]).some(b => b.type === 'hall' && b.work >= BUILDING_TYPES.hall.work);

/** paints (or with null, clears) the squares within r of (x, y) that lie in the claim and on dry land; returns how many changed */
export function paintZone(kind: ZoneKind | null, x: number, y: number, r: number): number {
  const s = game.settlement; if (!s) return 0;
  x = atSettlement(x);
  const m = map(), sx = s.cell[0] + .5, sy = s.cell[1] + .5;
  let n = 0;
  for (let j = Math.floor(y - r); j <= Math.ceil(y + r); j++) for (let i = Math.floor(x - r); i <= Math.ceil(x + r); i++) {
    if (Math.hypot(i + .5 - x, j + .5 - y) > r || Math.hypot(i + .5 - sx, j + .5 - sy) > s.radius) continue;
    const k = key(i, j), was = m.get(k) || null; if (was === kind) continue;
    if (kind) { const g = groundInfo(i + .5, j + .5); if (g.wet || g.h < .4) continue; m.set(k, kind); } else m.delete(k);
    n++;
  }
  if (n) { // write the pairs back from the map (a few thousand squares at most)
    const z: Record<string, number[]> = {};
    for (const [k, v] of m) (z[v] ||= []).push(Math.floor(k / 2097152) - 1048576, (k % 2097152) - 1048576);
    game.zones = z; cachedFrom = z; changed('zones');
  }
  return n;
}
