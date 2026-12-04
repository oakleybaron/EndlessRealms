// tools/art-proto.ts — prototypes of the world's sprites redrawn by the pixel-art rules (render/artrules.ts; docs/
// DESIGN.md, art rules), for review beside the current ones (tools/art-sheet.ts). Same shapes and seeds as
// render/cpu/sprites.js; what changes is how they're shaded:
// - colours from one hue-shifted ramp of five per sprite (deep shadow, shadow, base, light, highlight: the shadows
//   cooler, the lights warmer), not a smooth blend with a little noise in every pixel;
// - light from the upper left everywhere; leaves in clusters, each lit like a small ball, the gaps between them in
//   deep shadow, instead of per-pixel speckle;
// - ordered dither only where two bands meet; no random holes at the edges (the edge follows the clusters);
// - an outline from the sprite's own colours on the shadow side only (sel-out), none on the lit side.
// If the director takes them, they replace the shading in render/cpu/sprites.js (both renderers draw from it).
import { abgr, mix } from '../src/core/color';
import { TAU, mulberry32 } from '../src/core/math';
import { h32 } from '../src/core/noise';

export interface Spr { w: number; h: number; px: Uint32Array }
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
const bayAt = (x: number, y: number) => BAY[((y & 3) << 2) | (x & 3)];
/** the trees' shading toward a warm light (k > 0) or a cool shadow (k < 0), as render/cpu/sprites.js */
const sh = (c: number, k: number) => k >= 0 ? mix(c, 0xfff3d0, Math.min(.6, k)) : mix(c, 0x1b2346, Math.min(.8, -k));
/** five steps of one hue-shifted ramp from a base colour */
export const ramp5 = (c: number) => [sh(c, -.46), sh(c, -.22), c, sh(c, .2), sh(c, .4)];
/** which band of a ramp the value v falls in (steps at T, ascending), with ordered dither only within W of a step */
function band(v: number, T: number[], bay: number, W = .04) {
  let i = 0; while (i < T.length && v >= T[i]) i++;
  const lo = i > 0 ? v - T[i - 1] : 9, hi = i < T.length ? T[i] - v : 9;
  if (lo < W && bay < .5 * (1 - lo / W)) i--; else if (hi < W && bay > 1 - .5 * (1 - hi / W)) i++;
  return i;
}
const STEPS = [-.36, -.12, .1, .3];
/** sel-out: a clear pixel beside the figure on its shadow side (right or below: the light is upper left) takes the
 *  ramp's deepest colour of what it touches; on the lit side, nothing */
function selOut(b: (number | undefined)[], w: number, h: number, deep: (c: number) => number | undefined) {
  const src = b.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (src[y * w + x] !== undefined) continue;
    const l = x > 0 ? src[y * w + x - 1] : undefined, u = y > 0 ? src[(y - 1) * w + x] : undefined; // a figure to the left or above: we're on its shadow side
    const n = l ?? u; if (n !== undefined) { const d = deep(n); if (d !== undefined) b[y * w + x] = d; } }
}
const pack = (b: (number | undefined)[], w: number, h: number): Spr => ({ w, h, px: Uint32Array.from({ length: w * h }, (_, i) => b[i] === undefined ? 0 : abgr(b[i]!)) });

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

