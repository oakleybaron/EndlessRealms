// game/market.ts — trade in every settlement (docs/DESIGN.md, trade): in any place you stand in, the use button opens
// its market (ui/market.ts). Its merchant buys anything you carry, paying a share of its worth that grows with the
// place's size, and sells what a place that size would have (bread on a farm; arms and mail in a town; the best of it
// in a city), stock new each day. Haggling (skill, wits) moves both prices your way and grows as you trade. A town's
// or a city's market has its stable too (game/horse.ts). Rules only.
import { mulberry32 } from '../core/math';
import { dX } from '../world/shape';
import { nearSettlements } from '../world/settlements';
import { placeName } from '../world/names';
import { daytime } from '../world/daytime';
import { P } from './player';
import { hero, useSkill, stat } from './hero';
import { stow } from './pack';
import { itemValue, makeItem, rollGrade, itemName, def } from './items';
import type { Item } from './items';
import { changed } from './state';
import { actSource, ACT } from './acts';
import { goodwill } from './horse';
import { nudge, STANDING } from './standing';

type Tier = 'farm' | 'hamlet' | 'village' | 'town' | 'city';
/** a place you can trade in: the settlement's id, size and name, where it is */
export interface Place { id: number; tier: Tier; name: string; x: number; y: number; capital: boolean; /** its anchor (world/settlements.ts) */ ax: number; ay: number }
/** what a merchant pays (a share of a thing's worth, by the place's size) and asks (times its worth); how much each
 *  level of haggling and each point of wits over 3 moves both your way, and at most; what each size sells: [id, how
 *  many, at most] lines, and its best grade; how near a place's middle counts as in it (at least, and its reach's share) */
export const MARKET = {
  SELL: { farm: .3, hamlet: .35, village: .4, town: .45, city: .5 } as Record<Tier, number>, BUY: 1.3,
  HAGGLE: .02, WITS: .01, HAGGLE_MAX: .25,
  STOCK: {
    farm: [['bread', 4, 8], ['wolf-meat', 0, 3], ['leather-belt', 0, 1]],
    hamlet: [['bread', 4, 10], ['hatchet', 0, 1], ['leather-cap', 0, 1], ['boots', 0, 1], ['satchel', 0, 1]],
    village: [['bread', 6, 10], ['hatchet', 1, 1], ['leather-cap', 0, 1], ['boots', 1, 1], ['padded-jack', 0, 1], ['buckler', 0, 1], ['travelling-cloak', 0, 1], ['leather-belt', 0, 1], ['satchel', 0, 1], ['leather-gloves', 0, 1]],
    town: [['bread', 8, 10], ['arming-sword', 1, 2], ['hatchet', 0, 1], ['round-shield', 1, 1], ['buckler', 0, 1], ['iron-helm', 0, 1], ['leather-cap', 1, 1], ['padded-jack', 1, 1], ['mail-shirt', 0, 1],
      ['leather-gloves', 1, 1], ['riding-boots', 0, 1], ['boots', 1, 1], ['travelling-cloak', 1, 1], ['rucksack', 0, 1], ['satchel', 1, 1], ['copper-ring', 0, 1]],
    city: [['bread', 10, 10], ['arming-sword', 1, 2], ['falchion', 1, 1], ['round-shield', 1, 2], ['iron-helm', 1, 1], ['mail-shirt', 1, 1], ['padded-jack', 1, 1], ['leather-gloves', 1, 1],
      ['riding-boots', 1, 1], ['travelling-cloak', 1, 1], ['rucksack', 1, 1], ['copper-ring', 0, 1], ['silver-pendant', 0, 1]],
  } as Record<Tier, [string, number, number][]>,
  BEST: { farm: 1, hamlet: 1, village: 1, town: 2, city: 3 } as Record<Tier, number>,
  IN: { MIN: 40, SHARE: .5 },
};
/** the settlement you're standing in, if any */
export function placeHere(): Place | null {
  for (const st of nearSettlements(P.x - 60, P.y - 60, P.x + 60, P.y + 60)) if (Math.hypot(dX(st.x - P.x), st.y - P.y) < Math.max(MARKET.IN.MIN, (st.ext ?? 80) * MARKET.IN.SHARE))
    return { id: st.id, tier: st.tier, name: placeName(st.id, st.tier), x: st.x, y: st.y, capital: !!st.city && st.city.type === 'capital', ax: st.ax, ay: st.ay };
  return null;
}
/** how far haggling moves a price your way */
export const haggle = () => { const h = hero(); return Math.min(MARKET.HAGGLE_MAX, h.skills.haggling.level * MARKET.HAGGLE + (stat(h, 'wits') - 3) * MARKET.WITS); };
/** what the merchant pays for a stack, and asks for one (a place that thinks less of you, game/horse.ts goodwill,
 *  pays less and asks more: a point a percent) */
