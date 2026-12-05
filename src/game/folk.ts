// game/folk.ts — the people you can talk to (docs/DESIGN.md, places to talk): who stands where in a settlement, when,
// and what they offer. Keepers stand at their buildings in their hours: a merchant of one trade behind each stall on
// the square, the smith at the smithy's door, the innkeeper at the inn's door with the notice board on the wall beside
// it, the stablemaster and the carter out in front of the inn (a coaching inn), the ferryman at the landward end of the
// pier, the priest at the church door. Anyone else out and about (world/people.ts puppets) will talk too: in a farm, a
// hamlet or a village they sell what their household has, find you a bed and tell you what work is going. Where
// everyone stands is a pure function of the settlement and the hour, like the puppets. The use button talks to whoever
// is nearest in front of you (ui/talk.ts: game/talk.ts's scripts). Rules only.
import { h32 } from '../core/noise';
import { dX, nearX } from '../world/shape';
import { nearSettlements } from '../world/settlements';
import { puppetsOf, poseAt, isWoman } from '../world/people';
import { personName } from '../world/names';
import { hourNow } from '../world/daytime';
import { P } from './player';
import { placeOf, TRADES } from './market';
import type { Place, Trade } from './market';
import { hasInn } from './rest';
import { hasStable } from './horse';
import { passages, ports } from './journey';
import { actSource, ACT } from './acts';
import { clock } from '../app/state';

export type Role = Trade | 'stablemaster' | 'carter' | 'ferryman' | 'priest';
/** what someone can do for you (ui/talk.ts: a script's actions): trade at their counter, the notices, a bed, the
 *  stable, carts, ships */
export type Offer = 'trade' | 'notices' | 'bed' | 'stable' | 'carts' | 'ships' | `do:${string}`;
/** each role: what folk call them, the hours they're at their post (from, to: the innkeeper always), what they offer */
export const ROLES: Record<Role, { title: string; hours: [number, number]; offers: Offer[] }> = {
  butcher: { title: 'butcher', hours: [7, 19], offers: ['trade'] }, baker: { title: 'baker', hours: [6, 17], offers: ['trade'] },
  clothier: { title: 'clothier', hours: [8, 19], offers: ['trade'] }, tanner: { title: 'tanner', hours: [7, 18], offers: ['trade'] },
  jeweller: { title: 'jeweller', hours: [9, 18], offers: ['trade'] }, pedlar: { title: 'pedlar', hours: [8, 20], offers: ['trade'] },
  smith: { title: 'smith', hours: [7, 19], offers: ['trade'] }, innkeeper: { title: 'innkeeper', hours: [0, 24], offers: ['trade', 'bed', 'notices'] },
  folk: { title: '', hours: [0, 24], offers: ['trade', 'bed', 'notices'] },
  stablemaster: { title: 'stablemaster', hours: [6, 21], offers: ['stable'] }, carter: { title: 'carter', hours: [6, 18], offers: ['carts'] },
  ferryman: { title: 'ferryman', hours: [6, 19], offers: ['ships'] }, priest: { title: 'priest', hours: [6, 21], offers: [] } };
/** the stalls' trades in turn round the square, by the place's size */
export const STALLS: Record<string, Trade[]> = { town: ['butcher', 'baker', 'clothier', 'tanner', 'pedlar'], city: ['butcher', 'baker', 'clothier', 'jeweller', 'tanner', 'pedlar'] };
/** how near counts as talking range, and how wide in front of you (radians either side); how far behind a stall's
 *  middle its keeper stands (a share of its depth); the board beside the inn's door (along the wall, at most; out from
 *  the wall, clear of the eaves); the
 *  stablemaster and the carter out in front of the inn (out, and to either side, a share of its width) */
export const FOLK = { REACH: 2.8, ARC: 1, STALL_BACK: .3, BOARD: 2, BOARD_OUT: .55, YARD_OUT: 2.2, YARD_SIDE: .75 };

/** someone you can talk to: who, their role, where they stand and which way they face, their look (render/cpu/
 *  sprites.js personSprite; their portrait from the same) and the place */
export interface Folk { id: number; role: Role; name: string; woman: boolean; look: number; x: number; y: number; yaw: number; place: Place; cold: boolean; /** a puppet (walking about), not a keeper */ about?: boolean;
  /** the floor they stand on where the ground isn't open (behind a stall's counter: the stall's floor) */ z?: number;
  /** someone in an event (game/events.ts): their script (src/talk/events.talk), what folk call them, what its choices
   *  do (/do:<name>), the use button's words; running (drawn walking), a bandit (drawn as one), unseen (a voice) */
  script?: string; title?: string; acts?: Offer[]; act?: string; moving?: boolean; bandit?: boolean; unseen?: boolean;
  /** walking up to you till this near; doesn't call out; marked over their head and on the compass (render/spells.ts,
   *  ui/compass.ts: someone with something to say, a thief to chase) */ approach?: number; quiet?: boolean; mark?: 'call' | 'thief' }
