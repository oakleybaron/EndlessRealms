// render/spells.ts — sorcery on screen, for both renderers (game/sorcery.ts): witchfire's bolt in flight with its
// trail and the black fire where it lands, the black ward's runes turning round you at your waist and its shadows
// circling at your knees, the far eye opening in the sky ahead, looking about, closing; the red draught's life streaming
// out of what you drew from into you; the dread's eye, blood red, glaring close over you.
// The sprites are render/cpu/spellart.ts's (after pixel-vfx-codex). All of it glows (Shown.emit: the hour doesn't grade
// it, clouds don't shade it). What to draw is read from the game each frame.
import { boltTex, flareTex, runeTex, shadeTex, eyeTex, wispTex, starTex, markTex } from './cpu/spellart';
import { extraFolk } from '../game/folk';
import { floorAt } from '../world/stream';
import { ev } from '../game/events';
import { bolts, castHooks, landHooks } from '../game/sorcery';
import { fight, KINDS } from '../game/combat';
import type { Creature } from '../game/combat';
import { P } from '../game/player';
import { groundAt } from '../world/stream';
import { clock } from '../app/state';
import { glowBurst } from './fx';
import type { Shown } from './people';

/** sizes (units) and timings (seconds): the bolt (its trail only this far from you: near, embers are big blocks); where it lands (how long the fire burns, how tall); the ward's runes
 *  (how many, how far out, how high, how tall, how fast they turn, one lit after another this often) and its shadows;
 *  the far eye (how long it's there, how long opening and closing, how far ahead and how high, how tall) */
export const SPELL = { BOLT_H: .42, TRAIL: 1 / 60, TRAIL_FROM: 3, FLARE_T: .45, FLARE_H: 2, FLARES: 8,
  RUNES: 12, RUNE_R: 2.8, RUNE_Z: .7, RUNE_H: .24, RUNE_TURN: .45, RUNE_IN: .04, RUNE_OUT: .6,
  SHADES: 3, SHADE_R: 2.4, SHADE_H: .85, SHADE_TURN: 1.2,
  EYE_T: 3.2, EYE_OPEN: .5, EYE_AHEAD: 55, EYE_UP: 11, EYE_H: 14,
  /** the draught: how long life streams out of what you drew from, how many motes a second; the dread's eye: how long,
   *  how near, how high over you, how tall */
  DRAW_T: .9, DRAW_N: 40, DREAD_T: 1.6, DREAD_AHEAD: 13, DREAD_UP: 2.6, DREAD_H: 5,
  /** how long a falling star takes to come down (s) */
  STAR_T: 1.6 };

// ── what's on now
const flares: { x: number; y: number; z: number; t0: number }[] = [];
let wardAt = -99, eye: { x: number; y: number; z: number; t0: number; red?: boolean } | null = null, trail = 0, drawn: { c: Creature; t0: number } | null = null, drawAcc = 0;
castHooks.push((p, c) => { const t = clock.time;
  if (p === 'ward') wardAt = t;
  if (p === 'drain' && c) drawn = { c, t0: t };
  if (p === 'fear') { const ex = P.x + Math.cos(P.yaw) * SPELL.DREAD_AHEAD, ey = P.y + Math.sin(P.yaw) * SPELL.DREAD_AHEAD; eye = { x: ex, y: ey, z: Math.max(P.z, groundAt(ex, ey) ?? P.z) + SPELL.DREAD_UP, t0: t, red: true }; }
  if (p === 'sight') { const ex = P.x + Math.cos(P.yaw) * SPELL.EYE_AHEAD, ey = P.y + Math.sin(P.yaw) * SPELL.EYE_AHEAD; eye = { x: ex, y: ey, z: Math.max(P.z, groundAt(ex, ey) ?? P.z) + SPELL.EYE_UP, t0: t }; } });
