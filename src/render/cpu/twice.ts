// render/cpu/twice.ts — the world's sprites drawn twice (for review: tools/art-twice.ts; only the trees, render/cpu/
// trees.ts, are in the showcase so far). Same sizes in the world as today's (render/cpu/sprites.js), twice the
// pixels, by the art rules (docs/DESIGN.md): one light from the upper left, five-step hue-shifted ramps, ordered
// dither only where two bands meet, outlines in the sprite's own darkest colours.
// Figures (people, bandits, the wolf, things) are built from parts, as a puppet is: tapered capsules and ellipses,
// each lit as a solid by its own ramp, the nearer drawn over the farther with a shadow line where one crosses another.
// One rig, so every view, act and frame of a figure comes out of the same shapes rather than being drawn apart.
import { mix } from '../../core/color';
declare const __SHOWCASE__: boolean;
import { mulberry32 } from '../../core/math';
import { h32 } from '../../core/noise';
import { band, bayAt, ramp5, ramp6, pack, selOut, STEPS, STEPS6, crowded, NB } from './trees';
import type { Spr } from './trees';
import { SKIN, HAIR, TUNIC, LEGS, CLOAK, SHOE, WOOD, IRON, FUR, FUR_D, FUR_L, EYE, NOSE, STEEL, MASK } from './sprites';

// ── the rig
type V3 = [number, number, number];
/** a part of a figure: where it covers (and its surface's facing there), its ramp, how near it is (z), a shift in
 *  its shading (tone), an override of its ramp by place (a belt across a tunic), no shadow line round it (line) */
export interface Part { hit: (x: number, y: number) => V3 | null; ramp: number[]; z: number; tone?: number; over?: (x: number, y: number, n: V3) => number[] | undefined; line?: boolean; soft?: number; bb?: number[] }
const L: V3 = [-.55, -.62, .56];
/** a capsule from a to b, its radius r0 at a narrowing (or widening) to r1 at b: lit as a tube */
export function cap(ax: number, ay: number, bx: number, by: number, r0: number, r1: number, ramp: number[], z: number, o: Partial<Part> = {}): Part {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-6;
  const R = Math.max(r0, r1);
  return { ramp, z, ...o, bb: [Math.min(ax, bx) - R, Math.min(ay, by) - R, Math.max(ax, bx) + R, Math.max(ay, by) + R], hit: (x, y) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)), r = r0 + (r1 - r0) * t, px = x - (ax + dx * t), py = y - (ay + dy * t), d2 = px * px + py * py;
    if (d2 > r * r) return null; const nx = px / r, ny = py / r; return [nx, ny, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))]; } };
}
/** an ellipse: lit as a ball */
export function ell(cx: number, cy: number, rx: number, ry: number, ramp: number[], z: number, o: Partial<Part> = {}): Part {
  return { ramp, z, ...o, bb: [cx - rx, cy - ry, cx + rx, cy + ry], hit: (x, y) => { const nx = (x - cx) / rx, ny = (y - cy) / ry, d = nx * nx + ny * ny; return d > 1 ? null : [nx, ny, Math.sqrt(1 - d)]; } };
}
/** a flat face (a box's side), facing n */
export function face(x0: number, y0: number, x1: number, y1: number, ramp: number[], z: number, n: V3 = [0, 0, 1], o: Partial<Part> = {}): Part {
  return { ramp, z, ...o, bb: [x0, y0, x1, y1], hit: (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1 ? n : null };
}
/** a part cut to where keep says */
export const clip = (p: Part, keep: (x: number, y: number) => boolean): Part => ({ ...p, hit: (x, y) => keep(x, y) ? p.hit(x, y) : null });
/** draws parts on a w×h sprite: each pixel the nearest part there, lit; a shadow line on a part where a nearer one
 *  crosses it; an outline of the sprite's own darkest colours round it (darker on the shadow side); then single
 *  pixels (eyes, buttons) as given. tint changes every colour last (a creature flashing when struck) */
export function rig(w: number, h: number, parts: Part[], pix: [number, number, number][] = [], o: { outline?: boolean; tint?: (c: number) => number } = {}): Spr {
  const b: (number | undefined)[] = new Array(w * h), who = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = -1, bz = -1e9, bn: V3 = [0, 0, 1];
    for (let i = 0; i < parts.length; i++) { const p = parts[i], q = p.bb; if (p.z <= bz || q && (x + .5 < q[0] || x + .5 > q[2] || y + .5 < q[1] || y + .5 > q[3])) continue; const n = p.hit(x + .5, y + .5); if (n) { best = i; bz = p.z; bn = n; } } // (each part's box first: most pixels miss most parts)
    if (best < 0) continue; const p = parts[best], f = p.soft ?? 1, v = (f * (bn[0] * L[0] + bn[1] * L[1]) + bn[2] * L[2] + (1 - f) * .25 - .5) * .62 + (p.tone ?? 0); // (soft: a rounder part lit flatter, so a face turned from the light isn't lost in shadow)
    const ramp = p.over?.(x + .5, y + .5, bn) ?? p.ramp; b[y * w + x] = ramp[band(v, STEPS, bayAt(x, y), 0)]; who[y * w + x] = best; } // (no dither: at this size the bands stay clean)
  // shadow lines: a farther part next to a nearer one darkens along the edge (deepest where the nearer one's shadow falls: below, right)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, me = who[i]; if (me < 0 || parts[me].line === false) continue;
    for (const [dx, dy, deep] of [[-1, 0, 1], [0, -1, 1], [1, 0, 0], [0, 1, 0]] as const) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const q = who[Y * w + X]; if (q < 0 || q === me || parts[q].z <= parts[me].z + .4 || parts[q].line === false) continue;
      b[i] = parts[me].ramp[deep ? 0 : 1]; if (deep) break; } }
  for (const [x, y, c] of pix) if (x >= 0 && y >= 0 && x < w && y < h) b[y * w + x] = c;
  if (o.outline !== false) { const s2 = b.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (s2[y * w + x] !== undefined) continue;
      for (const [dx, dy, dark] of [[-1, 0, 1], [0, -1, 1], [1, 0, 0], [0, 1, 0]] as const) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const k = Y * w + X, c = s2[k]; if (c === undefined) continue; const pr = who[k] >= 0 ? parts[who[k]].ramp[0] : c;
        b[y * w + x] = dark ? mix(pr, 0x14182a, .5) : mix(pr, 0x14182a, .25); if (dark) break; } } }
  if (o.tint) for (let i = 0; i < b.length; i++) if (b[i] !== undefined) b[i] = o.tint(b[i]!);
  return pack(b, w, h);
}
/** a mirror image (a figure facing left from one facing right) */
export const flip = (s: Spr): Spr => ({ w: s.w, h: s.h, px: Uint32Array.from({ length: s.w * s.h }, (_, i) => s.px[Math.floor(i / s.w) * s.w + s.w - 1 - (i % s.w)]) });
const r5 = (c: number) => ramp5(c);

// ── people (render/cpu/sprites.js personSprite, 12×24): 24×48. view 0 front, 1 back, 2 facing right, 3 left;
// act 0 walking, 1 standing, 2 hoeing, 3 hammering; frame 0/1. look: skin, hair (and its length), tunic, legs or a
// long dress; cold: a hooded cloak. extra: parts and pixels to add (a bandit's sword and mask)
export interface Look { sk: number; hr: number; tu: number; lg: number; dress: boolean; cl: number; long: boolean }
/** the people-shaped creatures (game/combat.ts; render/people.ts adds these to their looks): goblins (green-grey
 *  skin, rags, small: drawn shorter), cultists (deep red or black robes, hooded), the dead (bone, grave rags) */
