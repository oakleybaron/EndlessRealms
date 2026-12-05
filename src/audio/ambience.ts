// audio/ambience.ts — the sound of being somewhere (showcase; the immersion quick wins, docs/DESIGN.md): your
// footsteps by the ground under them (a road's knock, grass's brush, snow's crunch, sand's hiss, the marsh's squelch)
// and a horse's hooves when you ride; the church bells at dawn, noon and dusk, heard across the fields; the smithy's
// hammer while the smith's at work; the market's babble round the stalls (in the sellers' own voices); dogs barking at
// one whose corruption shows; birds by day out in the wild, crickets and now and then an owl by night. All made in
// code like the rest (audio/sound.ts amb), from where things are in the world: panned, and quieter further off.
import { h32 } from '../core/noise';
import { dX } from '../world/shape';
import { hourNow } from '../world/daytime';
import { weather } from '../world/weather';
import { nearSettlements } from '../world/settlements';
import { P } from '../game/player';
import { groundKind } from '../game/ground';
import { travel } from '../game/horse';
import { stageOf } from '../game/sorcery';
import { inFight } from '../game/combat';
import { folkAround, STALLS } from '../game/folk';
import type { Folk } from '../game/folk';
import { placeHere } from '../game/market';
import { voiceOf, syllable } from './voice';
import { amb } from './sound';
import { app } from '../app/state';

/** a stride walking and running (and from what speed it's running, units a second), and a horse's (units); the bells (how far they carry, strokes at each hour); the
 *  hammer (how far it carries, seconds between blows); the babble (how far, seconds between words); dogs (how far
 *  from houses, seconds between, from which stage of corruption); birds and the night's sounds (seconds between) */
export const AMB = { STRIDE: .95, RUN: 1.25, RUNNING: 4.5, HOOF: 1.1, BELL_R: 900, BELLS: { 6: 3, 12: 5, 18: 3 } as Record<number, number>, HAMMER_R: 60, HAMMER: 1.1,
  BABBLE_R: 40, BABBLE: .5, DOG_R: 110, DOG: [5, 12], DOG_STAGE: 2, BIRD: [2.5, 7], NIGHT: [2.5, 8], OWL: .2 };
