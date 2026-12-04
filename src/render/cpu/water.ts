// render/cpu/water.ts — the art rules' water for the CPU view (render/artrules.ts; the GL view's freshFx and
// fallRules in render/gl/glsl.ts, swell() in render/gl/fpvgl.ts): the same numbers and the same hash, so the two
// views agree but for filtering. Colours are ABGR, as everywhere in the CPU renderer.
import { BAY, abgr, mixPix, mulPix } from '../../core/color';
import { h32 } from '../../core/noise';
import { FRESH, FRESH_BED, BED, freshBand } from '../../world/palette';
import { FALL_RAMP, FW as STEP, FALLS, FOAM_DASH, FOAM_LUMPS, SWELL, NT, waterNoise, SEA_FOAM, BREAKERS as BK, WET } from '../artrules';
import { WC, WLINE, CALM } from './palette';

const FW = FALL_RAMP.map(abgr), FR = FRESH.map(abgr), BEDW = BED.map(b => abgr(b[0]));
const FRL = abgr(0xd3e4e2), WHITE = abgr(0xffffff), PEBBLE = abgr(0xdbd9cc);
const fract = (v: number) => v - Math.floor(v), clamp01 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;

/** a tone from the falls' ramp (six steps), with dither only where two bands meet (e in ramp steps; bay the ordered
 *  dither) */
function rampF(e: number, bay: number) {
  e = e < 0 ? 0 : e > 5 ? 5 : e; let k = Math.floor(e + .5); const f = e + .5 - k;
  if (f < .14 && bay < .5 - f * 3.5) k--; else if (f > .86 && bay > .5 + (1 - f) * 3.5) k++;
  return FW[k < 0 ? 0 : k > 5 ? 5 : k];
}
/** lanes per unit on water d away */
export const fallRes = (d: number) => d < FALLS.NEAR[0] ? FALLS.RES[0] : d < FALLS.NEAR[1] ? FALLS.RES[1] : FALLS.RES[2];

/** a falls' face, a lane at a time (render/cpu/fpv.js draws a column of a face from one place on it; the GL view's
 *  fallRules): fallLane sets the place (its coordinate along the world axis nearest the face), the face's foot lo and
 *  lip hi, lanes a unit (res) and the time; fallAt then colours it at height z */
const FL = { lane: 0, q: 0, hl: 0, lo: 0, hi: 1, span: 1, res: 1, t: 0, foot: 1 };
export function fallLane(along: number, lo: number, hi: number, res: number, t: number) {
  const q = along * res * FALLS.LANE, lane = Math.floor(q);
  FL.q = q; FL.lane = lane; FL.hl = h32(lane, 9, 71); FL.lo = lo; FL.hi = hi; FL.span = Math.max(hi - lo, .3); FL.res = res; FL.t = t;
  FL.foot = FALLS.FOOT * (.6 + .8 * h32(lane, 11, 74));
}
export function fallAt(z: number) {
  const lz = Math.floor(z * FL.res), bay = BAY[((lz & 3) << 2) | (Math.floor(FL.q * 2) & 3)], hl = FL.hl;
  const drop = clamp01((FL.hi - z) / FL.span);
  let e = FALLS.TOP + (FALLS.BOTTOM - FALLS.TOP) * Math.pow(drop, FALLS.BRIGHTEN);
  const hs = h32(FL.lane, Math.floor(Math.sqrt(drop) * FALLS.CLUMPS - FL.t * (FALLS.SPEED + hl * .5) + hl * 7), 73);
  e += (hs - .5) * FALLS.SPREAD; if (hs > .92) e += 1;
  if (FL.hi - z < FALLS.LIP * (.6 + .8 * hl)) e = 4.6;
  return rampF(e + clamp01(1 - (z - FL.lo) / FL.foot) * FALLS.CHURN, bay);
}

/** running or still fresh water at (x, y): its colour by depth (the bed showing through near the shore, pebbles over
 *  gravel and cobbles), then streaks along the current's lanes, foam as dashes, a rare glint. f: the square's flags
 *  (world/chunk.ts wf), dir: its flow (wh), depth: to the bed (wn), bay: the square's ordered dither, res: lanes a unit */
