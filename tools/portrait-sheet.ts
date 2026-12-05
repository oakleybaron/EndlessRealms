// tools/portrait-sheet.ts — portraits (render/cpu/portrait.ts) for a dozen looks in every role and mood, enlarged, to
// look at without the browser. Run: npx esbuild tools/portrait-sheet.ts --bundle --platform=node --outfile=/tmp/ps.js
//   --define:__SHOWCASE__=true --define:__CITIES__=true --define:__ADVENTURE__=true && node /tmp/ps.js  (→ out/portraits.png)
import { deflateSync } from 'zlib';
import * as fs from 'fs';
import { portrait } from '../src/render/cpu/portrait';
const ROLES = ['butcher', 'baker', 'smith', 'tanner', 'clothier', 'jeweller', 'pedlar', 'innkeeper', 'stablemaster', 'carter', 'ferryman', 'priest', 'folk', 'folk', 'folk', 'folk'];
const Z = 3, C = 50, cols = ROLES.length, rows = 5, W = cols * C * Z, H = rows * C * Z, img = Buffer.alloc(W * H * 3).fill(44);
ROLES.forEach((r, i) => [[0, false, false], [1, false, false], [2, false, false], [0, true, false], [0, false, true]].forEach(([m, o, b], j) => {
  const t = portrait(((i * 7919 + 31) * 104729) % 1000000, r, m as 0, o as boolean, b as boolean, i === 15);
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const c = t.px[y * t.w + x]; if (!c) continue;
    for (let v = 0; v < Z; v++) for (let u = 0; u < Z; u++) img.set([c & 255, (c >> 8) & 255, (c >> 16) & 255], (((j * C + 1 + y) * Z + v) * W + (i * C + 1 + x) * Z + u) * 3); } }));
const chunk = (t: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); let c = ~0; for (const v of b.subarray(4, 8 + d.length)) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } b.writeUInt32BE((~c) >>> 0, 8 + d.length); return b; };
const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) img.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
fs.writeFileSync('out/portraits.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
