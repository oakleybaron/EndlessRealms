// tools/hires/look.ts — dumps today's villager and wolf sprites for the twice-size comparison (tools/hires/sheet.py).
// Run from the repo root: npx esbuild tools/hires/look.ts --bundle --platform=node --outfile=/tmp/look.js && mkdir -p out/hires && node /tmp/look.js && python3 tools/hires/sheet.py
import { initNoise, h32 } from '../../src/core/noise';
import { personSprite, wolfSprite } from '../../src/render/cpu/sprites';
import { writeFileSync } from 'fs';
initNoise(1);
let found = -1;
for (let look = 0; look < 100000 && found < 0; look++) { const q = (k: number) => h32(look, k, 97);
  if (((q(1) * 4) | 0) === 1 && ((q(2) * 6) | 0) === 1 && ((q(3) * 8) | 0) === 0 && ((q(4) * 4) | 0) === 1 && q(5) >= .4) found = look; }
const dump = (s: { w: number; h: number; px: Uint32Array }) => ({ w: s.w, h: s.h, px: Array.from(s.px) });
writeFileSync('out/hires/cur.json', JSON.stringify({ look: found, front: dump(personSprite(found, false, 0, 1, 0)), side: dump(personSprite(found, false, 2, 0, 0)), side1: dump(personSprite(found, false, 2, 0, 1)),
  wolf0: dump(wolfSprite(2, 0, 0, 0)), wolf1: dump(wolfSprite(2, 0, 1, 0)) }));
console.log(found);
