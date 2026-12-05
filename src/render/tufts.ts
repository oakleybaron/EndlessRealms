// render/tufts.ts — grass tufts and the small things on the ground (both renderers draw what this lists): round the
// camera in first person, or round the close view's focus. On a jittered grid; none on paths, snow, cliffs, buildings
// or ground drawn as rock; the kind by the ground's colour (render/cpu/twice.ts tuftTwice draws them: 0–2 grass, 3 dune
// grass, 4 heather; ground clutter: 5 pebbles, 6 twigs, 7 mushrooms, 8 flowers). Far off they thin out and shrink, so
// there's no edge where grass pops in: full within FULL, under a third as many at REACH, growing from small over the
// outer band; past NEAR a coarser grid with fewer, bigger tufts keeps the count down.
import { h32 } from '../core/noise';
import { ringCell } from '../world/shape';
import { CM, CSH } from '../world/chunk';
import { chunkAt, gndAt, groundAt } from '../world/stream';

/** reach (first person), where they start to thin, the grid, the share of cells with a tuft, with ground clutter;
 *  how steep counts as rock (as the renderers draw it); sizes (world units) by kind */
export const TUFT = __SHOWCASE__ ? { REACH: 56, FULL: 20, CG: .8, KEEP: .42, CLUTTER: .07, GROW: .55, CLIFF: 1.6, H: [.28, .28, .28, .7, .4, .12, .08, .18, .3],
    /** past NEAR a coarser grid (FAR_CG) carries fewer, bigger tufts (FAR_K their size, FAR_KEEP their share of cells) */ NEAR: 22, FAR_CG: 1.6, FAR_K: 1.35, FAR_KEEP: .62 }
  : { REACH: 17, FULL: 17, CG: .8, KEEP: .42, CLUTTER: 0, GROW: 0, CLIFF: 1.6, H: [.28, .28, .28, .7, .4, .12, .08, .18, .3], NEAR: 17, FAR_CG: 1.6, FAR_K: 1, FAR_KEEP: 0 }; // (the game: as before, until the director takes it)
declare const __SHOWCASE__: boolean;
const sm = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export interface Tuft { x: number; y: number; z: number; h: number; cls: number; /** its variant, 0–3 (the GL view uses three) */ v: number; d: number; sx: number }
/** the tufts and clutter to draw: round (ox, oy) within R (the close view) or in front of the camera within REACH
 *  (forward distance d); camera at (cx, cy) facing (fx, fy), right (rx, ry), focal f, screen width W */
export function tuftsAround(ox: number, oy: number, R: number, close: boolean, cx: number, cy: number, fx: number, fy: number, rx: number, ry: number, f: number, W: number, cliff = TUFT.CLIFF): Tuft[] {
  const out: Tuft[] = [], RR = close ? R : TUFT.REACH; if (RR <= 0) return out;
  // two rings: near, the fine grid; further (first person only), a coarser one with fewer, bigger tufts
  const rings: [number, number, number, number, number, number][] = close || TUFT.REACH <= TUFT.NEAR ? [[TUFT.CG, 0, RR, TUFT.KEEP, 1, 70]] : [[TUFT.CG, 0, TUFT.NEAR, TUFT.KEEP, 1, 70], [TUFT.FAR_CG, TUFT.NEAR, RR, TUFT.FAR_KEEP, TUFT.FAR_K, 90]];
  for (const [CG, R0, R1, KEEP, K, S] of rings)
  for (let gy = Math.floor((oy - R1) / CG); gy <= Math.floor((oy + R1) / CG); gy++) for (let gx = Math.floor((ox - R1) / CG); gx <= Math.floor((ox + R1) / CG); gx++) {
    const hx = ringCell(gx, CG), hp = h32(hx, gy, S), hc = TUFT.CLUTTER ? h32(hx, gy, S + 4) : 1; if (hp > KEEP && hc >= TUFT.CLUTTER) continue;
    const wx = (gx + .1 + .8 * h32(hx, gy, S + 1)) * CG, wy = (gy + .1 + .8 * h32(hx, gy, S + 2)) * CG, dx = wx - cx, dy = wy - cy, d = dx * fx + dy * fy; if (d < 1.1) continue;
    if (close ? (wx - ox) ** 2 + (wy - oy) ** 2 > R * R : d > R1 || d < R0) continue;
    const far = close || TUFT.FULL >= TUFT.REACH ? 0 : sm(TUFT.FULL, TUFT.REACH, d); if (hp > KEEP * (1 - .7 * far) && hc >= TUFT.CLUTTER * (1 - .6 * far)) continue; // (thinning out far off)
    const sx = W / 2 + (dx * rx + dy * ry) * f / d; if (sx < -20 || sx > W + 20) continue;
    const ix = Math.floor(wx), iy = Math.floor(wy), ch = chunkAt(ix, iy); if (!ch) continue; const ci = ((iy & CM) << CSH) | (ix & CM), sd = ch.side[ci], g = ch.gnd[ci];
    if (g < .15 || sd === 2 || sd === 4 || sd === 0 || sd >= 8 || (sd === 1 && g > 40)) continue; // no tufts on paths, snow, cliffs, buildings
    if (Math.hypot(gndAt(ix + 1, iy) - g, gndAt(ix, iy + 1) - g) > cliff) continue; // nor on ground drawn as rock
    const q = ch.gcol[ci], r = q & 255, gg = q >> 8 & 255, bb = q >> 16 & 255, L = (r + gg + bb) / 3;
    let cls = -1;
    if (hc < TUFT.CLUTTER) { // ground clutter: in woods twigs and mushrooms, in meadows flowers, pebbles on poor and stony ground
      if (sd === 3) cls = 5; else if (L < 105) cls = h32(hx, gy, S + 5) < .55 ? 6 : 7; else if (sd === 1 || L > 160) cls = 5; else cls = h32(hx, gy, S + 5) < .7 ? 8 : 5; }
    else if (sd === 3) { if (hp > .22 || g < .5) continue; cls = 3; }
    else if (r > gg + 12 && bb > gg + 18) cls = 4;
    else { if (L > 175 || gg < r - 14 || (Math.max(r, gg, bb) - Math.min(r, gg, bb)) < 14) continue; cls = L < 105 ? 2 : r > gg * .97 ? 1 : 0; }
    const z = groundAt(wx, wy); if (z === null) continue;
    const hq = h32(hx, gy, S + 3), h = (cls === 3 ? .7 + hq * .4 : cls === 4 ? .4 : cls >= 5 ? TUFT.H[cls] * (.8 + hq * .4) : .28 + hq * .24) * K * (close ? 1 : 1 - TUFT.GROW * sm(RR * .6, RR, d));
    out.push({ x: wx, y: wy, z, h, cls, v: (gx * 3 + gy) & 3, d, sx }); }
  return out;
}
