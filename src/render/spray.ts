// render/spray.ts — spray at the foot of a waterfall, by the pixel rules (render/artrules.ts; the showcase, with the
// rules switched on): puffs of mist that rise slowly and drift downstream, then shrink away (no fading), and droplets
// flung up and out of the churn (white core, the ramp's light, its main) that fall back. The falls are found by
// looking over the loaded fresh water round you now and then: a face is two neighbouring squares of fresh water whose
// levels differ by more than a cliff's slope (the GL water shader draws those as a falling sheet, render/gl/fpvgl.ts),
// its foot the lower one where the water doesn't fall on again. A fixed pool with a hard cap, as render/fx.ts.
import { P } from '../game/player';
import { chunkAt } from '../world/stream';
import { CM, CSH } from '../world/chunk';
import { abgr } from '../core/color';
import { CLIFF_SLOPE } from './cpu/fpv';
import { mistSprite } from './cpu/sprites';
import { FALL_RAMP, FW } from './artrules';
import type { Tex } from './gl/models';
import type { Shown } from './people';

export const SPRAY = {
  /** how far round you falls are looked for (world units), how often (seconds), at most how many feet spray */
  LOOK: 26, EVERY: .5, FEET: 6,
  /** the pool (a hard cap) */ BITS: 110,
  /** mist: puffs a second per foot (more for a taller fall, per unit of drop), how long one lives, how fast it rises
   *  and drifts downstream, its height on screen (world units) */
  MIST: 2.2, MIST_PER: .25, MIST_LIFE: 2.4, RISE: .4, DRIFT: .7, MIST_H: .85,
  /** droplets: a second per foot, per unit of drop; their life, the speed they're flung up at, gravity */
  DROPS: 6, DROPS_PER: 1.2, DROP_LIFE: .7, FLING: 4.2, G: 13,
};

interface Foot { x: number; y: number; z: number; dx: number; dy: number; drop: number; mist: number; drops: number }
interface Bit { on: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; life: number; max: number; tex: Tex; h: number; floor: number }
const bits: Bit[] = Array.from({ length: SPRAY.BITS }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0, max: 1, tex: null as unknown as Tex, h: 0, floor: 0 }));
let feet: Foot[] = [], since = 9, rr = 7;
const rnd = () => (rr = (rr * 16807) % 2147483647) / 2147483647;
const DOT = new Map<number, Tex>();
const dot = (c: number, n: number): Tex => { const k = c * 4 + n; let t = DOT.get(k); if (!t) { t = { w: n, h: n, px: new Uint32Array(n * n).fill(abgr(c)) }; DOT.set(k, t); } return t; };
function take() { let o = bits[0]; for (const b of bits) { if (!b.on) return b; if (b.life / b.max > o.life / o.max) o = b; } return o; }

/** fresh water's level at a square, or null (render/cpu/fpv.js: side 11 is fresh water, its top the level) */
function level(ix: number, iy: number): number | null {
  const ch = chunkAt(ix, iy); if (!ch) return null; const i = ((iy & CM) << CSH) | (ix & CM);
  return ch.side[i] === 11 ? ch.top[i] : null;
}
/** the feet of the falls round (x, y), nearest first */
function findFeet(x: number, y: number): Foot[] {
  const R = SPRAY.LOOK, x0 = Math.floor(x - R), y0 = Math.floor(y - R), n = 2 * R, lo = new Map<number, Foot>(), hi = new Set<number>();
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const ix = x0 + i, iy = y0 + j, a = level(ix, iy); if (a === null) continue;
    for (const [ox, oy] of [[1, 0], [0, 1]]) { const b = level(ix + ox, iy + oy); if (b === null || Math.abs(a - b) <= CLIFF_SLOPE) continue;
      const up = a > b, fx = up ? ix + ox : ix, fy = up ? iy + oy : iy, k = (fy - y0) * 4096 + (fx - x0), drop = Math.abs(a - b);
      hi.add(up ? (iy - y0) * 4096 + (ix - x0) : (iy + oy - y0) * 4096 + (ix + ox - x0));
      const f = lo.get(k), dx = up ? ox : -ox, dy = up ? oy : -oy;
      if (!f) lo.set(k, { x: fx + .5, y: fy + .5, z: Math.min(a, b), dx, dy, drop, mist: rnd(), drops: rnd() }); else { f.drop = Math.max(f.drop, drop); f.dx += dx; f.dy += dy; } } }
  const out: Foot[] = []; for (const [k, f] of lo) { if (hi.has(k)) continue; const l = Math.hypot(f.dx, f.dy) || 1; f.dx /= l; f.dy /= l; out.push(f); }
  return out.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, SPRAY.FEET);
}

