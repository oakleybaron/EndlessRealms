// render/tufts.ts — grass tufts and the small things on the ground (both renderers draw what this lists): round the
// camera in first person, or round the close view's focus. On a jittered grid; none on paths, snow, cliffs, buildings
// or ground drawn as rock; the kind by the ground's colour (render/cpu/twice.ts tuftTwice draws them: 0–2 grass, 3 dune
// grass, 4 heather; ground clutter: 5 pebbles, 6 twigs, 7 mushrooms, 8 flowers). Far off they thin out and shrink, so
// there's no edge where grass pops in: full within FULL, a quarter as many at REACH, growing from small to full size
// over the outer band.
import { h32 } from '../core/noise';
import { ringCell } from '../world/shape';
import { CM, CSH } from '../world/chunk';
import { chunkAt, gndAt, groundAt } from '../world/stream';

/** reach (first person), where they start to thin, the grid, the share of cells with a tuft, with ground clutter;
 *  how steep counts as rock (as the renderers draw it); sizes (world units) by kind */
export const TUFT = __SHOWCASE__ ? { REACH: 28, FULL: 12, CG: .8, KEEP: .42, CLUTTER: .07, GROW: .6, CLIFF: 1.6, H: [.28, .28, .28, .7, .4, .12, .08, .18, .3] }
  : { REACH: 17, FULL: 17, CG: .8, KEEP: .42, CLUTTER: 0, GROW: 0, CLIFF: 1.6, H: [.28, .28, .28, .7, .4, .12, .08, .18, .3] }; // (the game: as before, until the director takes it)
declare const __SHOWCASE__: boolean;
const sm = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export interface Tuft { x: number; y: number; z: number; h: number; cls: number; /** its variant, 0–3 (the GL view uses three) */ v: number; d: number; sx: number }
/** the tufts and clutter to draw: round (ox, oy) within R (the close view) or in front of the camera within REACH
 *  (forward distance d); camera at (cx, cy) facing (fx, fy), right (rx, ry), focal f, screen width W */
export function tuftsAround(ox: number, oy: number, R: number, close: boolean, cx: number, cy: number, fx: number, fy: number, rx: number, ry: number, f: number, W: number, cliff = TUFT.CLIFF): Tuft[] {
  const out: Tuft[] = [], CG = TUFT.CG, RR = close ? R : TUFT.REACH; if (RR <= 0) return out;
  for (let gy = Math.floor((oy - RR) / CG); gy <= Math.floor((oy + RR) / CG); gy++) for (let gx = Math.floor((ox - RR) / CG); gx <= Math.floor((ox + RR) / CG); gx++) {
    const hx = ringCell(gx, CG), hp = h32(hx, gy, 70), hc = TUFT.CLUTTER ? h32(hx, gy, 74) : 1; if (hp > TUFT.KEEP && hc >= TUFT.CLUTTER) continue;
    const wx = (gx + .1 + .8 * h32(hx, gy, 71)) * CG, wy = (gy + .1 + .8 * h32(hx, gy, 72)) * CG, dx = wx - cx, dy = wy - cy, d = dx * fx + dy * fy; if (d < 1.1) continue;
    if (close ? (wx - ox) ** 2 + (wy - oy) ** 2 > R * R : d > RR) continue;
    const far = close || TUFT.FULL >= TUFT.REACH ? 0 : sm(TUFT.FULL, TUFT.REACH, d); if (hp > TUFT.KEEP * (1 - .75 * far) && hc >= TUFT.CLUTTER * (1 - .6 * far)) continue; // (thinning out far off)
    const sx = W / 2 + (dx * rx + dy * ry) * f / d; if (sx < -20 || sx > W + 20) continue;
    const ix = Math.floor(wx), iy = Math.floor(wy), ch = chunkAt(ix, iy); if (!ch) continue; const ci = ((iy & CM) << CSH) | (ix & CM), sd = ch.side[ci], g = ch.gnd[ci];
    if (g < .15 || sd === 2 || sd === 4 || sd === 0 || sd >= 8 || (sd === 1 && g > 40)) continue; // no tufts on paths, snow, cliffs, buildings
    if (Math.hypot(gndAt(ix + 1, iy) - g, gndAt(ix, iy + 1) - g) > cliff) continue; // nor on ground drawn as rock
    const q = ch.gcol[ci], r = q & 255, gg = q >> 8 & 255, bb = q >> 16 & 255, L = (r + gg + bb) / 3;
    let cls = -1;
    if (hc < TUFT.CLUTTER) { // ground clutter: in woods twigs and mushrooms, in meadows flowers, pebbles on poor and stony ground
      if (sd === 3) cls = 5; else if (L < 105) cls = h32(hx, gy, 75) < .55 ? 6 : 7; else if (sd === 1 || L > 160) cls = 5; else cls = h32(hx, gy, 75) < .7 ? 8 : 5; }
    else if (sd === 3) { if (hp > .22 || g < .5) continue; cls = 3; }
    else if (r > gg + 12 && bb > gg + 18) cls = 4;
    else { if (L > 175 || gg < r - 14 || (Math.max(r, gg, bb) - Math.min(r, gg, bb)) < 14) continue; cls = L < 105 ? 2 : r > gg * .97 ? 1 : 0; }
    const z = groundAt(wx, wy); if (z === null) continue;
    const h = (cls === 3 ? .7 + h32(hx, gy, 73) * .4 : cls === 4 ? .4 : cls >= 5 ? TUFT.H[cls] * (.8 + h32(hx, gy, 73) * .4) : .28 + h32(hx, gy, 73) * .24) * (close ? 1 : 1 - TUFT.GROW * sm(RR * .55, RR, d));
    out.push({ x: wx, y: wy, z, h, cls, v: (gx * 3 + gy) & 3, d, sx }); }
  return out;
}
