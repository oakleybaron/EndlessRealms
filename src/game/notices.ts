// game/notices.ts — a place's notice board (docs/DESIGN.md, quests): bounties on the lairs round it and favours its
// people ask, worked out from what's really there (the lairs and their reasons, the high points, the roads to other
// places) and new each week. Each template below is data: the place sizes that post it, how it finds its target in
// the world (bind), its words (pools, with {blanks}), its reward and its time. The tasks are game/quests.ts's.
// Drafts of the words by engineering, for the director to edit.
import { mulberry32 } from '../core/math';
import { dX } from '../world/shape';
import { height } from '../world/terrain';
import { groundInfo } from '../world/water';
import { daytime, hoursNow } from '../world/daytime';
import { lairsNear, LAIR_NAMES } from '../world/lairs';
import type { Lair } from '../world/lairs';
import { lookoutsNear, lookoutLayout, LOOK_NAMES } from '../world/lookouts';
import { passages } from './journey';
import { cleared, lore } from './lore';
import { quests } from './quests';
import type { Quest, Task } from './quests';
import type { Place } from './market';

type Tier = Place['tier'];
interface Bound { task: Task; key: string; words: Record<string, string>; gold: number; standing: number; hours: number }
interface Template { id: string; kind: 'bounty' | 'favour'; tiers: Tier[]; weight: number;
  bind: (p: Place, r: () => number) => Bound | null; title: string[]; text: string[] }

/** how far round a place its board looks; how many notices by size; walking pace for the time allowed (units an hour) */
export const BOARD = { REACH: 1500, COUNT: { farm: 1, hamlet: 2, village: 3, town: 4, city: 5 } as Record<Tier, number>, WALK: 190 };
const pick = <T>(a: T[], r: () => number) => a[Math.floor(r() * a.length)];
/** where (x, y) lies from the place, as a compass reads (north is up the map) */
export function dirOf(p: Place, x: number, y: number) { const a = Math.atan2(y - p.y, dX(x - p.x)), k = Math.round(a / (Math.PI / 4)) & 7;
  return ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][k]; }
const far = (d: number) => { const h = d / BOARD.WALK; return h < 1.5 ? 'a short walk' : h < 4 ? 'a few hours’ walk' : h < 10 ? 'most of a day’s walk' : 'more than a day’s walk'; };
/** time allowed: the walk there and back, three times over, and half a day more (hours) */
const allow = (d: number) => Math.round(12 + 3 * 2 * d / BOARD.WALK);
const VICTIM = ['two sheep', 'the miller’s dog', 'a carter and his load', 'the tithe', 'a shepherd boy, near enough', 'the priest’s mule'];
const LAIR_TEXT: Record<string, string[]> = {
  den: ['Wolves from a den {dir} of {place} have taken {victim}. {gold} gold to whoever clears it.', 'A pack lairs {dir} of here, {far}. They grow bold. {gold} gold for the den cleared.'],
  camp: ['Bandits camp {dir} of {place}, off the road. They robbed {victim}. The reeve pays {gold} gold for the camp broken.', 'Robbers on the road {dir} of here. Their smoke shows over the trees. {gold} gold.'],
  warren: ['Goblins dig in the hills {dir} of here and come down at night for the hens. {gold} gold to clear the warren.', 'Goblins, {dir} of {place}. They sleep by day. {gold} gold.'],
  shrine: ['Folk go up to the old stones {dir} of {place} and come back strange. Break the shrine: {gold} gold. Ask no one here about it.', 'There are lights at the stones {dir} of here. {gold} gold to whoever puts them out.'],
  barrow: ['Something walks from the barrow {dir} of here by night. Lay the dead to rest: {gold} gold.', 'The old barrow {dir} of {place} is open. Go by night if you dare; by day there’s nothing to see. {gold} gold.'] };

