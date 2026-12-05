// game/events.ts — things that happen (docs/DESIGN.md, events; showcase): short scenes in towns, villages, on the road
// and in the wild, about one every few minutes of play. The roll is split in two:
//   - **whether, and roughly where** is a slot's: a cell (CELL strides) for one watch (WATCH game hours) of one day
//     hashes to whether anything happens there (RATE); pure, nothing saved, so reloading can't fish for a better one;
//   - **what** is picked from the templates that fit (the setting you're in, the hour, the weather, you), weighed
//     against your saved history: a template's cooldown where it last happened, never the same one twice running,
//     once-only ones, and repeats that escalate (the second thief in a town is a gang's: a quest). It happens round you,
//     with whoever's near, not at a fixed spot.
// A template is a row here (where, when, how often, who's in it, what its choices do) and a script of words in
// src/talk/events.talk (named by the template's id: game/talk.ts; choices that do something go to /do:<what>). Words
// drafted by engineering for the director to edit. Rules only: render/people.ts and render/spells.ts draw what's on,
// ui/talk.ts talks.
import { h32 } from '../core/noise';
import { dX } from '../world/shape';
import { hourNow, hoursNow, advanceHours } from '../world/daytime';
import { weather } from '../world/weather';
import { groundAt, walkAt } from '../world/stream';
import { groundInfo } from '../world/water';
import { lairsNear } from '../world/lairs';
import type { Lair } from '../world/lairs';
import { nearSettlements } from '../world/settlements';
import { personName } from '../world/names';
import { isWoman } from '../world/people';
import { P, treeHit } from './player';
import { hero, heroEvents } from './hero';
import { stow } from './pack';
import { makeItem } from './items';
import { addContainer, rolled } from './loot';
import { addCreature, inFight } from './combat';
import type { Creature, CreatureKind } from './combat';
import { placeHere, placeOf } from './market';
import type { Place } from './market';
import { nudge } from './standing';
import { lore, known, cleared } from './lore';
import { take } from './quests';
import { groundKind } from './ground';
import { sorcery, stageOf, corrupt, SORCERY } from './sorcery';
import { extraFolk } from './folk';
import type { Folk, Offer } from './folk';
import { game, changed } from './state';
import { app, clock } from '../app/state';

declare const __SHOWCASE__: boolean;
export type Setting = 'town' | 'village' | 'road' | 'wild';
/** how likely a slot holds anything; at least how many game hours between two (about three minutes of play) and how far
 *  you've walked since (strides: things happen as you go about, not while you stand still; a jump or a journey starts
 *  that over); how far off its people appear at the least, and how fast they come to you (strides a second); a slot's
 *  cell (strides) and watch (game hours); how often to look (s); how far off an event ends unfinished, and after how
 *  many game hours; how near a speaker calls you over, and how often; the area a road's or the wild's cooldowns count
 *  in (strides) */
export const EVENTS = { RATE: .8, GAP: 3, WALK: 60, NEAR: 16, WALKS: 2.4, CELL: 400, WATCH: 6, LOOK: 2, END_R: 120, EXPIRE: 2, CALL_R: 60, CALL_EVERY: 20, AREA: 1500 };

/** what's on now: its slot, template, where it's counted (a place, or an area), where it began, when (game hours);
 *  its people, props, lights (wisps, a falling star), creatures; what it remembers; over: why it ended */
export interface Active { slot: string; tpl: Template; setting: Setting; place: Place | null; where: string; x: number; y: number; at: number;
  folk: Folk[]; props: { x: number; y: number; kind: string }[]; lights: { x: number; y: number; z: number; kind: 'wisp' | 'star'; t0: number }[];
  creatures: Creature[]; data: Record<string, number>; called: number; over?: string; /** where a letter's going */ toPlace?: Place }
/** what a choice did: what's said (the speaker's next line, or what happens), and whether that's the end */
export interface Outcome { say: string; end?: boolean }
export interface Template { id: string; setting: Setting; weight: number; /** game hours it can happen in (from, to; wraps past midnight) */ hours?: [number, number];
  /** days before it can happen again where it last did */ cool: number; once?: boolean; /** anything more it needs */ when?: (w: Where) => boolean; dry?: boolean;
  /** puts its people, props and creatures round you; false: it can't happen here */ cast: (e: Active) => boolean;
  /** what its choices do (src/talk/events.talk: -> /do:<name>) */ do?: Record<string, (e: Active) => Outcome>;
  /** each frame it's on (a thief running, a pack coming) */ tick?: (e: Active, dt: number) => void }
