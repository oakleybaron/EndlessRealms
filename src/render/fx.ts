// render/fx.ts — how a fight feels on screen, for both renderers (docs/DESIGN.md, combat feel), all driven by
// game/combat.ts fightEvents:
// - hit-stop, by tier: the fight (and you) freeze for a few frames on a cut: 2 for a plain one, 4 for a heavy one
//   (a punish), 6 for a finisher, 3 for a blocked bite (main.ts holds the fight's clock while feel.stop runs);
// - the camera: a whole-pixel shake that dies away fast (direction changing 30 times a second), and a slight push
//   forward on a finisher (main.ts applies cameraNudge() round the draw);
// - sparks and debris (pixel-vfx-codex style: white core, the main colour, a dark edge; fast then slowing, gravity
//   on heavy bits; they collapse rather than fade) and damage numbers rising off what you hit;
// - where things were a fight step ago: creatures are drawn between steps (feel.alpha), the fight steps at a fixed
//   rate (main.ts).
// Particles and numbers come from fixed pools with hard caps (PARTICLES, NUMBERS); quality tiers scale their count.
import { fightEvents, fight, KINDS } from '../game/combat';
import type { Creature } from '../game/combat';
import { P } from '../game/player';
import { groundAt } from '../world/stream';
import { abgr } from '../core/color';
import type { Tex } from './gl/models';
import type { Shown } from './people';

export const FEEL = {
  /** hit-stop (seconds) by tier: plain, heavy, finisher; on a blocked bite */
  STOP: [2 / 60, 4 / 60, 6 / 60], BLOCK_STOP: 3 / 60,
  /** shake amplitude (radians: about 1, 2 and 3 screen pixels), how long it lasts; a finisher's push forward */
  SHAKE: [.0035, .007, .011], HURT_SHAKE: .009, SHAKE_T: .32, PUSH: .3, PUSH_T: .28,
  /** pool sizes (hard caps) */ PARTICLES: 80, NUMBERS: 12,
};
/** the live feel: hit-stop left, shake (amplitude, time since), push (time since), particle density (quality tier),
 *  where between fight steps the frame falls */
export const feel = { stop: 0, shake: 0, shakeT: 9, pushT: 9, density: 1, alpha: 1 };

// ── pools
interface Bit { on: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; drag: number; life: number; max: number; tex: Tex; h: number; num?: boolean; /** glows (sorcery's embers) */ emit?: boolean }
const mk = (): Bit => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, life: 0, max: 1, tex: null as unknown as Tex, h: .1 });
const bits: Bit[] = Array.from({ length: FEEL.PARTICLES }, mk), nums: Bit[] = Array.from({ length: FEEL.NUMBERS }, mk);
let rr = 1; const rnd = () => (rr = (rr * 16807) % 2147483647) / 2147483647;
/** a bit from the pool: a free one, else the oldest (a hard cap: nothing is ever allocated) */
function take(pool: Bit[]) { let o = pool[0]; for (const b of pool) { if (!b.on) return b; if (b.life > o.life) o = b; } return o; }

// tiny sprites: a square of a colour (n×n), cached
const DOTS = new Map<number, Tex>();
function dot(c: number, n = 1): Tex { const k = c * 4 + n; let t = DOTS.get(k); if (!t) { t = { w: n, h: n, px: new Uint32Array(n * n).fill(abgr(c)) }; DOTS.set(k, t); } return t; }
// damage numbers: a 3×5 pixel font with a dark outline, cached by text and colour
const FONT: Record<string, string> = { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111',
  6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111' };
const TEXTS = new Map<string, Tex>();
function text(s: string, c: number): Tex {
  const k = s + '|' + c; let t = TEXTS.get(k); if (t) return t;
  const w = s.length * 4 + 1, h = 7, px = new Uint32Array(w * h), on = (x: number, y: number) => { const i = Math.floor((x - 1) / 4), cx = (x - 1) % 4, g = FONT[s[i]]; return x >= 1 && y >= 1 && y <= 5 && cx < 3 && !!g && g[(y - 1) * 3 + cx] === '1'; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (on(x, y)) px[y * w + x] = abgr(c); else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) px[y * w + x] = abgr(0x1f1a16); }
  t = { w, h, px }; TEXTS.set(k, t); return t;
}

