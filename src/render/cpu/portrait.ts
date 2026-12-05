// render/cpu/portrait.ts — a face to talk to (ui/talk.ts): a bust, 48×48, grown from the same look as the person you
// see in the street (render/cpu/twice.ts lookOf: skin, hair, tunic, cloak, a dress, long hair) and dressed for their
// trade (a butcher's cap and apron, the smith's leather and soot, a priest's cowl, a ferryman's knitted cap...). Lit
// from the upper left like everything else, in three tones a colour, with a dark outline. Its frames: the mood (0
// friendly, 1 wary, 2 afraid: the brows, the eyes, the mouth), the mouth open or shut (it talks in time with the voice:
// audio/voice.ts) and a blink. Cached; a pure function of its key.
import { h32 } from '../../core/noise';
import { abgr, mix } from '../../core/color';
import { lookOf } from './twice';
import type { Tex } from '../gl/models';

const S = 48, CX = 24, CY = 21, RX = 9.5, RY = 11.5, INK = 0x1c1620, SHADE = 0x1a1c34, LIGHT = 0xfff4e0;
/** what each role wears on the head and the chest */
const DRESS: Record<string, { hat?: string; apron?: number; soot?: boolean }> = {
  butcher: { hat: 'cap', apron: 0xe8e2d4 }, baker: { hat: 'tall', apron: 0xeee8da }, smith: { hat: '', apron: 0x5a3e28, soot: true }, tanner: { hat: 'leather', apron: 0x7a5a3a },
  clothier: { hat: 'coif' }, jeweller: { hat: 'velvet' }, pedlar: { hat: 'floppy' }, innkeeper: { apron: 0xd8cfb8 }, stablemaster: { hat: 'straw' },
  carter: { hat: 'hood' }, ferryman: { hat: 'knit' }, priest: { hat: 'cowl' } };
