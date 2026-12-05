// game/ground.ts — ground that matters (docs/DESIGN.md, traversal): how the ground under you changes your pace, on
// foot and on a horse. Roads are quick (a horse most of all); woods, snow, sand and marsh are slow (a horse slowest in
// woods and marsh). Read from the chunk you stand on (its square's kind: world/chunkgen.ts side codes), the trees
// round you, and the terrain's marsh. Rules only: game/player.js multiplies its speed by P.pace.
import { CSH, CM } from '../world/chunk';
import { chunks, ck } from '../world/stream';
import { height, gMARSH } from '../world/terrain';
import { dX } from '../world/shape';
import { P } from './player';
import { travel, STABLE } from './horse';
import { weather } from '../world/weather';
declare const __SHOWCASE__: boolean;

/** pace on each kind of ground: [on foot, on a horse] */
export const GROUND = { ROAD: [1.15, 1.25], WOODS: [.85, .55], SNOW: [.75, .6], SAND: [.9, .8], MARSH: [.7, .45], OPEN: [1, 1],
  /** trees within WOOD_R that make it woods */ WOOD_N: 3, WOOD_R: 4.5,
  /** how much slower in full rain (world/weather.ts) */ RAIN: .1 } as const;
export type Ground = 'ROAD' | 'WOODS' | 'SNOW' | 'SAND' | 'MARSH' | 'OPEN';
/** what kind of ground (x, y) is */
export function groundKind(x: number, y: number): Ground {
  const ix = Math.floor(x), iy = Math.floor(y), ch = chunks.get(ck(ix >> CSH, iy >> CSH)); if (!ch) return 'OPEN';
  const sd = ch.side[((iy & CM) << CSH) | (ix & CM)];
  if (sd === 2) return 'ROAD'; if (sd === 4) return 'SNOW';
  if (__SHOWCASE__) { height(x, y); if (gMARSH > .3) return 'MARSH'; }
  let n = 0; const R = GROUND.WOOD_R;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = chunks.get(ck((ix >> CSH) + i, (iy >> CSH) + j)); if (!c) continue; const T = c.trees;
    for (let k = 0; k < T.length; k += 7) { const dx = dX(T[k] - x), dy = T[k + 1] - y; if (dx * dx + dy * dy < R * R && ++n >= GROUND.WOOD_N) return 'WOODS'; } }
  return sd === 3 ? 'SAND' : 'OPEN';
}
let next = 0, kind: Ground = 'OPEN';
/** each frame in first person (t the clock): your pace from the ground (looked at a few times a second) and your horse */
export function tickPace(t: number) {
  if (t >= next) { next = t + .25; kind = groundKind(P.x, P.y); }
  const riding = travel().riding; P.pace = GROUND[kind][riding ? 1 : 0] * (riding ? STABLE.PACE : 1) * (1 - GROUND.RAIN * weather.rain); // (rain: mud underfoot)
}
export const groundHere = () => kind;
