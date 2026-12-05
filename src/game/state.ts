// game/state.ts — the persistent game state: everything a save file holds beyond the world seed.
// Plain data only (no DOM, no renderer types), so it serialises directly and ports as-is.
import { nearX } from '../world/shape';

export interface Settlement {
  /** banner position: a whole-number grid square */
  cell: [number, number];
  /** claim radius in world units */
  radius: number;
  level: number;
  /** fixed once the first building goes down; until then the banner can be moved */
  locked: boolean;
  foundedAt: string;
}
export interface GameState {
  seed: number;
  settlement: Settlement | null;
  /** the player's buildings (game/build.ts: Building) */
  buildings: unknown[];
  /** road squares, flat x,y pairs */
  roads: unknown[];
  resources: Record<string, number>;
  /** households living in the settlement (game/economy.ts) */
  households: number;
  /** economy clocks, seconds: a household arriving, one leaving, the steward's next look round */
  timers: { arrive: number; leave: number; steward: number };
  /** workers you want in each trade (game/economy.ts nudge); a trade not listed takes all it can */
  labour: Record<string, number>;
  /** painted zones (game/zones.ts): road-free squares as flat x,y pairs per kind */
  zones: Record<string, number[]>;
  settings: { roadMode: 'auto' | 'manual' };
  /** next building id (ids are never reused, so caches keyed by id stay valid) */
  nextId: number;
  /** seconds played in this world */
  playTime: number;
  /** the adventurer (game/hero.ts Hero), made the first time it's needed */
  hero?: unknown;
  /** what you know of the lairs (game/lore.ts Lore) */
  lairs?: unknown;
  /** your horse, what you owe stables, what places think of you (game/horse.ts Travel) */
  travel?: unknown;
  /** sorcery: corruption, pacts, relics taken, deeds (game/sorcery.ts Sorcery) */
  sorcery?: unknown;
  /** quests taken and finished (game/quests.ts Quests) */
  quests?: unknown;
  /** who you've met (game/talk.ts Talk) */
  talk?: unknown;
  /** what's happened where (game/events.ts History) */
  events?: unknown;
  /** what happened to you and the places you found (game/journal.ts Journal) */
  journal?: unknown;
  /** the clock (world/daytime.ts): days gone by and the hour, written when saving */
  time?: { day: number; hour: number };
}

export function newGameState(seed: number): GameState {
  return { seed, settlement: null, buildings: [], roads: [], resources: {}, households: 0, timers: { arrive: 0, leave: 0, steward: 0 }, labour: {}, zones: {}, settings: { roadMode: 'auto' }, nextId: 1, playTime: 0 };
}

/** The live game state. Replace its contents with load(), never the object itself (other modules hold it). */
export const game: GameState = newGameState(0);

/** an x from the views (picking, the player) in the settlement's frame: on a round world (world/shape.ts) its copy
 *  nearest the banner, so the rules compare positions as if the world were flat around the settlement */
export const atSettlement = (x: number) => game.settlement ? nearX(x, game.settlement.cell[0]) : x;

type Listener = (what: string) => void;
const listeners: Listener[] = [];
let dirty = false;
/** Something in the game state changed: listeners update the UI, the autosaver picks it up. */
export function changed(what: string) { dirty = true; for (const l of listeners) l(what); }
export function onChange(l: Listener) { listeners.push(l); }
export function takeDirty(): boolean { const d = dirty; dirty = false; return d; }
