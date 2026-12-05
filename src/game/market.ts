// game/market.ts — trade (docs/DESIGN.md, trade; places to talk): each merchant deals in their own trade (game/folk.ts
// says who stands where: a butcher at a stall, the smith at the smithy, folk in a small place), selling their trade's
// goods (more and better in a bigger place; stock new each day) and buying only goods of their trade (a pedlar buys
// anything, for less), paying a share of its worth that grows with the place's size. Haggling (skill, wits) moves both
// prices your way and grows as you trade. ui/market.ts is the counter. Rules only.
import { mulberry32 } from '../core/math';
import { dX } from '../world/shape';
import { nearSettlements } from '../world/settlements';
import { placeName } from '../world/names';
import { daytime } from '../world/daytime';
import { P } from './player';
import { hero, useSkill, stat } from './hero';
import { stow } from './pack';
import { itemValue, makeItem, rollGrade, itemName, def, goodsOf, ITEMS } from './items';
import type { Item, Goods } from './items';
import { changed } from './state';
import { goodwill } from './horse';
import { nudge, STANDING } from './standing';

type Tier = 'farm' | 'hamlet' | 'village' | 'town' | 'city';
/** a place you can trade in: the settlement's id, size and name, where it is */
export interface Place { id: number; tier: Tier; name: string; x: number; y: number; capital: boolean; /** its anchor (world/settlements.ts) */ ax: number; ay: number }
/** who deals in what (docs/DESIGN.md, places to talk; the director: merchants trade only their own goods, as in
 *  Skyrim): a stall's trade, the smith's, the innkeeper's, and folk's (anyone in a farm, a hamlet or a village sells
 *  what their household has). Each sells [item, how many, at most, from what size of place] and buys goods
 *  (game/items.ts GOODS), or a pedlar anything at all, for PEDLAR of the price */
export type Trade = 'butcher' | 'baker' | 'clothier' | 'tanner' | 'jeweller' | 'pedlar' | 'smith' | 'innkeeper' | 'folk';
export const TRADES: Record<Trade, { sells: [string, number, number, Tier?][]; buys: Goods[] | 'all' }> = {
  butcher: { sells: [['wolf-meat', 3, 8], ['salt-pork', 2, 6]], buys: ['meat', 'hides'] },
  baker: { sells: [['bread', 6, 10], ['honey-cake', 1, 4]], buys: ['bread'] },
  clothier: { sells: [['leather-cap', 1, 1], ['padded-jack', 1, 1], ['leather-gloves', 0, 1], ['boots', 1, 1], ['riding-boots', 0, 1, 'town'], ['travelling-cloak', 1, 1]], buys: ['clothes'] },
  tanner: { sells: [['leather-belt', 1, 1], ['satchel', 0, 1], ['rucksack', 0, 1, 'town'], ['leather-gloves', 0, 1]], buys: ['hides', 'leather'] },
  jeweller: { sells: [['copper-ring', 1, 2], ['silver-pendant', 0, 1]], buys: ['jewels'] },
  pedlar: { sells: [['bread', 2, 4], ['leather-belt', 0, 1], ['satchel', 0, 1], ['copper-ring', 0, 1], ['hatchet', 0, 1]], buys: 'all' },
  smith: { sells: [['hatchet', 1, 1], ['buckler', 0, 1], ['round-shield', 0, 1, 'village'], ['arming-sword', 1, 2, 'town'], ['iron-helm', 0, 1, 'town'], ['mail-shirt', 0, 1, 'town'], ['falchion', 0, 1, 'city']], buys: ['arms', 'armour'] },
  innkeeper: { sells: [['bread', 4, 8], ['salt-pork', 1, 4], ['honey-cake', 0, 2]], buys: ['meat', 'bread'] },
  folk: { sells: [['bread', 1, 4], ['wolf-meat', 0, 3], ['salt-pork', 0, 2], ['leather-belt', 0, 1], ['wolf-pelt', 0, 1]], buys: ['meat', 'bread', 'hides'] },
};
const RANK: Record<Tier, number> = { farm: 0, hamlet: 1, village: 2, town: 3, city: 4 };
/** what a merchant pays (a share of a thing's worth, by the place's size) and asks (times its worth); a pedlar's share
 *  of that; how much each level of haggling and each point of wits over 3 moves both your way, and at most; the best
 *  grade each size sells; how near a place's middle counts as in it (at least, and its reach's share) */
