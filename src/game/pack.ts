// game/pack.ts — moving your things about (game/items.ts, game/hero.ts): into the pack (topping up stacks first),
// onto you and off again, eaten, dropped; and how heavy it all is. Too heavy and you can't run; far too heavy and you
// trudge (game/player.js reads P.burden, which game/combat.ts sets each frame). Rules only.
import { PACK, packSlots, fitPack, stat, maxHp } from './hero';
import type { Hero } from './hero';
import { EQUIP_SLOTS, def, sameKind, stackOf, itemWeight } from './items';
import type { EquipSlot, Item } from './items';
import { changed } from './state';

/** how much you can carry before it slows you (kilograms) */
export const carryLimit = (h: Hero) => PACK.CARRY + stat(h, 'might') * PACK.CARRY_MIGHT + stat(h, 'grit') * PACK.CARRY_GRIT
  + (h.equip.belt ? def(h.equip.belt).carry ?? 0 : 0) + (h.equip.back ? def(h.equip.back).carry ?? 0 : 0);
/** what you carry, worn and packed */
export const load = (h: Hero) => h.pack.reduce((s, it) => s + (it ? itemWeight(it) : 0), 0) + EQUIP_SLOTS.reduce((s, sl) => s + (h.equip[sl] ? itemWeight(h.equip[sl]!) : 0), 0);
/** 0 fine, 1 heavy (no running), 2 overloaded (slow) */
export const burden = (h: Hero) => { const r = load(h) / carryLimit(h); return r <= PACK.HEAVY ? 0 : r <= PACK.OVER ? 1 : 2; };
const count = (h: Hero) => h.pack.filter(Boolean).length;

/** puts what it can of `it` in the pack (coins in the purse); returns how many didn't fit */
export function stow(h: Hero, it: Item): number {
  if (def(it).coin) { h.gold += it.n; changed('hero'); return 0; }
  let left = it.n;
  for (const p of h.pack) { if (!left) break; if (p && sameKind(p, it) && p.n < stackOf(p)) { const k = Math.min(left, stackOf(p) - p.n); p.n += k; left -= k; } }
  while (left > 0) { const i = h.pack.indexOf(null); if (i < 0) break; const k = Math.min(left, stackOf(it)); h.pack[i] = { ...it, n: k }; left -= k; }
  if (left < it.n) changed('hero'); return left;
}
/** where a thing would go on you (a ring: the free finger, else the first) */
export function slotFor(h: Hero, it: Item): EquipSlot | null {
  const w = def(it).wear; if (!w) return null; return w === 'ring' ? (h.equip.ring1 && !h.equip.ring2 ? 'ring2' : 'ring1') : w;
}
/** wears the thing in pack square i; what you wore there takes its square. Returns why not, if it can't be done */
export function wear(h: Hero, i: number): string | null {
  const it = h.pack[i]; if (!it) return 'Nothing there'; const sl = slotFor(h, it); if (!sl) return "That isn't worn";
  const old = h.equip[sl] ?? null; h.equip[sl] = it; h.pack[i] = old;
  if (count(h) > packSlots(h)) { h.equip[sl] = old ?? undefined; if (!old) delete h.equip[sl]; h.pack[i] = it; return "Your things won't all fit in that"; }
  fitPack(h); changed('hero'); return null;
}
/** takes off what's worn in a slot, into the pack */
export function takeOff(h: Hero, sl: EquipSlot): string | null {
  const it = h.equip[sl]; if (!it) return 'Nothing there'; delete h.equip[sl];
  if (count(h) + 1 > packSlots(h)) { h.equip[sl] = it; return 'No room in your pack'; }
  fitPack(h); h.pack[h.pack.indexOf(null)] = it; changed('hero'); return null;
}
/** eats one of the food in pack square i */
export function eat(h: Hero, i: number): string | null {
  const it = h.pack[i]; if (!it || !def(it).heal) return "You can't eat that";
  h.hp = Math.min(maxHp(h), h.hp + def(it).heal!); if (--it.n <= 0) h.pack[i] = null; changed('hero'); return null;
}
/** takes the whole stack out of pack square i (to be dropped: game/loot.ts makes a bundle of it) */
export function takeOut(h: Hero, i: number): Item | null { const it = h.pack[i]; if (!it) return null; h.pack[i] = null; changed('hero'); return it; }
