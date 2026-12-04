// render/artrules.ts — the pixel-art rules from codixel and pixel-vfx-codex (docs/DESIGN.md, art rules), tried first
// on water in first person: falls, foam, a swell of two scrolling noise layers shading the water and wobbling its
// reflections, spray at the foot of falls. Both renderers draw them from the numbers here: the GL view in
// render/gl/glsl.ts (falls, foam) and render/gl/fpvgl.ts (swell), the CPU view in render/cpu/water.ts; the spray is
// render/spray.ts. On in the showcase, with a button there to switch it off to compare; off in the game for now.
import { mulberry32 } from '../core/math';
declare const __SHOWCASE__: boolean;
export const art = { rules: __SHOWCASE__ };
/** the ramp for falling and churned water, six grey-teal steps taken from the director's reference falls (deep, dark,
 *  main, light, pale, white); FW names the steps */
export const FALL_RAMP = [0x34464a, 0x546c70, 0x7e989c, 0xb4cacc, 0xdfeaea, 0xf0f5f4];
export const FW = { DEEP: 0, DARK: 1, MAIN: 2, LIGHT: 3, PALE: 4, WHITE: 5 } as const;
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

/** a falls' face, as the reference falls: the sheet in clumps two pixels wide (LANE: lanes a pixel of res), each lane
 *  cut into lengths that fall with the water (CLUMPS over the drop, spaced by its square root so they stretch as they
 *  speed up; SPEED cycles a second), each length a tone of its own (SPREAD ramp steps either way); the whole sheet
 *  darker at the lip and paler as it falls (from TOP to BOTTOM steps, BRIGHTEN the curve); a white curl at the lip (LIP
 *  units deep); the foot churning white for FOOT units, lumpy lane by lane, CHURN steps paler; lanes a unit by
 *  distance: nearer than NEAR[0] RES[0], nearer than NEAR[1] RES[1], else RES[2] */
export const FALLS = { LANE: .5, CLUMPS: 18, SPEED: .9, SPREAD: 2.4, TOP: 1.3, BOTTOM: 4.4, BRIGHTEN: .9, LIP: .16, FOOT: .9, CHURN: 2.6,
  NEAR: [9, 40], RES: [12, 8, 4] };
/** foam where falls land (foam level 3), as lumps of white carried off by the current: lumps a unit (SIZE), the share
 *  of places with one (SHARE), how far the current carries them a second */
export const FOAM_LUMPS = { SIZE: 2.4, SHARE: .62, DRIFT: .35 };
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

/** foam on the sea (shadow to white); the water itself keeps the map's muted colours (render/cpu/palette.js WC, CALM) */
export const SEA_FOAM = [0xb4bfbd, 0xcfd9d6, 0xe2e9e6, 0xf4f7f5];
/** breakers, after the director's beach reference: waves roll in along the wave phase (world/chunkgen.ts wn, which
 *  grows out to sea), SPACE waves to each of its units, RATE waves a second; only where the open sea's swell reaches
 *  (world/chunkgen.ts EXPOSURE, which the map's crest lines follow too: from OPEN, full by OPEN_FULL), so a pool or
 *  lagoon cut off from the sea by land stays calm, dithering into the map's calm colours at the edge. Out
 *  deep a crest is a light line with a dark trough before it; shallower than BREAK it breaks into a band of foam up to
 *  FOAM of a wave deep, lumpy along the crest (lumps LUMP units long), white in front and grey behind, and leaves a lace
 *  of dashes that thins out over LACE of a wave; at the water's edge (SWASH deep) a sheet of foam runs up as each wave
 *  arrives */
export const BREAKERS = { SPACE: .5, RATE: .12, OPEN: 4, OPEN_FULL: 5.5, BREAK: 2.4, FOAM: .2, LUMP: 1.6, LACE: .4, SWASH: .35,
  /** the waves stand up off the water: a long back from the crest down to the trough (BACK of a wave), a steep face
   *  (FACE of a wave) rising to it; SWELL units high out deep, building to BUILD where they break, then sinking away
   *  toward the beach */
  BACK: .45, FACE: .12, SWELL: .14, BUILD: 1 };
/** the beach after each wave, as the reference: the wave's sheet runs up the sand for RUN of a wave (up to REACH units
 *  from the water, how far varying wave to wave and along the shore in stretches of LUMP), then the sand it covered
 *  stays dark and dries back to its colour over the rest of the wave; the sand right by the water (DAMP_D) stays damp.
 *  Only sand lower than HIGH; FIND: how far (squares) the beach looks for the sea to take its waves from; WET, DAMP:
 *  the wet and damp shades */
export const WET = { REACH: 2.6, RUN: .22, LUMP: 3, DAMP_D: 1.1, HIGH: 1, FIND: 3, WET: [.85, .84, .86], DAMP: [.93, .925, .935] };