export const MARKET = {
  SELL: { farm: .3, hamlet: .35, village: .4, town: .45, city: .5 } as Record<Tier, number>, BUY: 1.3, PEDLAR: .6,
  HAGGLE: .02, WITS: .01, HAGGLE_MAX: .25,
  BEST: { farm: 1, hamlet: 1, village: 1, town: 2, city: 3 } as Record<Tier, number>,
  IN: { MIN: 40, SHARE: .5 },
};
/** whether a trade will buy a thing (nothing worthless, nothing outside its trade) */
export function buysIt(trade: Trade, it: Item): boolean { const b = TRADES[trade].buys, g = goodsOf(it.id); return !!def(it).value && (b === 'all' || (!!g && b.includes(g))); }
/** a settlement as a place to trade in */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const placeOf = (st: any): Place => ({ id: st.id, tier: st.tier, name: placeName(st.id, st.tier), x: st.x, y: st.y, capital: !!st.city && st.city.type === 'capital', ax: st.ax, ay: st.ay });
/** the settlement you're standing in, if any */
export function placeHere(): Place | null {
  for (const st of nearSettlements(P.x - 60, P.y - 60, P.x + 60, P.y + 60)) if (Math.hypot(dX(st.x - P.x), st.y - P.y) < Math.max(MARKET.IN.MIN, (st.ext ?? 80) * MARKET.IN.SHARE)) return placeOf(st);
  return null;
}
/** how far haggling moves a price your way */
export const haggle = () => { const h = hero(); return Math.min(MARKET.HAGGLE_MAX, h.skills.haggling.level * MARKET.HAGGLE + (stat(h, 'wits') - 3) * MARKET.WITS); };
/** what the merchant pays for a stack, and asks for one (a place that thinks less of you, game/horse.ts goodwill,
 *  pays less and asks more: a point a percent) */
export const sellPrice = (it: Item, p: Place, trade: Trade = 'folk') => Math.max(it.n ? 1 : 0, Math.floor(itemValue(it) * MARKET.SELL[p.tier] * (TRADES[trade].buys === 'all' ? MARKET.PEDLAR : 1) * (1 + haggle()) * (1 + goodwill(p.id) / 100)));
export const buyPrice = (it: Item, p: Place) => Math.max(1, Math.ceil(itemValue(it) * MARKET.BUY * (1 - haggle()) * (1 - goodwill(p.id) / 100)));

/** today's stock at someone's counter (who: their id, game/folk.ts): lines rolled from them and the day, each with
 *  how many are left (none: sold out today; the line keeps its place in the list) */
const sold = new Map<string, number[]>();
export function wares(p: Place, trade: Trade, who: number): Item[] {
  const rng = mulberry32((who * 7919 + daytime.day * 104729 + 13) >>> 0), out: Item[] = [], gone = sold.get(`${who}:${daytime.day}`) ?? [];
  for (const [id, lo, hi, from] of TRADES[trade].sells) { if (from && RANK[p.tier] < RANK[from]) continue; const n = lo + Math.floor(rng() * (hi - lo + 1)), D = ITEMS[id];
    if (D.stack) { if (n) out.push(makeItem(id, 1, n)); continue; }
    for (let k = 0; k < n; k++) out.push(makeItem(id, D.graded ? Math.min(MARKET.BEST[p.tier], Math.max(1, rollGrade(rng(), p.tier === 'city' ? .05 : 0))) : 1)); }
  return out.map((it, k) => ({ ...it, n: Math.max(0, it.n - (gone[k] ?? 0)) }));
}
const used = (t: number) => useSkill('haggling', t, 1);

/** sells pack square i (the whole stack) to a trade; returns what happened */
export function sell(p: Place, trade: Trade, i: number, t: number): string {
  const h = hero(), it = h.pack[i]; if (!it) return 'Nothing there'; if (!def(it).value) return 'That isn’t yours to sell';
  if (!buysIt(trade, it)) return 'That’s not their trade';
  const g = sellPrice(it, p, trade); h.pack[i] = null; h.gold += g; used(t); nudge(p.id, STANDING.TRADE); changed('hero');
  return `Sold ${itemName(it).toLowerCase()}${it.n > 1 ? ` ×${it.n}` : ''} for ${g} gold`;
}
/** buys one from line k of someone's stock; returns what happened */
export function buy(p: Place, trade: Trade, who: number, k: number, t: number): string {
  const h = hero(), it = wares(p, trade, who)[k]; if (!it || !it.n) return 'Sold out';
  const one = { ...it, n: 1 }, g = buyPrice(one, p); if (h.gold < g) return `You need ${g} gold`;
  if (stow(h, one)) return 'No room in your pack';
  h.gold -= g; used(t); nudge(p.id, STANDING.TRADE); const key = `${who}:${daytime.day}`, gone = sold.get(key) ?? []; gone[k] = (gone[k] ?? 0) + 1; sold.set(key, gone);
  changed('hero'); return `Bought ${itemName(one).toLowerCase()} for ${g} gold`;
}
