// render/cpu/trees.ts — trees drawn twice by the pixel-art rules (render/artrules.ts; docs/DESIGN.md, art rules), the
// showcase's trees (render/cpu/sprites.js treeSprite; both renderers draw from it). Twice the resolution of the old
// ones, after the director's river reference: broad lumpy crowns of overlapping masses packed with small leaf clumps
// lit on their upper left, near-black blue-green between them; dark trunks forking into limbs; conifers in rows of
// needles. Each comes with a half-size copy for when it's drawn small (farSprite), so it isn't thinned out pixel by
// pixel at a distance. The prototypes these grew from, and the review sheet, are in tools/art-proto.ts.
import { abgr, mix } from '../../core/color';
import { TAU, mulberry32 } from '../../core/math';
import { h32 } from '../../core/noise';

/** (Math.hypot is slow, and these loops run it for every pixel) */
const hyp = (a: number, b: number) => Math.sqrt(a * a + b * b);
/** the buckets round one (a grid 64 buckets wide), and whether a point (x, y) is nearer than d to anything in them */
export const NB = [-65, -64, -63, -1, 0, 1, 63, 64, 65];
export function crowded(bk: Map<number, number[][]>, k: number, x: number, y: number, d: number) {
  for (const o of NB) { const l = bk.get(k + o); if (l) for (const q of l) if (hyp(q[0] - x, q[1] - y) < d) return true; } return false; }

export interface Spr { w: number; h: number; px: Uint32Array }
const BAYK = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
export const bayAt = (x: number, y: number) => BAYK[((y & 3) << 2) | (x & 3)];
/** the trees' shading toward a warm light (k > 0) or a cool shadow (k < 0), as render/cpu/sprites.js */
export const sh = (c: number, k: number) => k >= 0 ? mix(c, 0xfff3d0, Math.min(.6, k)) : mix(c, 0x1b2346, Math.min(.8, -k));
/** five steps of one hue-shifted ramp from a base colour */
export const ramp5 = (c: number) => [sh(c, -.46), sh(c, -.22), c, sh(c, .2), sh(c, .4)];
/** which band of a ramp the value v falls in (steps at T, ascending), with ordered dither only within W of a step */
export function band(v: number, T: number[], bay: number, W = .04) {
  let i = 0; while (i < T.length && v >= T[i]) i++;
  const lo = i > 0 ? v - T[i - 1] : 9, hi = i < T.length ? T[i] - v : 9;
  if (lo < W && bay < .5 * (1 - lo / W)) i--; else if (hi < W && bay > 1 - .5 * (1 - hi / W)) i++;
  return i;
}
export const STEPS = [-.36, -.12, .1, .3];
/** sel-out: a clear pixel beside the figure on its shadow side (right or below: the light is upper left) takes the
 *  ramp's deepest colour of what it touches; on the lit side, nothing */
export function selOut(b: (number | undefined)[], w: number, h: number, deep: (c: number) => number | undefined) {
  const src = b.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (src[y * w + x] !== undefined) continue;
    const l = x > 0 ? src[y * w + x - 1] : undefined, u = y > 0 ? src[(y - 1) * w + x] : undefined; // a figure to the left or above: we're on its shadow side
    const n = l ?? u; if (n !== undefined) { const d = deep(n); if (d !== undefined) b[y * w + x] = d; } }
}
export const pack = (b: (number | undefined)[], w: number, h: number): Spr => ({ w, h, px: Uint32Array.from({ length: w * h }, (_, i) => b[i] === undefined ? 0 : abgr(b[i]!)) });

