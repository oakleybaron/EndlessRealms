// game/loot.ts — things to search out in the world (docs/DESIGN.md, loot): a beast you killed (its corpse stays until
// you've taken what you want and walked off), a lost traveller's pack, a bundle you dropped, and later chests and
// camp stashes. A container is a place and a list of items (game/items.ts); what's in it is rolled once, from its
// loot table and a seed, when it's made. Rules only: render/people.ts draws them, ui/loot.ts is the window.
// Containers aren't saved yet: they belong to the moment (a fight, the showcase), until places keep their own.
import { mulberry32 } from '../core/math';
import { dX } from '../world/shape';
import { P } from './player';
import { hero } from './hero';
import { stow, takeOut } from './pack';
import { rollLoot } from './items';
import type { Item } from './items';
import { changed, game } from './state';

export type ContainerKind = 'corpse' | 'pack' | 'bundle' | 'chest' | 'remains';
export interface Container { id: number; kind: ContainerKind; name: string; x: number; y: number; items: Item[];
  /** the creature lying there (game/combat.ts keeps it until this goes) */ creature?: number; /** you've looked inside */ searched: boolean }
export const containers: Container[] = [];
/** reach to search (units, and how far off your facing); an emptied one goes once you're this far off; anything this
 *  far off is gone */
export const LOOT = { REACH: 2.6, FACING: 1.1, LEAVE: 25, FAR: 160 };
let nextId = 1;

export function addContainer(kind: ContainerKind, name: string, x: number, y: number, items: Item[], creature?: number): Container {
  const c: Container = { id: nextId++, kind, name, x, y, items, creature, searched: false }; containers.push(c); return c;
}
/** what a loot table holds, rolled from a seed (the same seed, the same find) */
export const rolled = (table: string, seed: number) => rollLoot(table, mulberry32((seed ^ game.seed) >>> 0));
/** the nearest container you can search: within reach, in front of you (or right at your feet) */
export function within(): Container | null {
  let best: Container | null = null, bd = 1e9; const fx = Math.cos(P.yaw), fy = Math.sin(P.yaw);
  for (const c of containers) { const dx = dX(c.x - P.x), dy = c.y - P.y, d = Math.hypot(dx, dy); if (d > LOOT.REACH) continue;
    if (d > 1.2 && (dx * fx + dy * fy) / d < Math.cos(LOOT.FACING)) continue; if (d < bd) { bd = d; best = c; } }
  return best;
}
/** something taken (audio/sound.ts plays a note for it, rising with each in a row) */
export const lootEvents: ((it: Item) => void)[] = [];
/** takes item i (as much as fits); returns why not, if none of it did */
export function take(c: Container, i: number): string | null {
  const it = c.items[i]; if (!it) return null; const left = stow(hero(), it); if (left < it.n) for (const f of lootEvents) f(it);
  if (left === it.n) return 'Your pack is full'; if (left) it.n = left; else c.items.splice(i, 1);
  return left ? 'Your pack is full' : null;
}
export function takeAll(c: Container): string | null { let why: string | null = null; for (let i = c.items.length - 1; i >= 0; i--) why = take(c, i) ?? why; return why; }
/** drops the stack in pack square i at your feet (into the bundle already lying there, if any) */
export function drop(i: number) {
  const it = takeOut(hero(), i); if (!it) return;
  const here = containers.find(c => c.kind === 'bundle' && Math.hypot(dX(c.x - P.x), c.y - P.y) < 1.5);
  if (here) here.items.push(it); else addContainer('bundle', 'Your bundle', P.x + Math.cos(P.yaw) * .9, P.y + Math.sin(P.yaw) * .9, [it]).searched = true;
  changed('hero');
}
/** each frame: emptied finds go once you've walked off, far ones go anyway */
export function tickLoot() {
  for (let i = containers.length - 1; i >= 0; i--) { const c = containers[i], d = Math.hypot(dX(c.x - P.x), c.y - P.y);
    if (d > LOOT.FAR || (!c.items.length && c.searched && d > LOOT.LEAVE)) containers.splice(i, 1); }
}
export const clearContainers = () => { containers.length = 0; };