type BurstOpts = { speed?: number; up?: number; g?: number; size?: number; life?: number; spread?: number; emit?: boolean; /** how big a pixel of it is (units) */ px?: number };
/** a burst: n bits from (x, y, z) mostly along (dx, dy), from a three-tier ramp (core, main, edge); emit: they glow */
function burst(x: number, y: number, z: number, dx: number, dy: number, n: number, ramp: number[], o: BurstOpts = {}) {
  n = Math.max(1, Math.round(n * feel.density));
  for (let i = 0; i < n; i++) { const b = take(bits), a = Math.atan2(dy, dx) + (rnd() - .5) * (o.spread ?? 1.6), sp = (o.speed ?? 5) * (.5 + rnd() * .8), tier = i < n * .2 ? 0 : i < n * .7 ? 1 : 2;
    Object.assign(b, { on: true, x, y, z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: (o.up ?? 2.5) * (.4 + rnd()), g: o.g ?? 12, drag: 3.5, life: 0, max: (o.life ?? .35) * (.6 + rnd() * .7),
      tex: dot(ramp[tier], (o.size ?? 1) + (tier === 1 && rnd() < .3 ? 1 : 0)), h: (o.px ?? .09) * ((o.size ?? 1) + (tier === 1 ? .5 : 0)), emit: !!o.emit }); }
}
/** a burst of glowing embers (render/spells.ts: witchfire's trail and where it lands) */
export const glowBurst = (x: number, y: number, z: number, dx: number, dy: number, n: number, ramp: number[], o: BurstOpts = {}) => burst(x, y, z, dx, dy, n, ramp, { ...o, emit: true });
function number(c: Creature, dmg: number, col: number) {
  const b = take(nums), z = (groundAt(c.x, c.y) ?? P.z) + (KINDS[c.kind].TALL + .3);
  Object.assign(b, { on: true, x: c.x + (rnd() - .5) * .3, y: c.y + (rnd() - .5) * .3, z, vx: 0, vy: 0, vz: 1.4, g: 0, drag: 1.5, life: 0, max: .75, tex: text(String(Math.max(1, Math.round(dmg))), col), h: .22, num: true });
}
/** witchfire's sparks where it strikes: a pale core, violet, a deep violet edge (render/spells.ts RAMP.RIM) */
export const WITCH = [0xf8dcff, 0xb84ad8, 0x5a1a78];
const FUR = [0xe8e4dc, 0x9a9286, 0x4e4840], CLOTH = [0xe0c8a0, 0x6a4a34, 0x2e2218], SPARK = [0xffffff, 0xffd870, 0xd0602a], STEEL = [0xffffff, 0xe8eef4, 0x8a96a8], DUST = [0xd8ccb0, 0xb0a080, 0x7a6a50];
const at = (c: Creature) => (groundAt(c.x, c.y) ?? P.z) + KINDS[c.kind].TALL * .7;

