// render/cpu/yard.ts — the clutter of lived-in places (world/yards.ts says where), drawn twice like the lairs' props
// (render/cpu/twice.ts propTwice: barrels and crates are its): sacks, hay bales, a woodpile, a handcart, a bench, a pot
// of flowers, graves and a wooden cross, a scarecrow, a basket of apples, a water trough, a well. Billboards, lit from
// the upper left, at about fifteen pixels a unit. Only by the art rules (render/cpu/sprites.js propSprite).
import { mulberry32 } from '../../core/math';
import { cap, ell, face, rig, clip } from './twice';
import type { Part } from './twice';
import { ramp5 } from './trees';
import type { Spr } from './trees';

const r5 = (c: number) => ramp5(c);
const SACK_R = r5(0xc8b48a), HAY_R = r5(0xd8b860), STRAW_R = r5(0xb89a48), GRAIN_R = r5(0xb58c55), BARK_R = r5(0x6b4a2c), PLANK_R = r5(0x7a5634), DARK_R = r5(0x5a3e24);
const TERRA_R = r5(0xb0603a), LEAF_R = r5(0x5a8a3a), STONE_R = r5(0x8e8c84), MOSS_R = r5(0x6e7a5a), CLOTH_R = r5(0x7a5a4a), WICKER_R = r5(0x9a7240), WATER_R = r5(0x4a7a9a), ROOF_R = r5(0x7c5a3e), IRON_R = r5(0x55585c);
/** the clutter kinds this file paints, and how tall each stands (units) */
export const YARD_H: Record<string, number> = { sack: .6, hay: .8, woodpile: .95, cart: 1.05, bench: .5, pot: .55, grave: .8, cross: 1.05, scarecrow: 1.9, basket: .42, trough: .55, well: 2.1 };
export function yardTwice(kind: string): Spr {
  const P: Part[] = [], pix: [number, number, number][] = [];
  switch (kind) {
    case 'sack': P.push(ell(5, 6.4, 4.4, 3.6, SACK_R, 1)); P.push(cap(5, 3.6, 5, 1.6, 1.8, 1.1, SACK_R, 2)); P.push(cap(3.8, 2.4, 6.2, 2.4, .5, .5, r5(0x8a6a44), 3)); return rig(10, 10, P);
    case 'hay': P.push(face(1, 3, 17, 12, HAY_R, 1, [0, .2, .98], { over: (x, y) => Math.abs(x - 5.5) < .6 || Math.abs(x - 12.5) < .6 ? r5(0x8a6a34) : (Math.floor(x * 1.7 + y * .5) % 3 === 0 ? STRAW_R : undefined) }));
      P.push(face(1, 1, 17, 3, r5(0xe8cc78), 2, [0, -.7, .7])); return rig(18, 12, P);
    case 'woodpile': { for (let row = 0; row < 3; row++) for (let i = 0; i < 6 - row; i++) { const x = 3 + i * 3.6 + row * 1.8, y = 12 - row * 3.4; P.push(ell(x, y, 1.9, 1.8, GRAIN_R, 1 + row, { over: (px, py) => Math.hypot(px - x, py - y) > 1.4 ? BARK_R : undefined })); pix.push([Math.round(x), Math.round(y), 0x8a6440]); }
      return rig(24, 14, P, pix); }
    case 'cart': P.push(face(4, 4, 24, 8, PLANK_R, 2, [0, 0, 1], { over: (x) => Math.floor(x) % 5 === 0 ? DARK_R : undefined })); P.push(face(4, 2, 24, 4, r5(0x8a6644), 3, [0, -.7, .7]));
      P.push(cap(24, 6, 29.5, 9, .6, .5, PLANK_R, 1)); P.push(ell(11, 10.5, 4.8, 4.8, DARK_R, 4, { over: (x, y) => { const d = Math.hypot(x - 11, y - 10.5); return d < 3.6 && d > 1 && Math.abs(((Math.atan2(y - 10.5, x - 11) / Math.PI * 4) % 1 + 1) % 1 - .5) > .25 ? undefined : d <= 1 ? IRON_R : PLANK_R; } }));
      return rig(30, 16, [...P.slice(0, 3), clip(P[3], (x, y) => { const d = Math.hypot(x - 11, y - 10.5); return d > 3.7 || d < 1.1 || Math.abs(((Math.atan2(y - 10.5, x - 11) / Math.PI * 4) % 1 + 1) % 1 - .5) < .2; })]);
    case 'bench': P.push(face(1, 1, 21, 3.4, PLANK_R, 2, [0, -.5, .85])); for (const x of [3.4, 18.6]) P.push(cap(x, 3, x, 7.4, .9, .9, DARK_R, 1)); return rig(22, 8, P);
    case 'pot': P.push(cap(5, 6.6, 5, 9, 2.8, 2.2, TERRA_R, 2)); P.push(ell(5, 4.2, 3.8, 3, LEAF_R, 1)); pix.push([3, 3, 0xe8604a], [6, 2, 0xf0d060], [4, 5, 0xe8604a], [7, 4, 0xf0f0e0]); return rig(10, 10, P, pix);
    case 'grave': P.push(clip(face(1.5, 1, 7.5, 12, STONE_R, 1, [0, 0, 1], { over: (x, y) => y > 9.5 ? MOSS_R : undefined }), (x, y) => y > 3.5 || Math.hypot(x - 4.5, y - 4) < 3.1)); pix.push([3, 5, 0x5a5a54], [4, 5, 0x5a5a54], [5, 5, 0x5a5a54], [4, 4, 0x5a5a54], [4, 6, 0x5a5a54], [4, 7, 0x5a5a54]); return rig(9, 13, P, pix);
    case 'cross': P.push(cap(4.5, 2, 4.5, 15, .9, .9, PLANK_R, 1)); P.push(cap(1.5, 5, 7.5, 5, .8, .8, PLANK_R, 2)); return rig(9, 16, P);
    case 'scarecrow': P.push(cap(9, 8, 9, 29, .8, .8, DARK_R, 1)); P.push(cap(2, 11, 16, 11, .7, .7, DARK_R, 2));
      P.push(clip(face(4, 9.5, 14, 20, CLOTH_R, 3, [0, 0, 1], { over: (x, y) => (Math.floor(x + y * .3) % 4 === 0 ? r5(0x5a4a3a) : undefined) }), (x, y) => y < 18 || Math.floor(x * 1.3) % 3 !== 0));
      P.push(ell(9, 6.2, 2.8, 2.6, SACK_R, 4)); P.push(face(5, 2.6, 13, 4, r5(0x4a3a2c), 5)); P.push(face(7, 0.6, 11, 3, r5(0x4a3a2c), 5)); for (const x of [2.6, 15.4]) P.push(cap(x, 11, x + (x < 9 ? -.8 : .8), 13, .6, .3, STRAW_R, 3.5));
      pix.push([8, 6, 0x2a2422], [10, 6, 0x2a2422], [9, 8, 0x6a4a34]); return rig(18, 30, P, pix);
    case 'basket': P.push(cap(5, 4.4, 5, 6.2, 4.2, 3.6, WICKER_R, 1, { over: (x, y) => (Math.floor(x) + Math.floor(y)) % 2 ? r5(0x7a5a30) : undefined })); { const R = mulberry32(7); for (let i = 0; i < 5; i++) P.push(ell(2 + i * 1.5, 3 + R() * .6, 1.2, 1.1, r5(i % 3 ? 0xc0302a : 0x8aa83a), 2)); } return rig(10, 7, P);
    case 'trough': P.push(face(1, 3, 21, 8, PLANK_R, 1, [0, .3, .95], { over: (x) => Math.floor(x) % 6 === 0 ? DARK_R : undefined })); P.push(face(2, 1.5, 20, 3.2, WATER_R, 2, [0, -.6, .8])); return rig(22, 9, P);
    default: { // the well: a ring of stone, two posts and a little roof, a bucket on its rope
      P.push(cap(12, 22.4, 12, 25.6, 9, 9, STONE_R, 2, { over: (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 ? r5(0x7a7870) : undefined })); P.push(ell(12, 21.6, 8.4, 2.2, r5(0x2a3a44), 3));
      for (const x of [5, 19]) P.push(cap(x, 8, x, 22, .9, .9, PLANK_R, 4)); P.push(cap(5, 11, 19, 11, .6, .6, DARK_R, 4.5));
      P.push(clip(face(1, 1, 23, 9, ROOF_R, 5, [0, -.5, .85], { over: (x, y) => Math.floor(y) % 3 === 0 ? r5(0x5a4030) : undefined }), (x, y) => y > 8 - Math.min(x - 1, 23 - x) * .75));
      P.push(cap(12, 11.5, 12, 15, .25, .25, r5(0xb8a070), 4.6)); P.push(cap(12, 16.6, 12, 18, 1.6, 1.3, PLANK_R, 4.7)); return rig(24, 28, P); }
  }
}