const GOB_SKIN = [0x7a8a4a, 0x6a7a52, 0x8a8a5a], RAGS = [0x5a4a32, 0x4a4030, 0x6a5a3a], ROBE = [0x6a1e1e, 0x2a2026, 0x4a1a2a], BONE = 0xd6ceb6, GRAVE = [0x4a4a44, 0x3e3a34, 0x5a5448];
export function lookOf(look: number): Look {
  const q = (k: number) => h32(look, k, 97), kind = Math.floor(look / 1e6), pick = (a: number[], k: number) => a[Math.floor(q(k) * a.length)];
  if (kind === 2) return { sk: pick(GOB_SKIN, 1), hr: 0x2a2a1a, tu: pick(RAGS, 2), lg: pick(RAGS, 3), dress: false, cl: pick(RAGS, 4), long: false };
  if (kind === 3) { const r = pick(ROBE, 2); return { sk: SKIN[Math.floor(q(1) * 2)], hr: 0x2a2a2a, tu: r, lg: r, dress: true, cl: mix(r, 0x000000, .25), long: false }; }
  if (kind === 4) return { sk: BONE, hr: BONE, tu: pick(GRAVE, 2), lg: BONE, dress: false, cl: pick(GRAVE, 4), long: false };
  return { sk: SKIN[(q(1) * 4) | 0], hr: HAIR[(q(2) * 6) | 0], tu: TUNIC[(q(3) * 8) | 0], lg: LEGS[(q(4) * 4) | 0], dress: q(5) < .4, cl: CLOAK[(q(6) * 4) | 0], long: q(5) < .4 ? q(7) < .7 : q(7) < .15 };
}
const DARK_EYE = 0x2e221a;
export function personTwice(look: number, cold: boolean, view: number, act: number, frame: number, extra?: (P: Part[], pix: [number, number, number][], k: Look) => void, tint?: (c: number) => number): Spr {
  if (view === 3) return flip(personTwice(look, cold, 2, act, frame, extra, tint));
  const k = { ...lookOf(look) }; if (cold) k.long = false; // (long hair stays under the hood)
  const SK = r5(k.sk), HR = r5(k.hr), TU = r5(k.tu), SL = r5(mix(k.tu, 0x14182a, .12)), LG = r5(k.lg), SH = r5(SHOE), CL = r5(k.cl), BE = r5(mix(k.tu, 0x2a1c12, .55));
  const P: Part[] = [], pix: [number, number, number][] = [], side = view === 2, walk = act === 0;
  const belt = (y0: number) => (_x: number, y: number) => y >= y0 && y < y0 + 2 ? BE : undefined;
  if (!side) { // ── front and back
    const back = view === 1, up = walk ? frame : -1;
    const foot = (i: number) => [i ? 14.5 : 9.5, up === i ? 42.4 : 44] as const;
    for (const i of [0, 1]) { const [fx, fy] = foot(i); if (!k.dress) P.push(cap(i ? 14.3 : 9.7, 30.5, fx, fy, 2.4, 2.1, LG, 2, { tone: i ? -.04 : 0 }));
      P.push(ell(fx, fy + 1.6, 2.7, 1.7, SH, 3)); }
    if (k.dress) P.push(cap(12, 25, 12, 41.5, 4.9, 6.3, TU, 4, { over: (_x, y) => y > 40.5 ? r5(mix(k.tu, 0x14182a, .25)) : undefined }));
    P.push(clip(cap(12, 19.6, 12, 27.6, 5.2, 4.9, TU, 5, { over: belt(25) }), (_x, y) => y > 16.2)); // (square shoulders)
    const sw = walk ? (frame ? 1 : -1) : 0, tool = act === 2 || act === 3;
    if (!tool) for (const i of [0, 1]) { const sx = i ? 18.1 : 5.9, hx = i ? 18.9 : 5.1, hy = 28.3 + (i ? -sw : sw) * .9;
      P.push(cap(sx, 18.8, hx, hy, 2, 1.7, SL, 6, { tone: i ? -.06 : 0 })); P.push(ell(hx, hy + 1.3, 1.6, 1.5, SK, 6.5)); }
    else { P.push(cap(6.6, 18.6, 7.5, 26, 2, 1.7, SL, 6)); P.push(cap(17.4, 18.6, 16.5, 26, 2, 1.7, SL, 6)); P.push(ell(12, 26.5, 2.6, 1.6, SK, 6.6)); // (a tool held in front)
      P.push(cap(12, act === 2 ? 14 : 22, 12, act === 2 ? 44 : 31, .9, .9, r5(WOOD), 6.5)); if (act === 3) P.push(cap(9.5, 31.5, 14.5, 31.5, 1.6, 1.6, r5(IRON), 6.6)); }
    P.push(cap(12, 13.5, 12, 16.5, 1.9, 2, SK, 3, { tone: -.12 }));
    P.push(ell(12, 8.6, 4.7, 5.3, SK, 7, { soft: .5 }));
    if (back) { P.push(ell(12, 8.2, 5, 5.4, HR, 8)); if (k.long) P.push(cap(12, 9, 12, 16.5, 4.8, 4.2, HR, 7.5)); }
    else { P.push(clip(ell(12, 7.4, 5.1, 4.7, HR, 8), (x, y) => y < 6.8 || Math.abs(x - 12) > 3.7 && y < (k.long ? 15 : 10.5)));
      if (k.long) P.push(clip(cap(12, 8, 12, 16, 5.3, 4.6, HR, 6.8), (x) => Math.abs(x - 12) > 3.2));
      pix.push([10, 9, DARK_EYE], [10, 10, DARK_EYE], [13, 9, DARK_EYE], [13, 10, DARK_EYE], [11, 12, mix(k.sk, 0x6a3a2a, .35)], [12, 12, mix(k.sk, 0x6a3a2a, .35)]); }
    if (cold) { P.push(clip(ell(12, 8.2, 5.9, 6.4, CL, 9), (x, y) => back || ((x - 12) / 3.8) ** 2 + ((y - 9.8) / 4.3) ** 2 > 1));
      P.push(clip(cap(12, 19.6, 12, 28, 6, 7, CL, 8.5), (x, y) => y > 15.6 && (back || Math.abs(x - 12) > 1.2 || y < 20))); }
  } else { // ── from the side, facing right
    const stride = walk && frame === 0, pass = walk && frame === 1;
    const leg = (kx: number, ky: number, fx: number, fy: number, z: number, tone: number) => {
      if (!k.dress) { P.push(cap(12, 30.5, kx, ky, 2.5, 2.2, LG, z, { tone })); P.push(cap(kx, ky, fx, fy, 2.2, 1.9, LG, z, { tone })); }
      P.push(ell(fx + 1, fy + 1.5, 2.9, 1.6, SH, z + .1, { tone })); };
    if (stride) { leg(10.6, 37.4, 8, 43.6, 1, -.06); leg(14.3, 37.2, 16, 44, 3, 0); }
    else if (pass) { leg(13.6, 36.8, 11.6, 42.3, 1, -.06); leg(12.2, 37.5, 12, 44, 3, 0); }
    else { leg(11.2, 37.5, 10.8, 44, 1, -.06); leg(12.6, 37.5, 12.8, 44, 3, 0); }
    if (k.dress) P.push(cap(12, 25, 12.4, 41.5, 4.3, 5.6, TU, 4, { over: (_x, y) => y > 40.5 ? r5(mix(k.tu, 0x14182a, .25)) : undefined }));
    P.push(clip(cap(12, 19.4, 12, 27.6, 4.7, 4.4, TU, 5, { over: belt(25) }), (_x, y) => y > 16.4));
    const arm = (hx: number, hy: number, z: number, tone: number) => { P.push(cap(12, 18.4, hx, hy, 2, 1.7, SL, z, { tone })); P.push(ell(hx, hy + 1, 1.6, 1.5, SK, z + .1, { tone })); };
    if (act === 2) { // the hoe: up over the shoulder, then struck down in front
      if (frame === 0) { arm(15, 12.5, 6, 0); arm(13.5, 15, 2, -.06); P.push(cap(10.5, 21, 19.5, 2.5, .9, .9, r5(WOOD), 6.5)); P.push(cap(19, 2, 22.4, 4.6, 1.3, 1.1, r5(IRON), 6.6)); }
      else { arm(17, 26, 6, 0); arm(15.5, 25, 2, -.06); P.push(cap(13, 18, 21.5, 45.5, .9, .9, r5(WOOD), 6.5)); P.push(cap(19.5, 46, 23.2, 46, 1.2, 1, r5(IRON), 6.6)); } }
    else if (act === 3) { // the hammer: up, then down
      if (frame === 0) { arm(16.5, 10, 6, 0); P.push(cap(16.8, 10, 17.6, 3.6, .9, .9, r5(WOOD), 6.5)); P.push(cap(15.2, 2.6, 21, 2.6, 1.7, 1.7, r5(IRON), 6.6)); }
      else { arm(18, 23, 6, 0); P.push(cap(18.2, 23, 19, 28.5, .9, .9, r5(WOOD), 6.5)); P.push(cap(16.4, 30, 22.2, 30, 1.7, 1.7, r5(IRON), 6.6)); }
      arm(10.5, 27, 2, -.06); }
    else { const s = stride ? 3.2 : 0; arm(12 - s, 28, 6, 0); arm(12 + s, 27.8, 2, -.06); }
    P.push(cap(12, 13.5, 12.6, 16.5, 1.8, 1.9, SK, 3, { tone: -.12 }));
    P.push(ell(12.6, 8.6, 4.5, 5.3, SK, 7, { soft: .35 })); P.push(cap(16.4, 9, 17.3, 10.4, 1, .8, SK, 7.2, { soft: .35, line: false })); // head, nose
    P.push(clip(ell(12.1, 7.6, 5, 5, HR, 8), (x, y) => y < 5.6 || x < 13 - (y - 5.6) * .3 && y < (k.long ? 15 : 11.5)));
    if (k.long) P.push(clip(cap(10.6, 8, 9.8, 16, 3.6, 3, HR, 7.6), (x) => x < 12.4));
    P.push(ell(12.2, 10, .9, 1.2, r5(mix(k.sk, 0x8a4a3a, .12)), 7.3, { line: false, soft: .3 })); // ear
    pix.push([15, 9, DARK_EYE], [15, 10, DARK_EYE], [16, 12, mix(k.sk, 0x6a3a2a, .35)]);
    if (cold) { P.push(clip(ell(12.3, 8.4, 6, 6.6, CL, 9), (x, y) => !(x > 14.2 && y > 5.8 && y < 13.8)));
      P.push(clip(cap(11.6, 19.4, 11.2, 28, 5.2, 6.2, CL, 8.5), (_x, y) => y > 15.8)); }
  }
  extra?.(P, pix, k);
  return rig(24, 48, P, pix, { tint });
}