/** what folk call someone (their trade, or what an event says) */
export const titleOf = (f: Folk) => f.title ?? ROLES[f.role].title;
/** the people in an event now (game/events.ts fills it): about with everyone else */
export const extraFolk: Folk[] = [];
/** the notice board by an inn's door */
export interface Board { x: number; y: number; yaw: number; place: Place }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type St = any; type H = { x: number; y: number; a: number; b: number; rot: number; kind: number; role?: string; door?: boolean; h: number };
const KEEP = new Map<number, { keepers: Folk[]; board: Board | null }>();
/** a building's front (+V side) and which way it faces, out by o */
function front(h: H, o: number): [number, number, number] { const U = [Math.cos(h.rot), Math.sin(h.rot)], V = [-U[1], U[0]], B = h.kind === 4 ? h.a : h.b; return [h.x + V[0] * (B + o), h.y + V[1] * (B + o), Math.atan2(V[1], V[0])]; }
/** the keepers of a settlement and its notice board (cached) */
export function keepersOf(st: St): { keepers: Folk[]; board: Board | null } {
  let K = KEEP.get(st.id); if (K) return K; const place = placeOf(st), H = st.houses as H[], cold = !!(H[0] as { snow?: boolean })?.snow, keepers: Folk[] = [];
  const add = (role: Role, x: number, y: number, yaw: number, z?: number) => { const id = st.id * 1024 + 1023 - keepers.length, look = (h32(id, 0, 91) * 1e6) | 0, woman = isWoman(look);
    keepers.push({ id, role, name: personName(id, woman), woman, look, x, y, yaw, place, cold, z }); };
  // stalls: a merchant behind each counter, the trades in turn
  const trades = STALLS[st.tier]; if (trades) H.filter(h => h.kind === 8).forEach((h, k) => { const [, , yaw] = front(h, 0), U = [Math.cos(h.rot), Math.sin(h.rot)], V = [-U[1], U[0]];
    add(trades[k % trades.length], h.x - V[0] * h.b * FOLK.STALL_BACK, h.y - V[1] * h.b * FOLK.STALL_BACK, yaw, h.h); });
  for (const smithy of H.filter(h => h.role === 'smithy')) { const [x, y, yaw] = front(smithy, .7); add('smith', x, y, yaw); } // (every smithy has its smith)
  for (const church of H.filter(h => h.role === 'cathedral' || h.kind === 1)) { const [x, y, yaw] = front(church, .9); add('priest', x, y, yaw); }
  const inn = H.find(h => h.role === 'inn'); let board: Board | null = null;
  if (inn) { const [x, y, yaw] = front(inn, .7), U = [Math.cos(inn.rot), Math.sin(inn.rot)], s = Math.min(FOLK.BOARD, inn.a * .5); add('innkeeper', x, y, yaw);
    const [bx, by] = front(inn, FOLK.BOARD_OUT); board = { x: bx + U[0] * s, y: by + U[1] * s, yaw, place };
    const [ox, oy] = front(inn, FOLK.YARD_OUT), side = inn.a * FOLK.YARD_SIDE;
    if (hasStable(place)) { const sb = H.find(h => h.role === 'stables'); if (sb) { const [sx, sy, syaw] = front(sb, .8); add('stablemaster', sx, sy, syaw); } else add('stablemaster', ox - U[0] * side, oy - U[1] * side, yaw); }
    add('carter', ox + U[0] * side, oy + U[1] * side, yaw); }
  const pier = H.filter(h => h.kind === 11).sort((a, b) => Math.hypot(dX(a.x - st.x), a.y - st.y) - Math.hypot(dX(b.x - st.x), b.y - st.y))[0];
  if (pier) { const U = [Math.cos(pier.rot), Math.sin(pier.rot)], e = [1, -1].map(s => [pier.x + U[0] * s * (pier.a + .6), pier.y + U[1] * s * (pier.a + .6)])
    .sort((a, b) => Math.hypot(dX(a[0] - st.x), a[1] - st.y) - Math.hypot(dX(b[0] - st.x), b[1] - st.y))[0]; add('ferryman', e[0], e[1], Math.atan2(st.y - e[1], dX(st.x - e[0]))); }
  KEEP.set(st.id, K = { keepers, board }); return K;
}
/** whether someone is at their post at hour h */
export const atPost = (f: Folk, h = hourNow()) => { const [a, b] = ROLES[f.role].hours; return h >= a && h < b; };
/** what someone offers here (the stable only where there's one, carts where roads run on, ships from a port, a bed
 *  where there's an inn; folk in a town or a city don't sell, they send you to the stalls) */
