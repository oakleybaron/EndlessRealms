// tools/art-proto.ts — prototypes of the world's sprites redrawn by the pixel-art rules (render/artrules.ts; docs/
// DESIGN.md, art rules), for review beside the current ones (tools/art-sheet.ts). Same shapes and seeds as
// render/cpu/sprites.js; what changes is how they're shaded:
// - colours from one hue-shifted ramp of five per sprite (deep shadow, shadow, base, light, highlight: the shadows
//   cooler, the lights warmer), not a smooth blend with a little noise in every pixel;
// - light from the upper left everywhere; leaves in clusters, each lit like a small ball, the gaps between them in
//   deep shadow, instead of per-pixel speckle;
// - ordered dither only where two bands meet; no random holes at the edges (the edge follows the clusters);
// - an outline from the sprite's own colours on the shadow side only (sel-out), none on the lit side.
// The trees drawn twice (render/cpu/trees.ts) are the showcase's now; these are kept for the review sheet.
import { mix } from '../src/core/color';
import { band, bayAt, sh, ramp5, selOut, pack, STEPS } from '../src/render/cpu/trees';
import type { Spr } from '../src/render/cpu/trees';
import { TAU, mulberry32 } from '../src/core/math';
import { h32 } from '../src/core/noise';

export type { Spr } from '../src/render/cpu/trees';
export { treeTwice, treeRiver, ramp5, ramp6 } from '../src/render/cpu/trees';

/** a tree (render/cpu/sprites.js treeSprite: kind bit 0 deciduous, kind ≥ 2 snowy) by the rules */
export function treeRules(kind: number, color: number, variant: number): Spr {
  const R = mulberry32(kind * 977 + variant * 131 + (color & 0xffff) + 7), conif = (kind & 1) === 0, snowy = kind >= 2;
  const BARK = 0x553b27, BARKL = 0x7a5a3c, BARKD = 0x3c2a1c, RAMP = ramp5(color), SNOW = [0x8a9ab4, 0xb4c4d4, 0xdde6ea, 0xf6f8f4];
  let w: number, h: number; const b: (number | undefined)[] = [];
  const put = (x: number, y: number, c: number) => { if (x >= 0 && y >= 0 && x < w && y < h) b[y * w + x] = c; };
  if (conif) {
    w = 36; h = 86; const CH = 69, layers = 7 + (variant % 3), maxW = 15 + variant * 1.2;
    for (let y = CH - 2; y < h; y++) for (let x = 16; x <= 19; x++) put(x, y, x === 16 ? BARKL : x === 19 ? BARKD : BARK);
    for (let y = 0; y < CH; y++) {
      const g = Math.pow(y / CH, .92), lp = y / CH * layers, L = Math.floor(lp), q = lp - L;
      // each tier's edge steps out in a fixed saw of needle tips (not random)
      const hw = 1 + maxW * g * (.7 + .3 * Math.pow(q, .6)) + (((y + L * 2) % 3) - 1) * .7;
      for (let x = 0; x < w; x++) { const dx = x + .5 - w / 2; if (Math.abs(dx) > hw) continue; const sd = -dx / Math.max(1.5, hw);
        // lit on the left, the underside of each tier in the shadow of the one above, the top of each tier catching light
        const v = .32 * sd + (q > .82 ? -.26 : q < .22 ? .12 : 0) + (1 - g) * .08;
        // snow lies on the top of each tier, thicker on the lit side, its reach varying tier to tier
        if (snowy && q < .2 + .16 * h32(L, variant, 5) + .12 * sd && sd > -.6) { put(x, y, SNOW[band(v + .25, [-.2, .05, .28], bayAt(x, y))]); continue; }
        put(x, y, RAMP[band(v, STEPS, bayAt(x, y))]); } }
  } else {
    const CB = 52; w = 48; h = 60;
    for (let y = CB - 14; y < h; y++) { put(23, y, BARKL); put(24, y, BARK); put(25, y, BARKD); }
    for (let i = 0; i < 7; i++) { put(22 - i, CB - 14 - i, BARKL); put(26 + i, CB - 15 - i, BARKD); }
    const blobs: number[][] = [[24, 20, 13]]; for (let i = 0; i < 8; i++) { const a = R() * TAU, r = R() * 11; blobs.push([24 + Math.cos(a) * r * 1.2, 20 + Math.sin(a) * r * .85 - 2, 6 + R() * 5]); }
    // leaf clusters: small balls packed in the crown, each lit from the upper left; between them, deep shadow
    const cl: number[][] = []; const R2 = mulberry32(kind * 31 + variant * 7 + (color & 0xffff));
    for (let tries = 0; tries < 400 && cl.length < 26; tries++) { const x = 4 + R2() * (w - 8), y = 3 + R2() * (CB - 14); let inside = false;
      for (const [cx, cy, r] of blobs) if (Math.hypot(x - cx, y - cy) < r * .92) inside = true;
      if (!inside || cl.some(([px, py]) => Math.hypot(px - x, py - y) < 4.2)) continue; cl.push([x, y, 3.6 + R2() * 1.8]); }
    for (let y = 0; y < CB - 8; y++) for (let x = 0; x < w; x++) {
      let best = -9, bx = 0, by = 0, br = 1; // (the nearest blob, by its radius, even where none covers the pixel: a cluster may reach past them)
      for (const [cx, cy, r] of blobs) { const d = Math.hypot(x + .5 - cx, y + .5 - cy) / r; if (1 - d > best) { best = 1 - d; bx = cx; by = cy; br = r; } }
      let cb = -1, ccx = 0, ccy = 0, cr = 1;
      for (const [cx, cy, r] of cl) { const d = Math.hypot(x + .5 - cx, y + .5 - cy) / r; if (d < 1 && 1 - d > cb) { cb = 1 - d; ccx = cx; ccy = cy; cr = r; } }
      if (cb < 0 && best < .5) continue; // the edge is the clusters' edge; gaps deep inside the crown are shadow
      const lam = Math.max(-1, Math.min(1, -((x + .5 - bx) / br * .68 + (y + .5 - by) / br * .73))), lc = cb < 0 ? -1 : -((x + .5 - ccx) / cr * .68 + (y + .5 - ccy) / cr * .73);
      const v = cb < 0 ? -.5 : .5 * lam + .42 * lc - (cb < .15 ? .1 : 0);
      // snow on the lit tops of the clusters
      if (snowy && cb >= 0 && (y + .5 - ccy) / cr < -.35 && lc > .1) { put(x, y, lc > .5 ? 0xf6f8f4 : 0xdde6ea); continue; }
      put(x, y, RAMP[band(v, STEPS, bayAt(x, y))]);
    }
  }
  // (not round the trunk and branches: up close in first person a sprite pixel is a hand's width, and the bark has its own dark side)
  selOut(b, w, h, c => c === BARK || c === BARKL || c === BARKD ? undefined : mix(c, 0x14182a, .62));
  return pack(b, w, h);
}

