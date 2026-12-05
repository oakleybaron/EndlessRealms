// game/rest.ts — resting and your own place (docs/DESIGN.md, the MVP's loop): a bed at an inn in a village, a town or
// a city (its market's Inn: ui/market.ts) sleeps you to the morning and you wake rested; and at your own settlement's
// banner the use button pays the gold you carry into its treasury (game/economy.ts: what building costs). Rules only.
import { advanceHours, hourNow } from '../world/daytime';
import { P } from './player';
import { hero, maxHp, maxStamina } from './hero';
import { game, changed, atSettlement } from './state';
import { actSource, ACT } from './acts';
import type { Place } from './market';

/** a bed's price by the place's size; the hour you wake; how near the banner pays in */
export const REST = { BED: { hamlet: 2, village: 3, town: 5, city: 8 } as Record<string, number>, WAKE: 7, BANNER: 6 };
export const hasInn = (p: Place) => p.tier in REST.BED;
/** sleeps the night at the inn: the clock to the next morning, health and stamina full; why not, if not */
export function sleepAtInn(p: Place): string | null {
  const h = hero(), g = REST.BED[p.tier]; if (!g) return 'There’s no inn here'; if (h.gold < g) return `A bed costs ${g} gold`;
  h.gold -= g; const now = hourNow(); advanceHours(((REST.WAKE - now) % 24 + 24) % 24 || 24); h.hp = maxHp(h); h.stamina = maxStamina(h); changed('hero'); return null;
}
actSource(ACT.MARKET + 1, () => {
  const S = game.settlement, h = hero(); if (!S || !h.gold) return null;
  const d = Math.hypot(atSettlement(P.x) - (S.cell[0] + .5), P.y - (S.cell[1] + .5)); if (d > REST.BANNER) return null;
  return { label: `Pay ${h.gold} gold into the treasury`, run: () => { game.resources.gold = (game.resources.gold ?? 0) + h.gold; h.gold = 0; changed('resources'); changed('hero'); } };
});
