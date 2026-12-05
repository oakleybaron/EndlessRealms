// render/daylight.ts — how the hour looks (world/daytime.ts), for both renderers. The light keeps its direction all
// day (from the upper left, as every sprite and the ground's shading are drawn; the director's choice): the hour
// changes its colour. Everything lit is graded: its colour drained toward grey by desat, then multiplied by tint
// (warm at dawn and dusk, a moonlit blue at night, readable). The sky's top comes from the table; its horizon is the
// graded haze, warmed near the horizon at dawn and dusk (glow); clouds are graded and warmed the same; stars and the
// moon come out at night, the sun shows by day, both where the light comes from. Lit windows and fires aren't graded:
// they glow (windows by WINDOW, as much as the table says).
import { hourNow } from '../world/daytime';
import { weather } from '../world/weather';
import { mix } from '../core/color';
import { SKYT, SKYH, CLW, CLS } from './cpu/palette';
declare const __SHOWCASE__: boolean;

type RGB = [number, number, number];
interface Key { h: number; tint: RGB; desat: number; top: number; glow: number; glowK: number; win: number; stars: number }
const NIGHT: Omit<Key, 'h'> = { tint: [.36, .42, .64], desat: .38, top: 0x0c1430, glow: 0x2c3a66, glowK: 0, win: 1, stars: 1 };
const DAYK: Omit<Key, 'h'> = { tint: [1, 1, 1], desat: 0, top: SKYT, glow: SKYH, glowK: 0, win: 0, stars: 0 };
/** the day's keyframes (hours); between two, everything eases from one to the next */
export const KEYS: Key[] = [
  { h: 0, ...NIGHT }, { h: 4.6, ...NIGHT },
  { h: 5.6, tint: [.6, .54, .68], desat: .22, top: 0x34467a, glow: 0xd08878, glowK: .7, win: .7, stars: .35 },
  { h: 6.6, tint: [1, .86, .76], desat: .04, top: 0x7a98c0, glow: 0xf2c49c, glowK: .6, win: .1, stars: 0 },
  { h: 8.5, ...DAYK }, { h: 16.5, ...DAYK }, // (by day the palette exactly as drawn)
  { h: 17.6, ...DAYK, tint: [1, .95, .88], top: 0x86a4c2, glow: 0xf0c49a, glowK: .3 },
  { h: 18.6, tint: [1, .84, .68], desat: .04, top: 0x6a86b0, glow: 0xf2ae74, glowK: .7, win: .3, stars: 0 },
  { h: 19.6, tint: [.8, .6, .58], desat: .14, top: 0x384678, glow: 0xdc7c64, glowK: .9, win: .8, stars: .1 },
  { h: 20.6, tint: [.46, .47, .68], desat: .3, top: 0x1a2248, glow: 0x4c4a7a, glowK: .5, win: 1, stars: .6 },
  { h: 22, ...NIGHT }, { h: 24, ...NIGHT }];
/** a lit window's light (render/cpu/models.js marks the glass) */
export const WINDOW = 0xffc46a;
const rgb = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const hex = (c: RGB) => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export interface Light { on: boolean; tint: RGB; desat: number; top: number; horizon: number; glow: number; glowK: number; clw: number; cls: number; win: number; stars: number; sun: number }
/** a colour (RGB number) graded by the hour */
export function grade(c: number, L: Light): number {
  if (!L.on) return c; const [r, g, b] = rgb(c), y = r * .3 + g * .59 + b * .11;
  return hex([Math.min(255, lerp(r, y, L.desat) * L.tint[0]), Math.min(255, lerp(g, y, L.desat) * L.tint[1]), Math.min(255, lerp(b, y, L.desat) * L.tint[2])]);
}
let cacheH = -1, cacheW = -1, cacheT = -1, cache: Light;
/** corruption's taint on how the world looks (ui/sorcery.ts sets k, 0–1, from game/sorcery.ts): the light drained
 *  greyer and toward violet, the sky's top darkened toward a bruise (TAINT at k = 1) */
export const taint = { k: 0 };
const TAINT = { TINT: [.12, .2, .03], DESAT: .2, SKY: 0x3a2a52, SKY_K: .3 };
/** under cloud (world/weather.ts): the light dimmer and greyer, the sky grey, the sun hidden */
const OVERCAST = { DIM: .2, RAIN_DIM: .1, DESAT: .32, SKY: 0x8e989e, SKY_K: .75 };
/** the light at hour h (the game build: always noon, and off) */
export function daylight(h = hourNow()): Light {
  if (!__SHOWCASE__) return cache ??= { on: false, tint: [1, 1, 1], desat: 0, top: SKYT, horizon: SKYH, glow: SKYH, glowK: 0, clw: CLW, cls: CLS, win: 0, stars: 0, sun: 1 };
  const wk = weather.cloud + weather.rain * 2; if (Math.abs(h - cacheH) < 1 / 240 && Math.abs(wk - cacheW) < .01 && Math.abs(taint.k - cacheT) < .005 && cache) return cache;
  let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
  const A = KEYS[i], B = KEYS[i + 1], u = (h - A.h) / (B.h - A.h || 1), t = u * u * (3 - 2 * u);
  const L: Light = { on: true, tint: [0, 1, 2].map(k => lerp(A.tint[k], B.tint[k], t)) as RGB, desat: lerp(A.desat, B.desat, t), top: mix(A.top, B.top, t),
    horizon: 0, glow: mix(A.glow, B.glow, t), glowK: lerp(A.glowK, B.glowK, t), clw: 0, cls: 0, win: lerp(A.win, B.win, t), stars: lerp(A.stars, B.stars, t), sun: 1 - lerp(A.stars, B.stars, t) };
  const c = weather.cloud, O = OVERCAST;
  if (c > .005) { const d = 1 - O.DIM * c - O.RAIN_DIM * weather.rain; L.tint = L.tint.map(v => v * d) as RGB; L.desat = Math.min(1, L.desat + O.DESAT * c);
    L.top = mix(L.top, grade(O.SKY, L), O.SKY_K * c); L.glow = mix(L.glow, grade(O.SKY, L), c); L.glowK *= 1 - c; L.sun *= 1 - c; L.stars *= 1 - c; }
  const k = taint.k; if (k > 0) { L.tint = L.tint.map((v, i) => v * (1 - TAINT.TINT[i] * k)) as RGB; L.desat = Math.min(1, L.desat + TAINT.DESAT * k); L.top = mix(L.top, TAINT.SKY, TAINT.SKY_K * k); }
  L.horizon = grade(SKYH, L); L.clw = mix(grade(CLW, L), L.glow, L.glowK * .45); L.cls = mix(grade(CLS, L), L.glow, L.glowK * .25);
  cacheH = h; cacheW = wk; cacheT = taint.k; cache = L; return L;
}
/** [r, g, b] 0–1 of an RGB number, for uniforms */
export const unit = (c: number): RGB => rgb(c).map(v => v / 255) as RGB;