export const TEMPLATES: Template[] = [
  // bounties: a lair near, not yet cleared (the nearer and the more dangerous, the likelier it's posted)
  { id: 'bounty', kind: 'bounty', tiers: ['hamlet', 'village', 'town', 'city'], weight: 3,
    bind: (p, r) => { const R = BOARD.REACH, ls = lairsNear(p.x - R, p.y - R, p.x + R, p.y + R).filter(l => !cleared(l) && Math.hypot(dX(l.x - p.x), l.y - p.y) < R);
      if (!ls.length) return null; const l: Lair = pick(ls, r), d = Math.hypot(dX(l.x - p.x), l.y - p.y);
      return { task: { kind: 'clear', lair: l.id, x: l.x, y: l.y }, key: `l${l.id}`, gold: 20 * l.danger + Math.round(d / 100), standing: 6, hours: allow(d) + 24,
        words: { lair: LAIR_NAMES[l.kind].toLowerCase(), dir: dirOf(p, l.x, l.y), far: far(d), victim: pick(VICTIM, r), text: pick(LAIR_TEXT[l.kind], r) } }; },
    title: ['Bounty: the {lair} {dir} of {place}'], text: ['{text}'] },
  // pelts for the tanner, the winter, a coat
  { id: 'pelts', kind: 'favour', tiers: ['farm', 'hamlet', 'village', 'town'], weight: 1.5,
    bind: (_p, r) => { const n = 2 + Math.floor(r() * 3); return { task: { kind: 'bring', item: 'wolf-pelt', n }, key: 'pelts', gold: 9 * n, standing: 3, hours: 72, words: { n: String(n) } }; },
    title: ['Wanted: {n} wolf pelts'], text: ['The tanner in {place} wants {n} wolf pelts, any grade, before the cold. Bring them here.', 'Winter’s coming and the children want coats. {n} wolf pelts, brought to {place}.'] },
  // meat for a feast
  { id: 'meat', kind: 'favour', tiers: ['farm', 'hamlet', 'village'], weight: .8,
    bind: (_p, r) => { const n = 3 + Math.floor(r() * 3); return { task: { kind: 'bring', item: 'wolf-meat', n }, key: 'meat', gold: 3 * n + 4, standing: 3, hours: 48, words: { n: String(n) } }; },
    title: ['Meat for the feast'], text: ['{place} holds its feast in two days and the larder’s bare. {n} cuts of meat, any kind a wolf will give.'] },
  // a letter to a place the road runs to (a parcel from a town or a city: heavier, better paid)
  { id: 'letter', kind: 'favour', tiers: ['village', 'town', 'city'], weight: 1.5,
    bind: (p, r) => { const to = passages(p); if (!to.length) return null; const q = pick(to, r), parcel = p.tier !== 'village' && r() < .5;
      return { task: { kind: 'deliver', to: q.id, toName: q.name, x: q.x, y: q.y, item: parcel ? 'parcel' : 'sealed-letter' }, key: `d${q.id}`,
        gold: Math.round((parcel ? 8 : 4) + q.dist / (parcel ? 90 : 130)), standing: 2, hours: allow(q.dist), words: { to: q.name, what: parcel ? 'a parcel' : 'a sealed letter', far: far(q.dist) } }; },
    title: ['Carry {what} to {to}'], text: ['Wanted: someone honest to carry {what} to {to}, {far}. Paid on delivery there.', '{what} for {to}. The carter’s down with fever. Paid when it’s there.'] },
  // something lost on the way, out in the wild: find it and bring it back
  { id: 'lost', kind: 'favour', tiers: ['hamlet', 'village', 'town'], weight: 1,
    bind: (p, r) => { for (let k = 0; k < 8; k++) { const a = r() * Math.PI * 2, d = 250 + r() * 450, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
        if (height(x, y) < 1 || groundInfo(x, y).wet) continue; const who = pick(['The widow Ames', 'Old Tobin', 'A pedlar', 'The smith’s girl', 'Brother Aldo'], r);
        return { task: { kind: 'find', x, y, item: 'keepsake', what: `${who}’s bundle` }, key: `f${Math.round(x)}`, gold: 12 + Math.round(d / 40), standing: 4, hours: 48 + allow(d),
          words: { who, dir: dirOf(p, x, y), far: far(d), thing: pick(['a locket', 'her mother’s ring', 'a carved charm', 'a letter tied with red thread'], r) } }; }
      return null; },
    title: ['Lost {dir} of {place}'], text: ['{who} dropped a bundle on the way home, {dir} of here, {far}. In it, {thing}. A reward for its return.'] },
  // climb a high point near and look out (and say what you saw)
  { id: 'scout', kind: 'favour', tiers: ['village', 'town', 'city'], weight: 1,
    bind: (p, r) => { const R = BOARD.REACH, os = lookoutsNear(p.x - R, p.y - R, p.x + R, p.y + R).filter(o => !lore().looked.includes(o.id) && lookoutLayout(o)); if (!os.length) return null;
      const o = pick(os, r), d = Math.hypot(dX(o.x - p.x), o.y - p.y);
      return { task: { kind: 'scout', look: o.id, x: o.x, y: o.y }, key: `s${o.id}`, gold: 10 + Math.round(d / 120), standing: 3, hours: allow(d),
        words: { look: LOOK_NAMES[o.kind].toLowerCase(), dir: dirOf(p, o.x, o.y), far: far(d) } }; },
    title: ['Eyes on the hills'], text: ['The reeve wants to know what moves round {place}. Climb the {look} {dir} of here, {far}, and look out. Come back and tell it.'] },
];

/** a template's words with its blanks filled */
const fill = (s: string, w: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => w[k] ?? `{${k}}`);
/** the notices up on a place's board this week (those you've taken or finished aren't) */
export function notices(p: Place): Quest[] {
  const week = Math.floor(daytime.day / 7), r = mulberry32((p.id * 7919 + week * 104729 + 31) >>> 0), Q = quests(), out: Quest[] = [], keys = new Set<string>();
  const ts = TEMPLATES.filter(t => t.tiers.includes(p.tier)), total = ts.reduce((s, t) => s + t.weight, 0);
  for (let tries = 0; tries < 12 && out.length < BOARD.COUNT[p.tier]; tries++) {
    let u = r() * total, t = ts[0]; for (const x of ts) { u -= x.weight; if (u <= 0) { t = x; break; } }
    const b = t.bind(p, r); if (!b || keys.has(b.key)) continue; keys.add(b.key);
    const id = `${t.id}:${p.id}:${week}:${b.key}`; if (Q.over.includes(id) || Q.taken.some(q => q.id === id)) continue;
    const w: Record<string, string> = { ...b.words, place: p.name, gold: String(b.gold) }; w.text = fill(w.text ?? '', w);
    out.push({ id, tpl: t.id, from: p.id, fromName: p.name, title: fill(pick(t.title, r), w), text: fill(pick(t.text, r), w), task: b.task,
      reward: { gold: b.gold, standing: b.standing }, due: hoursNow() + b.hours, state: 'open' }); }
  return out;
}