interface Where { setting: Setting; place: Place | null; where: string }

// ── history (saved: game.events): slots finished, and what fired where and when
interface History { done: string[]; fired: { id: string; at: number; where: string }[]; last: number }
export function history(): History { const g = game as unknown as { events?: History }; return g.events ??= { done: [], fired: [], last: -99 }; }
export function readEvents(o: unknown): History { const h = o as Partial<History> | null;
  return { done: Array.isArray(h?.done) ? h.done.filter(s => typeof s === 'string').slice(-300) : [], fired: Array.isArray(h?.fired) ? h.fired.filter(f => f && typeof f.id === 'string' && Number.isFinite(f.at)).slice(-300) : [], last: Number.isFinite(h?.last) ? h!.last! : -99 }; }
/** how many times a template has happened where */
export const times = (id: string, where: string) => history().fired.filter(f => f.id === id && f.where === where).length;

// ── helpers the templates are built from
const tell = (t: string) => { for (const f of heroEvents) f(t, 'find'); };
const R = (e: Active, k: number) => h32(e.x | 0, (e.y | 0) + k * 7919, 517);
/** a point on open ground about d ahead of you (a ± turn), or null */
function spot(d: number, turn = 0, tries = 8): [number, number] | null {
  for (let k = 0; k < tries; k++) { const a = P.yaw + turn + (k ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .35 : 0), x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d;
    if (groundAt(x, y) !== null && !groundInfo(x, y).wet) return [x, y]; }
  return null;
}
/** whether someone can step from (x0, y0) to (x1, y1): onto ground, not up a wall, a hedge or a tree */
export function canStep(x0: number, y0: number, x1: number, y1: number) { const a = walkAt(x0, y0), b = walkAt(x1, y1); return a !== null && b !== null && b - a < .6 && !treeHit(x1, y1); }
/** moves someone toward (or away from) a point at a speed, round what's in the way; whether they could */
function stepToward(f: Folk, tx: number, ty: number, v: number, dt: number, away = false) {
  const base = Math.atan2(ty - f.y, dX(tx - f.x)) + (away ? Math.PI : 0);
  for (const turn of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) { const a = base + turn, nx = f.x + Math.cos(a) * v * dt, ny = f.y + Math.sin(a) * v * dt;
    if (canStep(f.x, f.y, nx, ny)) { f.x = nx; f.y = ny; f.yaw = a; f.moving = true; return true; } }
  f.moving = false; return false;
}
/** someone in the scene: their look and name from the slot, a script (its id), standing at (x, y) facing you */
function person(e: Active, k: number, x: number, y: number, script: string, title: string, acts: Offer[], act?: string): Folk {
  const id = -(Math.abs(h32(e.x | 0, e.y | 0, 518 + k) * 1e9 | 0) + 1), look = (h32(id, 0, 91) * 1e6) | 0, woman = isWoman(look);
  const f: Folk = { id, role: 'folk', name: personName(id, woman), woman, look, x, y, yaw: Math.atan2(P.y - y, dX(P.x - x)), place: e.place ?? { id: 0, tier: 'farm', name: 'the wilds', x, y, capital: false, ax: x, ay: y }, cold: false, script, title, acts, act };
  e.folk.push(f); return f;
}
/** someone who appears off to one side (EVENTS.NEAR away and more) and walks up to you, calling you over */
function come(e: Active, script: string, title: string, acts: Offer[]): boolean {
  const s = spot(EVENTS.NEAR + R(e, 8) * 6, (R(e, 8) < .5 ? -1 : 1) * (.9 + R(e, 10) * .6)); if (!s) return false;
  const f = person(e, 0, s[0], s[1], script, title, acts); f.approach = 3.2; f.mark = 'call'; return true; }
