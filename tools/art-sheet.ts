// tools/art-sheet.ts — the world's sprites now and redrawn by the art rules (tools/art-proto.ts), as PNGs in a JSON
// list for the review page. Run: npx esbuild tools/art-sheet.ts --bundle --platform=node --outfile=/tmp/as.js
//   --define:__SHOWCASE__=false --define:__CITIES__=true --define:__ADVENTURE__=true && node /tmp/as.js > out/art.json
//   (__SHOWCASE__ false: the art rules off, so treeSprite gives today's trees to compare against)
import { deflateSync } from 'zlib';
import { initNoise } from '../src/core/noise';
import { treeSprite, hedgeSprite, tuftSprite, plantSprite, personSprite, wolfSprite, banditSprite, lootSprite, propSprite, smokeSprite, mistSprite } from '../src/render/cpu/sprites';
import { CONIF, DECID, AUT } from '../src/world/palette';
import { ART, PAL } from '../src/ui/icons';
import { treeRules, treeTwice, treeRiver, hedgeRules, withSelOut } from './art-proto';
import type { Spr } from './art-proto';

initNoise(1);
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(t: string, d: Buffer) { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }
function png(s: Spr) {
  const raw = Buffer.alloc((s.w * 4 + 1) * s.h);
  for (let y = 0; y < s.h; y++) { raw[y * (s.w * 4 + 1)] = 0; for (let x = 0; x < s.w; x++) { const p = s.px[y * s.w + x], o = y * (s.w * 4 + 1) + 1 + x * 4; raw[o] = p & 255; raw[o + 1] = (p >> 8) & 255; raw[o + 2] = (p >> 16) & 255; raw[o + 3] = p ? 255 : 0; } }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(s.w, 0); ih.writeUInt32BE(s.h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
const colours = (s: Spr) => new Set(Array.from(s.px).filter(p => p)).size;
const one = (s: Spr) => ({ png: png(s), w: s.w, h: s.h, colours: colours(s) });
const out: { group: string; name: string; cur: ReturnType<typeof one>; rules?: ReturnType<typeof one> }[] = [];
const add = (group: string, name: string, cur: Spr, rules?: Spr) => out.push({ group, name, cur: one(cur), rules: rules && one(rules) });

for (let v = 0; v < 3; v++) add('trees', `Conifer ${v + 1}`, treeSprite(0, CONIF[v], v), treeRules(0, CONIF[v], v));
for (let v = 0; v < 3; v++) add('trees', `Broadleaf ${v + 1}`, treeSprite(1, DECID[v], v), treeRules(1, DECID[v], v));
for (let v = 0; v < 2; v++) add('trees', `Autumn ${v + 1}`, treeSprite(1, AUT[v * 2], v), treeRules(1, AUT[v * 2], v));
add('trees', 'Snowy conifer', treeSprite(2, CONIF[1], 1), treeRules(2, CONIF[1], 1));
add('trees', 'Snowy broadleaf', treeSprite(3, DECID[1], 2), treeRules(3, DECID[1], 2));
for (let v = 0; v < 3; v++) add('trees2', `Conifer ${v + 1}`, treeRules(0, CONIF[v], v), treeTwice(0, CONIF[v], v));
for (let v = 0; v < 3; v++) add('trees2', `Broadleaf ${v + 1}`, treeRules(1, DECID[v], v), treeTwice(1, DECID[v], v));
for (let v = 0; v < 2; v++) add('trees2', `Autumn ${v + 1}`, treeRules(1, AUT[v * 2], v), treeTwice(1, AUT[v * 2], v));
add('trees2', 'Snowy conifer', treeRules(2, CONIF[1], 1), treeTwice(2, CONIF[1], 1));
add('trees2', 'Snowy broadleaf', treeRules(3, DECID[1], 2), treeTwice(3, DECID[1], 2));
for (let v = 0; v < 3; v++) add('trees3', `Broadleaf ${v + 1}`, treeTwice(1, DECID[v], v), treeRiver(1, DECID[v], v));
for (let v = 0; v < 2; v++) add('trees3', `Autumn ${v + 1}`, treeTwice(1, AUT[v * 2], v), treeRiver(1, AUT[v * 2], v));
add('trees3', 'Conifer 2', treeTwice(0, CONIF[1], 1), treeRiver(0, CONIF[1], 1));
add('trees3', 'Snowy broadleaf', treeTwice(3, DECID[1], 2), treeRiver(3, DECID[1], 2));
for (let v = 0; v < 4; v++) add('hedges', `Hedge ${v + 1}`, hedgeSprite(v), hedgeRules(v));
for (const [k, n] of [[0, 'Reeds'], [1, 'Cattails'], [2, 'Stones']] as const) add('plants', n, plantSprite(k, 0));
for (let c = 0; c < 5; c++) add('plants', `Tuft ${['meadow', 'dry', 'lush', 'steppe', 'heath'][c]}`, tuftSprite(c, 2));
for (const [look, cold, view, act, name] of [[11, false, 0, 1, 'Villager, front'], [11, false, 2, 0, 'Villager, walking'], [37, false, 2, 2, 'Hoeing'], [52, false, 1, 1, 'From behind'], [4207, true, 0, 0, 'Cloaked']] as const)
  add('people', name, personSprite(look, cold, view, act, 0), withSelOut(personSprite(look, cold, view, act, 0)));
for (const [view, pose, name] of [[2, 0, 'Wolf, trotting'], [2, 1, 'Wolf, crouched'], [2, 2, 'Wolf, lunging'], [0, 0, 'Wolf, front'], [2, 3, 'Wolf, dead']] as const) add('creatures', name, wolfSprite(view, pose, 0, 0));
for (const [view, pose, name] of [[0, 4, 'Bandit, standing'], [2, 0, 'Bandit, walking'], [2, 1, 'Bandit, sword raised'], [2, 3, 'Bandit, dead']] as const) add('creatures', name, banditSprite(101, view, pose, 0, 0));
for (const k of ['pack', 'bundle', 'chest'] as const) add('things', k[0].toUpperCase() + k.slice(1), lootSprite(k), withSelOut(lootSprite(k), 0x14100c, .6));
for (const k of ['bones', 'skull', 'carcass', 'log', 'barrel', 'crate', 'remains'] as const) add('things', k[0].toUpperCase() + k.slice(1), propSprite(k), withSelOut(propSprite(k), 0x14100c, .6));
add('effects', 'Camp smoke', smokeSprite(0)); add('effects', 'Spray at a falls', mistSprite(0));
const hex = (h: string) => { const n = parseInt(h.slice(1), 16); return abgr32(n); }, abgr32 = (n: number) => (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0;
for (const name of Object.keys(ART)) { const a = ART[name], px = new Uint32Array(144); a.forEach((row, y) => [...row].forEach((ch, x) => { if (PAL[ch]) px[y * 12 + x] = hex(PAL[ch]); })); add('icons', name, { w: 12, h: 12, px }); }
process.stdout.write(JSON.stringify(out));
