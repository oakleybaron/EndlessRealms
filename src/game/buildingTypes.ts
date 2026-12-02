// game/buildingTypes.ts — the buildings the player can place. Tune numbers here, not in code.
// w×d: footprint in squares (before rotation). work: construction work needed (for now a crew adds 1 per second;
// later NPC builders will). cost: per resource, enforced once resources exist. model: how the world draws it.
import { MODEL } from '../world/edits';

export type BuildingKey = 'house' | 'field' | 'lumber' | 'quarry' | 'storehouse';
export interface BuildingType {
  key: BuildingKey; name: string; w: number; d: number; work: number; model: number; roof: number; wall: number;
  /** largest height difference allowed inside the footprint */
  maxRise: number;
  /** quarries need a hillside: at least this much rise inside the footprint */
  minRise?: number;
  /** where the door (and the auto road) is: the +U short side ('end') or the +V long side ('side') */
  door: 'end' | 'side';
  cost: Record<string, number>;
}
export const BUILDING_TYPES: Record<BuildingKey, BuildingType> = {
  house:      { key: 'house', name: 'House', w: 4, d: 3, work: 3, model: MODEL.HOUSE, roof: 0xa84a32, wall: 0xdcd5c2, maxRise: 2, door: 'side', cost: { wood: 20 } },
  field:      { key: 'field', name: 'Farm field', w: 8, d: 6, work: 2.5, model: MODEL.FIELD, roof: 0, wall: 0x8a6440, maxRise: 3, door: 'end', cost: { wood: 5 } },
  lumber:     { key: 'lumber', name: 'Lumber camp', w: 5, d: 4, work: 3.5, model: MODEL.LUMBER, roof: 0xb08f52, wall: 0x8a6440, maxRise: 2.2, door: 'end', cost: { wood: 10 } },
  quarry:     { key: 'quarry', name: 'Quarry', w: 6, d: 6, work: 4, model: MODEL.QUARRY, roof: 0x6e5440, wall: 0x8a6440, maxRise: 10, minRise: 1.2, door: 'end', cost: { wood: 15 } },
  storehouse: { key: 'storehouse', name: 'Storehouse', w: 5, d: 4, work: 4.5, model: MODEL.BARN, roof: 0x7c5a3e, wall: 0x9a7a52, maxRise: 2, door: 'end', cost: { wood: 25, stone: 10 } },
};
export const BUILD_ORDER: BuildingKey[] = ['house', 'field', 'lumber', 'quarry', 'storehouse'];
