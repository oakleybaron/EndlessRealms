// audio/sound.ts — the sound of the adventure (showcase), all made in code with Web Audio (no sound files):
// - hits in two layers, a low punch (a falling sine) and a high crack (a burst of filtered noise), bigger for a heavy
//   cut and a finisher; a shield's clang; the whoosh of a swing or a dodge; a thud when you're hurt;
// - the tells: a wolf's growl or a drawn blade's ring as it gets ready, panned to where it is (so you hear one behind
//   you);
// - the ladders: each cut in a combo plays a note a step higher (pentatonic), and so does each thing you pick up in a
//   row; a long combo brings drums into the music;
// - music: a quiet generated bed (a slow chord loop, a sparse melody), with drums once a fight is on; it dips half a
//   beat before a heavy cut lands, and goes muffled (low-pass) for a moment when you're hurt; a heartbeat at low health.
// Browsers start sound only after a touch or a key: everything is made then. On or off (saved per browser) with the
// ♪ button (ui/hero.ts) or N.
import { fightEvents, fight, inFight } from '../game/combat';
import type { FightEvent } from '../game/combat';
import { lootEvents } from '../game/loot';
import { heroEvents, hero, maxHp } from '../game/hero';
import { P } from '../game/player';
import { dX } from '../world/shape';
import { castHooks, landHooks } from '../game/sorcery';

export const SOUND = { MASTER: .8, MUSIC: .22, SFX: .7, BPM: 84, PICKUP_GAP: 1.6, LOW_HP: .3 };
let ctx: AudioContext | null = null, master: GainNode, music: GainNode, duck: GainNode, muffle: BiquadFilterNode, sfx: GainNode, noise: AudioBuffer;
let on = (() => { try { return localStorage.getItem('er.sound') !== 'off'; } catch (_) { return true; } })();
export const soundOn = () => on;
export function setSound(v: boolean) { on = v; try { localStorage.setItem('er.sound', v ? 'on' : 'off'); } catch (_) { /* (no storage) */ } if (master) master.gain.value = v ? SOUND.MASTER : 0; }

function start() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!AC) return;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = on ? SOUND.MASTER : 0; master.connect(ctx.destination);
  muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 18000; muffle.connect(master);
  duck = ctx.createGain(); duck.connect(muffle); music = ctx.createGain(); music.gain.value = SOUND.MUSIC; music.connect(duck);
  sfx = ctx.createGain(); sfx.gain.value = SOUND.SFX; sfx.connect(master);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setInterval(schedule, 25);
}
/** listen for the first touch or key (the adventure build calls this; the game has no sound yet) */
export function initSound() {
  for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, start, { capture: true, passive: true } as AddEventListenerOptions);
  addEventListener('keydown', e => { if (e.code === 'KeyN' && !e.repeat && !(e.target as HTMLElement)?.closest?.('input,textarea')) setSound(!on); });
}

// ── voices
const now = () => ctx!.currentTime;
/** a pan from a world position: left or right of where you face */
function panOf(x: number, y: number) { const a = Math.atan2(y - P.y, dX(x - P.x)) - P.yaw; return Math.max(-1, Math.min(1, Math.sin(-a))) * .8; }
function out(pan = 0) { if (!pan) return sfx; const p = ctx!.createStereoPanner(); p.pan.value = pan; p.connect(sfx); return p; }
/** a pitched voice: frequency from f0 to f1 over its life, an exponential decay */
function tone(f0: number, f1: number, dur: number, gain: number, type: OscillatorType = 'sine', dest: AudioNode = sfx, at = now()) {
  const o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + .004); g.gain.exponentialRampToValueAtTime(.0008, at + dur);
  o.connect(g); g.connect(dest); o.start(at); o.stop(at + dur + .02);
}
/** a burst of noise through a band-pass (centre swept from c0 to c1) */
function hiss(c0: number, c1: number, q: number, dur: number, gain: number, dest: AudioNode = sfx, at = now()) {
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain(); s.buffer = noise; s.playbackRate.value = .9 + Math.random() * .2;
  f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(c0, at); f.frequency.exponentialRampToValueAtTime(c1, at + dur);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + .003); g.gain.exponentialRampToValueAtTime(.0008, at + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(at, Math.random() * .5); s.stop(at + dur + .02);
}
const PENTA = [0, 2, 4, 7, 9]; const step = (n: number, base = 523.25) => base * Math.pow(2, (Math.floor(n / 5) * 12 + PENTA[n % 5]) / 12);