// ── trees at twice the resolution (the director: "the draw twice assets look much better"): the same crowns and
// tiers at twice the size, with the room used for what the small ones can't hold: leaves at the edge of every
// cluster (the outline scalloped leaf by leaf, each leaf lit on its upper left), branches showing through the gaps,
// bark with cracks and a root flare; conifer tiers drawn in rows of needles slanting down and out, tips drooping
/** a broadleaf or conifer at twice the resolution (kind, colour, variant as treeSprite) */
export function treeTwice(kind: number, color: number, variant: number): Spr {
  const R = mulberry32(kind * 977 + variant * 131 + (color & 0xffff) + 7), conif = (kind & 1) === 0, snowy = kind >= 2;
  const pine = conif && h32(variant * 5 + kind, color & 0xffff, 52) < .45; // (a pine's bark in red-brown plates; a spruce's grey-brown)
  const [BARK, BARKL, BARKD, BARKX] = pine ? [0x7a4a30, 0x9a6440, 0x52301e, 0x3a2014] : conif ? [0x4e4238, 0x6a5c4c, 0x352c24, 0x241e18] : [0x553b27, 0x7a5a3c, 0x3c2a1c, 0x2c1e14], RAMP = ramp5(color), SNOW = [0x8a9ab4, 0xb4c4d4, 0xdde6ea, 0xf6f8f4];
  let w: number, h: number; const b: (number | undefined)[] = [];
  const put = (x: number, y: number, c: number) => { if (x >= 0 && y >= 0 && x < w && y < h) b[y * w + x] = c; };
  const bark = (x: number, y: number, x0: number, x1: number) => { // a column of bark: lit left, shadow right, cracks
    const k = (x - x0) / Math.max(1, x1 - x0), crack = k > .2 && k < .8 && h32(x, Math.floor(y / (pine ? 4 : 7)), 31) > (pine ? .7 : .82) && (y + x * 3) % 7 > 1;
    put(x, y, crack ? (k < .5 ? BARKD : BARKX) : k < .3 ? BARKL : k > .72 ? BARKD : BARK); };
  if (conif) {
    w = 72; h = 172; const CH = 138, layers = 7 + (variant % 3), maxW = (15 + variant * 1.2) * 2;
    for (let y = CH - 4; y < h; y++) { const fl = y > h - 5 ? (y - (h - 5)) : 0; for (let x = 32 - fl; x <= 39 + fl; x++) bark(x, y, 32 - fl, 39 + fl); }
    for (let y = 0; y < CH; y++) {
      const g = Math.pow(y / CH, .92), lp = y / CH * layers, L = Math.floor(lp), q = lp - L;
      // the tier flares toward its bottom and its edge droops in needle tips, a fixed saw (not random)
      const hw = 2 + maxW * g * (.66 + .34 * Math.pow(q, .55)) + (((y + L * 3) % 4) - 1.5) * .9;
      for (let x = 0; x < w; x++) { const dx = x + .5 - w / 2; if (Math.abs(dx) > hw) continue; const sd = -dx / Math.max(3, hw);
        // rows of needles slanting down and outward from the trunk, lighter on the lit side, darker on the other
        const u = y + Math.abs(dx) * .55, row = (u / 3 + h32(L, variant, 7)) % 1, needle = row < .34 ? (sd > 0 ? .16 : -.12) : row > .8 ? -.1 : 0;
        const v = .32 * sd + (q > .8 ? -.26 : q < .2 ? .12 : 0) + (1 - g) * .08 + needle;
        if (snowy && q < .18 + .16 * h32(L, variant, 5) + .12 * sd && sd > -.6) { put(x, y, SNOW[band(v + .25, [-.2, .05, .28], bayAt(x, y))]); continue; }
        put(x, y, RAMP[band(v, STEPS, bayAt(x, y))]); } }
  } else {
    const CB = 104; w = 96; h = 120;
    // trunk with a flare at the root, and branches up into the crown (seen where the leaves part)
    for (let y = CB - 30; y < h; y++) { const fl = y > h - 6 ? Math.round((y - (h - 6)) * .8) : 0; for (let x = 44 - fl; x <= 51 + fl; x++) bark(x, y, 44 - fl, 51 + fl); }
    const blobs: number[][] = [[48, 40, 26]]; for (let i = 0; i < 8; i++) { const a = R() * TAU, r = R() * 22; blobs.push([48 + Math.cos(a) * r * 1.2, 40 + Math.sin(a) * r * .85 - 4, 12 + R() * 10]); }
    for (const [cx, cy] of blobs.slice(1, 6)) { // a branch from the top of the trunk toward each of a few blobs, tapering
      const x0 = 48, y0 = CB - 30, n = hyp(cx - x0, cy - y0);
      for (let i = 0; i < n; i++) { const t = i / n, x = x0 + (cx - x0) * t, y = y0 + (cy - y0) * t, th = 3 - 2 * t;
        for (let k = -1; k <= th; k++) put(Math.round(x + k), Math.round(y), k < 0 ? BARKL : k >= th - .5 ? BARKD : BARK); } }
    const R2 = mulberry32(kind * 31 + variant * 7 + (color & 0xffff)), cl: number[][] = [];
    for (let tries = 0; tries < 600 && cl.length < 30; tries++) { const x = 8 + R2() * (w - 16), y = 6 + R2() * (CB - 28); let inside = false;
      for (const [cx, cy, r] of blobs) if (hyp(x - cx, y - cy) < r * .92) inside = true;
      if (!inside || cl.some(([px, py]) => hyp(px - x, py - y) < 8.4)) continue; cl.push([x, y, 7.2 + R2() * 3.6]); }
    // leaves: small balls packed over the clusters, in a grid of buckets so each pixel looks at few
    const R3 = mulberry32(kind * 53 + variant * 11 + (color & 0xffff)), lv: number[][] = [], BK = 8, bk = new Map<number, number[][]>();
    for (let tries = 0; tries < 6000 && lv.length < 520; tries++) { const x = 2 + R3() * (w - 4), y = 2 + R3() * (CB - 18);
      if (!cl.some(([cx, cy, r]) => hyp(x - cx, y - cy) < r * .98)) continue;
      const k = Math.floor(x / BK) + Math.floor(y / BK) * 64;
      if (crowded(bk, k, x, y, 3.9)) continue;
      const leaf = [x, y, 2.3 + R3() * 1.1]; lv.push(leaf); (bk.get(k) ?? bk.set(k, []).get(k)!).push(leaf); }
    for (let y = 0; y < CB - 14; y++) for (let x = 0; x < w; x++) {
      let best = -9, bx = 0, by = 0, br = 1; for (const [cx, cy, r] of blobs) { const d = hyp(x + .5 - cx, y + .5 - cy) / r; if (1 - d > best) { best = 1 - d; bx = cx; by = cy; br = r; } }
      let cb = -1, ccx = 0, ccy = 0, cr = 1; for (const [cx, cy, r] of cl) { const d = hyp(x + .5 - cx, y + .5 - cy) / r; if (d < 1 && 1 - d > cb) { cb = 1 - d; ccx = cx; ccy = cy; cr = r; } }
      let lb = -1, lx = 0, ly = 0, lr = 1; const k0 = Math.floor(x / BK) + Math.floor(y / BK) * 64;
      for (const o of NB) { const l = bk.get(k0 + o); if (l) for (const [px, py, r] of l) { const d = hyp(x + .5 - px, y + .5 - py) / r; if (d < 1 && 1 - d > lb) { lb = 1 - d; lx = px; ly = py; lr = r; } } }
      // the crown's edge is its leaves: at a cluster's rim a pixel needs a leaf; deep in, the gaps between leaves are shadow
      if (cb < 0) { if (best < .55 || b[y * w + x] !== undefined) continue; put(x, y, RAMP[0]); continue; }
      if (lb < 0 && cb < .3) continue;
      const lam = Math.max(-1, Math.min(1, -((x + .5 - bx) / br * .68 + (y + .5 - by) / br * .73))), lc = -((x + .5 - ccx) / cr * .68 + (y + .5 - ccy) / cr * .73);
      const lf = lb < 0 ? -1 : -((x + .5 - lx) / lr * .68 + (y + .5 - ly) / lr * .73);
      const v = .45 * lam + .4 * lc + .18 * lf - (lb < 0 ? .2 : 0) - (cb < .12 ? .08 : 0);
      if (snowy && lb >= 0 && (y + .5 - ccy) / cr < -.4 && lc > .1 && (y + .5 - ly) / lr < .2) { put(x, y, lf > .3 ? 0xf6f8f4 : 0xdde6ea); continue; }
      put(x, y, RAMP[band(v, STEPS, bayAt(x, y))]);
    }
  }
  selOut(b, w, h, c => c === BARK || c === BARKL || c === BARKD || c === BARKX ? undefined : mix(c, 0x14182a, .62));
  return pack(b, w, h);
}

