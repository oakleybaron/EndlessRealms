// tools/art-twice.ts — every sprite now and drawn twice (render/cpu/twice.ts, render/cpu/trees.ts), as PNGs in a JSON
// list for the review page (group, name, now, twice). Run: npx esbuild tools/art-twice.ts --bundle --platform=node
//   --outfile=/tmp/at.js --define:__SHOWCASE__=false --define:__CITIES__=true --define:__ADVENTURE__=true && node /tmp/at.js > out/twice.json
// (__SHOWCASE__ false: the art rules off, so treeSprite gives today's trees)
import { deflateSync } from 'zlib';
import { initNoise } from '../src/core/noise';
import { treeSprite, hedgeSprite, tuftSprite, plantSprite, personSprite, wolfSprite, banditSprite, lootSprite, propSprite, smokeSprite, mistSprite } from '../src/render/cpu/sprites';
import { treeRiver } from '../src/render/cpu/trees';
import type { Spr } from '../src/render/cpu/trees';
import * as T from '../src/render/cpu/twice';
import { CONIF, DECID, AUT } from '../src/world/palette';
import { FLAME } from '../src/render/models/settlement';
import { wallTex, roofTex } from '../src/render/cpu/models';
import { abgr } from '../src/core/color';
import { ART, PAL } from '../src/ui/icons';

