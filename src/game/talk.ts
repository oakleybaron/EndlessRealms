// game/talk.ts — what people say (docs/DESIGN.md, places to talk): scripts written as plain text (src/talk/*.talk, the
// format below), one for each role, used by everyone in that role with their own name, face and voice; a named person
// can have their own later. A script is nodes; a node is lines (one is said) and choices (each shown if it may be).
// Lines and choices can ask about the moment (conditions: first meeting, the hour, the weather, your standing there,
// your corruption, what they've seen you do...) and fill in words (the speaker's name, the place, a rumour of a lair
// near, word pools the file defines). Choices go to another node or do something (actions: trade, the notices, a bed,
// the stable, carts, ships, goodbye), shown only where the speaker offers it. Rules only; ui/talk.ts shows it.
//
// The format (a line at a time; # starts a comment):
//   @cut = mutton | a side of bacon | sausages       a word pool, used as {cut} (one picked, steady for the day)
//   === butcher                                      a script, for a role (=== * : shared nodes any script falls back to)
//   --- hello                                        a node (talk starts at hello)
//   [first] I'm {me}. Best meat in {place}.          a line, said if its conditions all hold ([a !b]: a and not b);
//   Back again? The {cut}'s good today.              lines with conditions come first, in order; else a plain one
//   * [!poor] Show me your meat. -> /trade           a choice: its label, where it goes (a node, or /action; in an
//                                                    event, /do:<what> does its template's thing: game/events.ts)
import { h32 } from '../core/noise';
import { dX } from '../world/shape';
import { daytime, hourNow } from '../world/daytime';
import { weather } from '../world/weather';
import { lairsNear } from '../world/lairs';
import type { Lair } from '../world/lairs';
import { hero, maxHp } from './hero';
import { def } from './items';
import { sorcery, stageOf } from './sorcery';
import { standing } from './standing';
import { travel } from './horse';
import { lore, known } from './lore';
import { quests, met } from './quests';
import { game, changed } from './state';
import { offers, titleOf } from './folk';
import type { Folk, Offer } from './folk';
import SCRIPTS from '../talk/folk.talk';
import EVENT_SCRIPTS from '../talk/events.talk';

interface Line { when: string[]; text: string }
interface Choice { when: string[]; label: string; to: string }
interface Node { lines: Line[]; choices: Choice[] }
export interface Book { scripts: Record<string, Record<string, Node>>; pools: Record<string, string[]>; problems: string[] }
/** the actions a choice can take (ui/talk.ts does them): an offer of the speaker's, or goodbye */
export const ACTIONS = ['trade', 'notices', 'bed', 'stable', 'carts', 'ships', 'bye'] as const;
export type Action = typeof ACTIONS[number];

/** reads a script file; what's wrong with it, if anything, in problems (tests/adventure.py checks there's nothing) */
export function parse(src: string): Book {
  const B: Book = { scripts: {}, pools: {}, problems: [] }; let script: Record<string, Node> | null = null, node: Node | null = null, sname = '';
  src.split('\n').forEach((raw, i) => { const l = raw.replace(/#.*$/, '').trim(), at = `line ${i + 1}`; if (!l) return;
    if (l.startsWith('@')) { const m = l.match(/^@([\w-]+)\s*=\s*(.+)$/); if (!m) { B.problems.push(`${at}: a pool is @name = a | b`); return; } B.pools[m[1]] = m[2].split('|').map(s => s.trim()).filter(Boolean); return; }
    if (l.startsWith('===')) { sname = l.slice(3).trim(); script = B.scripts[sname] ??= {}; node = null; return; }
    if (l.startsWith('---')) { if (!script) { B.problems.push(`${at}: a node outside a script`); return; } node = script[l.slice(3).trim()] ??= { lines: [], choices: [] }; return; }
    if (!node) { B.problems.push(`${at}: a line outside a node (in ${sname || 'no script'})`); return; }
    const m = l.match(/^(\*\s*)?(?:\[([^\]]*)\]\s*)?(.*?)(?:\s*->\s*(\S+))?$/)!, when = (m[2] ?? '').split(/\s+/).filter(Boolean), text = m[3];
    if (m[1]) { if (!m[4]) { B.problems.push(`${at}: a choice needs -> where it goes`); return; } node.choices.push({ when, label: text, to: m[4] }); }
    else { if (m[4]) B.problems.push(`${at}: only choices go somewhere`); node.lines.push({ when, text }); } });
  // everything a script names must be there: nodes, actions, conditions, words
  for (const [sn, S] of Object.entries(B.scripts)) for (const [nn, N] of Object.entries(S)) {
    const at = `${sn} / ${nn}`;
    for (const c of N.choices) { if (c.to.startsWith('/')) { if (!(ACTIONS as readonly string[]).includes(c.to.slice(1)) && !/^\/do:\w+$/.test(c.to)) B.problems.push(`${at}: no action ${c.to}`); }
      else if (!S[c.to] && !B.scripts['*']?.[c.to] && !(sn === '*' && c.to === 'hello')) B.problems.push(`${at}: no node ${c.to}`); } // (shared nodes go back to the speaker's own hello)
    for (const w of [...N.lines.flatMap(l => l.when), ...N.choices.flatMap(c => c.when)]) if (!COND[w.replace(/^!/, '')]) B.problems.push(`${at}: no condition ${w}`);
    for (const t of [...N.lines.map(l => l.text), ...N.choices.map(c => c.label)]) for (const m of t.matchAll(/\{([\w-]+)\}/g)) if (!WORDS[m[1]] && !B.pools[m[1]]) B.problems.push(`${at}: no word {${m[1]}}`); }
  for (const sn of Object.keys(B.scripts)) if (sn !== '*' && !B.scripts[sn].hello) B.problems.push(`${sn}: no hello`);
  return B;
}