function gold(n: number) { hero().gold = Math.max(0, hero().gold + n); changed('hero'); }
function give(id: string, grade = 1, n = 1) { const it = makeItem(id, grade, n); if (stow(hero(), it)) addContainer('bundle', 'Something left for you', P.x + Math.cos(P.yaw), P.y + Math.sin(P.yaw), [it]); changed('hero'); }
/** the nearest lair of these kinds near (x, y) not yet known (or not cleared) */
function lairNear(x: number, y: number, r: number, kinds: string[], unknownOnly: boolean): Lair | null {
  return lairsNear(x - r, y - r, x + r, y + r).filter(l => kinds.includes(l.kind) && !cleared(l) && (!unknownOnly || !known(l))).sort((a, b) => Math.hypot(dX(a.x - x), a.y - y) - Math.hypot(dX(b.x - x), b.y - y))[0] ?? null; }
const WAY = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
const wayTo = (x: number, y: number, l: { x: number; y: number }) => WAY[(Math.round(Math.atan2(l.y - y, dX(l.x - x)) / (Math.PI / 4)) + 8) % 8];
const KIND: Record<string, string> = { den: 'a wolf den', camp: 'a bandit camp', warren: 'a goblin warren', shrine: 'a cult shrine', barrow: 'an old barrow' };
/** tells you of a lair (it's on your map now): the words for it */
function reveal(l: Lair, x: number, y: number) { lore().known[l.id] ||= 1; changed('hero'); return `${KIND[l.kind] ?? 'something'} to the ${wayTo(x, y, l)}`; }
/** a quest from an event: clear a lair, for whoever asked (the place, or none) */
function questClear(e: Active, l: Lair, title: string, text: string, goldN: number) {
  return take({ id: `ev:${e.slot}`, tpl: 'event', from: e.place?.id ?? 0, fromName: e.place?.name ?? 'a stranger', title, text, task: { kind: 'clear', lair: l.id, x: l.x, y: l.y }, reward: { gold: goldN, standing: 4 }, due: hoursNow() + 72, state: 'open' }); }
function spawn(e: Active, kind: CreatureKind, n: number, d: number, turn: number, hostile: boolean) {
  for (let i = 0; i < n; i++) { const s = spot(d + i * 1.5, turn + (i - (n - 1) / 2) * .25); if (!s) continue;
    const c = addCreature(kind, s[0], s[1], Math.atan2(P.y - s[1], dX(P.x - s[0])), undefined, (h32(e.x | 0, i, 519) * 1e6) | 0); if (hostile) { c.state = 'prowl'; c.t = 1; } e.creatures.push(c); } }

