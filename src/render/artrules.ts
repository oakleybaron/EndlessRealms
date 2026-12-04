// render/artrules.ts — the pixel-art rules from codixel and pixel-vfx-codex (docs/DESIGN.md, art rules), tried first
// on water in first person: falls, foam, a swell of two scrolling noise layers shading the water and wobbling its
// reflections, spray at the foot of falls. Both renderers draw them from the numbers here: the GL view in
// render/gl/glsl.ts (falls, foam) and render/gl/fpvgl.ts (swell), the CPU view in render/cpu/water.ts; the spray is
// render/spray.ts. On in the showcase, with a button there to switch it off to compare; off in the game for now.
import { mulberry32 } from '../core/math';
declare const __SHOWCASE__: boolean;
export const art = { rules: __SHOWCASE__ };
/** the ramp for falling and churned water, hue-shifted (the darks bluer and stronger, the lights warmer): dark edge,
 *  main, light, white core */
export const FALL_RAMP = [0x4a7a93, 0x82b3c3, 0xc3e1e5, 0xf8fbf3];
/** the water's swell (render/gl/fpvgl.ts): two layers of this noise scroll across the water. Smooth value noise
 *  that tiles, NT×NT, three octaves, stretched to fill 0–255 */
export const NT = 128;
export function waterNoise(): Uint8Array {
  const out = new Float32Array(NT * NT), r = mulberry32(0x5e11);
  for (const [g, w] of [[8, .55], [16, .3], [32, .15]] as const) {
    const L = Float32Array.from({ length: g * g }, r), s = NT / g, at = (i: number, j: number) => L[((j + g) % g) * g + (i + g) % g];
    for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) {
      const i = Math.floor(x / s), j = Math.floor(y / s), fx = x / s - i, fy = y / s - j, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = at(i, j) + (at(i + 1, j) - at(i, j)) * ux, b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * ux;
      out[y * NT + x] += (a + (b - a) * uy) * w; } }
  let lo = 9, hi = -9; for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return Uint8Array.from(out, v => Math.round((v - lo) / (hi - lo) * 255));
}

/** a falls' face: each lane keeps a tone by its hash (below GAP the dark edge, below MAIN the main tone, else the
 *  light); white heads fall down each lane, HEADS a drop, spaced by the square root of the drop so they speed up;
 *  a head is HEAD of its cycle and its tail, breaking up, runs to TAIL; the last FOOT units above the foot churn
 *  up to CHURN ramp steps lighter (the white core); lanes per unit by distance: nearer than NEAR[0] RES[0], nearer
 *  than NEAR[1] RES[1], else RES[2] */
export const FALLS = { GAP: .12, MAIN: .42, HEADS: 1.7, HEAD: .09, TAIL: .32, FOOT: .75, CHURN: 2.2, NEAR: [9, 40], RES: [12, 8, 4] };
/** foam on running water as dashes along the current's lanes, by foam level 1–3: the share of lanes that carry it,
 *  a dash's share of its cycle (its last WHITE of it the white head), cycles a unit; the tail's two gaps */
export const FOAM_DASH = { LANES: [.3, .6, .9], LEN: [.22, .4, .7], WHITE: .72, PER: .6, GAPS: [.08, .16, .26, .36] };
/** the water's swell, with the art rules (render/artrules.ts): the big layer's tile (world units) and its drift
 *  (world units a second), the small one's; how strong it is on the sea and on running water (still water 1); its
 *  sideways wobble of the reflection (world units at full swell; at most 3 pixels) and up and down (the big layer;
 *  2 pixels); the big layer's share of the sum; the sum's troughs and crests (where its bands start), the dither
 *  where they meet (its spread); how much of the mirror is left (everywhere, and again in a trough); a trough's shade,
 *  a crest's share of the water's light colour */
export const SWELL={A_SIZE:28,A_WIND:[.45,.16],B_SIZE:9,B_WIND:[-.22,.5],SEA:.85,FLOW:.55,WOB:.3,WOB_Y:.15,MIX:.6,
  TROUGH_AT:-.12,CREST_AT:.14,DITH:.05,MIRROR:.85,TROUGH_MIRROR:.55,TROUGH:[.9,.93,.95],CREST:.3};