export function freshRules(x: number, y: number, f: number, dir: number, depth: number, bay: number, res: number, t: number) {
  const dp = depth + (bay - .5) * .35, bed = (f >> 4) & 3, b = freshBand(dp), bm = b < 3 ? FRESH_BED[b] : 0;
  let c = bm > 0 ? mixPix(FR[b], BEDW[bed], bm) : FR[b];
  if (b === 0 && (bed === 1 || bed === 2)) { const r = h32(Math.floor(x * res * .5), Math.floor(y * res * .5), 66); if (r < .2) c = mulPix(c, .84, .84, .84); else if (r > .9) c = mixPix(c, PEBBLE, .3); }
  const foam = f & 3, spd = (f >> 2) & 3, still = dir >= 255, a = dir * .0247369, dx = still ? .8 : Math.cos(a), dy = still ? .6 : Math.sin(a);
  const s = x * dx + y * dy, lane = Math.floor((x * -dy + y * dx) * res), hl = h32(lane, still ? 7 : dir, 61);
  const sp = still ? .22 : .8 + spd * 1.1, per = still ? 9 + hl * 8 : 3 + hl * 3, len = still ? 1 : .9 + .45 * spd, ph = (s - t * sp) / per + hl * 13, seg = Math.floor(ph);
  if (hl > (still ? .7 : .5) && (ph - seg) * per < len && h32(lane, seg, 62) > .3) c = mixPix(c, FRL, still ? .22 : .3);
  if (foam === 3) { // where falls land: round lumps of white carried off by the current (FOAM_LUMPS)
    const fx = (x - dx * t * FOAM_LUMPS.DRIFT) * FOAM_LUMPS.SIZE, fy = (y - dy * t * FOAM_LUMPS.DRIFT) * FOAM_LUMPS.SIZE, cx = Math.floor(fx), cy = Math.floor(fy);
    if (h32(cx, cy, 75) < FOAM_LUMPS.SHARE) { const ox = fx - cx - .5 - (h32(cx, cy, 76) - .5) * .3, oy = fy - cy - .5 - (h32(cx, cy, 77) - .5) * .3, r = .28 + .2 * h32(cx, cy, 78), d = Math.hypot(ox, oy);
      if (d < r) { const lt = -(ox + oy) / r; c = lt > .35 ? FW[STEP.WHITE] : lt > -.45 ? FW[STEP.PALE] : FW[STEP.LIGHT]; } else if (d < r + .12) c = mixPix(c, FW[STEP.LIGHT], .5); } }
  else if (foam > 0) { const hf = h32(lane, dir, 65);
    if (hf < FOAM_DASH.LANES[foam - 1]) { const fp = fract((s - t * sp * 1.25) * FOAM_DASH.PER + hf * 7.13), dl = FOAM_DASH.LEN[foam - 1], G = FOAM_DASH.GAPS;
      if (fp < dl && !(fp > dl * G[0] && fp < dl * G[1]) && !(fp > dl * G[2] && fp < dl * G[3])) c = fp > dl * FOAM_DASH.WHITE ? (foam > 1 ? FW[STEP.WHITE] : FW[STEP.PALE]) : foam === 1 ? mixPix(c, FW[STEP.PALE], .6) : FW[STEP.PALE]; } }
  const gx = Math.floor(x * res * .5), gy = Math.floor(y * res * .5);
  if (h32(gx, gy, 64) > .9993 && (t * 1.7 + (gx & 15) * .7) % 2.4 < .22) c = WHITE;
  // lily pads (flag 128, world/chunk.ts LILIES): round leaves with a notch, a darker rim, now and then a flower
  pad.on = false;
  if ((f & 128) && depth >= .4) { const qx = Math.floor(x / 1.1), qy = Math.floor(y / 1.1), hp = h32(qx, qy, 81);
    if (hp < .62) { const cx = (qx + .22 + .56 * h32(qx, qy, 82)) * 1.1, cy = (qy + .22 + .56 * h32(qx, qy, 83)) * 1.1, vx = x - cx, vy = y - cy, rr = .27 + .2 * h32(qx, qy, 84), d = Math.hypot(vx, vy);
      if (d < rr) { const m = Math.atan2(vy, vx) - h32(qx, qy, 85) * 6.2832 + 3.1416, da = Math.abs(m - 6.2832 * Math.floor(m / 6.2832) - 3.1416);
        if (da > .32 || d < rr * .25) { pad.on = true; c = d > rr - .07 ? PAD[0] : h32(Math.floor(x * res), Math.floor(y * res), 86) > .7 ? PAD[1] : PAD[2];
          if (hp < .08 && d < .11) c = hp < .04 ? PAD[3] : PAD[4]; } } } }
  return c;
}
/** whether the last freshRules drew a lily pad (no mirror there) */
export const pad = { on: false };
const PAD = [0x3d6630, 0x709947, 0x54803b, 0xf2f0e3, 0xe8a1b8].map(abgr);

