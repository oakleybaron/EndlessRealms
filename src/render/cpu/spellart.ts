// render/cpu/spellart.ts — sorcery's sprites (render/spells.ts puts them in the world), drawn the way pixel-vfx-codex
// draws its effects (github.com/888wing/pixel-vfx-codex, MIT, © 2026 Pixel VFX Codex contributors; the effects re-drawn
// here, after its black flame curse and petrifying eye, not copied): every sprite a pure function of its frame; light
// resolved through a ramp (dark to bright) with a 4×4 ordered dither, nothing where it's too faint; black fire opaque
// with glowing rims; ramps hue-shifted (darker toward violet, brighter toward white). Cached by frame. Pictured by
// tools/spells-sheet.ts.
import { abgr } from '../../core/color';
import type { Tex } from '../gl/models';

/** the ramps, dark to bright: black fire's body, its rim (witchfire's violet), the ember at its heart, the far eye's
 *  pale gaze, its iris, its lids */
export const RAMP = {
  BODY: [0x0a0610, 0x140a1a, 0x1e1026, 0x2a1634], RIM: [0x5a1a78, 0x8a2aa8, 0xb84ad8, 0xe08aff, 0xf8dcff], EMBER: [0xd03a8a, 0xff6ab0, 0xffc6e2, 0xffffff],
  GAZE: [0x4e4266, 0x76668e, 0xa898b8, 0xd8ccd4, 0xfff4e4], IRIS: [0x9a5418, 0xd88a26, 0xf6c848, 0xfff0a0, 0xffffff], LID: [0x100c18, 0x1c1626, 0x2a2236, 0x3a3048],
  /** the dread's eye: an iris of blood */ DREAD: [0x5a0a1e, 0x9a1a2a, 0xd8343a, 0xff8a6a, 0xffe0d0] };
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
const b4 = (x: number, y: number) => BAY[((y & 3) << 2) | (x & 3)];
/** light l (0–1) through ramp R, dithered: a colour, or 0 (nothing) where it's too faint (a glow) */
function lit(l: number, R: number[], x: number, y: number) { const i = Math.floor(l * (R.length + 1) + b4(x, y) - .5) - 1; return i < 0 ? 0 : abgr(R[Math.min(R.length - 1, i)]); }
/** the same, never nothing (a solid: black fire's body, an eyelid) */
function solid(l: number, R: number[], x: number, y: number) { return abgr(R[Math.max(0, Math.min(R.length - 1, Math.floor(l * R.length + b4(x, y) - .5)))]); }
function sprite(w: number, h: number, px: (x: number, y: number) => number): Tex { const p = new Uint32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p[y * w + x] = px(x, y); return { w, h, px: p }; }
const cached = (make: (k: number) => Tex) => { const m = new Map<number, Tex>(); return (k: number) => { let t = m.get(k); if (!t) m.set(k, t = make(k)); return t; }; };
/** a flame's edge round the angle a (frame f): tongues that move from frame to frame */
const wob = (a: number, f: number, s: number) => .5 * Math.sin(3 * a + f * 1.9 + s) + .35 * Math.sin(5 * a - f * 2.7 + s * 2) + .15 * Math.sin(9 * a + f * 4.1);