// ── the templates: four a setting
export const TEMPLATES: Template[] = [
  // towns and cities
  { id: 'pickpocket', setting: 'town', weight: 3, cool: 10, when: w => times('pickpocket', w.where) === 0,
    // (someone walks up from behind you, brushes past, and runs: marked as the thief from then on)
    cast: e => { if (hero().gold <= 0) return false; const s = spot(EVENTS.NEAR - 2, Math.PI * .75 * (R(e, 9) < .5 ? -1 : 1)); if (!s) return false;
      const f = person(e, 0, s[0], s[1], 'pickpocket', 'thief', ['do:spare', 'do:reeve'], 'Grab the thief'); f.approach = 1.1; f.quiet = true; e.data.run = 0; return true; },
    tick: (e, dt) => { const f = e.folk[0]; if (!f || e.data.caught || f.approach) return;
      if (!e.data.stolen) { const h = hero(), n = Math.min(h.gold, 5 + Math.floor(h.gold * .15)); gold(-n); e.data.stolen = n; f.mark = 'thief'; f.act = 'Grab the thief'; tell(`Someone brushes past you. Your purse is ${n} gold lighter. After the thief!`); }
      e.data.run += dt; const dx = dX(f.x - P.x), dy = f.y - P.y, d = Math.hypot(dx, dy);
      if (d < 1.6) { e.data.caught = 1; f.moving = false; f.yaw = Math.atan2(-dy, -dx); return; }
      if (d > 45 || e.data.run > 25) { e.over = 'The thief is gone into the alleys, with your gold.'; return; }
      stepToward(f, P.x, P.y, 5.4, dt, true); },
    do: { spare: e => { gold(e.data.stolen); if (e.place) nudge(e.place.id, 2); return { say: `You take back your ${e.data.stolen} gold and let the thief run.`, end: true }; },
      reeve: e => { gold(e.data.stolen + 10); if (e.place) nudge(e.place.id, 4); return { say: `The watch takes the thief. Your gold back, and 10 more from the reeve.`, end: true }; } } },
  { id: 'thieves', setting: 'town', weight: 3, cool: 30, when: w => times('pickpocket', w.where) >= 1 && times('thieves', w.where) === 0,
    cast: e => come(e, 'thieves', 'watchman', ['do:take']),
    do: { take: e => { const l = lairNear(e.x, e.y, 1500, ['camp'], false); if (!l) return { say: 'No one knows where they hole up. Not yet.', end: true };
      const r = questClear(e, l, 'The thieves’ den', `The gang that works ${e.place?.name ?? 'the town'} hides out at a bandit camp to the ${wayTo(e.x, e.y, l)}. Clear it out.`, 60);
      return { say: r ?? `A bandit camp to the ${wayTo(e.x, e.y, l)}. It’s on your map. Clear it, and the reeve pays 60.`, end: true }; } } },
  { id: 'crier', setting: 'town', weight: 2, cool: 3, hours: [8, 16],
    cast: e => { const s = spot(EVENTS.NEAR, .6); if (!s) return false; person(e, 0, s[0], s[1], 'crier', 'crier', ['do:listen']).mark = 'call'; return true; },
    do: { listen: e => { const l = lairNear(e.x, e.y, 1500, ['den', 'camp', 'warren', 'barrow'], true); return { say: l ? `Hear ye! There's ${reveal(l, e.x, e.y)}, and a bounty on it from the reeve!` : 'Hear ye! The roads are safe, by order of the reeve. (Nobody believes it.)', end: true }; } } },
  { id: 'preacher', setting: 'town', weight: 2, cool: 7,
    cast: e => { const s = spot(EVENTS.NEAR, -.7); if (!s) return false; person(e, 0, s[0], s[1], 'preacher', 'preacher', ['do:listen', 'do:denounce']).mark = 'call'; return true; },
    do: { listen: e => { const l = lairNear(e.x, e.y, 2000, ['shrine'], true); return { say: l ? `He speaks of the old stones, and lets slip where they stand: ${reveal(l, e.x, e.y)}.` : 'He speaks of the old gods until the watch moves him on.', end: true }; },
      denounce: e => { if (e.place) nudge(e.place.id, stageOf() >= 1 ? 1 : 3); return { say: stageOf() >= 1 ? '“You, of all people?” He laughs, but the crowd sides with you.' : 'The crowd turns on him, and he flees the square.', end: true }; } } },
  // villages and farms
  { id: 'wolves_fold', setting: 'village', weight: 3, cool: 6, hours: [16, 21],
    cast: e => { if (!come(e, 'wolves_fold', 'farmer', ['do:thanks'])) return false; spawn(e, 'wolf', 2 + (R(e, 1) < .5 ? 1 : 0), 34, 0, true); return true; },
    do: { thanks: e => { if (e.creatures.some(c => c.state !== 'dead' && c.state !== 'flee')) return { say: 'They’re still out there! Please!' };
      const n = 15 + Math.floor(R(e, 2) * 15); gold(n); give('wolf-meat', 1, 2); if (e.place) nudge(e.place.id, 4); return { say: `“The flock’s safe!” ${n} gold and some meat, all they can spare.`, end: true }; } } },
  { id: 'witch', setting: 'village', weight: 2, cool: 12,
    cast: e => { const s = spot(EVENTS.NEAR + 2, .7); if (!s) return false; person(e, 0, s[0], s[1], 'witch', 'headman', ['do:defend', 'do:accuse']).mark = 'call'; const t = spot(EVENTS.NEAR + 3.5, .78); if (t) person(e, 1, t[0], t[1], 'witch', 'the accused', []); e.data.pledged = R(e, 3) < .4 ? 1 : 0; return true; },
    do: { defend: e => { if (e.place) nudge(e.place.id, -3); if (e.data.pledged) { const l = lairNear(e.x, e.y, 2000, ['shrine'], true); return { say: l ? `Freed, she leans close: “The stones remember you.” She tells you of ${reveal(l, e.x, e.y)}.` : '“The stones remember you,” she whispers, and is gone.', end: true }; }
      give('honey-cake', 1, 2); return { say: 'They let her go, muttering. She presses honey cakes into your hands, weeping.', end: true }; },
      accuse: e => { if (e.place) nudge(e.place.id, 2); if (!e.data.pledged) sorcery().deeds.push({ kind: 'cruel', at: hoursNow(), place: e.place?.id }); return { say: e.data.pledged ? 'Something in her eyes burns as they drag her away.' : 'They drag her away. You will wonder, later, if she was only a herb-wife.', end: true }; } } },
  { id: 'harvest', setting: 'village', weight: 2, cool: 4, hours: [7, 16], dry: true,
    cast: e => come(e, 'harvest', 'farmer', ['do:help']),
    do: { help: e => { advanceHours(3); const n = 8 + Math.floor(R(e, 4) * 8); gold(n); give('bread', 1, 2); if (e.place) nudge(e.place.id, 3); return { say: `Three hours in the field. Your back aches. ${n} gold, bread, and their thanks.`, end: true }; } } },
  { id: 'farmhand', setting: 'village', weight: 2, cool: 15,
    cast: e => come(e, 'farmhand', 'farmer', ['do:take']),
    do: { take: e => { const l = lairNear(e.x, e.y, 1300, ['den', 'camp', 'warren'], false); if (!l) return { say: 'They hope the boy just wandered. You say you’ll keep an eye out.', end: true };
      const r = questClear(e, l, 'The missing farmhand', `A farmhand went missing toward ${KIND[l.kind]} to the ${wayTo(e.x, e.y, l)}. Clear it out, and see if he lives.`, 40);
      return { say: r ?? `Toward ${KIND[l.kind]}, to the ${wayTo(e.x, e.y, l)}. It’s on your map.`, end: true }; } } },
  // the road
  { id: 'cart', setting: 'road', weight: 3, cool: 5,
    cast: e => { const s = spot(EVENTS.NEAR * 2.2, .15); if (!s) return false; e.props.push({ x: s[0], y: s[1], kind: 'cart' }); const t = spot(EVENTS.NEAR * 2.2 - 1.8, .22); if (!t) return false; person(e, 0, t[0], t[1], 'cart', 'carter', ['do:help']).mark = 'call'; e.data.lure = R(e, 5) < .3 ? 1 : 0; return true; },
    do: { help: e => { if (e.data.lure) { spawn(e, 'bandit', 2, 10, Math.PI, true); e.folk.length = 0; return { say: 'As you bend to the wheel, the carter steps back. Boots behind you. A trap!', end: true }; }
      advanceHours(.5); const n = 10 + Math.floor(R(e, 6) * 15); gold(n); return { say: `Together you right the cart. ${n} gold, pressed on you with thanks.`, end: true }; } } },
  { id: 'toll', setting: 'road', weight: 2, cool: 8,
    cast: e => { const s = spot(EVENTS.NEAR * 1.8); if (!s) return false; const f = person(e, 0, s[0], s[1], 'toll', 'bandit', ['do:pay', 'do:fight']); f.bandit = true; f.mark = 'call'; spawn(e, 'bandit', 2, EVENTS.NEAR * 1.8 + 1.5, 0, false); for (const c of e.creatures) c.home = { lair: -1, x: c.x, y: c.y, leash: 6 };
      if (stageOf() >= 3) { for (const c of e.creatures) { c.state = 'flee'; c.t = 8; } e.folk.length = 0; e.over = 'Bandits on the road see what you are, and scatter.'; } return true; },
    do: { pay: e => { const n = Math.min(hero().gold, 15); gold(-n); for (const c of e.creatures) { c.state = 'flee'; c.t = 10; } return { say: `${n} gold for the road. They step aside, grinning.`, end: true }; },
      fight: e => { const f = e.folk[0]; if (f) { const c = addCreature('bandit', f.x, f.y, f.yaw, undefined, f.look); c.state = 'prowl'; e.creatures.push(c); e.folk.length = 0; } for (const c of e.creatures) { c.state = 'prowl'; c.t = 1; } return { say: 'Steel it is, then.', end: true }; } } },
  { id: 'messenger', setting: 'road', weight: 2, cool: 6,
    cast: e => { const to = nearSettlements(P.x - 3000, P.y - 3000, P.x + 3000, P.y + 3000).filter(st => (st.tier === 'town' || st.tier === 'city') && Math.hypot(dX(st.x - P.x), st.y - P.y) > 400)
      .sort((a, b) => Math.hypot(dX(a.x - P.x), a.y - P.y) - Math.hypot(dX(b.x - P.x), b.y - P.y))[0]; if (!to) return false; e.data.to = to.id; e.toPlace = placeOf(to); return come(e, 'messenger', 'messenger', ['do:take']); },
    do: { take: e => { const p = e.toPlace!; const r = take({ id: `ev:${e.slot}`, tpl: 'event', from: 0, fromName: 'a messenger', title: `A letter for ${p.name}`, text: `Carry a sealed letter to ${p.name}.`, task: { kind: 'deliver', to: p.id, toName: p.name, x: p.x, y: p.y, item: 'sealed-letter' }, reward: { gold: 25, standing: 3 }, due: hoursNow() + 96, state: 'open' });
      return { say: r ?? `A sealed letter for ${p.name}. Its notice board takes it, and pays 25.`, end: true }; } } },
  { id: 'knight', setting: 'road', weight: 1, cool: 60,
    cast: e => { const s = spot(EVENTS.NEAR, .9); if (!s) return false; person(e, 0, s[0], s[1], 'knight', 'wounded knight', ['do:hear']).mark = 'call'; return true; },
    do: { hear: e => { give('arming-sword', 2); const l = lairNear(e.x, e.y, 2000, ['camp', 'warren', 'barrow', 'den'], true), from = l ? reveal(l, e.x, e.y) : '';
      addContainer('remains', 'A knight, at rest', e.folk[0].x, e.folk[0].y, rolled('dead', e.x | 0)); e.folk.length = 0;
      return { say: `“${from ? `They came from ${from}. ` : ''}Take my sword… make them pay.” He doesn't speak again.`, end: true }; } } },
  // the wild
  { id: 'star', setting: 'wild', weight: 2, cool: 30, hours: [21, 4],
    cast: e => { const s = spot(70, (R(e, 7) - .5) * 1.4); if (!s) return false; e.lights.push({ x: s[0], y: s[1], z: (groundAt(s[0], s[1]) ?? P.z) + 60, kind: 'star', t0: clock.time });
      e.data.cx = s[0]; e.data.cy = s[1]; addContainer('chest', 'Where the star fell', s[0], s[1], [makeItem('star-iron'), ...rolled('star', e.x | 0)]); spawn(e, 'bandit', 2, 85, (R(e, 7) - .5) * 1.4, false);
      for (const c of e.creatures) c.home = { lair: -1, x: s[0], y: s[1], leash: 14 }; tell('A light streaks down out of the night sky, and lands not far off.'); return true; } },
  { id: 'lost_camp', setting: 'wild', weight: 3, cool: 5,
    cast: e => { const s = spot(EVENTS.NEAR * 1.8, .7); if (!s) return false; e.props.push({ x: s[0], y: s[1], kind: 'remains' }, { x: s[0] + .9, y: s[1] + .4, kind: 'log' }, { x: s[0] - .7, y: s[1] + .8, kind: 'log' });
      const l = lairNear(s[0], s[1], 1500, ['den', 'camp', 'warren', 'barrow'], true); const note = l ? `A note, in a shaky hand: “We go toward ${reveal(l, s[0], s[1])}.”` : '';
      addContainer('pack', 'A torn pack', s[0] + .5, s[1] - .6, rolled('traveller', e.x | 0)); if (note) tell(`A cold camp, abandoned. ${note}`); return true; } },
  { id: 'ghost_lights', setting: 'wild', weight: 2, cool: 10, hours: [21, 4], when: () => !!lairNear(P.x, P.y, 450, ['barrow'], false),
    cast: e => { const l = lairNear(P.x, P.y, 450, ['barrow'], false)!; e.data.bx = l.x; e.data.by = l.y; for (let i = 0; i < 4; i++) { const s = spot(EVENTS.NEAR + 6 + i * 3, (i - 1.5) * .3); if (s) e.lights.push({ x: s[0], y: s[1], z: (groundAt(s[0], s[1]) ?? P.z) + 1.2, kind: 'wisp', t0: clock.time + i * .4 }); }
      tell('Pale lights drift between the trees, toward the barrow.'); return e.lights.length > 0; },
    tick: (e, dt) => { for (const w of e.lights) { const dx = dX(e.data.bx - w.x), dy = e.data.by - w.y, d = Math.hypot(dx, dy) || 1, pd = Math.hypot(dX(w.x - P.x), w.y - P.y), v = pd < 12 ? 2.2 : pd > 25 ? 0 : 1.2; w.x += dx / d * v * dt; w.y += dy / d * v * dt; w.z = (groundAt(w.x, w.y) ?? w.z) + 1.2 + Math.sin(clock.time * 1.7 + w.t0) * .3; }
      if (Math.hypot(dX(e.data.bx - P.x), e.data.by - P.y) < 30) { const l = lairNear(e.data.bx, e.data.by, 5, ['barrow'], false); if (l) reveal(l, P.x, P.y); e.over = 'The lights sink into the barrow’s mound, and go out.'; } } },
  { id: 'whisper', setting: 'wild', weight: 2, cool: 4, when: () => stageOf() >= 2,
    cast: e => { const f = person(e, 0, P.x + Math.cos(P.yaw) * 30, P.y + Math.sin(P.yaw) * 30, 'whisper', 'a voice', ['do:accept', 'do:refuse']); f.unseen = true; f.name = sorcery().pacts[0]?.patron ?? 'Something'; e.data.talk = 1; return true; },
    do: { accept: () => { const S = sorcery(), p = S.pacts[0]?.patron ?? SORCERY.PATRONS[0]; corrupt(4); S.favour[p] = (S.favour[p] ?? 0) + 1; changed('hero'); return { say: 'Warmth floods your hands. Your power grows. Somewhere, something smiles.', end: true }; },
      refuse: () => { corrupt(-1); return { say: 'You hold on. The voice laughs, and is gone. You feel a little cleaner.', end: true }; } } },
];
const BY_ID = new Map(TEMPLATES.map(t => [t.id, t]));