// ── trees after the director's river reference: broad, lumpy crowns of overlapping masses, each mass packed with small
// leaf clumps lit on their upper left (bright yellow-green caps, near-black blue-green between them and under each
// mass), dark grey-brown trunks that fork into thick limbs under the canopy. Twice the resolution.
/** six steps from a base: three cool darks (toward blue-black green), the base, two warm lights (toward yellow-green) */
export const ramp6 = (c: number) => [mix(c, 0x0a1412, .78), mix(c, 0x0e1c16, .58), mix(c, 0x142618, .34), c, mix(c, 0xa8b850, .38), mix(c, 0xc8d468, .62)];
export const STEPS6 = [-.42, -.2, 0, .22, .42];
/** a broadleaf's bark, by the tree (its variant and colour): dark and deeply furrowed (oak-like), smooth grey with
 *  rows of pale marks (beech-like), plain brown, or white with black bands (birch-like); moss on the shaded side of
 *  some. Its colours (light, mid, dark, crack) and how a pixel of the trunk looks (k across it, 0 lit to 1 shaded) */
export const BARKS = [
  { L: 0x5a4c3e, M: 0x3e342a, D: 0x2a221c, X: 0x1a1612, furrow: .5, mark: 0, moss: .35 },
  { L: 0x8a867c, M: 0x6e6a62, D: 0x4e4a44, X: 0x3a3632, furrow: 0, mark: .08, moss: .2 },
  { L: 0x6a5240, M: 0x4e3c2e, D: 0x34281e, X: 0x241a14, furrow: .25, mark: 0, moss: .1 },
  { L: 0xe8e4d8, M: 0xcfcabb, D: 0x9a958a, X: 0x2a2622, furrow: 0, mark: .22, moss: 0 }];
