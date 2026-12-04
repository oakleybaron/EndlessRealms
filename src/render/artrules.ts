// render/artrules.ts — a switch for trying the pixel-art rules from codixel and pixel-vfx-codex on the world
// (docs/DESIGN.md, art rules), first on water in first person (GL renderer): falls and foam (render/gl/glsl.ts),
// a swell of two scrolling noise layers shading the water and wobbling its reflections (render/gl/fpvgl.ts), spray at
// the foot of falls (render/spray.ts). On in the
// showcase, with a button there to switch it off to compare; off in the game for now.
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