// ── the swell: waterNoise with its mipmaps (each level the average of four below, as GL makes them), sampled
// bilinearly between texel centres, tiling
const LEVELS: Float32Array[] = [];
function levels() {
  if (LEVELS.length) return LEVELS;
  let n = NT, cur = Float32Array.from(waterNoise(), v => v / 255); LEVELS.push(cur);
  while (n > 1) { const m = n >> 1, nxt = new Float32Array(m * m);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) nxt[y * m + x] = (cur[2 * y * n + 2 * x] + cur[2 * y * n + 2 * x + 1] + cur[(2 * y + 1) * n + 2 * x] + cur[(2 * y + 1) * n + 2 * x + 1]) / 4;
    LEVELS.push(nxt); cur = nxt; n = m; }
  return LEVELS;
}
function bilinear(l: number, u: number, v: number) {
  const L = LEVELS[l], n = NT >> l, x = u * n - .5, y = v * n - .5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, m = n - 1;
  const i0 = x0 & m, i1 = (x0 + 1) & m, j0 = (y0 & m) * n, j1 = ((y0 + 1) & m) * n;
  const a = L[j0 + i0] + (L[j0 + i1] - L[j0 + i0]) * fx, b = L[j1 + i0] + (L[j1 + i1] - L[j1 + i0]) * fx;
  return a + (b - a) * fy;
}
/** a layer's level of detail for a pixel covering `px` tiles of it */
const lodOf = (px: number) => Math.max(0, Math.min(LEVELS.length - 1, Math.log2(px * NT)));
/** one layer at (u, v) in tiles, at that level of detail (the nearest level: the GL view blends two, but the bands
 *  hardly differ and this is half the work) */
const layer = (u: number, v: number, lod: number) => bilinear(Math.round(lod), u, v);
/** the swell (render/gl/fpvgl.ts swell), a row of water pixels at a time: swellRow sets how much water a pixel covers
 *  (`across` units sideways, `along` units away: the filtering), swellAt samples it at (x, y) in the world, putting
 *  the big layer and the small, each -.5 to .5, in out */
const SR = { a: 0, b: 0 };
export function swellRow(across: number, along: number) { levels(); const px = Math.max(across, along); SR.a = lodOf(px / SWELL.A_SIZE); SR.b = lodOf(px / SWELL.B_SIZE); }
export function swellAt(x: number, y: number, t: number, out: number[]) {
  const A = SWELL.A_SIZE, B = SWELL.B_SIZE;
  out[0] = layer((x + SWELL.A_WIND[0] * t) / A, (y + SWELL.A_WIND[1] * t) / A, SR.a) - .5;
  out[1] = layer((x + SWELL.B_WIND[0] * t) / B + .37, (y + SWELL.B_WIND[1] * t) / B + .37, SR.b) - .5;
  return out;
}

// ── the sea by the art rules (the GL view's seaRules and waveZ, render/gl/glsl.ts; render/artrules.ts BREAKERS) in the
// map's own muted colours: breakers rolling in along the wave phase on open water, calm where it's shut in from the sea
const SF = SEA_FOAM.map(abgr);
/** whether the last seaRules drew foam (no mirror there) */
export const foam = { on: false };
/** the phase of the wave at a place with wave phase wn, at time t; how open the water is (0 calm, 1 the open sea) for
 *  the openness op (world/chunkgen.ts, 0–7) */
export const wavePh = (wn: number, t: number) => wn * BK.SPACE + t * BK.RATE;
export const openK = (op: number) => clamp01((op - BK.OPEN) / (BK.OPEN_FULL - BK.OPEN));
/** the sea at (x, y): depth, the wave phase wn and its slope (gx, gy), openness op, res pixels a unit, near (the lace),
 *  the screen's sideways direction on the ground (ax, ay), time t */