export function barkOf(kind: number, color: number, variant: number) { const q = h32(variant * 7 + kind, color & 0xffff, 51); return BARKS[q < .38 ? 0 : q < .62 ? 1 : q < .88 ? 2 : (kind >= 2 ? 1 : 3)]; }
export function barkPx(B: typeof BARKS[0], x: number, y: number, k: number, seed: number): number {
  if (B.moss && k > .6 && h32(x >> 1, y >> 1, seed + 3) < B.moss) return mix(B.M, 0x5a7a3a, .55); // (moss on the shaded side)
  if (B.furrow && h32(x, (y >> 3) + (x * 7 & 3), seed) < B.furrow * (x & 1 ? .5 : 1)) return k < .3 ? B.D : B.X; // (furrows running down)
  if (B.mark && h32(x >> 1, y >> 1, seed + 1) < B.mark) return B === BARKS[3] ? B.X : mix(B.L, 0xffffff, .2); // (birch's bands, beech's pale marks)
  return k < .3 ? B.L : k > .7 ? B.D : B.M;
}
export function treeRiver(kind: number, color: number, variant: number): Spr {
  const conif = (kind & 1) === 0, snowy = kind >= 2, RAMP = ramp6(color), BKP = barkOf(kind, color, variant);
  const BARK = BKP.M, BARKL = BKP.L, BARKD = BKP.D, SNOW = [0x8a9ab4, 0xb4c4d4, 0xdde6ea, 0xf6f8f4];
  let w: number, h: number; const b: (number | undefined)[] = [];
  const put = (x: number, y: number, c: number) => { if (x >= 0 && y >= 0 && x < w && y < h) b[y * w + x] = c; };
  const limb = (x0: number, y0: number, x1: number, y1: number, t0: number, t1: number) => { const n = Math.ceil(hyp(x1 - x0, y1 - y0));
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, th = t0 + (t1 - t0) * t;
      for (let k = 0; k < th; k++) put(Math.round(x - th / 2 + k), Math.round(y), k < th * .3 ? BARKL : k > th * .7 ? BARKD : BARK); } };
  if (conif) { // the conifer at twice, darker and denser, as the reference's spruce
    const s = treeTwice(kind, color, variant), R6 = RAMP, base = ramp5(color);
    const map = new Map<number, number>(); base.forEach((c, i) => map.set(abgr(c), abgr(R6[Math.max(0, i - (i < 2 ? 0 : 1))])));
    return { w: s.w, h: s.h, px: Uint32Array.from(s.px, p => map.get(p) ?? p) };
  }
  w = 96; h = 120; const R = mulberry32(kind * 977 + variant * 131 + (color & 0xffff) + 7);
  // trunk and a fork into thick limbs, then smaller limbs into the masses
  for (let y = 70; y < h; y++) { const fl = y > h - 5 ? (y - (h - 5)) : 0; for (let x = 44 - fl; x <= 51 + fl; x++) { const k = (x - 44 + fl) / (7 + 2 * fl); put(x, y, barkPx(BKP, x, y, k, variant * 31 + 7)); } }
  const fork = 74, L1 = [30 - variant * 3, 44], L2 = [66 + variant * 2, 42];
  limb(46, fork, L1[0], L1[1], 6, 3); limb(50, fork, L2[0], L2[1], 6, 3); limb(48, fork, 47, 40, 4, 2);
  // the masses: wide and lumpy, the lower ones in front
  const M: number[][] = [];
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + R(), rr = 6 + R() * 20, r = 12 + R() * 7; M.push([Math.max(r + 2, Math.min(w - r - 2, 48 + Math.cos(a) * rr * 1.45)), Math.max(r * .9 + 2, 40 + Math.sin(a) * rr * .62 - 2), r]); }
  M.push([48, 36, 17]); M.sort((p, q) => q[1] - p[1]); // front (lowest) first
  // leaf clumps packed over the masses
  const R3 = mulberry32(kind * 59 + variant * 13 + (color & 0xffff)), cl: number[][] = [], BK = 8, bk = new Map<number, number[][]>();
  const inMass = (x: number, y: number) => M.some(([cx, cy, r]) => hyp(x - cx, (y - cy) * 1.1) < r);
  for (let tries = 0; tries < 9000 && cl.length < 640; tries++) { const x = 1 + R3() * (w - 2), y = 1 + R3() * 80; if (!inMass(x, y)) continue;
    const k = Math.floor(x / BK) + Math.floor(y / BK) * 64;
    if (crowded(bk, k, x, y, 3.6)) continue; const c = [x, y, 2.4 + R3() * 1.4]; cl.push(c); (bk.get(k) ?? bk.set(k, []).get(k)!).push(c); }
  for (let y = 0; y < 84; y++) for (let x = 0; x < w; x++) {
    // the frontmost mass here (a lumpy rim: its radius wavers with the angle)
    let m: number[] | null = null, md = 0;
    for (const q of M) { const dx = x + .5 - q[0], dy = (y + .5 - q[1]) * 1.1, e = hyp(dx, dy); if (e >= q[2] * 1.1 * 1.06) continue; const r = q[2] * (1 + .1 * Math.sin(Math.atan2(dy, dx) * 6 + q[0])), d = e / r; if (d < 1.06) { m = q; md = d; break; } }
    if (!m) continue;
    let cb = -1, ccx = 0, ccy = 0, cr = 1; const k0 = Math.floor(x / BK) + Math.floor(y / BK) * 64;
    for (const o of NB) { const l = bk.get(k0 + o); if (l) for (const [px, py, r] of l) { const d = hyp(x + .5 - px, y + .5 - py) / r; if (d < 1 && 1 - d > cb) { cb = 1 - d; ccx = px; ccy = py; cr = r; } } }
    if (md > .92 && cb < 0) continue; // the rim is made of clumps
    const lm = -((x + .5 - m[0]) / m[2] * .66 + (y + .5 - m[1]) / m[2] * .75), lc = cb < 0 ? -1 : -((x + .5 - ccx) / cr * .66 + (y + .5 - ccy) / cr * .75);
    // a mass behind another is darkened along the front one's top edge (its shadow)
    let shade = 0; for (const q of M) { if (q === m) break; const d = hyp(x + .5 - q[0], (y + .5 - q[1]) * 1.1) / q[2]; if (d < 1.3) shade = Math.max(shade, (1.3 - d) * .6); }
    const top = (1 - y / 84) * .08, v = .5 * lm + .36 * lc + top - .1 - (cb < 0 ? .36 : 0) - (cb >= 0 && cb < .2 ? .18 : 0) - shade;
    if (snowy && cb >= 0 && lc > .35 && lm > .1) { put(x, y, lc > .6 ? 0xf6f8f4 : 0xdde6ea); continue; }
    put(x, y, RAMP[band(v, STEPS6, bayAt(x, y), .03)]);
  }
  const barkC = new Set([BKP.L, BKP.M, BKP.D, BKP.X, mix(BKP.M, 0x5a7a3a, .55), mix(BKP.L, 0xffffff, .2)]);
  selOut(b, w, h, c => barkC.has(c) ? undefined : mix(c, 0x0a1412, .7));
  return pack(b, w, h);
}

/** a tree is drawn from its half-size copy (halve) once it's drawn smaller than FAR_AT of its own height in pixels:
 *  until then each pixel of the screen still gets nearly a pixel of its own (render/cpu/fpv.js, render/gl/fpvgl.ts) */
export const FAR_AT = .8;
/** the sprite at half size, for drawing it small: each 2×2 block becomes the colour most of its pixels have (on a tie
 *  the darker, so the shadows and outlines hold), or clear where most of the block is */
export function halve(s: Spr): Spr {
  const w = s.w >> 1, h = s.h >> 1, px = new Uint32Array(w * h), lum = (p: number) => (p & 255) * 2 + ((p >> 8) & 255) * 5 + ((p >> 16) & 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = [s.px[2 * y * s.w + 2 * x], s.px[2 * y * s.w + 2 * x + 1], s.px[(2 * y + 1) * s.w + 2 * x], s.px[(2 * y + 1) * s.w + 2 * x + 1]].filter(p => p !== 0);
    if (q.length < 2) continue;
    let best = 0, bn = 0; for (const p of q) { const n = q.filter(r => r === p).length; if (n > bn || (n === bn && lum(p) < lum(best))) { best = p; bn = n; } }
    px[y * w + x] = best; }
  return { w, h, px };
}
