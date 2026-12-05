// game/patrons.ts — what the patrons ask (docs/DESIGN.md, the tone: a dark guild): kneel again at the altar of a
// patron you're pledged to and it makes a demand, a quest like a notice board's (game/quests.ts tasks: clear a lair,
// bring things) in its own words, new each week. Meet it and kneel again: the patron pays in gold from the offerings,
// owes you a favour (every power grows stronger: game/sorcery.ts FAVOUR_K) and takes its due (corruption). Each patron
// wants what suits it: Ashvar fire on the camps, the Pale Rider the warrens emptied, Ninefold fangs to count, Mother
// Below and the Antlered One meat and pelts. Words drafted by engineering for the director to edit. Rules only.
import { mulberry32 } from '../core/math';
import { dX } from '../world/shape';
import { daytime, hoursNow } from '../world/daytime';
import { lairsNear } from '../world/lairs';
import type { Lair } from '../world/lairs';
import { cleared, lore } from './lore';
import { quests, take, handIn, met } from './quests';
import type { Quest, Task } from './quests';
import { dirOf } from './notices';
import { sorcery, patronOf, corrupt } from './sorcery';
import { heroEvents } from './hero';
import { changed } from './state';

/** a patron's demands: clear a lair of these kinds, or bring n of an item; its words ({lair} {dir} {n} {gold}) */
interface Demand { task: 'clear' | 'bring'; kinds?: string[]; item?: string; n?: [number, number]; title: string; text: string }
export const DEMANDS: Record<string, Demand[]> = {
  'Ashvar, the hunger in the flame': [{ task: 'clear', kinds: ['camp', 'den'], title: 'Ashvar: the fire’s due', text: 'Burn the {lair} to the {dir}. Let them see the fire, and know whose it is. {gold} gold from the offerings.' }],
  'Mother Below': [{ task: 'bring', item: 'wolf-meat', n: [3, 6], title: 'Mother Below hungers', text: 'Bring me {n} of meat, still red. Lay it on the stone. {gold} gold, and my eye on you.' }],
  'The Pale Rider': [{ task: 'clear', kinds: ['warren', 'camp'], title: 'The Pale Rider’s errand', text: 'Ride to the {lair} to the {dir} and leave none standing. {gold} gold.' }],
  'Ninefold, who counts the dead': [{ task: 'bring', item: 'wolf-fang', n: [5, 9], title: 'Ninefold counts', text: 'Bring me {n} fangs. I count them, one by one. {gold} gold for the counting.' }],
  'The Antlered One': [{ task: 'bring', item: 'wolf-pelt', n: [2, 3], title: 'The Antlered One hunts', text: 'Hunt for me. {n} pelts, laid on the stone. {gold} gold, and the forest’s favour.' }] };
/** how far round the shrine a demand looks for its lair; its gold; how long it allows (hours); what meeting it costs
 *  in corruption */
export const PATRON = { REACH: 1500, GOLD: [30, 70], HOURS: 72, DUE: 2 };
/** a quest from a shrine counts as from 10¹² + its id, so a patron's never mixes with a place's (ids of either can be
 *  negative) */
export const fromShrine = (l: Lair) => 1e12 + l.id;
const tell = (t: string, k: 'find' | 'level' = 'find') => { for (const f of heroEvents) f(t, k); };

/** this week's demand at a shrine (null: none it can make), or the one of its you've taken */
export function demandOf(l: Lair): Quest | null {
  const from = fromShrine(l), mine = quests().taken.find(q => q.tpl === 'patron' && q.from === from); if (mine) return mine;
  const patron = patronOf(l.id), week = Math.floor(daytime.day / 7), id = `pat:${l.id}:${week}`; if (quests().over.includes(id)) return null;
  const r = mulberry32((l.id * 7919 + week * 104729) >>> 0), D = DEMANDS[patron][Math.floor(r() * DEMANDS[patron].length)], gold = Math.round(PATRON.GOLD[0] + r() * (PATRON.GOLD[1] - PATRON.GOLD[0]));
  let task: Task, words: Record<string, string> = { gold: String(gold) };
  if (D.task === 'clear') { const R = PATRON.REACH, t = lairsNear(l.x - R, l.y - R, l.x + R, l.y + R).filter(o => o.id !== l.id && D.kinds!.includes(o.kind) && !cleared(o))
      .sort((a, b) => Math.hypot(dX(a.x - l.x), a.y - l.y) - Math.hypot(dX(b.x - l.x), b.y - l.y))[0]; if (!t) return null;
    task = { kind: 'clear', lair: t.id, x: t.x, y: t.y }; words = { ...words, lair: t.kind === 'den' ? 'wolves’ den' : t.kind === 'camp' ? 'bandits’ camp' : t.kind === 'warren' ? 'goblins’ warren' : t.kind, dir: dirOf({ x: l.x, y: l.y } as never, t.x, t.y) }; }
  else { const n = D.n![0] + Math.floor(r() * (D.n![1] - D.n![0] + 1)); task = { kind: 'bring', item: D.item!, n }; words.n = String(n); }
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, w: string) => words[w] ?? w);
  return { id, tpl: 'patron', from, fromName: patron, title: fill(D.title), text: fill(D.text), task, reward: { gold, standing: 0 }, due: hoursNow() + PATRON.HOURS, state: 'open' };
}
/** takes a shrine's demand */
export function takeDemand(l: Lair): string | null { const q = demandOf(l); if (!q) return 'It asks nothing more this week'; const r = take(q); if (!r && q.task.kind === 'clear') lore().known[q.task.lair] = 1; return r; }
/** hands in a demand met at its shrine: the gold, a favour owed, the corruption it takes; what was said, or '' */
export function meetDemand(l: Lair): string {
  const from = fromShrine(l), q = quests().taken.find(x => x.tpl === 'patron' && x.from === from); if (!q || !met(q)) return '';
  const said = handIn(from); if (!said) return ''; const S = sorcery(), patron = patronOf(l.id); S.favour[patron] = (S.favour[patron] ?? 0) + 1; corrupt(PATRON.DUE);
  tell(`${patron} is pleased, and owes you. Your powers grow.`, 'level'); changed('hero'); return said;
}
