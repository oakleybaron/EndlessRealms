// game/lookouts.ts — the high points in play (world/lookouts.ts): at a tower's foot you can climb it, and from its top
// climb down again (the use button: game/acts.ts); reaching the top of a tower or a hill's
// cairn, you look out: the lairs within sight show signs of themselves (question marks on the map, game/lore.ts). How
// far you see grows with how high you stand over the land round, and with your scouting. A high point you've looked
// out from is marked on the map (ui/lairs.ts). Rules only.
import { lookoutsSoFar, lookoutsNear, lookoutLayout, LOOK_NAMES, LOOKOUT } from '../world/lookouts';
import { anchorsIn } from '../world/roads';
import { placeName } from '../world/names';
import type { Lookout } from '../world/lookouts';
import { STAND } from '../world/chunk';
import { walkAt } from '../world/stream';
import { dX } from '../world/shape';
import { P } from './player';
import { lore, lookOut, scoutReach } from './lore';
import { gainXp } from './hero';
import { actSource, ACT } from './acts';
import { ruinTop } from './sorcery';

/** how near a tower's wall you can climb it; how near a cairn counts as the top; how far you see: a base, and so much
 *  for each unit you stand over the land round; XP for the first look from each */
export const LOOK = { REACH: 1.8, CAIRN: 4.5, SIGHT: 220, PER: 16, XP: 8 };
export interface Act { o: Lookout; act: 'climb' | 'down'; label: string }
const the = (o: Lookout) => `the ${LOOK_NAMES[o.kind].toLowerCase()}`;

/** the high points with something built near you (a little at a time: lookoutsSoFar) */
function near(): { o: Lookout; d: number; top: number; door: [number, number] | null; a: number }[] {
  const R = 30, { looks } = lookoutsSoFar(P.x - R, P.y - R, P.x + R, P.y + R, 2), out = [];
  for (const o of looks) { const L = lookoutLayout(o), hs = L?.houses[0]; if (!hs) continue;
    const dx = dX(o.x - P.x), dy = o.y - P.y, a = o.kind === 'hill' ? 0 : LOOKOUT.HALF[o.kind];
    // a tower: from its wall (the nearer of its square's edges), its door a step out from its +U face
    const u = -(dx * Math.cos(hs.rot) + dy * Math.sin(hs.rot)), v = -(-dx * Math.sin(hs.rot) + dy * Math.cos(hs.rot)), d = Math.max(Math.abs(u) - a, Math.abs(v) - a, 0);
    out.push({ o, d: a ? d : Math.hypot(dx, dy), a, top: hs.h + (o.kind === 'watch' ? STAND.WATCH : o.kind === 'ruin' ? STAND.RUIN : 0),
      door: a ? [o.x + Math.cos(hs.rot) * (a + 1.3), o.y + Math.sin(hs.rot) * (a + 1.3)] : null }); }
  return out;
}
/** what you could do here: climb a tower you stand at the foot of, or climb down the one you stand on */
export function lookoutAct(): Act | null {
  if (P.fly) return null;
  for (const n of near()) { if (!n.a) continue;
    if (n.d === 0 && P.z > n.top - 1) return { o: n.o, act: 'down', label: `Climb down` };
    if (n.d < LOOK.REACH && P.z < n.top - 2) return { o: n.o, act: 'climb', label: `Climb ${the(n.o)}` }; }
  return null;
}
actSource(ACT.LOOKOUT, () => { const a = lookoutAct(); return a && { label: a.label, run: () => doLookout(a) }; });
/** do it: up onto the top (and look out), or down to its door */
export function doLookout(a: Act) {
  const n = near().find(n => n.o.id === a.o.id); if (!n) return;
  const [x, y] = a.act === 'climb' ? [a.o.x, a.o.y] : n.door!, z = walkAt(x, y); if (z === null) return;
  P.x = x; P.y = y; P.z = z; P.vx = P.vy = P.vz = 0; P.ground = true;
}
let on = 0;
/** each frame in first person: at the top of a high point (once each time you get there), you look out */
export function tickLookouts() {
  if (P.fly) return; let at: Lookout | null = null;
  for (const n of near()) if (n.a ? n.d === 0 && P.z > n.top - 1 : n.d < LOOK.CAIRN) at = n.o;
  if (!at) { on = 0; return; } if (on === at.id) return; on = at.id;
  if (at.kind === 'ruin') ruinTop(at.id, at.x, at.y); // (a relic in the rubble: game/sorcery.ts)
  const L = lore(), first = !L.looked.includes(at.id), r = LOOK.SIGHT + at.over * LOOK.PER + scoutReach(), o0 = at;
  // what else is in sight: the places (the nearest named), and the other high points (marked on your map: the next ones to make for)
  const dist = (x: number, y: number) => Math.hypot(dX(x - o0.x), y - o0.y);
  const names = anchorsIn(o0.x - r, o0.y - r, o0.x + r, o0.y + r, 1).filter(a => dist(a.x, a.y) < r).sort((a, b) => dist(a.x, a.y) - dist(b.x, b.y)).slice(0, 3).map(a => placeName(a.id, a.tier));
  const tops = lookoutsNear(o0.x - r, o0.y - r, o0.x + r, o0.y + r).filter(o => o.id !== o0.id && dist(o.x, o.y) < r && lookoutLayout(o));
  for (const o of tops) if (!L.seen.includes(o.id)) L.seen.push(o.id);
  const list = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
  lookOut(o0.x, o0.y, r, the(o0), [names.length ? `you see ${list(names)}` : '', tops.length ? `${tops.length} more high point${tops.length > 1 ? 's' : ''} (marked on your map)` : ''].filter(Boolean).join(', and '));
  if (first) { L.looked.push(at.id); gainXp(LOOK.XP, `the view from ${the(at)}`); }
}