// ── a bandit (render/cpu/sprites.js banditSprite): a person in a hooded cloak with a cloth over the face and a sword.
// pose 0 walking, 1 sword raised (the tell), 2 striking, 3 lying dead (48×14), 4 standing; hurt 2 white, 1 pale
const hurtTint = (hurt: number) => hurt === 2 ? () => 0xffffff : hurt ? (c: number) => mix(c, 0xffe0d0, .55) : undefined;
export function banditTwice(look: number, view: number, pose: number, frame: number, hurt = 0): Spr {
  if (view === 3) return flip(banditTwice(look, 2, pose, frame, hurt));
  const ST = r5(STEEL), GD = r5(0xc8a24a), MK = r5(MASK);
  if (pose === 3) { const k = lookOf(look), P: Part[] = [];
    P.push(cap(4, 8, 17, 8.5, 2.6, 2.8, r5(k.lg), 2)); P.push(ell(3, 8, 2, 2.8, r5(SHOE), 2.2));
    P.push(cap(18, 7.6, 31, 7.4, 4.4, 4.6, r5(k.tu), 3)); P.push(cap(19, 5.6, 31, 5.4, 3.6, 3.6, r5(k.cl), 3.5));
    P.push(ell(37, 7.4, 4.6, 4.2, r5(k.sk), 4)); P.push(clip(ell(36.6, 6.8, 5.6, 5.2, r5(k.cl), 5), (x, y) => !(y > 6.5 && x > 34.5 && x < 41)));
    if (look < 2e6) P.push(face(34.6, 8.8, 40.8, 11, MK, 5.5)); P.push(cap(6, 12.4, 25, 12.4, .9, .9, ST, 1)); P.push(cap(25, 12.4, 28, 12.4, 1, 1, r5(0x4e3520), 1.1));
    return rig(48, 14, P, [[37, 7, DARK_EYE], [39, 7, DARK_EYE]], { tint: hurtTint(hurt) }); }
  const act = pose === 1 || pose === 2 ? 3 : pose === 4 ? 1 : 0;
  return personTwice(look, true, view, act, pose === 2 ? 1 : pose === 1 ? 0 : frame, (P, pix) => {
    for (let i = P.length - 1; i >= 0; i--) if (P[i].ramp[2] === WOOD || P[i].ramp[2] === IRON) P.splice(i, 1); // (no hammer: a sword)
    if (look >= 2e6) { /* (goblins, cultists and the dead go bare-faced) */ } else if (view === 0) P.push(face(8.4, 10.6, 15.6, 13.4, MK, 9.5)); else if (view === 2) P.push(clip(face(13, 10.4, 18.4, 13.6, MK, 9.5), (x, y) => x < 17.6 || y > 11.4));
    if (view === 2) {
      if (pose === 1) { P.push(cap(17.2, 9.8, 17.8, .8, 1.1, .7, ST, 9.6)); P.push(cap(15, 10.6, 19.4, 10.6, .8, .8, GD, 9.7)); }
      else if (pose === 2) { P.push(cap(19, 23.6, 23, 37.5, 1.1, .7, ST, 9.6)); P.push(cap(17, 23, 20.6, 22, .8, .8, GD, 9.7)); }
      else { P.push(cap(12.4, 29.6, 12.8, 41.5, 1.1, .7, ST, 6.4)); P.push(cap(10.6, 28.8, 14.2, 28.8, .8, .8, GD, 6.5)); } }
    else if (view === 0) {
      if (pose === 1) { P.push(cap(19, 15, 19, 1.4, 1.1, .7, ST, 9.6)); P.push(cap(17, 16, 21, 16, .8, .8, GD, 9.7)); P.push(cap(17.4, 18.6, 19, 17, 2, 1.7, r5(lookOf(look).tu), 9.4)); }
      else if (pose === 2) { P.push(cap(17, 27, 10, 38, 1.1, .7, ST, 9.6)); P.push(cap(16, 25.6, 19, 28, .8, .8, GD, 9.7)); }
      else { P.push(cap(18.6, 30.5, 18.8, 42.5, 1.1, .7, ST, 6.4)); P.push(cap(16.8, 29.6, 20.4, 29.6, .8, .8, GD, 6.5)); } }
    else P.push(cap(18.4, pose === 1 ? 14 : 29.5, 18.6, pose === 1 ? 1.5 : 40, 1.1, .7, r5(mix(STEEL, 0x14182a, .25)), 9.6));
    void pix; }, hurtTint(hurt));
}

// ── the wolf (render/cpu/sprites.js wolfSprite, 22×12 from the side): 44×24 from the side, 24×24 from the front or
// behind, 44×14 dead. pose 0 trotting (frame 0/1), 1 crouched, 2 lunging, 3 dead; hurt 2 white, 1 pale
export function wolfTwice(view: number, pose: number, frame: number, hurt = 0): Spr {
  if (view === 3) return flip(wolfTwice(2, pose, frame, hurt));
  const F = r5(FUR), FD = r5(FUR_D), FL = r5(FUR_L), tint = hurtTint(hurt);
  // the coat: the belly and throat pale, the back's ridge dark
  const coat = (_x: number, _y: number, n: V3) => n[1] > .42 ? FL : n[1] < -.6 ? FD : undefined;
  const P: Part[] = [], pix: [number, number, number][] = [];
  if (view === 2) {
    if (pose === 3) { // lying on its side
      P.push(ell(19, 8.4, 12, 4.2, F, 3, { over: coat, line: false })); P.push(ell(10, 8.6, 5, 4.4, F, 3.2, { over: coat, line: false }));
      P.push(cap(30, 8, 34, 8.4, 3, 2.8, F, 3.4, { line: false })); P.push(ell(36.4, 8.6, 4, 3.2, F, 4)); P.push(cap(38, 9.6, 42.4, 10.2, 1.6, 1.2, F, 4.2));
      P.push(cap(34, 6, 33, 3.2, 1.2, .5, FD, 3.6)); P.push(cap(6, 9, 1, 11, 2.2, 1.2, F, 2.6));
      for (const x of [13, 16, 25, 28]) P.push(cap(x, 11, x + 2.4, 13.2, 1.2, 1, FD, 2));
      return rig(44, 14, P, [[37, 8, FD[0]], [38, 8, FD[0]], [43, 10, NOSE]], { tint }); }
    const dy = pose === 1 ? 2 : 0, hx = pose === 2 ? 2.5 : 0, lowHead = pose === 1 ? 3 : 0;
    // the body's masses run into each other (no line between them): barrel, chest and shoulders, haunch, neck
    const M = { over: coat, line: false };
    P.push(ell(19 + hx * .3, 11.6 + dy, 10.6, 4.8, F, 3, M)); P.push(ell(27.6 + hx * .5, 11.2 + dy, 5.8, 5.4, F, 3.4, M));
    P.push(ell(11.4, 11.8 + dy, 5.4, 5.2, F, 3.3, M));
    const hdx = 34.4 + hx, hdy = 7.2 + dy + lowHead;
    P.push(cap(29 + hx * .6, 10 + dy, hdx - 1.5, hdy + .6, 3.6, 3, F, 3.6, M));
    P.push(ell(hdx, hdy, 4.2, 3.5, F, 5)); P.push(cap(hdx + 2, hdy + 1.4, hdx + 6.8, hdy + 2.2, 1.9, 1.3, F, 5.2, { over: coat }));
    P.push(cap(hdx - 1.6, hdy - 2.6, hdx - 2.1, hdy - 6, 1.4, .5, FD, 5.4)); P.push(cap(hdx + .6, hdy - 2.8, hdx + .8, hdy - 6.2, 1.3, .5, F, 4.8));
    pix.push([Math.round(hdx + 1.6), Math.round(hdy - .6), EYE], [Math.round(hdx + 7.2), Math.round(hdy + 1.6), NOSE]);
    // the tail, low and bushy
    P.push(cap(7.4, 9.6 + dy, 1.6, 15.6 + dy * .5, 2.5, 1.6, F, 2.8, { over: (x, y, n) => n[1] < -.4 ? FD : y > 14 + dy ? FL : undefined }));
    // legs: forelegs straight, hind legs bent at the hock; the far pair darker and behind
    const fore = (x0: number, x1: number, z: number, t: number, lift = 0) => { P.push(cap(x0, 14 + dy, x1, 22.4 - lift, 1.7, 1.2, F, z, { tone: t })); P.push(ell(x1 + .8, 22.6 - lift, 1.6, 1, FD, z + .1, { tone: t })); };
    const hind = (x0: number, kx: number, x1: number, z: number, t: number, lift = 0) => { P.push(cap(x0, 14 + dy, kx, 18.6 + dy * .5, 2, 1.3, F, z, { tone: t })); P.push(cap(kx, 18.6 + dy * .5, x1, 22.4 - lift, 1.3, 1.1, F, z, { tone: t })); P.push(ell(x1 + .8, 22.6 - lift, 1.5, 1, FD, z + .1, { tone: t })); };
    if (pose === 2) { fore(30, 37, 4, 0, 4); fore(28.5, 35, 2, -.08, 3); hind(12, 7, 4, 4, 0); hind(10, 5.6, 2.6, 2, -.08); }
    else if (pose === 1) { fore(29, 30, 4, 0); fore(27, 27.8, 2, -.08); hind(12.5, 10.4, 13.6, 4, 0); hind(10.5, 8.4, 11.6, 2, -.08); }
    else if (frame) { fore(29.5, 32, 4, 0, 1.2); fore(27.5, 25.6, 2, -.08); hind(12.6, 10.8, 13, 4, 0); hind(10.6, 8, 6.4, 2, -.08, 1.2); }
    else { fore(28.6, 28.8, 4, 0); fore(28.2, 29.6, 2, -.08); hind(11.6, 9.4, 10.6, 4, 0); hind(11.2, 9.4, 11.8, 2, -.08); }
    return rig(44, 24, P, pix, { tint }); }
  const dy = pose === 1 ? 1.5 : 0;
  if (view === 0) { // from the front: head, ears up, eyes, muzzle, chest, forelegs
    if (pose !== 3) { P.push(ell(12, 16.4, 5.6, 5, F, 2, { over: coat })); for (const x of [9.4, 14.6]) { P.push(cap(x, 18, x, 22.6, 1.6, 1.3, F, 3)); P.push(ell(x, 22.8, 1.7, 1, FD, 3.1)); } }
    P.push(ell(12, 8.4 + dy, 5.4, 4.8, F, 5, { over: coat })); P.push(ell(12, 11.6 + dy, 2.6, 2.2, FL, 6));
    for (const s of [-1, 1]) P.push(cap(12 + s * 3.4, 5 + dy, 12 + s * 4, 1 + dy, 1.6, .5, FD, 5.2));
    pix.push([10, Math.round(8 + dy), EYE], [14, Math.round(8 + dy), EYE], [11, Math.round(12 + dy), NOSE], [12, Math.round(12 + dy), NOSE]);
    return rig(24, 24, P, pix, { tint }); }
  // from behind: haunches, the tail, hind legs, ears over the top
  P.push(ell(12, 7, 4.4, 3.6, F, 1)); for (const s of [-1, 1]) P.push(cap(12 + s * 2.8, 4.6, 12 + s * 3.4, 1, 1.4, .5, FD, 1.2));
  P.push(ell(12, 14, 6.4, 6, F, 3, { over: coat }));
  if (pose !== 3) for (const x of [8.6, 15.4]) { P.push(cap(x, 18, x, 22.6, 1.8, 1.3, F, 2.6)); P.push(ell(x, 22.8, 1.7, 1, FD, 2.7)); }
  P.push(cap(12, 12, 12, 20.6, 2.4, 1.6, F, 4, { over: (_x, y) => y > 18.6 ? FL : undefined }));
  return rig(24, 24, P, pix, { tint });
}