fightEvents.push(e => {
  if (e.kind === 'hit') { const t = e.tier, c = e.c, z = at(c), big = e.combo >= 3; // (a long combo throws brighter, bigger sparks)
    feel.stop = Math.max(feel.stop, FEEL.STOP[t]); feel.shake = Math.max(feel.shake * Math.max(0, 1 - feel.shakeT / FEEL.SHAKE_T), FEEL.SHAKE[t]); feel.shakeT = 0; if (t === 2) feel.pushT = 0;
    if (e.src === 'drain') burst(c.x, c.y, z, e.dx, e.dy, 10, [0xffd0d8, 0xd02a4a, 0x5a0a1e], { speed: 3, up: 2, g: 4, life: .4, spread: 3, emit: true }); // (the draught: blood)
    else if (e.src === 'witchfire') burst(c.x, c.y, z, e.dx, e.dy, t === 2 ? 22 : 14, WITCH, { speed: 6, up: 3.5, g: 5, size: 1, life: .45, spread: 3, emit: true }); // (black fire, not steel)
    else burst(c.x, c.y, z, e.dx, e.dy, (t === 2 ? 18 : t ? 12 : 7) * (big ? 1.4 : 1), big ? [0xffffff, 0xffe27a, 0xe08a2a] : SPARK, { speed: t ? 7 : 5, size: big ? 2 : 1, life: .25 });
    burst(c.x, c.y, z - .2, e.dx, e.dy, t === 2 ? 14 : 6, c.kind === 'wolf' ? FUR : c.kind === 'dead' ? DUST : CLOTH, { speed: 3.5, up: 3, g: 16, size: 2, life: .6 });
    if (t === 2) burst(c.x, c.y, z - .6, 0, 0, 12, DUST, { speed: 2.5, up: 1, g: 2, size: 2, life: .7, spread: 6.3 });
    number(c, e.dmg, t === 2 ? 0xffe27a : t ? 0xffc04a : 0xffffff); }
  else if (e.kind === 'block') { feel.stop = Math.max(feel.stop, FEEL.BLOCK_STOP); feel.shake = FEEL.SHAKE[1]; feel.shakeT = 0;
    const fx = Math.cos(P.yaw), fy = Math.sin(P.yaw); burst(P.x + fx * .9, P.y + fy * .9, P.z + 1.15, e.dx, e.dy, 14, STEEL, { speed: 6, up: 3, size: 1, life: .3 }); }
  else if (e.kind === 'hurt') { feel.shake = FEEL.HURT_SHAKE; feel.shakeT = 0; }
  else if (e.kind === 'dodge') burst(P.x, P.y, P.z + .1, -fight.dx, -fight.dy, 6, DUST, { speed: 2, up: .8, g: 3, size: 2, life: .45 });
});

/** each frame (dt seconds; nothing moves during hit-stop) */
export function tickFx(dt: number) {
  if (feel.stop > 0) { feel.stop -= dt; return; }
  feel.shakeT += dt; feel.pushT += dt;
  for (const pool of [bits, nums]) for (const b of pool) { if (!b.on) continue; b.life += dt; if (b.life >= b.max) { b.on = false; continue; }
    const f = Math.exp(-b.drag * dt); b.vx *= f; b.vy *= f; b.vz = b.vz * (b.num ? f : 1) - b.g * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (!b.num) { const g = groundAt(b.x, b.y); if (g !== null && b.z < g + .02) { b.z = g + .02; b.vz *= -.25; b.vx *= .5; b.vy *= .5; } } }
}
/** what to draw (render/people.ts adds it to the people): bits shrink away at the end of their life rather than fade */
export function fxShown(): Shown[] {
  const out: Shown[] = [];
  for (const pool of [bits, nums]) for (const b of pool) { if (!b.on) continue; const k = b.life / b.max, s = b.num ? (k > .7 ? 1 - (k - .7) / .3 : 1) : k > .6 ? 1 - (k - .6) / .4 : 1;
    if (s > .05) out.push({ x: b.x, y: b.y, z: b.z, tex: b.tex, h: b.h * s, emit: b.emit }); }
  return out;
}
/** the camera's shake (yaw, pitch: whole-pixel jumps 30 times a second, dying away) and a finisher's push forward */
export function cameraNudge(t: number): { yaw: number; pitch: number; fwd: number } {
  let yaw = 0, pitch = 0, fwd = 0;
  if (feel.shakeT < FEEL.SHAKE_T) { const k = 1 - feel.shakeT / FEEL.SHAKE_T, a = feel.shake * k * k, f = Math.floor(t * 30), ang = Math.sin(f * 12.9898) * 43758.5453 % (Math.PI * 2);
    yaw = Math.cos(ang) * a; pitch = Math.sin(ang) * a; }
  if (feel.pushT < FEEL.PUSH_T) { const k = feel.pushT / FEEL.PUSH_T; fwd = FEEL.PUSH * Math.sin(Math.min(1, k * 2.2) * Math.PI / 2) * (1 - k); }
  return { yaw, pitch, fwd };
}
/** everything off (a new view) */
export function clearFx() { for (const b of bits) b.on = false; for (const b of nums) b.on = false; feel.stop = 0; feel.shakeT = feel.pushT = 9; }