// ── what's on
export const ev = { active: null as Active | null };
/** for the views and ui/talk.ts: a speaker calls you over; a talk opens on its own (a voice from nowhere) */
export const eventHooks: { call?: (f: Folk) => void; talk?: (f: Folk) => void; over?: (say: string) => void } = {};
let look = 0, walked = 0, lx = NaN, ly = NaN;
/** where you are, for the templates: the setting, the place, where its cooldowns count */
export function whereNow(): Where {
  const p = placeHere(); if (p) return { setting: p.tier === 'town' || p.tier === 'city' ? 'town' : 'village', place: p, where: `p:${p.id}` };
  const road = [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]].some(([u, v]) => groundKind(P.x + u, P.y + v) === 'ROAD');
  return { setting: road ? 'road' : 'wild', place: null, where: `a:${Math.floor(P.x / EVENTS.AREA)},${Math.floor(P.y / EVENTS.AREA)}` };
}
const inHours = (h: number, [a, b]: [number, number]) => a <= b ? h >= a && h < b : h >= a || h < b;
/** the templates that could happen here now (by the rules above) */
export function eligible(w: Where): Template[] {
  const H = history(), now = hoursNow(), h = hourNow(), last = H.fired.at(-1)?.id;
  return TEMPLATES.filter(t => t.setting === w.setting && (!t.hours || inHours(h, t.hours)) && (!t.dry || weather.rain < .3) && t.id !== last && (!t.once || !H.fired.some(f => f.id === t.id))
    && !H.fired.some(f => f.id === t.id && f.where === w.where && now - f.at < t.cool * 24) && (!t.when || t.when(w)));
}
/** starts a template here now (also for tests: force) */
export function begin(t: Template, w: Where, slot: string): boolean {
  const e: Active = { slot, tpl: t, setting: w.setting, place: w.place, where: w.where, x: P.x, y: P.y, at: hoursNow(), folk: [], props: [], lights: [], creatures: [], data: {}, called: -99 };
  const H = history(); H.done.push(slot); if (H.done.length > 300) H.done.shift();
  if (!t.cast(e)) return false;
  H.fired.push({ id: t.id, at: e.at, where: w.where }); if (H.fired.length > 300) H.fired.shift(); H.last = e.at; changed('hero');
  ev.active = e; walked = 0; extraFolk.length = 0; extraFolk.push(...e.folk); if (e.over) end(e.over); else if (e.data.talk && e.folk[0]) eventHooks.talk?.(e.folk[0]); return true;
}
export function end(say?: string) { if (say) eventHooks.over?.(say); ev.active = null; extraFolk.length = 0; walked = 0; }
/** a choice in an event's talk (ui/talk.ts: /do:<name>) */
export function eventDo(name: string): Outcome { const e = ev.active; const fn = e?.tpl.do?.[name]; if (!e || !fn) return { say: '…', end: true }; const o = fn(e); extraFolk.length = 0; extraFolk.push(...e.folk); if (o.end) { ev.active = null; extraFolk.length = 0; } return o; }
/** each frame (adventure, first person): look for a slot's event now and then; tick what's on; end it when you've gone */
export function tickEvents(dt: number) {
  if (!__SHOWCASE__) return; if (app.mode !== 'fpv') { walked = 0; lx = NaN; return; } const e = ev.active;
  if (e) { for (const f of e.folk) if (f.approach) { const d = Math.hypot(dX(f.x - P.x), f.y - P.y); if (d <= f.approach) { f.approach = 0; f.moving = false; } else if (!stepToward(f, P.x, P.y, EVENTS.WALKS, dt)) f.approach = 0; }
    e.tpl.tick?.(e, dt); extraFolk.length = 0; extraFolk.push(...e.folk); const d = Math.hypot(dX(e.x - P.x), e.y - P.y);
    if (e.over) { end(e.over); return; } if (d > EVENTS.END_R || hoursNow() - e.at > EVENTS.EXPIRE) { end(); return; }
    const sp = e.folk[0]; if (sp && !sp.unseen && !sp.quiet && !sp.moving && clock.time - e.called > EVENTS.CALL_EVERY && Math.hypot(dX(sp.x - P.x), sp.y - P.y) < EVENTS.CALL_R && Math.hypot(dX(sp.x - P.x), sp.y - P.y) > 3) { e.called = clock.time; eventHooks.call?.(sp); }
    return; }
  const step = Number.isNaN(lx) ? 0 : Math.hypot(dX(P.x - lx), P.y - ly); lx = P.x; ly = P.y; if (step < 3) walked += step; else walked = 0; // (a jump, a journey's end: start over)
  if ((look -= dt) > 0) return; look = EVENTS.LOOK; if (inFight() || walked < EVENTS.WALK || hoursNow() - history().last < EVENTS.GAP) return;
  const watch = Math.floor(hoursNow() / EVENTS.WATCH), cx = Math.floor(P.x / EVENTS.CELL), cy = Math.floor(P.y / EVENTS.CELL), slot = `${cx},${cy},${watch}`;
  if (h32(cx, cy, 520 + watch) > EVENTS.RATE || history().done.includes(slot)) return;
  const w = whereNow(), T = eligible(w); if (!T.length) return;
  let r = h32(cx * 31 + watch, cy, 521) * T.reduce((s, t) => s + t.weight, 0); const t = T.find(t => (r -= t.weight) < 0) ?? T[0];
  begin(t, w, slot);
}
/** for tests: starts a template here now, whatever the slot says */
export function force(id: string): boolean { const t = BY_ID.get(id); if (!t) return false; ev.active = null; return begin(t, whereNow(), `force:${id}:${clock.time}`); }
/** creatures of an event that are still about (the speaker's wolves dealt with?) */
export const eventCreatures = () => ev.active?.creatures ?? [];