// ── a horse (game/horse.ts; render/cpu/sprites.js horseSprite): 56×44 from the side (facing right), 28×44 from the
// front or behind; standing (pose 0) or walking (pose 1, two frames); its coat's colour, the mane, tail and lower legs
// darker, the hooves near black
const HOOF = 0x2a2420, HEYE = 0x120e0c;
export function horseTwice(view: number, pose: number, frame: number, coat: number): Spr {
  if (view === 3) return flip(horseTwice(2, pose, frame, coat));
  const C = r5(coat), D = r5(mix(coat, 0x1a1410, .55)), H = r5(HOOF), P: Part[] = [], pix: [number, number, number][] = [];
  const lower = (_x: number, y: number) => y > 33 ? D : undefined, M = { line: false };
  if (view === 2) {
    // the body's masses run into each other: haunch, barrel, chest; the neck up to the head held high
    P.push(ell(15, 19, 7.2, 7.4, C, 3, M)); P.push(ell(26, 20.5, 12.5, 6.8, C, 3.1, M)); P.push(ell(37, 19.5, 6.4, 7.4, C, 3.3, M));
    P.push(cap(39, 16, 45, 7, 4.6, 3, C, 3.6, M)); P.push(cap(45.5, 6, 52, 11.5, 3.2, 2.1, C, 4));
    P.push(cap(36.5, 13.5, 43.5, 3.5, 1.5, 1.1, D, 3.9)); P.push(cap(44.6, 3.6, 45, .8, 1, .4, D, 4.2)); // the mane, an ear
    pix.push([48, 7, HEYE], [52, 12, NOSE]);
    P.push(cap(9.5, 15, 6.5, 29 + (pose ? frame * 1.5 : 0), 1.9, 2.6, D, 2.4)); // the tail
    // legs: the near pair over the far pair (darker); walking, a pair swings
    const leg = (x0: number, x1: number, z: number, t: number, lift: number) => { P.push(cap(x0, 24, x1, 40 - lift, 1.9, 1.2, C, z, { tone: t, over: lower }));
      P.push(face(x1 - 1.4, 40 - lift, x1 + 1.6, 42.5 - lift, H, z + .1, [0, 0, 1], { tone: t })); };
    const sw = pose ? (frame ? 2.2 : -2.2) : 0;
    leg(36, 36 + sw, 4, 0, pose && frame ? 1.5 : 0); leg(38.5, 38.5 - sw, 2, -.1, pose && !frame ? 1.5 : 0);
    leg(16, 15 - sw, 4, 0, pose && !frame ? 1.5 : 0); leg(18.5, 18 + sw, 2, -.1, pose && frame ? 1.5 : 0);
    return rig(56, 44, P, pix); }
  if (view === 0) { // from the front: the head toward you, ears up, the chest, forelegs
    P.push(ell(14, 22, 7.4, 7, C, 2, M)); P.push(cap(14, 18, 14, 9, 4.4, 3.4, C, 3, M));
    P.push(cap(14, 8, 14, 17, 3.2, 2.4, C, 4)); P.push(ell(14, 17.5, 2.6, 1.8, D, 4.2));
    for (const s of [-1, 1]) P.push(cap(14 + s * 2.4, 4.6, 14 + s * 3, 1.2, 1.1, .4, D, 4.3));
    pix.push([11, 10, HEYE], [17, 10, HEYE], [13, 18, NOSE], [15, 18, NOSE]);
    for (const [x, l] of [[10.5, pose && frame ? 1.5 : 0], [17.5, pose && !frame ? 1.5 : 0]]) { P.push(cap(x, 26, x, 40 - l, 1.9, 1.3, C, 3, { over: lower })); P.push(face(x - 1.6, 40 - l, x + 1.6, 42.5 - l, H, 3.1)); }
    return rig(28, 44, P, pix); }
  // from behind: the haunches, the tail between them, hind legs, the ears over the top
  P.push(cap(14, 12, 14, 4, 3.4, 2.6, C, 1, M)); for (const s of [-1, 1]) P.push(cap(14 + s * 2.2, 3, 14 + s * 2.6, .6, 1, .4, D, 1.2));
  P.push(ell(14, 20, 8, 7.6, C, 3, M)); P.push(cap(14, 15, 14 + (pose ? (frame ? 1 : -1) : 0), 31, 1.8, 2.4, D, 4));
  for (const [x, l] of [[10, pose && !frame ? 1.5 : 0], [18, pose && frame ? 1.5 : 0]]) { P.push(cap(x, 25, x, 40 - l, 2, 1.3, C, 3, { over: lower })); P.push(face(x - 1.6, 40 - l, x + 1.6, 42.5 - l, H, 3.1)); }
  return rig(28, 44, P, pix);
}

// ── plants by the water (render/cpu/sprites.js plantSprite, 12×26 and 12×6): reeds 24×52, cattails, stones 24×12
const REEDS = [0x6f7f3a, 0x58682e, 0x8f9a52].map(r5), TIP = r5(0xb2a868), HEAD = r5(0x6b4a2a), STONE = [0x8a8d88, 0x75776f, 0xa6a69c].map(r5);
export function plantTwice(kind: number, variant: number): Spr {
  const R = mulberry32(kind * 131 + variant * 17 + 5), P: Part[] = [];
  if (kind === 2) { // stones: a few rounded pebbles, lit from the upper left, darker and wet at the foot
    const n = 2 + ((R() * 3) | 0);
    for (let k = 0; k < n; k++) { const cx = 3 + R() * 18, rx = 2.2 + R() * 3, ry = 1.8 + R() * 2.2, ramp = STONE[(R() * 3) | 0];
      P.push(ell(cx, 12 - ry * .8, rx, ry, ramp, k + R() * .5, { over: (_x, y) => y > 11 ? [ramp[0], ramp[0], ramp[1], ramp[1], ramp[2]] : undefined })); }
    return rig(24, 12, P);
  }
  // reeds: blades that taper and arch, their tips straw; cattails add stiff stalks with a brown head
  const n = 9 + ((R() * 5) | 0);
  for (let k = 0; k < n; k++) { const x0 = 3 + R() * 18, bh = 52 * (.42 + R() * .55), lean = (R() - .5) * .5, curl = (R() - .5) * .014, ramp = REEDS[(R() * 3) | 0];
    let px = x0, py = 51.5; const seg = 6;
    for (let s = 1; s <= seg; s++) { const q = bh * s / seg, nx = x0 + lean * q + curl * q * q, ny = 51.5 - q, r0 = 1.25 * (1 - (s - 1) / seg) + .35, r1 = 1.25 * (1 - s / seg) + .35;
      P.push(cap(px, py, nx, ny, r0, r1, s === seg ? TIP : ramp, k + s * .01, { line: false, tone: (s / seg) * .06 })); px = nx; py = ny; } }
  if (kind === 1) for (let k = 0; k < 2 + ((R() * 2) | 0); k++) { const x = 5 + R() * 14, top = 2 + R() * 9;
    P.push(cap(x, 51.5, x + .3, top, .8, .6, REEDS[2], 30 + k, { line: false })); P.push(cap(x + .2, top + 4, x + .3, top + 12, 1.8, 1.8, HEAD, 31 + k)); }
  return rig(24, 52, P, [], { outline: false }); // (thin blades: an outline would double them)
}

