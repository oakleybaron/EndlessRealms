// tools/yard-sheet.ts — the clutter of lived-in places (render/cpu/yard.ts), enlarged. Run: npx esbuild tools/yard-sheet.ts
//   --bundle --platform=node --outfile=/tmp/ys.js --define:__SHOWCASE__=true --define:__CITIES__=true --define:__ADVENTURE__=true && node /tmp/ys.js
import { deflateSync } from 'zlib';
import * as fs from 'fs';
import { yardTwice, YARD_H } from '../src/render/cpu/yard';
const K = Object.keys(YARD_H), S = K.map(yardTwice), Z = 5, W = S.reduce((s, t) => s + (t.w + 3) * Z, 0), H = Math.max(...S.map(t => t.h)) * Z + 10, img = Buffer.alloc(W * H * 3).fill(120);
let ox = 0; for (const t of S) { for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const c = t.px[y * t.w + x]; if (!c) continue; for (let v = 0; v < Z; v++) for (let u = 0; u < Z; u++) img.set([c & 255, (c >> 8) & 255, (c >> 16) & 255], ((5 + y * Z + v) * W + ox + x * Z + u) * 3); } ox += (t.w + 3) * Z; }
const chunk = (t: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); let c = ~0; for (const v of b.subarray(4, 8 + d.length)) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } b.writeUInt32BE((~c) >>> 0, 8 + d.length); return b; };
const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) img.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
fs.writeFileSync('out/yard.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