/** a hedge (render/cpu/sprites.js hedgeSprite) by the rules: clusters as the trees', flowers as little clusters
 *  on lit tops (not single random pixels), the base in shadow */
export function hedgeRules(v: number): Spr {
  const R = mulberry32(v * 71 + 9), w = 44, h = 40, base = [0x3e4e2a, 0x4a5a32, 0x4f5f34, 0x5a6a3a][v & 3], RAMP = ramp5(base);
  const blobs: number[][] = []; for (let i = 0; i < 11; i++) blobs.push([5 + R() * (w - 10), 11 + R() * (h - 19), 7 + R() * 6]);
  const R2 = mulberry32(v * 13 + 5), cl: number[][] = [];
  for (let tries = 0; tries < 500 && cl.length < 34; tries++) { const x = 3 + R2() * (w - 6), y = 4 + R2() * (h - 8); let inside = false;
    for (const [cx, cy, r] of blobs) if (Math.hypot(x - cx, y - cy) < r * .9) inside = true;
    if (!inside || cl.some(([px, py]) => Math.hypot(px - x, py - y) < 3.8)) continue; cl.push([x, y, 3.2 + R2() * 1.6]); }
  const b: (number | undefined)[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = -9, bx = 0, by = 0, br = 1; for (const [cx, cy, r] of blobs) { const d = Math.hypot(x + .5 - cx, y + .5 - cy) / r; if (1 - d > best) { best = 1 - d; bx = cx; by = cy; br = r; } }
    const low = y >= h - 6 && x > 3 && x < w - 4; if (low) best = Math.max(best, .3);
    let cb = -1, ccx = 0, ccy = 0, cr = 1; for (const [cx, cy, r] of cl) { const d = Math.hypot(x + .5 - cx, y + .5 - cy) / r; if (d < 1 && 1 - d > cb) { cb = 1 - d; ccx = cx; ccy = cy; cr = r; } }
    if (cb < 0 && best < .3) continue;
    const lam = Math.max(-1, Math.min(1, -((x + .5 - bx) / br * .68 + (y + .5 - by) / br * .73))), lc = cb < 0 ? -1 : -((x + .5 - ccx) / cr * .68 + (y + .5 - ccy) / cr * .73);
    let val = cb < 0 ? -.5 : .45 * lam + .45 * lc + .04; if (y >= h - 2) val -= .3;
    let c = RAMP[band(val, STEPS, bayAt(x, y))];
    // flowers: a small bloom (a lit pixel over a shaded one) on the lit side of some clusters: yellow, white, red by variant
    const fx = Math.floor(ccx - cr * .35), fy = Math.floor(ccy - cr * .35);
    if (v > 0 && cb >= 0 && h32(Math.floor(ccx), Math.floor(ccy), v + 40) < .3 && (x === fx || x === fx + 1) && (y === fy || y === fy + 1)) {
      const F = v === 1 ? [0xf2dc78, 0xc8a83a] : v === 2 ? [0xf6f2e6, 0xc8c2b2] : [0xe0604a, 0xa03428]; c = y === fy && x === fx ? F[0] : F[1]; }
    b[y * w + x] = c; }
  selOut(b, w, h, c => mix(c, 0x10160c, .62));
  return pack(b, w, h);
}

/** sel-out added to a sprite that has none (people, things on the ground) */
export function withSelOut(s: Spr, deep = 0x14182a, k = .62): Spr {
  const b: (number | undefined)[] = Array.from(s.px, p => p ? (((p & 255) << 16) | (p & 0xff00) | ((p >> 16) & 255)) : undefined);
  selOut(b, s.w, s.h, c => mix(c, deep, k)); return pack(b, s.w, s.h);
}
