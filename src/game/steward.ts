// game/steward.ts — the steward: once the Steward's Hall stands, he looks round every few seconds and has his
// builders lay out the building the settlement is shortest of, on a plot in the zone painted for it, as materials
// allow. One of his sites at a time; the work itself is done by idle workers like any site (game/build.ts).
import { game, changed } from './state';
import { BUILDING_TYPES } from './buildingTypes';
import type { BuildingKey } from './buildingTypes';
import { buildings, footprint, doorCell, placementCheck, placeBuilding, isDone, typeOf } from './build';
import type { Building } from './build';
import { stock, capacity, rates, homes, canAfford } from './economy';
import { zonesUnlocked, zoneFor, zoneAt, zoneCells, ZONES } from './zones';

export const STEWARD = {
  /** seconds between looks round */
  every: 6,
  /** full placement checks per look (the rest of the search is cheap) */
  tries: 80,
  /** food a minute the steward wants spare, food he keeps in store, and wood and stone a minute he wants coming in */
  foodSpare: .5, foodStore: 30, wood: 2, stone: 1,
  /** a store this full gets a storehouse */
  full: .85,
};

/** what the settlement is shortest of, most pressing first */
export function wants(): BuildingKey[] {
  const r = rates(), cap = capacity(), out: BuildingKey[] = [];
  if (r.net.food < STEWARD.foodSpare || stock('food') < STEWARD.foodStore) out.push('field');
  if (game.households >= homes() && r.net.food >= 0) out.push('house'); // no new mouths while food is short
  if ((['food', 'wood', 'stone'] as const).some(k => stock(k) >= cap * STEWARD.full)) out.push('storehouse');
  if (r.net.wood < STEWARD.wood) out.push('lumber');
  if (r.net.stone < STEWARD.stone) out.push('quarry');
  return out;
}

/** a plot for a building in its zone: every square of the footprint painted for it, a square of space all round
 *  (lanes for roads), the door facing the banner as near as can be; nearest the banner first */
export function findPlot(k: BuildingKey): { cell: [number, number]; rot: number } | null {
  const z = zoneFor(k), s = game.settlement; if (!z || !s) return null;
  const t = BUILDING_TYPES[k], cells = zoneCells(z), bx = s.cell[0] + .5, by = s.cell[1] + .5;
  const taken = buildings().map(b => footprint(typeOf(b), b.cell, b.rot));
  const order: [number, number, number][] = [];
  for (let i = 0; i < cells.length; i += 2) order.push([Math.hypot(cells[i] + .5 - bx, cells[i + 1] + .5 - by), cells[i], cells[i + 1]]);
  order.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  let tries = 0;
  for (const [, x, y] of order) {
    // the four turns, door towards the banner first
    const rots = [0, 1, 2, 3].map(rot => { const W = rot & 1 ? t.d : t.w, D = rot & 1 ? t.w : t.d, cell: [number, number] = [x - (W >> 1), y - (D >> 1)];
      const d = doorCell({ id: -1, type: k, cell, rot, h: 0, work: 0 } as Building); return { rot, cell, door: d, dd: Math.hypot(d[0] + .5 - bx, d[1] + .5 - by) }; })
      .sort((a, b) => a.dd - b.dd);
    for (const c of rots) {
      const f = footprint(t, c.cell, c.rot);
      let inZone = true;
      for (let j = f.y0; j < f.y1 && inZone; j++) for (let i = f.x0; i < f.x1; i++) if (zoneAt(i, j) !== z) { inZone = false; break; }
      if (!inZone) continue;
      const g = { x0: f.x0 - 1, y0: f.y0 - 1, x1: f.x1 + 1, y1: f.y1 + 1 };
      if (taken.some(o => g.x0 < o.x1 && o.x0 < g.x1 && g.y0 < o.y1 && o.y0 < g.y1)) continue;
      if (taken.some(o => c.door[0] >= o.x0 - 1 && c.door[0] < o.x1 + 1 && c.door[1] >= o.y0 - 1 && c.door[1] < o.y1 + 1)) continue;
      if (++tries > STEWARD.tries) return null;
      if (placementCheck(k, c.cell, c.rot).ok) return { cell: c.cell, rot: c.rot };
    }
  }
  return null;
}

/** what the steward did last, for the settlement panel */
export const stewardNote = { text: '' };

export function tickSteward(dt: number) {
  if (!game.settlement || !zonesUnlocked()) return;
  const T = game.timers; T.steward += dt; if (T.steward < STEWARD.every) return; T.steward = 0;
  if (buildings().some(b => b.by === 'steward' && !isDone(b))) { stewardNote.text = 'The steward’s builders are at work.'; return; }
  const want = wants();
  if (!want.length) { stewardNote.text = 'The steward sees nothing wanting.'; return; }
  for (const k of want) {
    const t = BUILDING_TYPES[k];
    if (!canAfford(t.cost)) continue;
    const p = findPlot(k); if (!p) continue;
    if (placeBuilding(k, p.cell, p.rot, 'steward').ok) { stewardNote.text = `The steward is having a ${t.name.toLowerCase()} built.`; changed('steward'); return; }
  }
  const zs = [...new Set(want.map(k => zoneFor(k)!))].map(z => ZONES[z].name.toLowerCase());
  stewardNote.text = `The steward wants ${want.map(k => BUILDING_TYPES[k].name.toLowerCase()).join(', ')}, but lacks the materials or room in the ${zs.join(' or ')} zone${zs.length > 1 ? 's' : ''}.`;
}