export function seaRules(x: number, y: number, depth: number, wn: number, gx: number, gy: number, op: number, res: number, near: boolean, ax: number, ay: number, t: number) {
  foam.on = false; const bay = BAY[((Math.floor(y * res) & 3) << 2) | (Math.floor(x * res) & 3)], ok = openK(op);
  const e = depth < .7 ? depth / .7 : depth < 1.8 ? 1 + (depth - .7) / 1.1 : depth < 3.8 ? 2 + (depth - 1.8) / 2 : depth < 8 ? 3 + (depth - 3.8) / 4.2 : depth < 16 ? 4 + (depth - 8) / 8 : 5;
  let k = Math.floor(e); const fr = e - k; if (fr > .86 && bay > .5 + (1 - fr) * 3.5) k++; const b = Math.max(0, Math.min(5, k));
  if (ok <= bay * .5) return CALM[b]; // shut in from the sea: calm (dithered where the swell starts)
  const ph = wavePh(wn, t), f = ph - Math.floor(ph), wave = Math.floor(ph), l = Math.hypot(gx, gy), nx = l > 1e-4 ? gx / l : 1, ny = l > 1e-4 ? gy / l : 0, u = -x * ny + y * nx;
  const c = f < .035 * ok ? WLINE[b] : f > 1 - .14 * ok ? WC[Math.min(b + 1, 5)] : WC[b];
  if (depth < BK.BREAK) {
    const hl = h32(Math.floor(u / BK.LUMP), wave, 91), k2 = (1 - depth / BK.BREAK) * ok, wf = BK.FOAM * k2 * (.55 + .9 * hl) * (near ? 1 : .8), fc = 1 - f;
    if (f < wf || fc < BK.FACE * .3 * k2 * (.6 + .8 * hl)) { foam.on = true; const q = (f < wf ? f / wf : 0) + (bay - .5) * .25; return q < .35 ? SF[3] : q < .7 ? SF[2] : SF[1]; }
    if (fc < BK.FACE * ok) { const q = fc / BK.FACE; return q < .55 ? WC[Math.max(b - 1, 0)] : q < .8 ? WC[Math.min(b + 1, 5)] : WC[Math.min(b + 2, 5)]; }
    if (near && f < wf + BK.LACE * k2) { const a = (f - wf) / (BK.LACE * k2), dr = Math.floor(f * res * 2.5), dl = Math.floor((x * ax + y * ay) * res * .16 + h32(dr, wave, 94) * 7);
      if (h32(dl, dr + wave * 97, 92) > .5 + a * .5) { foam.on = true; return h32(dl, dr, 93) > .5 ? SF[2] : SF[1]; } }
  }
  if (depth < BK.SWASH && f < .12 * ok) { foam.on = true; return mixPix(SF[2], c, f / .12); }
  return c;
}
/** how high the sea stands: f the wave phase's fraction (0 at the crest), depth, ok how open */
export function waveZ(f: number, depth: number, ok: number) {
  const A = depth > BK.BREAK ? BK.BUILD + (BK.SWELL - BK.BUILD) * Math.min(1, (depth - BK.BREAK) / 5) : BK.BUILD * Math.pow(depth / BK.BREAK, .8);
  const k = f < BK.BACK ? 1 - f / BK.BACK : f > 1 - BK.FACE ? (f - 1 + BK.FACE) / BK.FACE : 0; return A * k * k * ok;
}
const WETC = WET.WET, DAMPC = WET.DAMP, SHEET = mixPix(WC[0], SF[2], .35);
/** the beach after each wave (the GL view's, render/artrules.ts WET): p the sand's colour at (x, y), up how far from
 *  the water, wn and op the nearest sea square's wave phase and openness, t the time */
export function wetSand(p: number, x: number, y: number, up: number, wn: number, op: number, t: number) {
  const ok = openK(op); if (ok <= 0) return p;
  const bay = BAY[((Math.floor(y * 8) & 3) << 2) | (Math.floor(x * 8) & 3)], ph = wavePh(wn, t), f = ph - Math.floor(ph);
  const R = WET.REACH * ok * (.45 + .55 * h32(Math.floor((x + y) / WET.LUMP), Math.floor(ph), 95)), run = f < WET.RUN ? Math.sin(f / WET.RUN * Math.PI) * R : 0;
  if (up < run) return run - up < .18 ? SF[3] : SHEET;
  const w = (up < R ? 1 - clamp01((f - WET.RUN * .5) / (1 - WET.RUN * .5)) : 0) + clamp01(1 - up / WET.DAMP_D) * .8, wb = w * 2 + (bay - .5) * .5;
  return wb > 1.25 ? mulPix(p, WETC[0], WETC[1], WETC[2]) : wb > .55 ? mulPix(p, DAMPC[0], DAMPC[1], DAMPC[2]) : p;
}