initNoise(1);
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(t: string, d: Buffer) { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }
export function png(s: Spr) {
  const raw = Buffer.alloc((s.w * 4 + 1) * s.h);
  for (let y = 0; y < s.h; y++) { raw[y * (s.w * 4 + 1)] = 0; for (let x = 0; x < s.w; x++) { const p = s.px[y * s.w + x], o = y * (s.w * 4 + 1) + 1 + x * 4; raw[o] = p & 255; raw[o + 1] = (p >> 8) & 255; raw[o + 2] = (p >> 16) & 255; raw[o + 3] = p >>> 24; } }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(s.w, 0); ih.writeUInt32BE(s.h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
const flipV = (s: Spr): Spr => ({ w: s.w, h: s.h, px: Uint32Array.from({ length: s.w * s.h }, (_, i) => s.px[(s.h - 1 - Math.floor(i / s.w)) * s.w + (i % s.w)]) });
const colours = (s: Spr) => new Set(Array.from(s.px).filter(p => p)).size;
const one = (s: Spr) => ({ png: png(s), w: s.w, h: s.h, colours: colours(s) });
const out: { group: string; name: string; now: ReturnType<typeof one>; twice: ReturnType<typeof one> }[] = [];
const add = (group: string, name: string, now: Spr, twice: Spr) => out.push({ group, name, now: one(now), twice: one(twice) });

for (const [look, cold, view, act, frame, name] of [[11, false, 0, 1, 0, 'In a dress, front'], [11, false, 2, 0, 0, 'In a dress, walking'], [11, false, 2, 0, 1, 'Walking, step 2'], [52, false, 1, 1, 0, 'From behind'],
  [37, false, 2, 2, 0, 'Hoeing, up'], [37, false, 2, 2, 1, 'Hoeing, down'], [23, false, 2, 3, 0, 'Hammering'], [8, false, 0, 0, 0, 'Tunic, walking toward you'], [8, false, 2, 0, 0, 'Tunic, walking'], [4207, true, 0, 1, 0, 'Cloaked'], [4207, true, 2, 0, 0, 'Cloaked, walking']] as const)
  add('people', name, personSprite(look, cold, view, act, frame), T.personTwice(look, cold, view, act, frame));
for (const [view, pose, frame, name] of [[0, 4, 0, 'Bandit, standing'], [2, 0, 0, 'Bandit, walking'], [2, 1, 0, 'Sword raised (the tell)'], [2, 2, 0, 'Striking'], [0, 1, 0, 'Raised, from the front'], [2, 3, 0, 'Bandit, dead']] as const)
  add('bandits', name, banditSprite(101, view, pose, frame, 0), T.banditTwice(101, view, pose, frame));
add('bandits', 'Struck (white flash)', banditSprite(101, 2, 0, 0, 2), T.banditTwice(101, 2, 0, 0, 2));
for (const [view, pose, frame, name] of [[2, 0, 0, 'Wolf, trotting'], [2, 0, 1, 'Trotting, step 2'], [2, 1, 0, 'Crouched'], [2, 2, 0, 'Lunging'], [0, 0, 0, 'From the front'], [1, 0, 0, 'From behind'], [2, 3, 0, 'Dead']] as const)
  add('wolf', name, wolfSprite(view, pose, frame, 0), T.wolfTwice(view, pose, frame));
add('wolf', 'Struck (pale)', wolfSprite(2, 0, 0, 1), T.wolfTwice(2, 0, 0, 1));
for (let v = 0; v < 3; v++) add('trees', `Conifer ${v + 1}`, treeSprite(0, CONIF[v], v), treeRiver(0, CONIF[v], v));
for (let v = 0; v < 3; v++) add('trees', `Broadleaf ${v + 1}`, treeSprite(1, DECID[v], v), treeRiver(1, DECID[v], v));
for (let v = 0; v < 2; v++) add('trees', `Autumn ${v + 1}`, treeSprite(1, AUT[v * 2], v), treeRiver(1, AUT[v * 2], v));
add('trees', 'Snowy conifer', treeSprite(2, CONIF[1], 1), treeRiver(2, CONIF[1], 1)); add('trees', 'Snowy broadleaf', treeSprite(3, DECID[1], 2), treeRiver(3, DECID[1], 2));
for (const [k, n] of [[0, 'Reeds'], [1, 'Cattails'], [2, 'Stones']] as const) for (let v = 0; v < 2; v++) add('plants', `${n} ${v + 1}`, plantSprite(k, v), T.plantTwice(k, v));
for (let c = 0; c < 5; c++) add('plants', `Tuft, ${['meadow', 'dry', 'lush', 'steppe', 'heath'][c]}`, tuftSprite(c, 2), T.tuftTwice(c, 2));
for (let v = 0; v < 4; v++) add('hedges', `Hedge ${v + 1}`, hedgeSprite(v), T.hedgeTwice(v));
for (const k of ['pack', 'bundle', 'chest'] as const) add('things', k[0].toUpperCase() + k.slice(1), lootSprite(k), T.lootTwice(k));
for (const k of ['bones', 'skull', 'carcass', 'log', 'barrel', 'crate', 'remains'] as const) add('things', k[0].toUpperCase() + k.slice(1), propSprite(k), T.propTwice(k));
for (let k = 0; k < 2; k++) { add('effects', `Camp smoke ${k + 1}`, smokeSprite(k), T.puffTwice('smoke', k)); add('effects', `Spray at a falls ${k + 1}`, mistSprite(k), T.puffTwice('mist', k)); }
for (let k = 0; k < 3; k++) add('effects', `Campfire ${k + 1}`, flipV(FLAME[k]), T.flameTwice(k)); // (the texture is stored upside down for the model)
// building walls and roofs: a stretch of wall three units long with a door and windows, and of roof, now and at 24 texels a unit
const texSpr = (t: { w: number; h: number; px: ArrayLike<number> }): Spr => ({ w: t.w, h: t.h, px: Uint32Array.from(t.px, (c: number) => c < 0 ? 0 : abgr(c)) });
for (const [ws, name, o] of [['stone', 'Stone', {}], ['timber', 'Half-timbered', {}], ['white', 'Plaster', { shutter: 0x4a6a8a }], ['plank', 'Boards', { shutter: 0x6a7a4a }], ['log', 'Logs', {}], ['barn', 'Barn', { bigdoor: 1, red: true }]] as const) {
  const opt = { door: 1, windows: 4, seed: 7, ...o }; add('buildings', `${name} wall`, texSpr(wallTex(ws, 4.8, 2.8, 2.8, opt)), texSpr(T.wallTwice(ws, 4.8, 2.8, 2.8, opt))); }
add('buildings', 'Church wall', texSpr(wallTex('stone', 4.4, 4, 4, { church: 1, door: 1, seed: 11 })), texSpr(T.wallTwice('stone', 4.4, 4, 4, { church: 1, door: 1, seed: 11 })));
for (const [rs, name, col] of [['thatch', 'Thatch', 0xb08f52], ['slate', 'Slate', 0x5b5e68], ['shingle', 'Shingles', 0x7c5a3e], ['tile', 'Clay tiles', 0x9a4a36]] as const)
  add('buildings', `${name} roof`, texSpr(roofTex(rs, col, 3.2, 1.6, 0, 5)), texSpr(T.roofTwice(rs, col, 3.2, 1.6, 5)));
// the icons (12×12): at 24×24 by machine only, to see the size
const iconSpr = (rows: string[]): Spr => { const px = new Uint32Array(144); rows.forEach((r, y) => [...r].forEach((ch, x) => { if (PAL[ch]) px[y * 12 + x] = abgr(parseInt(PAL[ch].slice(1), 16)); })); return { w: 12, h: 12, px }; };
for (const name of Object.keys(ART)) add('icons', name, iconSpr(ART[name]), T.iconTwice(ART[name], PAL));
process.stdout.write(JSON.stringify(out));
