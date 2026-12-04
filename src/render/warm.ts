// render/warm.ts — getting things ready before they're needed (adventure build), a couple of milliseconds a frame
// after load, so a first fight or a first camp doesn't stutter: the sprites a fight and a lair use (wolves, bandits'
// looks, litter, loot, smoke) are drawn and, with WebGL2, put in the sprite atlas. The sound is readied on your first
// touch (audio/sound.ts: browsers allow it only then).
import { wolfSprite, banditSprite, propSprite, lootSprite, smokeSprite, twiceFrame } from './cpu/sprites';
import { spriteRect } from './gl/spriteatlas';
import { app } from '../app/state';
import type { Tex } from './gl/models';

const jobs: (() => Tex)[] = [];
let ready = false;
function plan() {
  for (let v = 0; v < 4; v++) for (let p = 0; p < 4; p++) for (let f = 0; f < 2; f++) for (const h of [0, 2]) jobs.push(() => wolfSprite(v, p, f, h));
  for (let k = 0; k < 16; k++) for (let v = 0; v < 4; v++) for (let p = 0; p < 5; p++) for (let f = 0; f < (p === 0 ? 2 : 1); f++) jobs.push(() => banditSprite(101 + k * 257, v, p, f, 0));
  for (const k of ['bones', 'skull', 'carcass', 'log', 'barrel', 'crate', 'remains']) jobs.push(() => propSprite(k));
  for (const k of ['pack', 'bundle', 'chest']) jobs.push(() => lootSprite(k));
  for (let k = 0; k < 3; k++) jobs.push(() => smokeSprite(k));
}
/** a little more of the warming each frame (about 2 ms) */
export function warmStep() {
  if (!ready) { ready = true; plan(); } if (!jobs.length) return;
  const t0 = performance.now(); twiceFrame(2); // (the sprites drawn twice, render/cpu/sprites.js, in the same couple of milliseconds)
  while (jobs.length && performance.now() - t0 < 2) { const t = jobs.shift()!(); if (app.renderer === 'gl') { spriteRect(t); const f = (t as Tex & { far?: Tex }).far; if (f) spriteRect(f); } }
}
export const warmLeft = () => jobs.length;