let folk: Folk[] = [], lookIn = 0, lx = NaN, ly = NaN, walked = 0, hoof = 0, lastHour = -1, hammerIn = 0, hammerN = 0, babbleIn = 0, dogIn = 6, birdIn = 3, nightIn = 3, rnd = 7;
const R = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
const between = (a: number[]) => a[0] + R() * (a[1] - a[0]);
/** each frame in first person */
export function tickAmbience(dt: number) {
  if (!amb.live() || app.mode !== 'fpv') { lx = NaN; return; }
  const moved = Number.isNaN(lx) ? 0 : Math.hypot(dX(P.x - lx), P.y - ly); lx = P.x; ly = P.y;
  if (moved < 3 && P.ground !== false) steps(moved, dt); // (a jump to a new view: no steps; nor in the air)
  const h = hourNow(), hr = Math.floor(h);
  if (hr !== lastHour) { if (lastHour >= 0 && (hr - lastHour + 24) % 24 === 1 && AMB.BELLS[hr]) bells(AMB.BELLS[hr]); lastHour = hr; }
  if ((lookIn -= dt) <= 0) { folk = folkAround(AMB.HAMMER_R); lookIn = .5; } // (who's about: twice a second is enough)
  // the smithy's hammer: three blows and a rest, while the smith's at work
  const smith = folk.find(f => f.role === 'smith'); if (smith && (hammerIn -= dt) <= 0) { const d = Math.hypot(dX(smith.x - P.x), smith.y - P.y), g = .5 * Math.max(0, 1 - d / AMB.HAMMER_R) ** 1.5, o = amb.at(smith.x, smith.y, g), t = amb.now();
    amb.tone(1180, 1120, .3, .5, 'triangle', o, t); amb.tone(2630, 2600, .2, .22, 'sine', o, t); amb.hiss(5200, 3000, 2, .05, .25, o, t); hammerN = (hammerN + 1) % 4; hammerIn = hammerN === 3 ? AMB.HAMMER * 2.4 : AMB.HAMMER * (.9 + R() * .2); }
  // the market's babble: a word now and then from a seller near, in their own voice, quiet
  const sellers = folk.filter(f => STALLS.city.includes(f.role as never) && Math.hypot(dX(f.x - P.x), f.y - P.y) < AMB.BABBLE_R);
  if (sellers.length >= 2 && (babbleIn -= dt) <= 0) { const f = sellers[Math.floor(R() * sellers.length)], d = Math.hypot(dX(f.x - P.x), f.y - P.y), w = ['ah', 'oh', 'eh', 'uh', 'ay', 'ee'][Math.floor(R() * 6)];
    syllable(voiceOf(f.look, f.woman, f.role), w, w.search(/[aeiouy]/), .22 * Math.max(0, 1 - d / AMB.BABBLE_R), amb.at(f.x, f.y, 1)); babbleIn = AMB.BABBLE * (.5 + R()); }
  // dogs bark at the corrupt, from the houses round
  if (stageOf() >= AMB.DOG_STAGE && (dogIn -= dt) <= 0) { dogIn = between(AMB.DOG); const st = nearSettlements(P.x - AMB.DOG_R, P.y - AMB.DOG_R, P.x + AMB.DOG_R, P.y + AMB.DOG_R)[0];
    const H = st?.houses?.[Math.floor(R() * (st?.houses?.length ?? 0))]; if (H) { const o = amb.at(H.x, H.y, .35), t = amb.now(); for (const k of [0, .22]) { amb.tone(430, 250, .1, .6, 'sawtooth', o, t + k); amb.hiss(1500, 700, 1.2, .09, .4, o, t + k); } } }
  // the wild: birds by day (not in town, not in rain, not in a fight), crickets and an owl by night
  const wild = !placeHere() && !inFight() && weather.rain < .3;
  if (wild && h >= 5.5 && h < 19.5 && (birdIn -= dt) <= 0) { birdIn = between(AMB.BIRD); const a = R() * 6.28, x = P.x + Math.cos(a) * 20, y = P.y + Math.sin(a) * 20, o = amb.at(x, y, .12), t = amb.now(), f0 = 2200 + R() * 1600, n = 2 + Math.floor(R() * 4);
    for (let i = 0; i < n; i++) amb.tone(f0 * (1 + (i & 1) * .2), f0 * (1.25 + R() * .3), .07, .5, 'sine', o, t + i * .09); }
  if (wild && (h >= 21 || h < 4.5) && (nightIn -= dt) <= 0) { nightIn = between(AMB.NIGHT); const a = R() * 6.28, x = P.x + Math.cos(a) * 15, y = P.y + Math.sin(a) * 15, t = amb.now();
    if (R() < AMB.OWL) { const o = amb.at(x, y, .2); amb.tone(410, 380, .35, .5, 'sine', o, t); amb.tone(390, 360, .5, .5, 'sine', o, t + .55); }
    else { const o = amb.at(x, y, .05); for (let i = 0; i < 3; i++) amb.tone(4400, 4300, .03, .6, 'square', o, t + i * .06); } }
}
/** a step's sound on each kind of ground (a horse's hooves when you ride: twice a stride, heavier) */
function steps(moved: number, dt: number) {
  const riding = travel().riding, stride = riding ? AMB.HOOF : moved / Math.max(dt, 1e-3) > AMB.RUNNING ? AMB.RUN : AMB.STRIDE; walked += moved; if (walked < stride) return; walked = 0;
  const g = groundKind(P.x, P.y), t = amb.now(), o = amb.at(P.x + Math.cos(P.yaw) * .1, P.y + Math.sin(P.yaw) * .1, riding ? .5 : .35), v = .8 + R() * .3;
  const one = (at: number) => {
    if (g === 'ROAD') { amb.tone(160 * v, 90, .06, .5, 'sine', o, at); amb.hiss(1400 * v, 900, 1.5, .04, .35, o, at); }
    else if (g === 'SNOW') amb.hiss(3500 * v, 1800, .8, .12, .4, o, at);
    else if (g === 'SAND') amb.hiss(5000 * v, 3000, .6, .09, .22, o, at);
    else if (g === 'MARSH') { amb.hiss(700 * v, 300, 2, .12, .35, o, at); amb.tone(200 * v, 120, .08, .2, 'sine', o, at + .03); }
    else { amb.hiss(2400 * v, 1500, .9, .07, .22, o, at); if (g === 'WOODS' && R() < .15) amb.hiss(3800, 3000, 4, .02, .3, o, at + .03); } };
  one(t); if (riding) one(t + .14);
}
// (a church is a building of kind 1; the nearest within reach rings)
function bells(n: number) {
  let best: { x: number; y: number } | null = null, bd = AMB.BELL_R;
  for (const st of nearSettlements(P.x - AMB.BELL_R, P.y - AMB.BELL_R, P.x + AMB.BELL_R, P.y + AMB.BELL_R)) for (const H of st.houses as { x: number; y: number; kind: number }[]) if (H.kind === 2) { const d = Math.hypot(dX(H.x - P.x), H.y - P.y); if (d < bd) { bd = d; best = H; } }
  if (!best) return; const g = .45 * Math.max(0, 1 - bd / AMB.BELL_R) ** 1.4, o = amb.at(best.x, best.y, g), t = amb.now(), f = 330 * (1 - h32(Math.round(best.x), Math.round(best.y), 5) * .25);
  for (let i = 0; i < n; i++) { const at = t + i * 1.7; for (const [m, k, d] of [[1, .5, 3], [2, .3, 2.4], [2.4, .22, 1.8], [3, .14, 1.4], [4.2, .08, 1]]) amb.tone(f * m, f * m * .998, d, k, 'sine', o, at); }
}