const tone = (c: number, l: number) => l > .62 ? mix(c, LIGHT, .22) : l > .32 ? c : mix(c, SHADE, .32);
/** a portrait: look (the person's), role, mood, mouth open, eyes shut, a cold place (a hood) */
const CACHE = new Map<string, Tex>();
export function portrait(look: number, role: string, mood: 0 | 1 | 2, open: boolean, blink: boolean, cold: boolean): Tex {
  const key = `${look},${role},${mood},${+open},${+blink},${+cold}`; let t = CACHE.get(key); if (t) return t;
  const L = lookOf(look), q = (k: number) => h32(look, k, 611), woman = L.dress, D = DRESS[role] ?? {};
  const hat = cold && !D.hat ? 'hood' : D.hat ?? (cold ? 'hood' : woman && q(1) < .5 ? 'kerchief' : !woman && q(1) < .25 ? 'straw' : ''), beard = !woman && q(2) < .45, long = L.long || (woman && hat !== 'kerchief');
  const px = new Uint32Array(S * S), set = (x: number, y: number, c: number) => { if (x >= 0 && y >= 0 && x < S && y < S) px[y * S + x] = abgr(c); };
  const hatC = hat === 'cap' || hat === 'tall' ? 0xece6d8 : hat === 'hood' || hat === 'cowl' ? (role === 'priest' ? 0x3a3034 : L.cl) : hat === 'knit' ? [0x9a3a2e, 0x3a5a8a, 0x5a6a3a][Math.floor(q(3) * 3)]
    : hat === 'straw' ? 0xc8a860 : hat === 'velvet' ? mix(L.tu, 0x4a1a3a, .5) : hat === 'kerchief' ? [0xc8b89a, 0x8a5a4a, 0x6a7a9a][Math.floor(q(4) * 3)] : hat === 'leather' ? 0x6a4a30 : hat === 'coif' ? 0xd8d0c0 : 0x5a5040;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const fx = x + .5, fy = y + .5, dx = (fx - CX) / RX, jaw = 1 - Math.max(0, (fy - CY) / RY) * .28, dy = (fy - CY) / RY, inHead = (dx / jaw) ** 2 + dy * dy < 1;
    const lit = .58 - (fx - CX) / 32 - (fy - 24) / 52 + (h32(x, y, 613) - .5) * .08; // (light from the upper left; a little grain at the tones' edges)
    // shoulders and chest: tunic, a cloak over the shoulders, an apron
    const sh = ((fx - CX) / 21) ** 2 + ((fy - 51) / 15) ** 2 < 1;
    if (sh && fy > 33) { let c = L.tu; if (Math.abs(fx - CX) > 13 && L.cl) c = L.cl; if (D.apron && Math.abs(fx - CX) < 7 && fy > 38) c = D.apron;
      if (role === 'butcher' && Math.abs(fx - CX - 2) < 2 && fy > 42 && fy < 45) c = 0x8a2a24; // (a stain)
      set(x, y, tone(c, lit + .1)); continue; }
    // the neck
    if (Math.abs(fx - CX) < 4.2 && fy > 28 && fy <= 36) { set(x, y, tone(L.sk, lit - .25)); continue; }
    // a hood or cowl round the head and down to the shoulders
    if ((hat === 'hood' || hat === 'cowl') && ((fx - CX) / 13) ** 2 + ((fy - 22) / 15) ** 2 < 1 && !inHead) { set(x, y, tone(hatC, lit)); continue; }
    // long hair behind the head, down the sides
    if (long && !inHead && Math.abs(fx - CX) < 12.5 && fy > 14 && fy < 34 - Math.abs(fx - CX) * .2) { set(x, y, tone(L.hr, lit - .15)); continue; }
    // ears
    if (!inHead && (((fx - 14.6) / 1.7) ** 2 + ((fy - 22.5) / 2.6) ** 2 < 1 || ((fx - 33.4) / 1.7) ** 2 + ((fy - 22.5) / 2.6) ** 2 < 1) && hat !== 'hood' && hat !== 'cowl') { set(x, y, tone(L.sk, lit - .1)); continue; }
    // hair on top (and the hat over it)
    const crown = ((fx - CX) / 10.6) ** 2 + ((fy - 19.5) / 12.3) ** 2 < 1 && fy < 16 + Math.sin(fx * .9) * .8;
    if (hat && hat !== 'hood' && hat !== 'cowl') {
      const brim = hat === 'straw' || hat === 'floppy' ? Math.abs(fx - CX) < 15 && fy > 11.5 && fy < 14 : false, top = hat === 'tall' ? ((fx - CX) / 9.6) ** 2 + ((fy - 9) / 8) ** 2 < 1 && fy < 15 : hat === 'kerchief' ? crown || (fy < 20 && ((fx - CX) / 11) ** 2 + ((fy - 18) / 10) ** 2 < 1 && !inHead) : ((fx - CX) / 10.4) ** 2 + ((fy - 14) / 7.5) ** 2 < 1 && fy < 14.5;
      if (brim || top) { set(x, y, tone(hatC, lit + (brim ? -.1 : .05))); continue; } }
    if (crown || (!inHead && ((fx - CX) / 11.2) ** 2 + ((fy - 20) / 12.6) ** 2 < 1 && fy < 22 && hat !== 'hood' && hat !== 'cowl')) { set(x, y, tone(L.hr, lit)); continue; }
    if (!inHead) continue;
    // the face: skin, then the features over it
    let c = tone(L.sk, lit);
    if (D.soot && (h32(x, y, 612) < .22) && fy > 20 && Math.abs(fx - CX) > 3) c = mix(c, 0x2a2420, .45);
    if (beard && fy > 25 + Math.abs(fx - CX) * .12 && !(Math.abs(fx - CX) < 3 && fy > 27.5 && fy < 30.5)) c = tone(mix(L.hr, 0x000000, .1), lit - .05);
    if (beard && fy > 26.4 && fy < 27.6 && Math.abs(fx - CX) < 4) c = tone(L.hr, lit); // (moustache)
    set(x, y, c);
  }
  // eyes and brows by mood: friendly level brows; wary brows down to the middle and narrowed eyes; afraid brows up to
  // the middle and wide eyes
  for (const s of [-1, 1]) { const ex = CX + s * 4.5, ix = Math.round(ex - .5);
    for (let i = -2; i <= 1; i++) { const inner = s < 0 ? i >= 0 : i < 0; set(Math.round(ex + i), mood === 1 ? (inner ? 18 : 17) : mood === 2 ? (inner ? 15 : 16) : 17, mix(L.hr, INK, .35)); }
    if (blink) { for (let i = -1; i <= 1; i++) set(ix + i, 20, INK); continue; }
    const top = mood === 2 ? 19 : mood === 1 ? 20 : 19, rows = mood === 2 ? 3 : mood === 1 ? 1 : 2, mid = top + (rows >> 1);
    for (let i = -1; i <= 1; i++) set(ix + i, top - 1, INK); // (the lid's line)
    for (let y = top; y < top + rows; y++) { set(ix - 1, y, 0xf2eee6); set(ix + 1, y, 0xe6e0d6); set(ix, y, y === mid || rows < 3 ? 0x2a2230 : 0xf2eee6); } }
  // the nose: a shadow down its right side and the nostrils
  for (let y = 21; y <= 25; y++) set(CX + 1, y, mix(L.sk, SHADE, .35)); set(CX - 1, 26, mix(L.sk, SHADE, .45)); set(CX + 1, 26, mix(L.sk, SHADE, .45));
  // the mouth: a smile, a flat line, a small o; open, a dark gap
  const my = 29, lip = mix(L.sk, 0x6a2a2a, .45), dark = 0x3a1a1e;
  if (open) { for (let i = -2; i <= 2; i++) { set(CX + i, my, lip); set(CX + i, my + 1, dark); if (Math.abs(i) < 2) set(CX + i, my + 2, mood === 2 ? dark : lip); } }
  else if (mood === 2) { set(CX - 1, my, lip); set(CX, my, dark); set(CX + 1, my, lip); set(CX, my + 1, lip); }
  else for (let i = -3; i <= 3; i++) set(CX + i, my + (mood === 0 && Math.abs(i) === 3 ? -1 : 0), lip);
  // a dark outline round it all
  const out = px.slice(); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { if (px[y * S + x]) continue;
    if ((x > 0 && px[y * S + x - 1]) || (x < S - 1 && px[y * S + x + 1]) || (y > 0 && px[(y - 1) * S + x]) || (y < S - 1 && px[(y + 1) * S + x])) out[y * S + x] = abgr(INK); }
  t = { w: S, h: S, px: out }; CACHE.set(key, t); return t;
}