// ── tufts of grass (render/cpu/sprites.js tuftSprite: meadow, dry, lush, steppe, heath; 11 wide): 22 wide, twice as tall
const TUFTS = [[0x8fa452, 0x6f8640, 0xaabd68], [0xa3a65e, 0x828a46, 0xbcbf78], [0x6b8a3c, 0x4f6a2e, 0x86a64e], [0xc9c29a, 0xa39c6e, 0xe2dbb6], [0x6a4f80, 0x4c3a62, 0x8f6aa6]];
/** ground clutter (render/tufts.ts): pebbles, twigs, mushrooms, a few flowers */
const PEBBLE = [0x8a8d88, 0x9c9a90, 0x75776f].map(r5), TWIG = r5(0x5e4630), STEM = r5(0xd8ccb0), CAPS = [0xa83a2a, 0x8a5a36, 0xc8a46a].map(r5), STALK = r5(0x5a7a3a);
function clutterTwice(cls: number, variant: number): Spr {
  const R = mulberry32(cls * 61 + variant * 13 + 5), P: Part[] = [], pix: [number, number, number][] = [];
  if (cls === 5) { for (let k = 0, n = 2 + ((R() * 3) | 0); k < n; k++) { const rx = 1.6 + R() * 2.4, ry = 1.2 + R() * 1.4; P.push(ell(3 + R() * 10, 8 - ry * .8, rx, ry, PEBBLE[(R() * 3) | 0], k)); } return rig(16, 8, P); }
  if (cls === 6) { for (let k = 0; k < 2; k++) { const y = 3 + k * 2 + R(), x0 = 1 + R() * 3, x1 = 12 + R() * 3; P.push(cap(x0, y, x1, y + (R() - .5) * 2, .9, .6, TWIG, k)); if (R() < .6) P.push(cap(x0 + 5, y, x0 + 7, y - 2, .5, .3, TWIG, k + .5)); } return rig(16, 6, P); }
  if (cls === 7) { for (let k = 0, n = 2 + ((R() * 2) | 0); k < n; k++) { const x = 3 + k * 4 + R() * 2, hh = 4 + R() * 4, cp = CAPS[(variant + k) % 3];
      P.push(cap(x, 10, x, 10 - hh, .8, .7, STEM, k)); P.push(ell(x, 10 - hh, 2.2 + R(), 1.5, cp, k + .5)); if (cp === CAPS[0]) pix.push([Math.round(x), Math.round(9.6 - hh), 0xf4f1e4]); } return rig(16, 10, P, pix); }
  const c = [0xf4f1e4, 0xf2d14a, 0x8aa6e0, 0xec8fb0][variant & 3];
  for (let k = 0; k < 4; k++) { const x = 2 + k * 3.5 + R() * 2, hh = 6 + R() * 6; P.push(cap(x, 14, x + (R() - .5) * 2, 14 - hh, .6, .4, STALK, k, { line: false }));
    const fx = Math.round(x + (R() - .5)), fy = Math.round(14 - hh); pix.push([fx, fy, c], [fx + 1, fy, mix(c, 0x14182a, .15)], [fx, fy - 1, c], [fx, fy + 1, mix(c, 0x14182a, .25)]); }
  return rig(16, 14, P, pix, { outline: false });
}
export function tuftTwice(cls: number, variant: number): Spr {
  if (cls >= 5) return clutterTwice(cls, variant);
  const R = mulberry32(cls * 53 + variant * 7 + 3), pal = TUFTS[cls].map(r5), w = 22, h = cls === 3 ? 24 : cls === 4 ? 14 : 18, P: Part[] = [], pix: [number, number, number][] = [];
  if (cls === 4) { // heath: a low mound of heather, flowers on top
    P.push(ell(11, h - 1, 10, 9, r5(0x55663a), 1, { over: (_x, y) => y < h - 6 ? pal[0] : undefined }));
    for (let k = 0; k < 9; k++) { const x = 3 + R() * 16, y = 4 + R() * 5; P.push(ell(x, y, 1.6, 1.3, pal[(R() * 3) | 0], 2 + k)); }
    return rig(w, h, P); }
  const n = cls === 3 ? 7 : 10;
  for (let k = 0; k < n; k++) { const x0 = 3 + R() * 16, bh = h * (.45 + R() * .55), lean = (R() - .5) * .7, ramp = pal[(R() * 3) | 0];
    P.push(cap(x0, h - .5, x0 + lean * bh, h - bh, 1.3, .4, ramp, k + R() * .3, { line: false, tone: .03 })); }
  if (cls === 0 && variant === 2) for (let k = 0; k < 3; k++) { const x = 4 + ((R() * 14) | 0), y = 1 + ((R() * 4) | 0), c = [0xf4f1e4, 0xf2d14a, 0xec8fb0][(R() * 3) | 0];
    pix.push([x, y, c], [x + 1, y, mix(c, 0x14182a, .15)], [x, y + 1, mix(c, 0x14182a, .25)], [x + 1, y + 1, mix(c, 0x14182a, .3)]); }
  return rig(w, h, P, pix, { outline: false });
}

// ── hedges (render/cpu/sprites.js hedgeSprite, 44×40): 88×80, the river trees' way (render/cpu/trees.ts): a row of
// lumpy masses, each packed with small leaf clumps lit on their upper left, near-black between them and under each
// mass; stems at the foot; v1 yellow flowers, v2 white blossom, v3 red berries
const HEDGE = [0x3e4e2a, 0x4a5a32, 0x4f5f34, 0x5a6a3a];
export function hedgeTwice(v: number): Spr {
  const R = mulberry32(v * 71 + 9), w = 88, h = 80, RAMP = ramp6(mix(HEDGE[v & 3], 0x7a8a4a, .25)), b: (number | undefined)[] = new Array(w * h);
  const M: number[][] = []; // two rows of masses, the upper ones smaller and behind
  for (let i = 0; i < 6; i++) { const r = 15 + R() * 7, x = 12 + i * 12.8 + (R() - .5) * 6; M.push([Math.max(r * .7, Math.min(w - r * .7, x)), 60 + (R() - .5) * 6, r]); }
  for (let i = 0; i < 5; i++) { const r = 13 + R() * 6, x = 16 + i * 14 + (R() - .5) * 8; M.push([Math.max(r * .7, Math.min(w - r * .7, x)), 34 + (R() - .5) * 8, r]); }
  M.sort((p, q) => q[1] - p[1]);
  const inM = (x: number, y: number) => y < 76 && M.some(([cx, cy, r]) => hyp2(x - cx, (y - cy) * 1.1) < r);
  const cl: number[][] = [], bk = new Map<number, number[][]>(), key = (x: number, y: number) => Math.floor(x / 8) + Math.floor(y / 8) * 64; // (clumps in 8-pixel buckets: each pixel looks at the few round it)
  for (let t = 0; t < 9000 && cl.length < 520; t++) { const x = 1 + R() * (w - 2), y = 1 + R() * 76; if (!inM(x, y) || crowded(bk, key(x, y), x, y, 3.4)) continue; const c = [x, y, 2.3 + R() * 1.3]; cl.push(c); (bk.get(key(x, y)) ?? bk.set(key(x, y), []).get(key(x, y))!).push(c); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (y >= 74) { if (y < 78 && x > 5 && x < 83 && (h32(x >> 1, 7, v + 31) > .7 || y < 75)) b[y * w + x] = h32(x >> 1, 7, v + 31) > .7 ? 0x4a3826 : RAMP[0]; continue; } // stems and the shadow at the foot
    let m: number[] | null = null, md = 0;
    for (const q of M) { const dx = x + .5 - q[0], dy = (y + .5 - q[1]) * 1.1, e = hyp2(dx, dy); if (e >= q[2] * 1.16) continue; const r = q[2] * (1 + .1 * Math.sin(Math.atan2(dy, dx) * 6 + q[0])), d = e / r; if (d < 1.06) { m = q; md = d; break; } }
    if (!m) continue;
    let cb = -1, ccx = 0, ccy = 0, cr = 1; const k0 = key(x, y); for (const o of NB) { const l = bk.get(k0 + o); if (l) for (const [px, py, r] of l) { const d = hyp2(x + .5 - px, y + .5 - py) / r; if (d < 1 && 1 - d > cb) { cb = 1 - d; ccx = px; ccy = py; cr = r; } } }
    if (md > .92 && cb < 0) continue;
    const lm = -((x + .5 - m[0]) / m[2] * .66 + (y + .5 - m[1]) / m[2] * .75), lc = cb < 0 ? -1 : -((x + .5 - ccx) / cr * .66 + (y + .5 - ccy) / cr * .75);
    let shade = 0; for (const q of M) { if (q === m) break; const d = hyp2(x + .5 - q[0], (y + .5 - q[1]) * 1.1) / q[2]; if (d < 1.3) shade = Math.max(shade, (1.3 - d) * .5); }
    const val = .5 * lm + .36 * lc + (1 - y / 76) * .1 - .08 - (cb < 0 ? .36 : 0) - (cb >= 0 && cb < .2 ? .18 : 0) - shade;
    b[y * w + x] = RAMP[band(val, STEPS6, bayAt(x, y), .03)]; }
  const flowers = v === 1 ? [0xe9d36a, 0xc8a840] : v === 2 ? [0xf2ede0, 0xd8d2c2] : v === 3 ? [0xe0705a, 0xb03a2a] : null;
  if (flowers) for (let k = 0; k < (v === 2 ? 30 : 18); k++) { const [x, y] = cl[(R() * cl.length) | 0].map(Math.floor); if (b[y * w + x] === undefined) continue;
    b[y * w + x] = flowers[0]; if (b[(y + 1) * w + x + 1] !== undefined) b[(y + 1) * w + x + 1] = flowers[1]; if (v !== 3 && b[y * w + x + 1] !== undefined) b[y * w + x + 1] = flowers[0]; }
  selOut(b, w, h, c => mix(c, 0x0a1412, .6));
  return pack(b, w, h);
}
const hyp2 = (a: number, b: number) => Math.sqrt(a * a + b * b);

