// game/lore.ts — what you know of the lairs (world/lairs.ts): nothing, a rumour (a question mark on the map: you heard
// of something there, or your scouting caught a sign of it) or found (its icon: you've seen it), and which you've
// cleared (cleared stays cleared, for now). Rumours come from the places you find (a village knows its surroundings, a
// city a wide country round); scouting turns lairs within your scouting reach into rumours as you travel; coming
// within sight finds them (a camp's smoke shows from further off); and from a high point (game/lookouts.ts) you see
// signs of the lairs round it. Rules only; saved with the game, with the high points you've looked out from. Lairs are
// worked out a little at a time (lairsNearBudget) so a rumour heard in a city doesn't stall a frame.
import { lairsNearBudget, LAIR_NAMES } from '../world/lairs';
import type { Lair, LairKind } from '../world/lairs';
import { dX } from '../world/shape';
import { P } from './player';
import { hero, gainXp, useSkill, stat, heroEvents } from './hero';
import { game, changed } from './state';

export interface Lore { /** lair id → 1 rumour, 2 found */ known: Record<number, 1 | 2>; cleared: number[];
  /** the high points (world/lookouts.ts) you've looked out from, and those you've seen from one (the map marks them) */ looked: number[]; seen: number[] }
/** how far round a place you hear of lairs, by its size; scouting reach; how near finds a lair, by kind; XP for one */
export const LORE = {
  RUMOUR: { farm: 0, hamlet: 400, village: 700, town: 1200, city: 1800 } as Record<string, number>,
  SCOUT: 70, SCOUT_SKILL: 18, SCOUT_WITS: 6,
  SEE: { den: 40, camp: 150, warren: 60, shrine: 70, barrow: 60 } as Record<LairKind, number>, XP: 10,
};
export function lore(): Lore { const g = game as unknown as { lairs?: Lore }; const L = g.lairs ??= { known: {}, cleared: [], looked: [], seen: [] }; L.looked ??= []; L.seen ??= []; return L; }
export const scoutReach = () => { const h = hero(); return LORE.SCOUT + h.skills.scouting.level * LORE.SCOUT_SKILL + stat(h, 'wits') * LORE.SCOUT_WITS; };
const tell = (t: string, k: 'find' | 'xp') => { for (const f of heroEvents) f(t, k); };

/** rumours waiting to be worked out: where they were heard, how far they reach, and what to say of how many */
const pending: { x: number; y: number; r: number; say: (n: number) => string }[] = [];
const dangers = (n: number) => `${n} danger${n > 1 ? 's' : ''}`;
/** you found a place: its people tell you of the lairs round it */
export function hearRumours(x: number, y: number, tier: string, name: string) { const r = LORE.RUMOUR[tier] ?? 0;
  if (r) pending.push({ x, y, r, say: n => n ? `In ${name} they speak of ${dangers(n)} nearby` : '' }); }
/** you look out from a high point: the lairs within r show signs of themselves (what's new, said either way, with
 *  what else is in sight: `also`) */
export function lookOut(x: number, y: number, r: number, from: string, also = '') {
  pending.push({ x, y, r, say: n => `From ${from}: ${n ? `signs of ${dangers(n)}` : 'no new dangers'}${also ? `; ${also}` : ''}` }); }

let nextLook = 0;
/** each frame, in first person: rumours worked out a little at a time; once a second, scouting and seeing */
export function tickLore(t: number) {
  const L = lore();
  if (pending.length) { const q = pending[0], got = lairsNearBudget(q.x - q.r, q.y - q.r, q.x + q.r, q.y + q.r, 4);
    if (got) { pending.shift(); let n = 0; for (const l of got) if (!L.known[l.id] && Math.hypot(dX(l.x - q.x), l.y - q.y) < q.r) { L.known[l.id] = 1; n++; }
      const said = q.say(n); if (said) tell(said, 'find'); if (n) changed('hero'); } }
  if (t < nextLook || P.fly) return; nextLook = t + 1;
  const R = Math.max(scoutReach(), 160), near = lairsNearBudget(P.x - R, P.y - R, P.x + R, P.y + R, 6); if (!near) return;
  for (const l of near) { const d = Math.hypot(dX(l.x - P.x), l.y - P.y), k = L.known[l.id];
    if (d < LORE.SEE[l.kind] && k !== 2) { L.known[l.id] = 2; tell(`Found a ${LAIR_NAMES[l.kind].toLowerCase()}`, 'find'); gainXp(LORE.XP, 'a lair found'); }
    else if (!k && d < scoutReach()) { L.known[l.id] = 1; useSkill('scouting', t, 2); tell(`Signs of something ahead`, 'find'); changed('hero'); } }
}
export const known = (l: Lair) => lore().known[l.id] ?? 0;
export const cleared = (l: Lair) => lore().cleared.includes(l.id);
export function clear(l: Lair) { const L = lore(); if (!L.cleared.includes(l.id)) { L.cleared.push(l.id); L.known[l.id] = 2; changed('hero'); } }
/** reads saved lore (anything broken starts fresh) */
export function readLore(o: unknown): Lore {
  const s = o as Partial<Lore> | null, L: Lore = { known: {}, cleared: [], looked: [], seen: [] }; if (!s || typeof s !== 'object') return L;
  for (const [k, v] of Object.entries(s.known ?? {})) if (v === 1 || v === 2) L.known[+k] = v;
  L.cleared = Array.isArray(s.cleared) ? s.cleared.filter(Number.isFinite) : [];
  L.looked = Array.isArray(s.looked) ? s.looked.filter(Number.isFinite) : []; L.seen = Array.isArray(s.seen) ? s.seen.filter(Number.isFinite) : []; return L;
}
