// game/save.ts — save files: a versioned, plain JSON snapshot of the game state plus where the player was.
// Pure functions (no storage, no DOM); app/storage.ts decides where saves live.
import { game, newGameState } from './state';
import type { GameState, Settlement } from './state';
import { world } from '../world/shape';
import { readHero } from './hero';
import { readLore } from './lore';
import { readTravel } from './horse';
import { readQuests } from './quests';
import { readSorcery } from './sorcery';
import { readTalk } from './talk';
import { readJournal } from './journal';
import { readEvents } from './events';
import { daytime } from '../world/daytime';

/** a world's shape (world/shape.ts): saves from before round worlds have none and stay 'plane' */
export type Shape = 'plane' | 'globe';

export const SAVE_VERSION = 1;
export interface SaveFile {
  game: 'endless-realm';
  version: number;
  savedAt: string;
  seed: number;
  /** the world's shape; missing in saves from before round worlds (they are 'plane') */
  shape?: Shape;
  state: Omit<GameState, 'seed'>;
  view: { mode: 'map' | 'fpv'; player: { x: number; y: number; z: number; yaw: number; placed: boolean }; camera: { x: number; y: number; a: number; zoom: number; close?: number } };
}

export function makeSave(view: SaveFile['view']): SaveFile {
  game.time = { day: daytime.day, hour: daytime.hour };
  const { seed, ...state } = game;
  return { game: 'endless-realm', version: SAVE_VERSION, savedAt: new Date().toISOString(), seed, shape: world.shape, state: JSON.parse(JSON.stringify(state)), view };
}

/** Parses and checks a save; returns null (with a reason) if it isn't one we can read. Upgrades old versions. */
export function readSave(text: string): { save: SaveFile | null; error?: string } {
  let s: any;
  try { s = JSON.parse(text); } catch { return { save: null, error: 'That file isn’t a save.' }; }
  if (!s || s.game !== 'endless-realm' || typeof s.seed !== 'number') return { save: null, error: 'That file isn’t an Endless Realm save.' };
  if (typeof s.version !== 'number' || s.version > SAVE_VERSION) return { save: null, error: 'That save is from a newer version of the game.' };
  // (future versions migrate here: if (s.version === 1) { …; s.version = 2; })
  const base = newGameState(s.seed);
  const st = s.state || {};
  const settlement: Settlement | null = st.settlement && Array.isArray(st.settlement.cell) ? {
    cell: [Math.floor(st.settlement.cell[0]), Math.floor(st.settlement.cell[1])],
    radius: Number(st.settlement.radius) || 20, level: Number(st.settlement.level) || 1,
    locked: !!st.settlement.locked, foundedAt: String(st.settlement.foundedAt || '') } : null;
  const save: SaveFile = {
    game: 'endless-realm', version: SAVE_VERSION, savedAt: String(s.savedAt || ''), seed: s.seed >>> 0, shape: s.shape === 'globe' ? 'globe' : 'plane',
    state: { ...base, settlement, buildings: Array.isArray(st.buildings) ? st.buildings : [], roads: Array.isArray(st.roads) ? st.roads : [],
      resources: st.resources && typeof st.resources === 'object' ? st.resources : {},
      // saves from before the economy: a founded settlement starts with its founding household and supplies
      households: Number(st.households) || 0, timers: { arrive: Number(st.timers?.arrive) || 0, leave: Number(st.timers?.leave) || 0, steward: Number(st.timers?.steward) || 0 },
      labour: st.labour && typeof st.labour === 'object' ? Object.fromEntries(Object.entries(st.labour).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [k, Math.max(0, Math.round(v as number))])) : {},
      zones: st.zones && typeof st.zones === 'object' ? Object.fromEntries(Object.entries(st.zones).filter(([, v]) => Array.isArray(v))) as Record<string, number[]> : {},
      settings: { roadMode: st.settings?.roadMode === 'manual' ? 'manual' : 'auto' }, playTime: Number(st.playTime) || 0,
      hero: st.hero ? readHero(st.hero) : undefined,
      lairs: st.lairs ? readLore(st.lairs) : undefined,
      travel: st.travel ? readTravel(st.travel) : undefined,
      quests: st.quests ? readQuests(st.quests) : undefined,
      sorcery: st.sorcery ? readSorcery(st.sorcery) : undefined,
      talk: st.talk ? readTalk(st.talk) : undefined,
      events: st.events ? readEvents(st.events) : undefined,
      journal: st.journal ? readJournal(st.journal) : undefined,
      time: st.time && Number.isFinite(st.time.day) && Number.isFinite(st.time.hour) ? { day: Math.max(0, Math.floor(st.time.day)), hour: ((+st.time.hour % 24) + 24) % 24 } : undefined,
      nextId: Math.max(Number(st.nextId) || 1, 1 + (Array.isArray(st.buildings) ? st.buildings.reduce((m: number, b: any) => Math.max(m, Number(b?.id) || 0), 0) : 0)) },
    view: s.view && s.view.player && s.view.camera ? s.view : { mode: 'map', player: { x: 0, y: 0, z: 0, yaw: 0, placed: false }, camera: { x: 0, y: 0, a: .35, zoom: 0 } },
  };
  return { save };
}

/** Loads a save's state into the live game object. */
export function applySave(s: SaveFile) { Object.assign(game, newGameState(s.seed), s.state, { seed: s.seed }); if (game.time) { daytime.day = game.time.day; daytime.hour = game.time.hour; } }

/** a save for a brand-new world on the given seed: new worlds are round (they wrap east–west) */
export function freshSave(seed: number, shape: Shape = 'globe'): SaveFile {
  const { seed: _s, ...state } = newGameState(seed);
  return { game: 'endless-realm', version: SAVE_VERSION, savedAt: new Date().toISOString(), seed, shape, state,
    view: { mode: 'map', player: { x: 0, y: 0, z: 0, yaw: 0, placed: false }, camera: { x: 0, y: 0, a: .35, zoom: 0 } } };
}