function onFight(e: FightEvent) {
  if (!ctx || !on) return;
  switch (e.kind) {
    case 'hit': { const t = e.tier, p = panOf(e.c.x, e.c.y), o = out(p);
      tone(t === 2 ? 140 : 110, t === 2 ? 32 : 45, t === 2 ? .32 : t ? .2 : .12, t === 2 ? 1 : t ? .85 : .65, 'sine', o); // the punch
      hiss(t ? 3200 : 3800, 2400, 1.1, t ? .07 : .045, t ? .55 : .4, o); tone(1800, 900, .03, .18, 'square', o);        // the crack
      if (t === 2) hiss(500, 120, .7, .3, .35, o);                                                                   // a finisher's boom
      tone(step(Math.min(e.combo - 1, 11)), step(Math.min(e.combo - 1, 11)) * 1.002, .25, .12, 'triangle');          // the combo ladder
      break; }
    case 'block': { const o = out(panOf(e.c.x, e.c.y)); for (const [f, g] of [[523, .3], [1187, .2], [1781, .14], [2593, .08]]) tone(f, f * .99, .3, g, 'triangle', o); tone(120, 60, .1, .5, 'sine', o); hiss(5000, 3000, 2, .04, .3, o); break; }
    case 'swing': hiss(700, 2600, .9, .17, .22); if (e.heavy) dip(); break;
    case 'whiff': hiss(1200, 500, .8, .08, .08); break;
    case 'dodge': hiss(400, 1100, .7, .16, .2); break;
    case 'hurt': tone(90, 40, .16, .8); hiss(900, 300, .8, .12, .3); muffleFor(.7); break;
    case 'windup': { const o = out(panOf(e.c.x, e.c.y)); if (e.c.kind === 'wolf') { tone(85, 70, .5, .25, 'sawtooth', o); tone(170, 120, .45, .06, 'square', o); } else hiss(2200, 6500, 3, .28, .22, o); break; }
  }
}
fightEvents.push(onFight);
let pickN = 0, pickT = -9;
lootEvents.push(() => { if (!ctx || !on) return; const t = now(); pickN = t - pickT < SOUND.PICKUP_GAP ? pickN + 1 : 0; pickT = t;
  const f = step(Math.min(pickN, 11), 659.25); tone(f, f, .35, .16, 'sine'); tone(f * 2, f * 2, .2, .05, 'sine'); });
heroEvents.push((_, kind) => { if (!ctx || !on) return; if (kind === 'level' || kind === 'find') [0, 2, 4].forEach((n, i) => tone(step(n + 5, 392), step(n + 5, 392), .5, .12, 'triangle', sfx, now() + i * .09)); });
// sorcery (game/sorcery.ts): witchfire's roar as it leaves your hand and a dark boom where it lands; the ward's low
// drone with a shimmer over it; the far eye's slow swell under a cold glassy ring; the draught's falling suck; the
// dread's low, beating roar
castHooks.push(p => { if (!ctx || !on) return;
  if (p === 'bolt') { hiss(400, 2600, .9, .28, .28); tone(70, 150, .3, .35, 'sawtooth'); }
  if (p === 'ward') { tone(55, 52, 1.4, .4, 'sine'); tone(110, 104, 1.2, .1, 'triangle'); hiss(6000, 3000, 4, .7, .07); }
  if (p === 'drain') { tone(220, 60, .8, .35, 'sawtooth'); hiss(2400, 300, 1.2, .8, .18); }
  if (p === 'fear') { tone(55, 40, 1.2, .5, 'sawtooth'); tone(58, 42, 1.2, .4, 'sawtooth'); hiss(300, 120, .6, .9, .3); }
  if (p === 'sight') { tone(38, 58, 1.8, .55, 'sine'); tone(1046, 1040, 1.6, .05, 'sine', sfx, now() + .4); tone(1568, 1560, 1.4, .035, 'sine', sfx, now() + .55); } });
landHooks.push((x, y) => { if (!ctx || !on) return; const o = out(panOf(x, y)); tone(95, 30, .4, .7, 'sine', o); hiss(900, 200, .8, .35, .3, o); });
/** the music dips (half a beat) as a heavy cut comes in, leaving a gap for it */
function dip() { const t = now(), half = 30 / SOUND.BPM; duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(duck.gain.value, t); duck.gain.linearRampToValueAtTime(.25, t + .04); duck.gain.linearRampToValueAtTime(1, t + half + .25); }
/** everything goes muffled a moment (you're hurt) */
function muffleFor(s: number) { const t = now(); muffle.frequency.cancelScheduledValues(t); muffle.frequency.setValueAtTime(650, t); muffle.frequency.exponentialRampToValueAtTime(18000, t + s); }

