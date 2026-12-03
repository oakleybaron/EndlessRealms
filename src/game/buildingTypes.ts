// game/buildingTypes.ts — the buildings the player can place. Tune numbers here, not in code.
// w×d: footprint in squares (before rotation). work: construction work needed, in builder-seconds (game/economy.ts:
// idle workers build). cost: paid when the site is laid out. model: how the world draws it. Jobs and output are in
// game/economy.ts (JOBS).
import { MODEL } from '../world/edits';

export type BuildingKey = 'house' | 'field' | 'lumber' | 'quarry' | 'storehouse' | 'hall';
export interface BuildingType {
  key: BuildingKey; name: string; w: number; d: number; work: number; model: number; roof: number; wall: number;
  /** largest height difference allowed inside the footprint */
  maxRise: number;
  /** quarries need a hillside: at least this much rise inside the footprint */
  minRise?: number;
  /** where the door (and the auto road) is: the +U short side ('end') or the +V long side ('side') */
  door: 'end' | 'side';
  cost: Record<string, number>;
  /** people the settlement needs before this can be built */
  people?: number;
  /** only one per settlement */
  unique?: boolean;
}
export const BUILDING_TYPES: Record<BuildingKey, BuildingType> = {
  house:      { key: 'house', name: 'House', w: 4, d: 3, work: 40, model: MODEL.HOUSE, roof: 0xa84a32, wall: 0xdcd5c2, maxRise: 2, door: 'side', cost: { wood: 20 } },
  field:      { key: 'field', name: 'Farm field', w: 8, d: 6, work: 15, model: MODEL.FIELD, roof: 0, wall: 0x8a6440, maxRise: 3, door: 'end', cost: { wood: 5 } },
  lumber:     { key: 'lumber', name: 'Lumber camp', w: 5, d: 4, work: 30, model: MODEL.LUMBER, roof: 0xb08f52, wall: 0x8a6440, maxRise: 2.2, door: 'end', cost: { wood: 10 } },
  quarry:     { key: 'quarry', name: 'Quarry', w: 6, d: 6, work: 40, model: MODEL.QUARRY, roof: 0x6e5440, wall: 0x8a6440, maxRise: 10, minRise: 1.2, door: 'end', cost: { wood: 15 } },
  storehouse: { key: 'storehouse', name: 'Storehouse', w: 5, d: 4, work: 50, model: MODEL.BARN, roof: 0x7c5a3e, wall: 0x9a7a52, maxRise: 2, door: 'end', cost: { wood: 25, stone: 10 } },
  // the steward's seat: once it stands, zones can be painted and the steward's builders fill them (game/steward.ts)
  hall:       { key: 'hall', name: 'Steward’s Hall', w: 7, d: 5, work: 90, model: MODEL.HOUSE, roof: 0x5b5e68, wall: 0xa3a096, maxRise: 2, door: 'side', cost: { wood: 60, stone: 30, gold: 20 }, people: 10, unique: true },
};
export const BUILD_ORDER: BuildingKey[] = ['house', 'field', 'lumber', 'quarry', 'storehouse', 'hall'];