/** each frame, while the art rules are on (dt seconds) */
export function tickSpray(dt: number) {
  since += dt; if (since >= SPRAY.EVERY) { since = 0; const old = feet; feet = findFeet(P.x, P.y);
    for (const f of feet) { const o = old.find(q => q.x === f.x && q.y === f.y); if (o) { f.mist = o.mist; f.drops = o.drops; } } }
  for (const f of feet) {
    f.mist -= dt * (SPRAY.MIST + SPRAY.MIST_PER * f.drop);
    while (f.mist < 0) { f.mist += 1; const b = take(), s = (rnd() - .5) * .9;
      Object.assign(b, { on: true, x: f.x - f.dy * s + f.dx * rnd() * .6, y: f.y + f.dx * s + f.dy * rnd() * .6, z: f.z - .15, vx: f.dx * SPRAY.DRIFT * (.6 + rnd() * .8), vy: f.dy * SPRAY.DRIFT * (.6 + rnd() * .8),
        vz: SPRAY.RISE * (.7 + rnd() * .6), g: 0, life: 0, max: SPRAY.MIST_LIFE * (.7 + rnd() * .6), tex: mistSprite((rnd() * 4) | 0), h: SPRAY.MIST_H * (.75 + rnd() * .5), floor: f.z - 1 }); }
    f.drops -= dt * (SPRAY.DROPS + SPRAY.DROPS_PER * f.drop);
    while (f.drops < 0) { f.drops += 1; const b = take(), s = (rnd() - .5) * .9, a = (rnd() - .5) * 1.8, sp = 1 + rnd() * 1.6, ca = Math.cos(a), sa = Math.sin(a), t = rnd();
      Object.assign(b, { on: true, x: f.x - f.dy * s, y: f.y + f.dx * s, z: f.z, vx: (f.dx * ca - f.dy * sa) * sp, vy: (f.dy * ca + f.dx * sa) * sp, vz: SPRAY.FLING * (.6 + rnd() * .6),
        g: SPRAY.G, life: 0, max: SPRAY.DROP_LIFE * (.7 + rnd() * .6), tex: dot(t < .25 ? FALL_RAMP[FW.WHITE] : t < .7 ? FALL_RAMP[FW.PALE] : FALL_RAMP[FW.LIGHT], t < .25 ? 2 : 1), h: t < .25 ? .09 : .05, floor: f.z }); }
  }
  for (const b of bits) { if (!b.on) continue; b.life += dt; if (b.life >= b.max) { b.on = false; continue; }
    b.vz -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.z < b.floor) b.on = false; } // (a droplet back in the water is gone)
}
/** what to draw (render/people.ts): puffs and droplets shrink away at the end rather than fade */
export function sprayShown(): Shown[] {
  const out: Shown[] = [];
  for (const b of bits) { if (!b.on) continue; const k = b.life / b.max, s = k > .55 ? 1 - (k - .55) / .45 : b.g ? 1 : Math.min(1, .5 + k * 2);
    if (s > .08) out.push({ x: b.x, y: b.y, z: b.z, tex: b.tex, h: b.h * s }); }
  return out;
}
/** everything off (the rules switched off, a new view) */
export function clearSpray() { for (const b of bits) b.on = false; feet = []; since = 9; }
