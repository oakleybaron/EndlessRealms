// game/lore.ts — what you know of the lairs (world/lairs.ts): nothing, a rumour (a question mark on the map: you heard
// of something there, or your scouting caught a sign of it) or found (its icon: you've seen it), and which you've
// cleared (cleared stays cleared, for now). Rumours come from the places you find (a village knows its surroundings, a
// city a wide country round); scouting turns lairs within your scouting reach into rumours as you travel; coming
// within sight finds them (a camp's smoke shows from further off). Rules only; saved with the game. Lairs are worked
// out a little at a time (lairsNearBudget) so a rumour heard in a city doesn't stall a frame.
import { lairsNearBudget, LAIR_NAMES } from '../world/lairs';
import type { Lair, LairKind } from '../world/lairs';
import { dX } from '../world/shape';
import { P } from './player';
import { hero, gainXp, useSkill, stat, heroEvents } from './hero';
import { game, changed } from './state';

export interface Lore { /** lair id → 1 rumour, 2 found */ known: Record<number, 1 | 2>; cleared: number[] }
/** how far round a place you hear of lairs, by its size; scouting reach; how near finds a lair, by kind; XP for one */
export const LORE = {
  RUMOUR: { farm: 0, hamlet: 400, village: 700, town: 1200, city: 1800 } as Record<string, number>,
  SCOUT: 70, SCOUT_SKILL: 18, SCOUT_WITS: 6,
  SEE: { den: 40, camp: 150, warren: 60, shrine: 70, barrow: 60 } as Record<LairKind, number>, XP: 10,
};
export function lore(): Lore { const g = game as unknown as { lairs?: Lore }; return g.lairs ??= { known: {}, cleared: [] }; }
export const scoutReach = () => { const h = hero(); return LORE.SCOUT + h.skills.scouting.level * LORE.SCOUT_SKILL + stat(h, 'wits') * LORE.SCOUT_WITS; };
const tell = (t: string, k: 'find' | 'xp') => { for (const f of heroEvents) f(t, k); };

/** rumours waiting to be worked out: where they were heard and how far they reach */
const pending: { x: number; y: number; r: number; from: string }[] = [];
/** you found a place: its people tell you of the lairs round it */
export function hearRumours(x: number, y: number, tier: string, name: string) { const r = LORE.RUMOUR[tier] ?? 0; if (r) pending.push({ x, y, r, from: name }); }

let nextLook = 0;
/** each frame, in first person: rumours worked out a little at a time; once a second, scouting and seeing */
export function tickLore(t: number) {
  const L = lore();
  if (pending.length) { const q = pending[0], got = lairsNearBudget(q.x - q.r, q.y - q.r, q.x + q.r, q.y + q.r, 4);
    if (got) { pending.shift(); let n = 0; for (const l of got) if (!L.known[l.id] && Math.hypot(dX(l.x - q.x), l.y - q.y) < q.r) { L.known[l.id] = 1; n++; }
      if (n) { tell(`In ${q.from} they speak of ${n} danger${n > 1 ? 's' : ''} nearby`, 'find'); changed('hero'); } } }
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
  const s = o as Partial<Lore> | null, L: Lore = { known: {}, cleared: [] }; if (!s || typeof s !== 'object') return L;
  for (const [k, v] of Object.entries(s.known ?? {})) if (v === 1 || v === 2) L.known[+k] = v;
  L.cleared = Array.isArray(s.cleared) ? s.cleared.filter(Number.isFinite) : []; return L;
}
