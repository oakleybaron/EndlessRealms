// tools/spells-sheet.ts — sorcery's sprites (render/spells.ts) on one sheet, enlarged, on a dark and a light ground, to
// look at without the browser. Run: npx esbuild tools/spells-sheet.ts --bundle --platform=node --outfile=/tmp/ss.js
//   --define:__SHOWCASE__=true --define:__CITIES__=true --define:__ADVENTURE__=true && node /tmp/ss.js  (→ out/spells.png)
import { deflateSync } from 'zlib';
import * as fs from 'fs';
import { boltTex, flareTex, runeTex, shadeTex, eyeTex } from '../src/render/cpu/spellart';
import type { Tex } from '../src/render/gl/models';
const Z = 4, rows: Tex[][] = [[0, 1, 2, 3].map(boltTex), [0, 1, 2, 3, 4, 5].map(flareTex), Array.from({ length: 12 }, (_, i) => runeTex(i)), [0, 1, 2, 3].map(shadeTex),
  [0, 1, 2, 3, 4, 5].map(o => eyeTex(o * 5 + 2)), [0, 1, 3, 4].map(l => eyeTex(25 + l))];
const W = 2 * (Math.max(...rows.map(r => r.reduce((s, t) => s + t.w + 4, 0))) * Z + 8), H = rows.reduce((s, r) => s + (Math.max(...r.map(t => t.h)) + 4) * Z, 8);
const img = Buffer.alloc(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = x < W / 2 ? [30, 28, 40] : [150, 170, 120]; img.set(c, (y * W + x) * 3); }
let oy = 4; for (const r of rows) { for (const half of [0, W / 2]) { let ox = half + 4; for (const t of r) { for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const c = t.px[y * t.w + x]; if (!c) continue;
  for (let j = 0; j < Z; j++) for (let i = 0; i < Z; i++) img.set([c & 255, (c >> 8) & 255, (c >> 16) & 255], ((oy + y * Z + j) * W + ox + x * Z + i) * 3); } ox += (t.w + 4) * Z; } } oy += (Math.max(...r.map(t => t.h)) + 4) * Z; }
const chunk = (t: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); let c = ~0; for (const v of b.subarray(4, 8 + d.length)) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } b.writeUInt32BE((~c) >>> 0, 8 + d.length); return b; };
const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) img.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
fs.writeFileSync('out/spells.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