// ── the moment: what conditions and words read
export interface Ctx { f: Folk; met: boolean; offers: Offer[]; seed: number }
const goodwill = (c: Ctx) => standing(c.f.place.id);
const lairsBy = new Map<number, Lair[]>();
/** the lairs within a place's reach (cached a while) */
function lairsOf(c: Ctx): Lair[] { const p = c.f.place, R = TALK.RUMOUR; let L = lairsBy.get(p.id); if (!L) { L = lairsNear(p.x - R, p.y - R, p.x + R, p.y + R); lairsBy.set(p.id, L); if (lairsBy.size > 16) lairsBy.delete(lairsBy.keys().next().value!); } return L; }
/** how far a place's folk know of lairs round it */
export const TALK = { RUMOUR: 1400 };
const COND: Record<string, (c: Ctx) => boolean> = {
  first: c => !c.met, again: c => c.met,
  morning: () => { const h = hourNow(); return h >= 5 && h < 11; }, day: () => { const h = hourNow(); return h >= 11 && h < 17; },
  evening: () => { const h = hourNow(); return h >= 17 && h < 21; }, night: () => { const h = hourNow(); return h >= 21 || h < 5; },
  rain: () => weather.rain > .3, cold: c => c.f.cold,
  marked: () => stageOf() >= 1, wary: () => stageOf() === 2, afraid: () => stageOf() >= 3, sorcerer: () => stageOf() >= 4,
  shunned: c => stageOf() >= 3 && goodwill(c) < 10,
  liked: c => goodwill(c) >= 10, disliked: c => goodwill(c) < 0,
  seen: c => sorcery().deeds.some(d => d.kind === 'seen' && d.place === c.f.place.id),
  cleared: c => lairsOf(c).some(l => lore().cleared.includes(l.id)),
  bounty: c => (travel().bounty[c.f.place.id] ?? 0) > 0,
  done: c => quests().taken.some(q => q.state === 'open' && (q.task.kind === 'deliver' ? q.task.to === c.f.place.id : q.from === c.f.place.id && met(q))),
  owed: c => (travel().owed[c.f.place.id] ?? 0) > 0, horse: () => !!travel().horse,
  hurt: () => { const h = hero(); return h.hp < maxHp(h) * .5; }, poor: () => hero().gold < 10, rich: () => hero().gold >= 300,
  relic: () => [...hero().pack, ...Object.values(hero().equip)].some(it => it && def(it).power), pact: () => sorcery().pacts.length > 0,
  small: c => c.f.place.tier !== 'town' && c.f.place.tier !== 'city', big: c => c.f.place.tier === 'town' || c.f.place.tier === 'city',
  city: c => c.f.place.tier === 'city', woman: c => c.f.woman, man: c => !c.f.woman,
  trade: c => c.offers.includes('trade'), notices: c => c.offers.includes('notices'), bed: c => c.offers.includes('bed'),
};
const KINDS: Record<string, string> = { den: 'a wolf den', camp: 'a bandit camp', warren: 'a goblin warren', shrine: 'a cult shrine', barrow: 'an old barrow' };
const WAY = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
const way = (dx: number, dy: number) => WAY[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
/** a rumour: the nearest lair they know of that you don't (now you do: it's on your map) */
function rumour(c: Ctx): string {
  const p = c.f.place, L = lairsOf(c).filter(l => !known(l)).sort((a, b) => Math.hypot(dX(a.x - p.x), a.y - p.y) - Math.hypot(dX(b.x - p.x), b.y - p.y))[0];
  if (!L) return 'Nothing much. The roads are quiet, for once.';
  const d = Math.hypot(dX(L.x - p.x), L.y - p.y); lore().known[L.id] = 1; changed('hero');
  return `They say there's ${KINDS[L.kind] ?? 'something nasty'} ${d < 500 ? 'close by' : d < 900 ? 'a fair walk' : 'a long walk'} to the ${way(dX(L.x - p.x), L.y - p.y)}.`;
}
const WORDS: Record<string, (c: Ctx) => string> = {
  me: c => c.f.name, title: c => titleOf(c.f) || 'folk', place: c => c.f.place.name,
  friend: c => goodwill(c) >= 10 ? 'friend' : c.met ? 'traveller' : 'stranger',
  time: () => { const h = hourNow(); return h < 5 ? 'night' : h < 11 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night'; },
  weather: () => weather.rain > .3 ? 'rain' : weather.cloud > .5 ? 'grey sky' : 'fair weather',
  rumour, patron: () => sorcery().pacts[0]?.patron ?? 'whatever you serve',
};
let BOOK: Book | null = null;
/** the scripts (read once) */
export const book = () => BOOK ??= parse(SCRIPTS + '\n' + EVENT_SCRIPTS);

/** what someone says at a node: the line, the choices you can make, their mood (0 friendly, 1 wary, 2 afraid) */
export interface Said { text: string; choices: { label: string; to: string }[]; mood: 0 | 1 | 2 }
export function ctxOf(f: Folk): Ctx { return { f, met: metBefore(f.id), offers: offers(f), seed: daytime.day }; }
export function say(c: Ctx, node: string): Said {
  const B = book(), S = B.scripts[c.f.script ?? c.f.role] ?? B.scripts.folk, N = S[node] ?? B.scripts['*']?.[node]; if (!N) return { text: '…', choices: [{ label: 'Goodbye.', to: '/bye' }], mood: moodOf(c) };
  const ok = (w: string[]) => w.every(k => k.startsWith('!') ? !COND[k.slice(1)]?.(c) : !!COND[k]?.(c));
  const can = (to: string) => !to.startsWith('/') || to === '/bye' || c.offers.includes(to.slice(1) as Offer);
  const eligible = N.lines.filter(l => ok(l.when)), first = eligible.find(l => l.when.length), plain = eligible.filter(l => !l.when.length);
  const line = first ?? plain[Math.floor(h32(c.f.id, c.seed * 31 + node.length, 733) * plain.length)];
  let k = 0; const fill = (t: string) => t.replace(/\{([\w-]+)\}/g, (_, w: string) => WORDS[w]?.(c) ?? (B.pools[w] ? B.pools[w][Math.floor(h32(c.f.id, c.seed * 7 + k++, 734) * B.pools[w].length)] : w));
  return { text: line ? fill(fill(line.text)) : '', choices: N.choices.filter(x => ok(x.when) && can(x.to)).map(x => ({ label: fill(x.label), to: x.to })), mood: moodOf(c) };
}
/** how they look at you: afraid of a corrupt one (or one they saw at sorcery), wary of the tainted or one they think
 *  badly of, else friendly */
export const moodOf = (c: Ctx): 0 | 1 | 2 => COND.afraid(c) || COND.seen(c) ? 2 : COND.wary(c) || COND.disliked(c) ? 1 : 0;

// ── who you've met (saved: game.talk)
interface Talk { met: number[] }
export function talkState(): Talk { const g = game as unknown as { talk?: Talk }; return g.talk ??= { met: [] }; }
export const metBefore = (id: number) => talkState().met.includes(id);
/** remembers meeting someone (the most recent MET kept) */
export function meet(id: number) { const T = talkState(); if (T.met.includes(id)) return; T.met.push(id); if (T.met.length > 500) T.met.shift(); changed('hero'); }
export function readTalk(o: unknown): Talk { const t = o as Partial<Talk> | null; return { met: Array.isArray(t?.met) ? t.met.filter(Number.isFinite).slice(-500) : [] }; }