/** embers thrown where witchfire lands */
const EMBERS = [0xffc6e2, 0xb84ad8, 0x5a1a78];
landHooks.push((x, y, z) => { if (flares.length >= SPELL.FLARES) flares.shift(); flares.push({ x, y, z, t0: clock.time }); glowBurst(x, y, z, 0, 0, 16, EMBERS, { speed: 4, up: 3, g: 6, life: .5, spread: 6.3, px: .06 }); });
/** the draught's motes: life, dark red, streaming to you */
const BLOOD = [0xffd0d8, 0xd02a4a, 0x5a0a1e];
/** each frame (dt seconds): bolts in flight shed embers behind them; life streams out of what you drew from */
export function tickSpells(dt: number) {
  if (drawn) { if (clock.time - drawn.t0 > SPELL.DRAW_T) drawn = null; else { const c = drawn.c, z = (groundAt(c.x, c.y) ?? P.z) + KINDS[c.kind].TALL * .6, dx = P.x - c.x, dy = P.y - c.y, d = Math.hypot(dx, dy) || 1;
    for (drawAcc += dt * SPELL.DRAW_N; drawAcc >= 1; drawAcc--) glowBurst(c.x, c.y, z, dx / d, dy / d, 1, BLOOD, { speed: d * 1.6, up: 1.2, g: 2, life: .55, spread: .5, px: .05 }); } }
  trail = Math.min(trail + dt, .1);
  for (; trail >= SPELL.TRAIL; trail -= SPELL.TRAIL) for (const b of bolts) if (Math.hypot(b.x - P.x, b.y - P.y) > SPELL.TRAIL_FROM) glowBurst(b.x, b.y, b.z, -b.dx, -b.dy, 2, EMBERS, { speed: 1.2, up: .6, g: 1.5, life: .35, spread: 2.5, px: .045 });
}
/** what to draw now (render/people.ts adds it to the people), t the clock */
export function spellShown(t: number): Shown[] {
  const out: Shown[] = [];
  for (const b of bolts) out.push({ x: b.x, y: b.y, z: b.z - SPELL.BOLT_H * .6, tex: boltTex(Math.floor(t * 14) & 3), h: SPELL.BOLT_H, emit: true });
  for (let i = flares.length - 1; i >= 0; i--) { const F = flares[i], k = (t - F.t0) / SPELL.FLARE_T; if (k >= 1 || k < 0) { flares.splice(i, 1); continue; }
    out.push({ x: F.x, y: F.y, z: F.z - SPELL.FLARE_H * .4, tex: flareTex(Math.floor(k * 6)), h: SPELL.FLARE_H, emit: true }); }
  // the ward: runes lit one after another, going out one by one at the end; shadows while it holds
  if (fight.ward > 0) { const n = Math.min(SPELL.RUNES, Math.floor((t - wardAt) / SPELL.RUNE_IN) + 1, Math.ceil(SPELL.RUNES * fight.ward / SPELL.RUNE_OUT)), g = groundAt(P.x, P.y) ?? P.z;
    for (let i = 0; i < n; i++) { const a = i / SPELL.RUNES * Math.PI * 2 + t * SPELL.RUNE_TURN;
      out.push({ x: P.x + Math.cos(a) * SPELL.RUNE_R, y: P.y + Math.sin(a) * SPELL.RUNE_R, z: P.z + SPELL.RUNE_Z + .06 * Math.sin(t * 2 + i), tex: runeTex((i % 6) * 2 + (Math.floor(t * 4 + i * .7) & 1)), h: SPELL.RUNE_H, emit: true }); }
    if (fight.ward > SPELL.RUNE_OUT / 2) for (let j = 0; j < SPELL.SHADES; j++) { const a = -t * SPELL.SHADE_TURN + j * Math.PI * 2 / SPELL.SHADES, sx = P.x + Math.cos(a) * SPELL.SHADE_R, sy = P.y + Math.sin(a) * SPELL.SHADE_R;
      out.push({ x: sx, y: sy, z: (groundAt(sx, sy) ?? g) + .05 + .08 * Math.sin(t * 3 + j), tex: shadeTex((Math.floor(t * 6) + j) & 3), h: SPELL.SHADE_H, emit: true }); } }
  // the far eye: opens, looks about (left, right, down at you), closes
  if (eye) { const k = t - eye.t0; if (k < 0 || k >= SPELL.EYE_T) eye = null; else { // (the dread's shorter: below)
    const T = eye.red ? SPELL.DREAD_T : SPELL.EYE_T, H = eye.red ? SPELL.DREAD_H : SPELL.EYE_H, open = Math.round(5 * Math.min(1, k / SPELL.EYE_OPEN, (T - k) / SPELL.EYE_OPEN)), look = eye.red ? 0 : Math.round(2 * Math.sin((k - SPELL.EYE_OPEN) * 1.9));
    if (k >= T) eye = null; else out.push({ x: eye.x, y: eye.y, z: eye.z - H / 2, tex: eyeTex(open * 5 + look + 2 + (eye.red ? 1000 : 0)), h: H, emit: true }); } }
  // a mark over the head of someone in an event: gold, they've something to say; red, the thief (bobbing)
  for (const f of extraFolk) if (f.mark && !f.unseen) { const z = floorAt(f.x, f.y); if (z !== null) out.push({ x: f.x, y: f.y, z: z + 2.05 + .08 * Math.sin(t * 4), tex: markTex(f.mark === 'thief' ? 1 : 0), h: .42, emit: true }); }
  // an event's lights (game/events.ts): ghost lights drifting toward a barrow; a falling star, then its glow where it lay
  for (const L of ev.active?.lights ?? []) { const k = t - L.t0; if (k < 0) continue;
    if (L.kind === 'wisp') out.push({ x: L.x, y: L.y, z: L.z, tex: wispTex(Math.floor(t * 5 + L.t0) % 3), h: .45, emit: true });
    else { const f = Math.min(1, k / SPELL.STAR_T), gz = L.z - 60, sx = L.x - Math.cos(P.yaw + .6) * 40 * (1 - f), sy = L.y - Math.sin(P.yaw + .6) * 40 * (1 - f), sz = gz + 60 * (1 - f) * (1 - f);
      if (f < 1) { out.push({ x: sx, y: sy, z: sz, tex: starTex(0), h: 1.4, emit: true }); glowBurst(sx, sy, sz + .7, 0, 0, 2, STARDUST, { speed: .6, up: .3, g: .5, life: .6, spread: 6.3, px: .12 }); }
      else out.push({ x: L.x, y: L.y, z: gz + .2 + .1 * Math.sin(t * 3), tex: wispTex(Math.floor(t * 4) % 3), h: .8, emit: true }); } }
  return out;
}
/** a falling star's trail */
const STARDUST = [0xffffff, 0xffe08a, 0xc8883a];
/** everything off (a new view) */
export function clearSpells() { flares.length = 0; eye = null; wardAt = -99; bolts.length = 0; drawn = null; }