// ── things to search (lootSprite: pack 12×8, bundle 8×6, chest 12×9) and the litter round a lair (propSprite)
const flat = (c: number) => [c, c, c, c, c];
const LEATHER_R = r5(0x6e4a2c), BLANKET_R = r5(0x8a3a32), CLOTH_R = r5(0xb8a880), PLANK_R = r5(0x7a5634), BAND_R = r5(0x55585c), BRASS_R = r5(0xc8a24a);
const BONE_R = r5(0xe6dcc0), HIDE_R = r5(0x8a6440), FLESH_R = r5(0x8a3a30), BARK_R = r5(0x6b4a2c), GRAIN_R = r5(0xb58c55);
export function lootTwice(kind: 'pack' | 'bundle' | 'chest'): Spr {
  const P: Part[] = [], pix: [number, number, number][] = [];
  if (kind === 'pack') { // lying on its side: the leather sack, a rolled blanket strapped on top, a buckled flap
    P.push(cap(4.5, 11, 19.5, 11, 4.4, 4.4, LEATHER_R, 1)); P.push(cap(3, 5, 21, 5, 2.8, 2.8, BLANKET_R, 2, { over: (x) => Math.floor(x) % 6 === 0 ? r5(0xa85a48) : undefined }));
    for (const x of [7, 16]) P.push(face(x, 2, x + 1.6, 15.5, r5(0x4c321e), 3, [0, 0, 1]));
    P.push(ell(12, 11.5, 3.4, 2.4, r5(0x5e3e24), 2.5)); pix.push([12, 12, 0xc8a24a], [11, 12, 0x9a7a34]);
    return rig(24, 16, P, pix); }
  if (kind === 'bundle') { // cloth knotted at the top
    P.push(ell(8, 8, 6.6, 3.8, CLOTH_R, 1)); P.push(cap(7, 4.6, 9.2, 2, 1.7, 1.2, CLOTH_R, 2)); P.push(ell(4.4, 4.6, 1.6, 1.1, CLOTH_R, 1.5)); P.push(ell(11.6, 4.8, 1.6, 1.1, CLOTH_R, 1.5));
    return rig(16, 12, P); }
  // the chest: a rounded lid over a box of planks, iron bands, a brass lock
  P.push(face(1, 7, 23, 17.5, PLANK_R, 1, [0, 0, 1], { over: (_x, y) => Math.floor(y) % 4 === 0 ? r5(0x5a3e24) : undefined }));
  P.push(clip(cap(1.5, 7, 22.5, 7, 5, 5, PLANK_R, 2, { over: (_x, y) => Math.floor(y) % 3 === 0 ? r5(0x5a3e24) : undefined }), (_x, y) => y < 7.5));
  for (const x of [4, 18.4]) P.push(clip(cap(x + .8, 7, x + .8, 17, 1.4, 1.4, BAND_R, 3, { soft: .6 }), (_x, y) => y > 1.6 && y < 17.6));
  P.push(face(10.4, 7.5, 13.6, 11, BRASS_R, 4)); pix.push([12, 9, 0x2a2014]);
  return rig(24, 18, P, pix);
}
export function propTwice(kind: 'bones' | 'skull' | 'carcass' | 'log' | 'barrel' | 'crate' | 'remains' | 'board'): Spr {
  const P: Part[] = [], pix: [number, number, number][] = [];
  const bone = (ax: number, ay: number, bx: number, by: number, z: number) => { P.push(cap(ax, ay, bx, by, .9, .9, BONE_R, z)); P.push(ell(ax, ay, 1.4, 1.2, BONE_R, z + .1)); P.push(ell(bx, by, 1.4, 1.2, BONE_R, z + .1)); };
  if (kind === 'bones') { bone(1.6, 1.6, 13.6, 3, 1); bone(4, 4.4, 10, 4.2, 2); return rig(16, 6, P); }
  if (kind === 'skull') { P.push(ell(5, 3.4, 4.2, 3.2, BONE_R, 1)); P.push(face(2.2, 4.8, 7.8, 7.4, BONE_R, 1.5, [0, .3, .95])); pix.push([3, 4, 0x2a2622], [6, 4, 0x2a2622], [3, 3, 0x4a4238], [6, 3, 0x4a4238], [5, 6, 0x4a4238]); return rig(10, 8, P, pix); }
  if (kind === 'carcass') { // a deer picked half clean: hide, the ribs showing, the head and a leg
    P.push(ell(14, 7, 10, 4, HIDE_R, 1)); P.push(ell(13, 7, 5.4, 2.8, FLESH_R, 2)); for (const x of [9.4, 12, 14.6, 17.2]) P.push(cap(x, 4.2, x + .6, 9.6, .8, .7, BONE_R, 3));
    P.push(ell(26.4, 4.4, 3.6, 2.6, HIDE_R, 2)); P.push(cap(28, 2.4, 29.6, .6, .7, .5, r5(0x5e4430), 2.1)); P.push(cap(4, 9, 0.8, 11, 1.2, .9, HIDE_R, 0.5));
    for (const x of [7, 11, 19, 23]) P.push(cap(x, 9.6, x + .8, 11.4, 1, .8, r5(0x5e4430), 0.4)); return rig(32, 12, P); }
  if (kind === 'log') { P.push(cap(2.5, 3, 16.5, 3, 2.6, 2.6, BARK_R, 1, { over: (x, _y, n) => n[1] < -.6 ? r5(0x8a6440) : Math.floor(x * 1.3) % 5 === 0 ? r5(0x4e3420) : undefined })); P.push(ell(17.6, 3, 1.5, 2.6, GRAIN_R, 2, { soft: .3 })); pix.push([17, 3, 0x8a6440], [18, 2, 0x8a6440]); return rig(20, 6, P, pix); }
  if (kind === 'barrel') { P.push(cap(5, 3, 5, 11.5, 4.2, 4.2, PLANK_R, 1, { over: (_x, y) => y > 3 && y < 4.4 || y > 10 && y < 11.4 ? BAND_R : undefined })); P.push(ell(5, 2.4, 3.9, 1.6, r5(0x8a6644), 2, { soft: .2 })); return rig(10, 14, P); }
  if (kind === 'board') { // a notice board: two posts, a planked board under a little roof, notices pinned on it
    const paper = (x: number, y: number) => (x > 4 && x < 9 && y > 5 && y < 10) || (x > 10 && x < 15.5 && y > 4.5 && y < 8.5) || (x > 9.5 && x < 13 && y > 9.5 && y < 13.5) || (x > 14.5 && x < 17 && y > 10 && y < 13);
    P.push(cap(4, 12, 4, 23.4, 1.1, 1.1, r5(0x5e4430), 1)); P.push(cap(16, 12, 16, 23.4, 1.1, 1.1, r5(0x5e4430), 1));
    P.push(face(1.5, 3, 18.5, 15, r5(0x8a6644), 2, [0, 0, 1], { over: (x, y) => paper(x, y) ? r5(0xe8dcc0) : x < 2.6 || x > 17.4 || y > 13.9 || Math.floor(y) % 4 === 0 ? r5(0x5a3e24) : undefined }));
    P.push(face(0, .5, 20, 3.2, r5(0x4a3a2c), 3, [0, -.6, .8])); pix.push([6, 7, 0x6a5a48], [12, 6, 0x6a5a48], [11, 11, 0x6a5a48]); return rig(20, 24, P, pix); }
  if (kind === 'crate') { P.push(face(1, 1, 11, 11, r5(0x8a6644), 1, [0, 0, 1], { over: (x, y) => x < 2.4 || x > 9.6 || y < 2.4 || y > 9.6 || Math.abs(x - y) < 1 ? r5(0x5a3e24) : undefined })); return rig(12, 12, P); }
  bone(2, 7, 15, 8, 1); bone(4, 3, 11, 5.6, 2); bone(9, 2, 16, 4, 1.5); P.push(ell(6, 6, 3, 2.4, BONE_R, 3)); pix.push([5, 6, 0x2a2622], [7, 6, 0x2a2622]); // a heap of bones and a skull
  return rig(18, 10, P, pix);
}

// ── effects: a puff of smoke (smokeSprite) or of spray at a falls (mistSprite), 10×10 → 20×20: a few balls lit from
// above, thinned toward the edge by ordered dither (not random grain); the campfire's flame (render/models/
// settlement.ts FLAME, 10×14) → 20×28, three frames: tongues in three bands, yellow at the core, red at the edge
export function puffTwice(kind: 'smoke' | 'mist', k: number): Spr {
  const cols = kind === 'smoke' ? [0xd2cec6, 0xb0aca4, 0x9a968e, 0x7e7a74] : [0xf0f5f4, 0xdfeaea, 0xb4cacc, 0x7e989c];
  const R = mulberry32((kind === 'smoke' ? 77 : 131) + k), balls: number[][] = [[10, 11, 6.4]];
  for (let i = 0; i < 4; i++) { const a = R() * Math.PI * 2, d = 2.5 + R() * 2; balls.push([10 + Math.cos(a) * d, 10.5 + Math.sin(a) * d * .8, 3.2 + R() * 1.8]); }
  const b: (number | undefined)[] = new Array(400);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) { let best = -1, n: number[] = [0, 0, 1];
    for (const [cx, cy, r] of balls) { const nx = (x + .5 - cx) / r, ny = (y + .5 - cy) / r, d = 1 - (nx * nx + ny * ny); if (d > best) { best = d; n = [nx, ny, Math.sqrt(Math.max(0, d))]; } }
    if (best < 0) continue; const bay = bayAt(x, y); if (best < .6 && bay > best / .6 - .1) continue; // (thinning to the edge, the outer half dithered away)
    const v = -n[1] * .7 - n[0] * .3; b[y * 20 + x] = best < .6 ? cols[v > -.2 ? 1 : 2] : cols[v > -.25 ? 0 : 1]; } // (soft: two tones inside, the rim a shade down)
  return pack(b, 20, 20);
}
export function flameTwice(k: number): Spr {
  const P: Part[] = [], R = mulberry32(331 + k);
  const tongue = (x: number, tip: number, top: number, r: number, c: number, z: number) => P.push(cap(x, 25, tip, top, r, .3, flat(c), z, { line: false }));
  for (let i = 0; i < 3; i++) { const x = 6 + i * 4 + (R() - .5) * 2, sway = Math.sin(k * 2.1 + i * 1.7) * 2.2;
    tongue(x, x + sway, 3 + i % 2 * 4 + R() * 4, 4, 0xe0582a, 1); tongue(x, x + sway * .7, 9 + R() * 4, 2.8, 0xffb347, 2); tongue(x, x + sway * .4, 15 + R() * 3, 1.6, 0xfff3b0, 3); }
  P.push(ell(10, 25, 7, 2.6, flat(0xe0582a), .5, { line: false })); P.push(ell(10, 25, 4.6, 1.6, flat(0xffb347), 2.5, { line: false }));
  const pix: [number, number, number][] = [[(3 + k * 5) % 18, 2 + k, 0xffd070], [(14 + k * 3) % 18, 5 - k, 0xffb347]];
  return rig(20, 28, P, pix, { outline: false });
}