export function offers(f: Folk): Offer[] {
  if (f.acts) return f.acts; const p = f.place, small = p.tier !== 'town' && p.tier !== 'city';
  return ROLES[f.role].offers.filter(o => o === 'stable' ? hasStable(p) : o === 'carts' ? passages(p).length > 0 : o === 'ships' ? ports(p).length > 0 : o === 'bed' ? hasInn(p) && (f.role === 'innkeeper' || !keepersOf(settled(p)).keepers.some(k => k.role === 'innkeeper'))
    : o === 'trade' && f.role === 'folk' ? small : o === 'notices' && f.role === 'folk' ? !keepersOf(settled(p)).board : true);
}
const ST = new Map<number, St>();
const settled = (p: Place): St => ST.get(p.id) ?? nearSettlements(p.x - 1, p.y - 1, p.x + 1, p.y + 1).find(s => s.id === p.id) ?? { id: p.id, houses: [] };
/** what the use button would talk to: the keeper at their post, the notice board, or someone out and about, nearest
 *  in front of you and in reach */
export type Talkable = { folk: Folk } | { board: Board };
/** everyone about within r of you now: keepers at their posts and folk out walking (as people you can talk to) */
export function folkAround(r: number): Folk[] {
  const h = hourNow(), t = clock.time, out: Folk[] = [];
  for (const st of nearSettlements(P.x - r, P.y - r, P.x + r, P.y + r)) { ST.set(st.id, st); const K = keepersOf(st), place = placeOf(st);
    for (const f of K.keepers) if (atPost(f, h) && Math.hypot(dX(f.x - P.x), f.y - P.y) < r) out.push(f);
    for (const q of puppetsOf(st)) { const ps = poseAt(q, t); if (!ps) continue; const x = nearX(ps.x, P.x); if (Math.hypot(x - P.x, ps.y - P.y) > r) continue; const woman = isWoman(q.look);
      out.push({ id: q.id, role: 'folk', name: personName(q.id, woman), woman, look: q.look, x, y: ps.y, yaw: Math.atan2(P.y - ps.y, P.x - x), place, cold: !!q.cold, about: true }); } }
  for (const f of extraFolk) if (!f.unseen && Math.hypot(dX(f.x - P.x), f.y - P.y) < r) out.push(f);
  return out;
}
export function talkableNear(): Talkable | null {
  const fx = Math.cos(P.yaw), fy = Math.sin(P.yaw); let best: Talkable | null = null, bd = FOLK.REACH;
  const consider = (x: number, y: number, mk: () => Talkable) => { const ox = dX(x - P.x), oy = y - P.y, d = Math.hypot(ox, oy); if (d > bd || (ox * fx + oy * fy) < Math.cos(FOLK.ARC) * d) return; bd = d; best = mk(); };
  for (const f of folkAround(FOLK.REACH + 1)) consider(f.x, f.y, () => ({ folk: f }));
  for (const st of nearSettlements(P.x - 12, P.y - 12, P.x + 12, P.y + 12)) { const b = keepersOf(st).board; if (b) consider(b.x, b.y, () => ({ board: b })); }
  return best;
}
/** the people out and about within r of (x, y) now: their puppets' ids and where they are */
export function aboutNear(x: number, y: number, r: number): { id: number; x: number; y: number }[] {
  const out: { id: number; x: number; y: number }[] = [], t = clock.time;
  for (const st of nearSettlements(x - r, y - r, x + r, y + r)) for (const q of puppetsOf(st)) { const ps = poseAt(q, t); if (ps && Math.hypot(dX(ps.x - x), ps.y - y) < r) out.push({ id: q.id, x: nearX(ps.x, x), y: ps.y }); }
  return out;
}
/** who you're talking to now (ui/talk.ts sets it; render/people.ts stands them still, facing you) */
export const talking: { folk: Folk | null } = { folk: null };
/** the use button: talk (ui/talk.ts sets the hooks) */
export const talkHooks: { folk?: (f: Folk) => void; board?: (b: Board) => void } = {};
actSource(ACT.MARKET, () => { const T = talkableNear(); if (!T || !talkHooks.folk) return null;
  if ('board' in T) return { label: 'Read the notice board', run: () => talkHooks.board!(T.board) };
  const f = T.folk, title = titleOf(f); return { label: f.act ?? `Talk to ${f.name}${title ? `, the ${title}` : ''}`, run: () => talkHooks.folk!(f) }; });
/** what a keeper's trade is (folk: their household's) */
export const tradeOf = (f: Folk): Trade => (f.role in TRADES ? f.role : 'folk') as Trade;
/** forgets the cached keepers (a new world) */
export function forgetKeepers() { KEEP.clear(); ST.clear(); }
