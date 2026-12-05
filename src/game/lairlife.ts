// game/lairlife.ts — the people of the lairs (world/lairs.ts: wolves in dens, bandits in camps, goblins in warrens,
// cultists at shrines, the dead in barrows, who come out only by night): as you come near a
// lair (WAKE) its living members are there, resting at home (game/combat.ts 'rest': they notice you, or turn on you
// together when one is hurt; they won't follow you far from home), and its stash waits (a camp's chest, the bones in a
// den); walk away (SLEEP) and they're simply home again. Kill or drive off the last of them and the lair is cleared
// (game/lore.ts, saved): cleared stays cleared, for now. How many are left lives only as long as the session.
import { lairsNearBudget, lairLayout, LAIR_NAMES } from '../world/lairs';
import type { Lair, LairKind } from '../world/lairs';
import { isNight } from '../world/daytime';
import { dX } from '../world/shape';
import { h32 } from '../core/noise';
import { P } from './player';
import { creatures, creatureEvents, addCreature, beatenHooks } from './combat';
import type { CreatureKind } from './combat';
import { addContainer, containers, rolled } from './loot';
import type { Container, ContainerKind } from './loot';
import { cleared, clear } from './lore';
import { gainXp, heroEvents } from './hero';
import { lairCleared } from './standing';

/** how near a lair wakes and how far it sleeps; how often to look; members by danger; XP for clearing one */
export const LIFE = { WAKE: 150, SLEEP: 230, CHECK: .5, XP: { den: 15, camp: 40, warren: 45, shrine: 60, barrow: 70 } as Record<string, number> };
/** each kind of lair: who lives there, how many more than a den's, its stash (a container's kind and name, its loot
 *  table: game/items.ts LOOT), and what's said when it's cleared */
const PEOPLE: Record<LairKind, { kind: CreatureKind; more: number; stash: [ContainerKind, string, string]; done: string }> = {
  den: { kind: 'wolf', more: 0, stash: ['remains', 'Bones in the den', 'den'], done: 'The wolf den is quiet now' },
  camp: { kind: 'bandit', more: 0, stash: ['chest', 'The bandits’ stash', 'stash'], done: 'The bandit camp is broken' },
  warren: { kind: 'goblin', more: 2, stash: ['chest', 'The goblins’ hoard', 'hoard'], done: 'The goblin warren is empty now' },
  shrine: { kind: 'cultist', more: 0, stash: ['chest', 'Offerings at the altar', 'offerings'], done: 'The shrine is broken' },
  barrow: { kind: 'dead', more: -1, stash: ['chest', 'Grave goods', 'grave'], done: 'The barrow’s dead are laid to rest' } };
interface State { lair: Lair; alive: number; awake: boolean; stash: Container | null }
const states = new Map<number, State>();
const BANDIT_LOOKS = Array.from({ length: 16 }, (_, k) => 101 + k * 257);
const members = (l: Lair) => Math.max(1, 2 + Math.floor(l.danger / 2) + (h32(l.id, 7, 409) < .3 ? 1 : 0) + PEOPLE[l.kind].more);

creatureEvents.push(c => {
  if (!c.home) return; const s = states.get(c.home.lair); if (!s || s.alive <= 0) return;
  if (--s.alive > 0) return; clear(s.lair); lairCleared(s.lair);
  for (const f of heroEvents) f(PEOPLE[s.lair.kind].done, 'level');
  gainXp(LIFE.XP[s.lair.kind] ?? 10, `a ${LAIR_NAMES[s.lair.kind].toLowerCase()} cleared`);
});

function wake(s: State) {
  const l = s.lair, L = lairLayout(l); if (!L) return; s.awake = true;
  const W = PEOPLE[l.kind]; if (!s.stash && L.stash) s.stash = addContainer(W.stash[0], W.stash[1], L.stash[0], L.stash[1], rolled(W.stash[2], l.id));
  else if (s.stash && !containers.includes(s.stash)) containers.push(s.stash);
  for (let i = 0; i < s.alive; i++) { const [x, y] = L.spawn[i % L.spawn.length], face = Math.atan2(l.y - y, dX(l.x - x)) + (l.kind === 'den' ? Math.PI : 0);
    addCreature(W.kind, x, y, face, { lair: l.id, x, y, leash: l.r + 40 }, W.kind === 'bandit' ? BANDIT_LOOKS[(l.id * 31 + i * 7) & 15] : (l.id * 31 + i * 7) & 7); } // (sixteen faces for bandits, eight for the rest: each look is a set of sprites to keep)
}
function sleep(s: State) {
  s.awake = false;
  for (let i = creatures.length - 1; i >= 0; i--) { const c = creatures[i]; if (c.home?.lair === s.lair.id && c.state !== 'dead') creatures.splice(i, 1); }
}
let next = 0;
/** each frame in first person: lairs near you wake, far ones sleep */
export function tickLairs(t: number) {
  if (t < next) return; next = t + LIFE.CHECK;
  const R = LIFE.SLEEP, near = lairsNearBudget(P.x - R, P.y - R, P.x + R, P.y + R, 4); if (!near) return;
  for (const l of near) { const out = l.kind !== 'barrow' || isNight(); // (the dead keep to the barrow by day: it sleeps)
    let s = states.get(l.id); if (!s) { s = { lair: l, alive: cleared(l) ? 0 : members(l), awake: false, stash: null }; states.set(l.id, s); }
    if (s.awake && !out) sleep(s);
    else if (!s.awake && out && Math.hypot(dX(l.x - P.x), l.y - P.y) < LIFE.WAKE && lairLayout(l)) wake(s); }
  for (const s of states.values()) if (s.awake && Math.hypot(dX(s.lair.x - P.x), s.lair.y - P.y) > LIFE.SLEEP) sleep(s);
}
/** everyone home (you were beaten and woke elsewhere) */
export function sleepAll() { for (const s of states.values()) if (s.awake) sleep(s); }
beatenHooks.push(sleepAll);