// ── building walls and roofs (render/cpu/models.js wallTex, roofTex: 12 texels a unit) at 24 a unit. The same
// layout (rows above the eaves, plinth, windows, door), with the room used for what 12 can't hold: each stone its
// own shape lit on its upper left, logs rounded with knots, boards with grain and nails, glass that catches the sky,
// doors of planks on iron hinges; roofs in courses that shade the one below (thatch in strands, slates, shingles,
// curved clay tiles). Colours as RGB numbers, -1 clear, as the originals.
export const TX2 = 24;
/** (the showcase) how many windows are lit at night; marks a window's glass (its rect, less the bars of colour bar)
 *  in glass: 1 lit, 2 dark (render/cpu/models.js litTex carries it into the texture) */
export const WIN_LIT = .72;
export function markGlass(glass: Uint8Array | null, w: number, h: number, x0: number, y0: number, ww: number, hh: number, px: Int32Array, bar: number, lit: boolean) {
  if (!glass) return;
  for (let y = Math.max(0, y0); y < Math.min(h, y0 + hh); y++) for (let x = Math.max(0, x0); x < Math.min(w, x0 + ww); x++) { const k = y * w + x; if (px[k] !== bar && px[k] >= 0) glass[k] = lit ? 1 : 2; } }
const lit = (c: number, k: number) => k >= 0 ? mix(c, 0xfff3d0, Math.min(.6, k)) : mix(c, 0x1b2346, Math.min(.8, -k));
export function wallTwice(ws: string, lenU: number, hTop: number, hWall: number, o: { door?: number; windows?: number; gable?: number; church?: number; tower?: number; seed: number; shutter?: number; storeys?: number; bigdoor?: number; red?: boolean }) {
  const T = TX2, w = Math.max(8, Math.round(lenU * T)), h = Math.max(8, Math.round(hTop * T)), px = new Int32Array(w * h), sd = o.seed, glass = __SHOWCASE__ ? new Uint8Array(w * h) : null;
  const gTop = Math.round((hTop - hWall) * T), plinth = Math.round(.35 * T);
  const set = (x: number, y: number, c: number) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = c; };
  const rect = (x0: number, y0: number, x1: number, y1: number, c: number) => { for (let y = Math.max(0, y0 | 0); y < Math.min(h, y1 | 0); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(w, x1 | 0); x++) px[y * w + x] = c; };
  /** coursed stones: rows of height rh, stones of varied width, each lit on its upper left, mortar between */
  const stones = (x: number, y: number, rh: number, base: number[], mort: number) => {
    const row = Math.floor(y / rh), ry = y - row * rh, off = h32(row, sd, 41) * 20, sx = x + off, bw = 13 + Math.floor(h32(Math.floor(sx / 13), row, 42) * 2) * 5, bi = Math.floor(sx / bw), bx = sx - bi * bw;
    if (ry === rh - 1 || bx === 0) return mort; const c = base[Math.floor(h32(bi, row + sd, 43) * base.length)];
    if (ry === 0 || bx === 1) return lit(c, .16); if (ry === rh - 2 || bx === bw - 1) return lit(c, -.18);
    return h32(sx, y, 44) > .93 ? lit(c, -.1) : c; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let c: number; const n = h32(x + sd, y, 3);
    if (ws === 'stone') c = stones(x, y, 8, [0xa29f96, 0xb4b1a8, 0x8e8b83, 0x9c968a], 0x6a6660);
    else if (ws === 'log') { const r = y % 10, lg = Math.floor(y / 10), knot = h32(Math.floor(x / 9), lg, 45) > .9 && Math.abs((x % 9) - 4) < 2 && r > 2 && r < 7;
      c = r === 9 ? 0x3e2c1e : r === 0 ? 0xa7825a : r < 3 ? 0x96724c : r < 7 ? 0x8a6644 : 0x6e5034; if (knot) c = 0x5a4028; else if (r > 1 && r < 8 && h32(x >> 3, y, 46) > .85) c = lit(c, -.12);
      if (x < 4 || x >= w - 4) { const ex = x < 4 ? 3 - x : x - (w - 4), d = Math.hypot(ex - 1.5, r - 4.5); c = d > 4.4 ? 0x3e2c1e : d > 3.5 ? 0x7a5a3a : (Math.floor(d * 1.6) % 2 ? 0xb08a5e : 0xc49c6c); } }
    else if (ws === 'plank') { const bx = x % 10, bd = Math.floor(x / 10); c = bx === 0 ? 0x5e4830 : bx === 1 ? 0xc4ab82 : mix(0xb39a72, 0x9c835e, h32(bd, sd, 47) * .8);
      if (bx > 1 && h32(x, Math.floor(y / 6) + bd * 7, 48) > .86) c = lit(c, -.14); if ((bx === 3 || bx === 8) && (y % 48 === 6)) c = 0x3a3630; }
    else if (ws === 'barn') { const bx = x % 8, base = o.red ? 0x8a3b2a : 0x8f7552; c = bx === 0 ? mix(base, 0, .4) : bx === 1 ? lit(base, .12) : mix(base, h32(x >> 3, sd, 6) > .5 ? 0xffffff : 0, .06 + n * .04); if (bx > 1 && h32(x, y >> 2, 49) > .9) c = lit(c, -.1); }
    else { const p = h32(x >> 3, y >> 3, sd + 50) + h32(x >> 4, y >> 4, sd + 51), b = bayAt(x, y); c = p + b * .3 > 1.25 ? 0xd6cdb8 : 0xe2dac6; if (y > h - plinth - 10 && h32(x, y, 52) > .7 + (h - plinth - y) * .03) c = 0xc4baa2; } // plaster, splashed above the plinth
    if (y >= h - plinth && ws !== 'log') c = stones(x, y - (h - plinth), 5, [0x8f8c84, 0x7d7a72, 0x87847a], 0x5c5952);
    px[y * w + x] = c; }
  // half-timbering: beams 4 texels wide, lit along their top and left edges, grained
  const beamC = (x: number, y: number, along: 'h' | 'v' | 'd', e: number) => along === 'h' ? (e === 0 ? 0x6e4e34 : e === 3 ? 0x3a2818 : h32(x >> 2, y, 53) > .8 ? 0x433020 : 0x4e3624) : (e === 0 ? 0x6e4e34 : e === 3 ? 0x3a2818 : h32(x, y >> 2, 54) > .8 ? 0x433020 : 0x4e3624);
  if (ws === 'timber') { const top = gTop, eave = h - plinth, mid = top + Math.round(hWall * T * .45), R = mulberry32(sd);
    for (const yy of [top, eave - 4, mid]) for (let e = 0; e < 4; e++) for (let x = 0; x < w; x++) set(x, yy + e, beamC(x, yy + e, 'h', e));
    const posts = Math.max(2, Math.round(lenU / 1.5));
    for (let i = 0; i <= posts; i++) { const x = Math.round(i * (w - 4) / posts); for (let y = top; y < eave; y++) for (let e = 0; e < 4; e++) set(x + e, y, beamC(x + e, y, 'v', e));
      if (i < posts && R() < .6) { const x2 = Math.round((i + 1) * (w - 4) / posts); for (let k = 0; k <= 1; k += 1 / 80) for (let e = 0; e < 4; e++) set(x + 4 + (x2 - x - 4) * k + e, mid - (mid - top - 4) * k, beamC(0, 0, 'd', e)); } }
    if (gTop > 4) for (let y = 0; y < gTop; y++) for (let e = 0; e < 4; e++) set(w / 2 - 2 + e, y, beamC(0, y, 'v', e)); }
  if (ws === 'barn') { const W = 0xe6dfd0, Wd = 0xb8b2a4; rect(0, gTop, w, gTop + 4, W); rect(0, gTop + 3, w, gTop + 4, Wd); rect(0, 0, 4, h, W); rect(w - 4, 0, w, h, W); rect(3, 0, 4, h, Wd); rect(w - 1, 0, w, h, Wd);
    if (o.bigdoor) { const dw = Math.round(T * 2.4), dh = Math.round(T * 2.4), x0 = Math.round(w / 2 - dw / 2), y1 = h; rect(x0 - 2, y1 - dh - 2, x0 + dw + 2, y1, W); rect(x0 + 2, y1 - dh + 2, x0 + dw - 2, y1, o.red ? 0x6e2c20 : 0x6e5638);
      for (let k = 0; k < dw - 4; k++) for (let e = 0; e < 3; e++) { set(x0 + 2 + k, y1 - dh + 2 + k * (dh - 4) / (dw - 4) + e, W); set(x0 + dw - 3 - k, y1 - dh + 2 + k * (dh - 4) / (dw - 4) + e, W); } rect(x0 + (dw >> 1) - 1, y1 - dh, x0 + (dw >> 1) + 1, y1, W); }
    return { w, h, px, glass }; }
  // windows: a frame lit on its upper left, glass that catches the sky in a diagonal, a cross of glazing bars, a sill, shutters of boards
  const win = (cx: number, y0: number, ww: number, hh: number) => { const x0 = Math.round(cx - ww / 2);
    rect(x0 - 2, y0 - 2, x0 + ww + 2, y0 + hh + 2, 0x3e2c1e); rect(x0 - 2, y0 - 2, x0 + ww + 2, y0 - 1, 0x5e4430); rect(x0 - 2, y0 - 2, x0 - 1, y0 + hh + 2, 0x5e4430);
    for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) { const d = (x + (hh - y)) / (ww + hh); set(x0 + x, y0 + y, d > .55 && d < .68 ? 0x7e94a6 : d > .5 && d < .72 ? 0x4a5e70 : y < 2 ? 0x24303c : 0x2f3d4b); }
    for (let k = 0; k < hh; k++) set(x0 + (ww >> 1), y0 + k, 0x3e2c1e); for (let k = 0; k < ww; k++) set(x0 + k, y0 + (hh >> 1), 0x3e2c1e);
    markGlass(glass, w, h, x0, y0, ww, hh, px, 0x3e2c1e, h32(sd, cx | 0, 81) < WIN_LIT);
    if (o.shutter && !o.church && !o.tower) for (const sx of [x0 - 8, x0 + ww + 2]) for (let y = 0; y < hh; y++) for (let x = 0; x < 6; x++) set(sx + x, y0 + y, x === 0 || x === 3 ? mix(o.shutter, 0, .35) : x === 1 || x === 4 ? lit(o.shutter, .12) : (y === 3 || y === hh - 4) ? mix(o.shutter, 0, .25) : o.shutter);
    rect(x0 - 4, y0 + hh + 2, x0 + ww + 4, y0 + hh + 5, 0x6a5038); rect(x0 - 4, y0 + hh + 2, x0 + ww + 4, y0 + hh + 3, 0x8a6c4c); rect(x0 - 4, y0 + hh + 5, x0 + ww + 4, y0 + hh + 6, 0x4a3828); };
  const lancet = (cx: number, y0: number, ww: number, hh: number) => { const x0 = Math.round(cx - ww / 2);
    for (let y = 0; y < hh; y++) { const t = y < ww ? Math.sqrt(1 - ((ww - y) / ww) ** 2) : 1, half = ww / 2 * t; for (let x = 0; x < ww; x++) { const ax = Math.abs(x + .5 - ww / 2); if (ax > half + 1) continue;
      set(x0 + x, y0 + y, ax > half ? 0x5c5952 : (x === (ww >> 1) || y % 10 === 9) ? 0x46525e : (x + y) % 7 === 0 ? 0x4a5a6e : 0x2c3846); } }
    if (glass) { const lit = h32(sd, cx | 0, 82) < .5; for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) { const X = x0 + x, Y = y0 + y; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const c = px[Y * w + X]; if (c === 0x2c3846 || c === 0x4a5a6e) glass[Y * w + X] = lit ? 1 : 2; } } };
  const wallTopRow = gTop, winY = wallTopRow + Math.round(hWall * T * .28), WW = Math.round(T * .7), WH = Math.round(T * .85);
  if (o.tower) { const bellY = Math.round(T * 1.2); lancet(w * .3, bellY, 8, 24); lancet(w * .7, bellY, 8, 24); lancet(w / 2, Math.round(h * .55), 6, 18); }
  else if (o.church) { const n = Math.max(2, Math.round(lenU / 2.2)); for (let i = 0; i < n; i++) lancet((i + .5) * w / n, winY - 4, 10, Math.round(hWall * T * .5)); }
  else if (o.storeys === 2) { const n = o.windows ?? 1, lo = wallTopRow + Math.round(hWall * T * .6), up = wallTopRow + Math.round(hWall * T * .14);
    for (let i = 0; i < n; i++) { const cx = (i + .5) * w / n; win(cx, up, WW, WH); if (o.door && Math.abs(cx - w / 2) < T * 1.1) continue; win(cx, lo, WW, WH); } }
  else { const n = o.windows ?? 0; for (let i = 0; i < n; i++) { const cx = (i + .5) * w / n; if (o.door && Math.abs(cx - w / 2) < T * 1.1) continue; win(cx, winY, WW, WH); }
    if (o.gable && gTop > T * .9) win(w / 2, Math.round(gTop * .45), Math.round(T * .5), Math.round(T * .55)); }
  // the door: boards lit on their left edges, iron straps with studs, a ring
  if (o.door) { const dw = Math.round(T * (o.church ? 1.3 : .95)), dh = Math.round(T * (o.church ? 2.3 : 1.75)), x0 = Math.round(w / 2 - dw / 2), y1 = h - Math.round(T * .05);
    rect(x0 - 2, y1 - dh - 2, x0 + dw + 2, y1, 0x3e2c1e); rect(x0 - 2, y1 - dh - 2, x0 + dw + 2, y1 - dh - 1, 0x5e4430);
    for (let y = y1 - dh; y < y1; y++) for (let x = x0; x < x0 + dw; x++) { const ry = y - (y1 - dh), arch = o.church && ry < dw / 2 && Math.hypot(x + .5 - (x0 + dw / 2), (y1 - dh + dw / 2) - (y + .5)) > dw / 2; if (arch) continue;
      const bx = (x - x0) % 5; set(x, y, bx === 0 ? 0x3e2818 : bx === 1 ? 0x7e5430 : h32(x, y >> 2, 9) > .8 ? 0x5a3920 : 0x6b4527); }
    for (const hy of [.22, .72]) { const yy = y1 - dh + Math.round(dh * hy); rect(x0, yy, x0 + dw - 4, yy + 2, 0x2b2b2b); rect(x0, yy, x0 + dw - 4, yy + 1, 0x4a4a4a); for (let x = x0 + 2; x < x0 + dw - 4; x += 5) set(x, yy, 0x6a6a6a); }
    const ry = y1 - Math.round(dh * .45); set(x0 + dw - 5, ry, 0xc9a24a); set(x0 + dw - 6, ry + 1, 0xc9a24a); set(x0 + dw - 4, ry + 1, 0x8a6c2a); set(x0 + dw - 5, ry + 2, 0x8a6c2a); }
  return { w, h, px, glass };
}
export function roofTwice(rs: string, col: number, lenU: number, slope: number, seed: number, snow: number | boolean = 0) {
  const T = TX2, w = Math.max(8, Math.round(lenU * T)), h = Math.max(8, Math.round(slope * T)), px = new Int32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let c: number;
    if (rs === 'thatch') { // strands in courses; each course's ragged lower edge shades the one below
      const cy = y % 14, course = Math.floor(y / 14), edge = 12 + Math.floor(h32(x >> 1, course, seed + 60) * 3), s = h32(x, (y >> 2) + course * 9, seed + 61);
      c = cy >= edge ? 0x6e5830 : cy < 2 ? 0x8a6e3c : s > .8 ? 0xc9ad6c : s > .45 ? 0xb59656 : s > .15 ? 0xa38448 : 0x8f733c; if (y < 6) c = y < 2 ? 0x6a5430 : 0x7a6236; if (y >= h - 3) c = 0x5e4a28; }
    else if (rs === 'slate' || rs === 'shingle') { const sl = rs === 'slate', RH = sl ? 7 : 8, BW = sl ? 10 : 8, row = Math.floor(y / RH), ry = y % RH, off = (row & 1) * (BW >> 1), bx = (x + off) % BW, bi = Math.floor((x + off) / BW);
      const base = sl ? [0x5b5e68, 0x666a75, 0x50535c, 0x5f5a66][Math.floor(h32(bi, row + seed, 62) * 4)] : [0x7c5a3e, 0x8a6848, 0x6c4c32, 0x80603c][Math.floor(h32(bi, row + seed, 63) * 4)];
      c = ry < 2 ? lit(base, -.35) : ry === RH - 1 ? lit(base, .16) : bx === 0 ? lit(base, -.3) : bx === 1 ? lit(base, .06) : base; // (the course above shades this one's top)
      if (!sl && ry > 1 && ry < RH - 1 && h32(x, row, 64) > .8) c = lit(c, -.12); if (y < 3) c = sl ? 0x3a3d44 : 0x4a3524; }
    else { // curved clay tiles: each column of tiles a half round, courses shading the one below
      const RH = 8, row = Math.floor(y / RH), ry = y % RH, bx = x % 8, bi = x >> 3, t = mix(col, h32(bi, row + seed, 65) > .5 ? 0xffffff : 0x000000, .07);
      const prof = [-.36, -.08, .14, .2, .1, -.04, -.2, -.42][bx]; c = lit(t, prof); if (ry < 2) c = lit(t, prof - .3); else if (ry === RH - 1) c = lit(t, prof + .1); if (y < 3) c = mix(col, 0x1b2346, .3); }
    // snow lies over the courses, thinning to a ragged edge at the eaves, the courses' shadows showing faintly through
    if (snow && y < h - 4 - ((h32(x >> 1, seed, 16) * 5) | 0)) { const sh = (y % 8) < 2 ? .1 : 0; c = mix(0xeef1f0, 0xc4cfd8, h32(x >> 2, y >> 2, seed + 66) * .5 + sh); }
    px[y * w + x] = c; }
  return { w, h, px };
}

