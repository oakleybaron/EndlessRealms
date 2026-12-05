// audio/voice.ts — people's voices (ui/talk.ts): babble that sounds almost like words, the way Animal Crossing's
// "Animalese" or Undertale's text blips do. As each syllable of a line appears, a short blip: a buzz at the speaker's
// pitch through two band-pass filters at the vowel's formants (a, e, i, o, u: what makes a vowel that vowel), with a
// consonant's click or hiss before it. A question rises at its end; a line said loud is louder. A voice is a pitch, how
// far it wanders, a speed and a timbre, from the speaker (a woman's higher; the smith's low and slow): the same line
// from the same person sounds the same every time. Made in code (Web Audio) like the rest of the sound.
import { h32 } from '../core/noise';
import { audioOut } from './sound';

export interface Voice { pitch: number; spread: number; rate: number; buzz: OscillatorType; seed: number }
/** formants (Hz) of each vowel; consonants by how they sound: a hiss (centre Hz), a click, a hum */
const VOWEL: Record<string, [number, number]> = { a: [750, 1200], e: [450, 1900], i: [300, 2300], o: [460, 850], u: [330, 760], y: [340, 2050] };
const HISS: Record<string, number> = { s: 5200, z: 4600, c: 4800, x: 4400, f: 3000, v: 2600, h: 2200, j: 3600 }, CLICK = 'tdkgpbq', HUM = 'mnlrw';
/** how loud, how long a syllable sounds (s), how quick; how deep a man's and a woman's voice (Hz) and the roles that
 *  speak lower or slower */
export const VOICE = { GAIN: .16, LEN: .085, MAN: [95, 150], WOMAN: [185, 270], LOW: ['smith', 'butcher', 'ferryman', 'carter'], SLOW: ['priest', 'innkeeper'] };
export function voiceOf(look: number, woman: boolean, role: string): Voice {
  const q = (k: number) => h32(look, k, 811), [lo, hi] = woman ? VOICE.WOMAN : VOICE.MAN;
  return { pitch: (lo + (hi - lo) * q(1)) * (VOICE.LOW.includes(role) ? .85 : 1), spread: .08 + q(2) * .12, rate: (VOICE.SLOW.includes(role) ? 8 : 10) + q(3) * 3,
    buzz: q(4) < .5 ? 'sawtooth' : q(4) < .8 ? 'triangle' : 'square', seed: look };
}
const isV = (ch: string) => ch.toLowerCase() in VOWEL;
/** whether character i of a text begins a syllable (a vowel after something else) */
export const syllableAt = (text: string, i: number) => isV(text[i]) && (i === 0 || !isV(text[i - 1]));
/** says the syllable at character i of text (call as it appears): its vowel, the consonant before it, the pitch by
 *  where it falls in the line; gain and where it goes (a bark in passing: quieter, from where they stand) */
export function syllable(v: Voice, text: string, i: number, gain = 1, dest?: AudioNode) {
  const A = audioOut(); if (!A) return; const { ctx, noise } = A, out = dest ?? A.out, t = ctx.currentTime, vow = text[i].toLowerCase(), [f1, f2] = VOWEL[vow];
  const end = text.search(/[.!?](?!.*[.!?])/), q = text.includes('?') && i > text.length * .7, loud = text.includes('!');
  const r = h32(v.seed, i * 13 + text.length, 812), f0 = v.pitch * (1 + v.spread * (r - .5) * 2) * (1 - .1 * i / Math.max(1, end > 0 ? end : text.length)) * (q ? 1.25 : 1);
  const len = VOICE.LEN * (11 / v.rate), g = VOICE.GAIN * (loud ? 1.3 : 1) * gain;
  const o = ctx.createOscillator(), env = ctx.createGain(); o.type = v.buzz; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (q ? 1.08 : .97), t + len);
  env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(g, t + .008); env.gain.setValueAtTime(g, t + len * .6); env.gain.exponentialRampToValueAtTime(.001, t + len);
  for (const [f, Q, k] of [[f1, 7, 1], [f2, 9, .7]] as [number, number, number][]) { const bp = ctx.createBiquadFilter(), m = ctx.createGain(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = Q; m.gain.value = k * 3; o.connect(bp); bp.connect(m); m.connect(env); }
  env.connect(out); o.start(t); o.stop(t + len + .02);
  // the consonant before the vowel
  const c = (text[i - 1] ?? '').toLowerCase(), hz = HISS[c];
  if (hz || CLICK.includes(c) && c) { const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), e = ctx.createGain(), d = hz ? .04 : .012; s.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = hz ?? 1800; bp.Q.value = hz ? 3 : 1;
    e.gain.setValueAtTime(g * (hz ? .5 : .9), t - .005 > 0 ? t : t); e.gain.exponentialRampToValueAtTime(.001, t + d); s.connect(bp); bp.connect(e); e.connect(out); s.start(t, r * .5); s.stop(t + d + .01); }
  else if (c && HUM.includes(c)) { const h = ctx.createOscillator(), e = ctx.createGain(); h.frequency.value = f0; e.gain.setValueAtTime(g * .5, t); e.gain.exponentialRampToValueAtTime(.001, t + .03); h.connect(e); e.connect(out); h.start(t); h.stop(t + .04); }
}
