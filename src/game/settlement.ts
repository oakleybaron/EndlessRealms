// game/settlement.ts — founding (and, until the first building, moving) the player's settlement.
// Rules only: callers pass a spot, get a verdict or a state change. See docs/DESIGN.md for the numbers.
import { game, changed } from './state';
import { dX, wrapX } from '../world/shape';
import { groundInfo } from '../world/water';
import { nearSettlements, roadsNear, roadDist } from '../world/settlements';
import { chunkAt } from '../world/stream';
import { TREE_STRIDE, BLD_STRIDE } from '../world/chunk';
import { startEconomy, ECON } from './economy';

/** first claim: a circle about 40 squares across (it grows with the people, game/economy.ts) */
export const CLAIM_RADIUS = ECON.claim;
/** keep this far from the centre of any generated village or farm */
export const NEIGHBOUR_DISTANCE = 100;
const MAX_SLOPE = 2.2, MAX_HEIGHT = 46, TREE_CLEAR = 2.2;

export interface Verdict { ok: boolean; reason?: string }

/** Can a settlement be founded with its banner on this grid square? */
export function foundingCheck(ix: number, iy: number): Verdict {
  const x = ix + .5, y = iy + .5, g = groundInfo(x, y), h = g.h;
  if (g.wet || h < .4) return { ok: false, reason: 'You can’t plant a banner in water.' };
  if (h > MAX_HEIGHT) return { ok: false, reason: 'Too high up the mountain.' };
  let lo = h, hi = h;
  for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) {
    const gq = groundInfo(x + dx, y + dy), q = gq.h; if (gq.wet || q < .2) return { ok: false, reason: 'Too close to the water’s edge.' };
    lo = Math.min(lo, q); hi = Math.max(hi, q);
  }
  if (hi - lo > MAX_SLOPE) return { ok: false, reason: 'The ground is too steep here.' };
  for (const st of nearSettlements(x - NEIGHBOUR_DISTANCE, y - NEIGHBOUR_DISTANCE, x + NEIGHBOUR_DISTANCE, y + NEIGHBOUR_DISTANCE)) // (their fields reach the rectangle)
    if (Math.hypot(st.x - x, st.y - y) < Math.max(NEIGHBOUR_DISTANCE, st.rf + 25)) return { ok: false, reason: `Too close to a neighbouring ${st.tier || (st.village ? 'village' : 'farm')}.` };
  // trees: only known once the chunks are loaded
  for (const [ox, oy] of [[0, 0], [-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    const ch = chunkAt(Math.floor(x + ox), Math.floor(y + oy));
    if (!ch) return { ok: false, reason: 'Still exploring this area…' };
  }
  const seen = new Set<object>();
  for (const [ox, oy] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    const ch = chunkAt(Math.floor(x + ox), Math.floor(y + oy))!; if (seen.has(ch)) continue; seen.add(ch);
    const T = ch.trees;
    for (let i = 0; i < T.length; i += TREE_STRIDE) if (Math.hypot(dX(T[i] - x), T[i + 1] - y) < TREE_CLEAR + T[i + 5] * .3) return { ok: false, reason: 'A tree is in the way.' };
    // buildings and roads of the generated world
    const B = ch.bld; for (let i = 0; i < B.length; i += BLD_STRIDE) if (Math.hypot(dX(B[i] - x), B[i + 1] - y) < 8) return { ok: false, reason: 'Too close to a building.' };
  }
  if (roadDist(roadsNear(x - 4, y - 4, x + 4, y + 4), x, y) < 2.5) return { ok: false, reason: 'That’s a road.' };
  return { ok: true };
}

export const canMove = () => !!game.settlement && !game.settlement.locked;

export function foundSettlement(ix: number, iy: number): Verdict {
  if (game.settlement && game.settlement.locked) return { ok: false, reason: 'Your settlement is already established.' };
  const v = foundingCheck(ix, iy); if (!v.ok) return v;
  const moved = !!game.settlement;
  game.settlement = { cell: [wrapX(ix), iy], // on a round world, the banner's one copy (world/shape.ts)
    radius: game.settlement?.radius || CLAIM_RADIUS, level: 1, locked: false, foundedAt: game.settlement?.foundedAt || new Date().toISOString() };
  startEconomy();
  changed(moved ? 'settlement-moved' : 'settlement-founded');
  return { ok: true };
}