/** a 12×12 icon (ui/icons.ts) at 24×24 by machine, to see the size: Scale2x (edges kept sharp, diagonals smoothed),
 *  then lit along its upper-left edges and shaded along its lower-right, and outlined in its own darks. Not drawing:
 *  each icon wants drawing by hand at the new size */
export function iconTwice(rows: string[], pal: Record<string, string>): Spr {
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= 12 || y >= 12 ? '.' : rows[y][x] ?? '.', g: string[] = new Array(576);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) { const P = at(x, y), A = at(x, y - 1), B = at(x + 1, y), C = at(x - 1, y), D = at(x, y + 1);
    g[(2 * y) * 24 + 2 * x] = C === A && C !== D && A !== B ? A : P; g[(2 * y) * 24 + 2 * x + 1] = A === B && A !== C && B !== D ? B : P;
    g[(2 * y + 1) * 24 + 2 * x] = D === C && D !== B && C !== A ? C : P; g[(2 * y + 1) * 24 + 2 * x + 1] = B === D && B !== A && D !== C ? D : P; }
  const b: (number | undefined)[] = new Array(576), col = (k: string) => pal[k] ? parseInt(pal[k].slice(1), 16) : undefined, clear = (x: number, y: number) => x < 0 || y < 0 || x >= 24 || y >= 24 || !pal[g[y * 24 + x]];
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) { const c = col(g[y * 24 + x]); if (c === undefined) continue;
    b[y * 24 + x] = clear(x - 1, y) || clear(x, y - 1) ? lit(c, .16) : clear(x + 1, y) || clear(x, y + 1) ? lit(c, -.2) : c; }
  selOut(b, 24, 24, c => mix(c, 0x14182a, .6));
  return pack(b, 24, 24);
}