/** witchfire's bolt (4 frames): an ember at the heart of black fire, its tongues licking up, a violet rim and glow */
export const boltTex = cached(f => sprite(16, 18, (x, y) => {
  const dx = x + .5 - 8, dy = y + .5 - 11, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), up = Math.max(0, -dy / (r || 1)), R = 3.6 + .9 * wob(a, f, 0) + 5.5 * up ** 4;
  if (r < 2.3) return solid(.5 + .5 * (1 - r / 2.3), RAMP.EMBER, x, y);
  if (r < R - 1.2) return solid(.15 + .85 * (1 - r / R), RAMP.BODY, x, y);
  if (r < R) return solid(.6 + .3 * (r - R + 1.2) / 1.2, RAMP.RIM, x, y);
  return lit(.45 * (1 - (r - R) / 2.6), RAMP.RIM, x, y);
}));
/** where it lands (6 frames): a flash, then a ring of black fire thrown out, breaking up as it dies */
export const flareTex = cached(f => { const k = f / 5, e = 1 - (1 - k) * (1 - k), rr = 2.5 + 10 * e, th = 3.6 * (1 - k) + 1.2;
  return sprite(32, 32, (x, y) => {
    const dx = x + .5 - 16, dy = y + .5 - 19, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), up = Math.max(0, -dy / (r || 1));
    if (f < 2 && r < 5 - f * 2) return solid(1 - r / 6, RAMP.EMBER, x, y); // (the flash)
    const tongue = (1 + wob(a, f, 1.3)) * 2 * (1 - k * .6) + up * 3.5 * (1 - k), d = r - rr;
    if (d > -th && d < tongue) { if (b4(x, y) < k * k * .9) return 0; return d > tongue - 1.2 || d < -th + 1 ? solid(.65, RAMP.RIM, x, y) : solid(.25 + .5 * (1 - Math.abs(d) / th), RAMP.BODY, x, y); }
    if (d >= tongue && d < tongue + 3) return lit(.38 * (1 - k) * (1 - (d - tongue) / 3), RAMP.RIM, x, y);
    if (d <= -th && d > -th - 3) return lit(.3 * (1 - k) * (1 - (-th - d) / 3), RAMP.RIM, x, y);
    return 0;
  }); });
/** the ward's runes: six glyphs (5×7), each bright or dim (key glyph × 2 + bright), with a glow round the strokes */
const GLYPHS = ['#....##...#.#..#..#.#.#..##...#....', '#.#.##.#.#.###...#....#....#....#..', '..#...#.#.#...#.#.#...#...#.#.#...#', '###..#..#.#..#.###..#.#..#..#.#...#',
  '...#...#...#....###....#...#...#...', '#...###.###.#.##...##.#.###.###...#'];
export const runeTex = cached(k => { const G = GLYPHS[(k >> 1) % GLYPHS.length], hi = k & 1, on = (x: number, y: number) => x >= 0 && x < 5 && y >= 0 && y < 7 && G[y * 5 + x] === '#';
  return sprite(9, 11, (x, y) => { const gx = x - 2, gy = y - 2; if (on(gx, gy)) return solid(hi ? .95 : .72, RAMP.RIM, x, y);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (on(gx + i, gy + j)) return lit(hi ? .42 : .32, RAMP.RIM, x, y); return 0; }); });
/** the ward's shadows (4 frames): a hooded shape of black smoke, two violet eyes, a tattered tail that sways */
export const shadeTex = cached(f => sprite(16, 26, (x, y) => {
  if (y < 3) return 0; const sway = y > 12 ? Math.sin(y * .45 + f * 1.57) * (y - 12) * .14 : 0, dx = x + .5 - 8 - sway, ad = Math.abs(dx);
  const w = y < 9 ? Math.sqrt(Math.max(0, 12.25 - (y + .5 - 7) ** 2)) : y < 14 ? 3.5 + (y - 9) * .5 : 6 * (1 - (y - 14) / 12) + .5 + .6 * Math.sin(y * 1.7 + f * 2.1);
  if (ad >= w) return 0;
  if (y === 7 && (x === 6 || x === 9)) return abgr(RAMP.RIM[4]); // (the eyes)
  if (y > 17 && b4(x, y + f * 2) < (y - 17) / 11) return 0;      // (tatters)
  if (y >= 5 && y <= 9 && ad < 2.2) return abgr(RAMP.BODY[0]);   // (the dark under the hood)
  return ad > w - 1 ? solid(.3, RAMP.RIM, x, y) : solid(.15 + .7 * (1 - y / 26) * (1 - ad / w), RAMP.BODY, x, y);
}));
/** the far eye (key open step 0–5 × 5 + where it looks, −2 to 2; + 1000: the dread's, its iris blood red): in a rift of
 *  pale light, dark lids with a glowing rim part on a pale eye and a burning iris with a slit pupil */