// ── trees at twice the resolution (the director: "the draw twice assets look much better"): the same crowns and
// tiers at twice the size, with the room used for what the small ones can't hold: leaves at the edge of every
// cluster (the outline scalloped leaf by leaf, each leaf lit on its upper left), branches showing through the gaps,
// bark with cracks and a root flare; conifer tiers drawn in rows of needles slanting down and out, tips drooping
/** a broadleaf or conifer at twice the resolution (kind, colour, variant as treeSprite) */
export function treeTwice(kind: number, color: number, variant: number): Spr {
  const R = mulberry32(kind * 977 + variant * 131 + (color & 0xffff) + 7), conif = (kind & 1) === 0, snowy = kind >= 2;
  const BARK = 0x553b27, BARKL = 0x7a5a3c, BARKD = 0x3c2a1c, BARKX = 0x2c1e14, RAMP = ramp5(color), SNOW = [0x8a9ab4, 0xb4c4d4, 0xdde6ea, 0xf6f8f4];
  let w: number, h: number; const b: (number | undefined)[] = [];
  const put = (x: number, y: number, c: number) => { if (x >= 0 && y >= 0 && x < w && y < h) b[y * w + x] = c; };
  const bark = (x: number, y: number, x0: number, x1: number) => { // a column of bark: lit left, shadow right, cracks
    const k = (x - x0) / Math.max(1, x1 - x0), crack = k > .2 && k < .8 && h32(x, Math.floor(y / 7), 31) > .82 && (y + x * 3) % 7 > 1;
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
      const x0 = 48, y0 = CB - 30, n = Math.hypot(cx - x0, cy - y0);
      for (let i = 0; i < n; i++) { const t = i / n, x = x0 + (cx - x0) * t, y = y0 + (cy - y0) * t, th = 3 - 2 * t;
        for (let k = -1; k <= th; k++) put(Math.round(x + k), Math.round(y), k < 0 ? BARKL : k >= th - .5 ? BARKD : BARK); } }
    const R2 = mulberry32(kind * 31 + variant * 7 + (color & 0xffff)), cl: number[][] = [];
    for (let tries = 0; tries < 600 && cl.length < 30; tries++) { const x = 8 + R2() * (w - 16), y = 6 + R2() * (CB - 28); let inside = false;
      for (const [cx, cy, r] of blobs) if (Math.hypot(x - cx, y - cy) < r * .92) inside = true;
      if (!inside || cl.some(([px, py]) => Math.hypot(px - x, py - y) < 8.4)) continue; cl.push([x, y, 7.2 + R2() * 3.6]); }
    // leaves: small balls packed over the clusters, in a grid of buckets so each pixel looks at few
    const R3 = mulberry32(kind * 53 + variant * 11 + (color & 0xffff)), lv: number[][] = [], BK = 8, bk = new Map<number, number[][]>();
    for (let tries = 0; tries < 6000 && lv.length < 520; tries++) { const x = 2 + R3() * (w - 4), y = 2 + R3() * (CB - 18);
      if (!cl.some(([cx, cy, r]) => Math.hypot(x - cx, y - cy) < r * .98)) continue;
      const k = Math.floor(x / BK) + Math.floor(y / BK) * 64, near = [-65, -64, -63, -1, 0, 1, 63, 64, 65].flatMap(o => bk.get(k + o) ?? []);
      if (near.some(([px, py]) => Math.hypot(px - x, py - y) < 3.9)) continue;
      const leaf = [x, y, 2.3 + R3() * 1.1]; lv.push(leaf); (bk.get(k) ?? bk.set(k, []).get(k)!).push(leaf); }
    for (let y = 0; y < CB - 14; y++) for (let x = 0; x < w; x++) {
      let best = -9, bx = 0, by = 0, br = 1; for (const [cx, cy, r] of blobs) { const d = Math.hypot(x + .5 - cx, y + .5 - cy) / r; if (1 - d > best) { best = 1 - d; bx = cx; by = cy; br = r; } }
      let cb = -1, ccx = 0, ccy = 0, cr = 1; for (const [cx, cy, r] of cl) { const d = Math.hypot(x + .5 - cx, y + .5 - cy) / r; if (d < 1 && 1 - d > cb) { cb = 1 - d; ccx = cx; ccy = cy; cr = r; } }
      let lb = -1, lx = 0, ly = 0, lr = 1; const k0 = Math.floor(x / BK) + Math.floor(y / BK) * 64;
      for (const o of [-65, -64, -63, -1, 0, 1, 63, 64, 65]) for (const [px, py, r] of bk.get(k0 + o) ?? []) { const d = Math.hypot(x + .5 - px, y + .5 - py) / r; if (d < 1 && 1 - d > lb) { lb = 1 - d; lx = px; ly = py; lr = r; } }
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
const STEPS6 = [-.42, -.2, 0, .22, .42];
export function treeRiver(kind: number, color: number, variant: number): Spr {
  const conif = (kind & 1) === 0, snowy = kind >= 2, RAMP = ramp6(color);
  const BARK = 0x443c32, BARKL = 0x5e5446, BARKD = 0x2d2822, SNOW = [0x8a9ab4, 0xb4c4d4, 0xdde6ea, 0xf6f8f4];
  let w: number, h: number; const b: (number | undefined)[] = [];
  const put = (x: number, y: number, c: number) => { if (x >= 0 && y >= 0 && x < w && y < h) b[y * w + x] = c; };
  const limb = (x0: number, y0: number, x1: number, y1: number, t0: number, t1: number) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, th = t0 + (t1 - t0) * t;
      for (let k = 0; k < th; k++) put(Math.round(x - th / 2 + k), Math.round(y), k < th * .3 ? BARKL : k > th * .7 ? BARKD : BARK); } };
  if (conif) { // the conifer at twice, darker and denser, as the reference's spruce
    const s = treeTwice(kind, color, variant), R6 = RAMP, base = ramp5(color);
    const map = new Map<number, number>(); base.forEach((c, i) => map.set(abgr(c), abgr(R6[Math.max(0, i - (i < 2 ? 0 : 1))])));
    return { w: s.w, h: s.h, px: Uint32Array.from(s.px, p => map.get(p) ?? p) };
  }
  w = 96; h = 120; const R = mulberry32(kind * 977 + variant * 131 + (color & 0xffff) + 7);
  // trunk and a fork into thick limbs, then smaller limbs into the masses
  for (let y = 70; y < h; y++) { const fl = y > h - 5 ? (y - (h - 5)) : 0; for (let x = 44 - fl; x <= 51 + fl; x++) { const k = (x - 44 + fl) / (7 + 2 * fl); put(x, y, k < .3 ? BARKL : k > .7 ? BARKD : (h32(x, y >> 2, 33) > .85 ? BARKD : BARK)); } }
  const fork = 74, L1 = [30 - variant * 3, 44], L2 = [66 + variant * 2, 42];
  limb(46, fork, L1[0], L1[1], 6, 3); limb(50, fork, L2[0], L2[1], 6, 3); limb(48, fork, 47, 40, 4, 2);
  // the masses: wide and lumpy, the lower ones in front
  const M: number[][] = [];
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + R(), rr = 6 + R() * 20, r = 12 + R() * 7; M.push([Math.max(r + 2, Math.min(w - r - 2, 48 + Math.cos(a) * rr * 1.45)), Math.max(r * .9 + 2, 40 + Math.sin(a) * rr * .62 - 2), r]); }
  M.push([48, 36, 17]); M.sort((p, q) => q[1] - p[1]); // front (lowest) first
  // leaf clumps packed over the masses
  const R3 = mulberry32(kind * 59 + variant * 13 + (color & 0xffff)), cl: number[][] = [], BK = 8, bk = new Map<number, number[][]>();
  const inMass = (x: number, y: number) => M.some(([cx, cy, r]) => Math.hypot(x - cx, (y - cy) * 1.1) < r);
  for (let tries = 0; tries < 9000 && cl.length < 640; tries++) { const x = 1 + R3() * (w - 2), y = 1 + R3() * 80; if (!inMass(x, y)) continue;
    const k = Math.floor(x / BK) + Math.floor(y / BK) * 64, near = [-65, -64, -63, -1, 0, 1, 63, 64, 65].flatMap(o => bk.get(k + o) ?? []);
    if (near.some(([px, py]) => Math.hypot(px - x, py - y) < 3.6)) continue; const c = [x, y, 2.4 + R3() * 1.4]; cl.push(c); (bk.get(k) ?? bk.set(k, []).get(k)!).push(c); }
  for (let y = 0; y < 84; y++) for (let x = 0; x < w; x++) {
    // the frontmost mass here (a lumpy rim: its radius wavers with the angle)
    let m: number[] | null = null, md = 0;
    for (const q of M) { const dx = x + .5 - q[0], dy = (y + .5 - q[1]) * 1.1, ang = Math.atan2(dy, dx), r = q[2] * (1 + .1 * Math.sin(ang * 6 + q[0])); const d = Math.hypot(dx, dy) / r; if (d < 1.06) { m = q; md = d; break; } }
    if (!m) continue;
    let cb = -1, ccx = 0, ccy = 0, cr = 1; const k0 = Math.floor(x / BK) + Math.floor(y / BK) * 64;
    for (const o of [-65, -64, -63, -1, 0, 1, 63, 64, 65]) for (const [px, py, r] of bk.get(k0 + o) ?? []) { const d = Math.hypot(x + .5 - px, y + .5 - py) / r; if (d < 1 && 1 - d > cb) { cb = 1 - d; ccx = px; ccy = py; cr = r; } }
    if (md > .92 && cb < 0) continue; // the rim is made of clumps
    const lm = -((x + .5 - m[0]) / m[2] * .66 + (y + .5 - m[1]) / m[2] * .75), lc = cb < 0 ? -1 : -((x + .5 - ccx) / cr * .66 + (y + .5 - ccy) / cr * .75);
    // a mass behind another is darkened along the front one's top edge (its shadow)
    let shade = 0; for (const q of M) { if (q === m) break; const d = Math.hypot(x + .5 - q[0], (y + .5 - q[1]) * 1.1) / q[2]; if (d < 1.3) shade = Math.max(shade, (1.3 - d) * .6); }
    const top = (1 - y / 84) * .08, v = .5 * lm + .36 * lc + top - .1 - (cb < 0 ? .36 : 0) - (cb >= 0 && cb < .2 ? .18 : 0) - shade;
    if (snowy && cb >= 0 && lc > .35 && lm > .1) { put(x, y, lc > .6 ? 0xf6f8f4 : 0xdde6ea); continue; }
    put(x, y, RAMP[band(v, STEPS6, bayAt(x, y), .03)]);
  }
  selOut(b, w, h, c => c === BARK || c === BARKL || c === BARKD ? undefined : mix(c, 0x0a1412, .7));
  return pack(b, w, h);
}