// ── the music: a slow loop of chords (D minor: i, VI, III, VII), a sparse pentatonic melody, drums in a fight (more in
// a long combo), and a heartbeat at low health. Scheduled a little ahead, beat by beat
const CHORDS = [[146.83, 174.61, 220], [116.54, 146.83, 174.61], [174.61, 220, 261.63], [130.81, 164.81, 196]];
const MEL = [293.66, 349.23, 392, 440, 523.25, 587.33];
let beat = 0, nextBeat = 0, rng = 7, fightLevel = 0;
const rnd = () => (rng = (rng * 16807) % 2147483647) / 2147483647;
function schedule() {
  if (!ctx || ctx.state !== 'running') return; const spb = 60 / SOUND.BPM;
  if (nextBeat < now()) nextBeat = now() + .05;
  const fightOn = inFight(); fightLevel += ((fightOn ? 1 : 0) - fightLevel) * .02;
  while (nextBeat < now() + .12) { const t = nextBeat, bar = Math.floor(beat / 4), b = beat % 4, ch = CHORDS[bar % 4];
    if (b === 0) for (const f of ch) pad(f, t, spb * 4); // the chord, held for the bar
    if (rnd() < .3) { const f = MEL[Math.floor(rnd() * MEL.length)]; pluck(f, t + (rnd() < .5 ? 0 : spb / 2)); }
    if (fightLevel > .5) { kick(t, b === 0 || b === 2 ? .9 : 0); hat(t + spb / 2, .25);
      if (fight.combo >= 3) { if (b === 1 || b === 3) snare(t, .5); hat(t + spb / 4, .15); hat(t + spb * .75, .15); } } // (a long combo: more drums)
    const h = hero(), low = h.hp / maxHp(h);
    if (low < SOUND.LOW_HP && on) { const k = 1 + (1 - low / SOUND.LOW_HP); for (const d of [0, .16]) tone(58, 40, .14, .5 * k / 2, 'sine', sfx, t + d); }
    beat++; nextBeat += spb; }
}
function pad(f: number, t: number, len: number) {
  for (const det of [-3, 3]) { const o = ctx!.createOscillator(), g = ctx!.createGain(), lp = ctx!.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
    lp.type = 'lowpass'; lp.frequency.value = 900; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.06, t + 1.2); g.gain.linearRampToValueAtTime(0, t + len + .6);
    o.connect(lp); lp.connect(g); g.connect(music); o.start(t); o.stop(t + len + .7); }
}
function pluck(f: number, t: number) { const o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = 'triangle'; o.frequency.value = f;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + 1.1); o.connect(g); g.connect(music); o.start(t); o.stop(t + 1.2); }
function kick(t: number, v: number) { if (!v) return; const o = ctx!.createOscillator(), g = ctx!.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + .15);
  g.gain.setValueAtTime(v * .6, t); g.gain.exponentialRampToValueAtTime(.001, t + .2); o.connect(g); g.connect(music); o.start(t); o.stop(t + .22); }
function hat(t: number, v: number) { hiss(8000, 7000, 1.5, .04, v * .4, music, t); }
function snare(t: number, v: number) { hiss(1800, 1200, .7, .14, v * .5, music, t); const o = ctx!.createOscillator(), g = ctx!.createGain(); o.frequency.value = 190; g.gain.setValueAtTime(v * .3, t); g.gain.exponentialRampToValueAtTime(.001, t + .1); o.connect(g); g.connect(music); o.start(t); o.stop(t + .12); }
/** the sound's context, where effects go and a second of noise (audio/voice.ts speaks through it); null before the
 *  first touch or with sound off */
export const audioOut = () => ctx && on && ctx.state === 'running' ? { ctx, out: sfx as AudioNode, noise } : null;
/** for audio/ambience.ts: whether sound is running, a place in the world to sound from (panned, gain falling off
 *  with distance as the caller says), and the two voices everything here is made of */
export const amb = { live: () => !!ctx && on && ctx.state === 'running', now: () => ctx!.currentTime,
  at: (x: number, y: number, gain: number): AudioNode => { const g = ctx!.createGain(); g.gain.value = Number.isFinite(gain) ? Math.max(0, gain) : 0; const pan = panOf(x, y); g.connect(out(Number.isFinite(pan) ? pan : 0)); return g; }, tone, hiss }; // (a bad number must never stop the game: a gain or a pan Web Audio won't take throws)
/** for tests: whether sound has started */
export const soundState = () => ({ started: !!ctx, state: ctx?.state ?? 'none', on });
