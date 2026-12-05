// game/standing.ts — what places think of you (docs/DESIGN.md, standing): a number per place, saved with your travel
// (game/horse.ts Travel.goodwill). It falls when you lose a horse hired there; it rises when you clear a lair that
// troubled it (every place within STANDING.NEAR of the lair) and a little each time you trade there. Its market's
// prices follow it (game/market.ts), the market says how they see you, and a place pays a bounty for a lair cleared
// near it, collected at its market. Rules only.
import { clamp } from '../core/math';
import { dX } from '../world/shape';
import { anchorsIn } from '../world/roads';
import type { Lair } from '../world/lairs';
import { travel } from './horse';
import { hero } from './hero';
import { changed } from './state';

/** how near a lair a place must be to care; what clearing one, and each trade, adds; its bounds; gold a point of a
 *  lair's danger fetches as a bounty */
export const STANDING = { NEAR: 1200, CLEAR: 8, TRADE: .5, MAX: 25, MIN: -50, BOUNTY: 10 };
export const standing = (id: number) => travel().goodwill[id] ?? 0;
export function nudge(id: number, n: number) { const G = travel().goodwill; G[id] = clamp((G[id] ?? 0) + n, STANDING.MIN, STANDING.MAX); if (Math.abs(G[id]) < .01) delete G[id]; }
/** a lair cleared: the places near it think better of you, and owe you a bounty */
export function lairCleared(l: Lair) {
  const R = STANDING.NEAR, T = travel();
  for (const a of anchorsIn(l.x - R, l.y - R, l.x + R, l.y + R, 1)) { if (Math.hypot(dX(a.x - l.x), a.y - l.y) > R) continue;
    nudge(a.id, STANDING.CLEAR); T.bounty[a.id] = (T.bounty[a.id] ?? 0) + l.danger * STANDING.BOUNTY; }
  changed('hero');
}
/** at a place's market: the bounty it owes you, paid (how much) */
export function collectBounty(id: number): number {
  const T = travel(), n = Math.round(T.bounty[id] ?? 0); if (!n) return 0; delete T.bounty[id]; hero().gold += n; changed('hero'); return n;
}
/** how a place sees you, in words */
export function standingWords(n: number): string {
  return n >= 18 ? 'They count you a friend here: the best prices' : n >= 6 ? 'They think well of you here' : n <= -20 ? 'They want nothing to do with you here' : n < 0 ? 'They remember what you owe them: prices here are worse' : '';
}