export const eyeTex = cached(k0 => { const red = k0 >= 1000, k = k0 % 1000, open = Math.floor(k / 5) / 5, look = (k % 5) - 2, IR = red ? RAMP.DREAD : RAMP.IRIS;
  return sprite(96, 48, (x, y) => {
    const dx = x + .5 - 48, dy = y + .5 - 24, u = dx / 36, cu = Math.max(0, 1 - u * u), top = -15 * open * cu, bot = 11 * open * cu;
    if (open > 0 && Math.abs(u) < 1 && dy > top && dy < bot) {
      const ix = dx - look * 6, iy = dy - 2, ir = Math.hypot(ix, iy);
      if (ir < 10) { if (Math.abs(ix) < 1.6 * Math.sqrt(Math.max(0, 1 - (iy / 8.5) ** 2))) return abgr(0x0a0610); // (the slit)
        if (ix > -5.5 && ix < -3 && iy > -6.5 && iy < -4) return abgr(0xffffff);                                      // (a catch of light)
        return solid(ir > 8.6 ? .95 : .3 + .55 * (1 - ir / 10), IR, x, y); }
      if (Math.min(dy - top, bot - dy) < 1.2) return solid(.75, RAMP.RIM, x, y);   // (the lids' glowing rim)
      return solid(.3 + .55 * Math.min(1, (dy - top) / 8), RAMP.GAZE, x, y); }      // (the white, shadowed under the lid)
    if (Math.abs(u) < 1.08 && dy > top - 4 - 3 * cu && dy < bot + 3 + 2 * cu) return open > 0 || Math.abs(dy) > .8 ? solid(.2 + .6 * cu, RAMP.LID, x, y) : solid(.7, RAMP.RIM, x, y);
    const rh = (dx / 46) ** 2 + (dy / 22) ** 2; return rh < 1 ? lit((1 - rh) * (.2 + .45 * open), RAMP.GAZE, x, y) : 0;
  }); });


/** a ghost light (3 frames, game/events.ts): a pale green-blue orb that flickers, a soft glow round it */
export const wispTex = cached(f => sprite(12, 12, (x, y) => { const r = Math.hypot(x + .5 - 6, y + .5 - 6) * (1 + .08 * Math.sin(f * 2.1 + x)); if (r < 1.6) return abgr(0xf0fff8);
  return r < 3 ? solid(.85 - (r - 1.6) * .3, WISP, x, y) : lit(.5 * (1 - (r - 3) / 3), WISP, x, y); }));
const WISP = [0x2a5a5a, 0x4a9a8a, 0x8ad8c0, 0xd0fff0];
/** a falling star: a white-gold heart in a long glow (it falls through the sky: render/spells.ts trails embers) */
export const starTex = cached(() => sprite(10, 10, (x, y) => { const r = Math.hypot(x + .5 - 5, y + .5 - 5); return r < 1.5 ? abgr(0xffffff) : r < 2.6 ? solid(.8, STAR, x, y) : lit(.55 * (1 - (r - 2.6) / 2.4), STAR, x, y); }));
const STAR = [0x9a6a2a, 0xe8b04a, 0xfff0a8, 0xffffff];

/** a mark over someone's head (game/events.ts Folk.mark; 0 gold: something to say; 1 red: the thief): an exclamation
 *  mark, outlined dark */
export const markTex = cached(k => { const C = k ? [0xff6a4a, 0xc02a1a] : [0xffe27a, 0xd08a2a], on = (x: number, y: number) => x >= 2 && x <= 4 && ((y >= 1 && y <= 7) || (y >= 9 && y <= 10));
  return sprite(7, 12, (x, y) => on(x, y) ? abgr(x === 4 || y === 7 || y === 10 ? C[1] : C[0]) : on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1) ? abgr(0x1c1620) : 0); });