export const sellPrice = (it: Item, p: Place) => Math.max(it.n ? 1 : 0, Math.floor(itemValue(it) * MARKET.SELL[p.tier] * (1 + haggle()) * (1 + goodwill(p.id) / 100)));
export const buyPrice = (it: Item, p: Place) => Math.max(1, Math.ceil(itemValue(it) * MARKET.BUY * (1 - haggle()) * (1 - goodwill(p.id) / 100)));

/** today's stock at a place: lines rolled from the place and the day, each with how many are left (none: sold out
 *  today; the line keeps its place in the list) */
const sold = new Map<string, number[]>();
export function wares(p: Place): Item[] {
  const rng = mulberry32((p.id * 7919 + daytime.day * 104729 + 13) >>> 0), out: Item[] = [], gone = sold.get(`${p.id}:${daytime.day}`) ?? [];
  for (const [id, lo, hi] of MARKET.STOCK[p.tier]) { const n = lo + Math.floor(rng() * (hi - lo + 1));
    if (id === 'bread' || id === 'wolf-meat') { if (n) out.push(makeItem(id, 1, n)); continue; }
    for (let k = 0; k < n; k++) out.push(makeItem(id, Math.min(MARKET.BEST[p.tier], Math.max(1, rollGrade(rng(), p.tier === 'city' ? .05 : 0))))); }
  return out.map((it, k) => ({ ...it, n: Math.max(0, it.n - (gone[k] ?? 0)) }));
}
const used = (t: number) => useSkill('haggling', t, 1);

/** sells pack square i (the whole stack); returns what happened */
export function sell(p: Place, i: number, t: number): string {
  const h = hero(), it = h.pack[i]; if (!it) return 'Nothing there'; if (!def(it).value) return 'That isn’t yours to sell';
  const g = sellPrice(it, p); h.pack[i] = null; h.gold += g; used(t); nudge(p.id, STANDING.TRADE); changed('hero');
  return `Sold ${itemName(it).toLowerCase()}${it.n > 1 ? ` ×${it.n}` : ''} for ${g} gold`;
}
/** buys one from line k of the stock; returns what happened */
export function buy(p: Place, k: number, t: number): string {
  const h = hero(), it = wares(p)[k]; if (!it || !it.n) return 'Sold out';
  const one = { ...it, n: 1 }, g = buyPrice(one, p); if (h.gold < g) return `You need ${g} gold`;
  if (stow(h, one)) return 'No room in your pack';
  h.gold -= g; used(t); nudge(p.id, STANDING.TRADE); const key = `${p.id}:${daytime.day}`, gone = sold.get(key) ?? []; gone[k] = (gone[k] ?? 0) + 1; sold.set(key, gone);
  changed('hero'); return `Bought ${itemName(one).toLowerCase()} for ${g} gold`;
}

/** the use button in a settlement opens its market (ui/market.ts sets `open`) */
export const marketHooks: { open?: (p: Place) => void } = {};
actSource(ACT.MARKET, () => { if (!marketHooks.open) return null; const p = placeHere(); return p && { label: `Trade in ${p.name}`, run: () => marketHooks.open!(p) }; });
