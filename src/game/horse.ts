// game/horse.ts — your horse (docs/DESIGN.md, horses): hired or bought at a town's or a city's stable (its market:
// ui/market.ts), ridden and left standing where you get down (the use button: game/acts.ts). Riding is quick (more
// on roads, much less in woods and marsh: game/ground.ts), you sit higher, and a bite meant for you mostly finds the
// horse. A hired horse is paid a day ahead and comes back to any stable for its deposit, less what's overdue. Lose it
// (killed, left too long, kept far past its day) and the stable it came from counts it against you: the deposit's
// gone, the rest of the horse's price is owed there, and that town thinks less of you (worse prices at its market
// until the debt's paid: its goodwill stays down). A horse of your own is simply gone. Rules only; saved with the game.
import { dX } from '../world/shape';
import { hoursNow } from '../world/daytime';
import { h32 } from '../core/noise';
import { P } from './player';
import { hero } from './hero';
import { game, changed } from './state';
import { heroEvents } from './hero';
import { actSource, ACT } from './acts';
import type { Place } from './market';

/** prices (gold): buying one, a hire's deposit and its day; what selling yours fetches; a horse's health; how much
 *  of a bite it takes; how much quicker it walks and gallops; how much higher you sit; how near to get up (and facing it, within FACING); left
 *  further than LEFT for LEFT_HOURS it wanders off; kept LATE days past its day the stable counts it stolen; the
 *  goodwill a lost hire costs its town; its coats */
export const STABLE = { BUY: 150, DEPOSIT: 40, DAY: 5, SELL: 60, HP: 80, TAKES: .65, PACE: 2, EYE: .95, REACH: 3, FACING: .9, LEFT: 500, LEFT_HOURS: 12, LATE: 3, GOODWILL: 25,
  COATS: [0x6e4a2e, 0x8a5a32, 0x4a3a30, 0xb8b0a0, 0x2e2a28] };
export interface Horse { x: number; y: number; yaw: number; hp: number; coat: number;
  /** hired: from which place (its id and name), the deposit, the hour it's paid to */ hired: { from: number; name: string; deposit: number; until: number } | null;
  /** hours it's been left far off */ away: number }
export interface Travel { horse: Horse | null; riding: boolean; /** gold owed to a place's stable */ owed: Record<number, number>;
  /** what a place thinks of you (game/standing.ts: 0 fine; less worse, more better: game/market.ts prices) */ goodwill: Record<number, number>;
  /** gold a place owes you for lairs cleared near it (game/standing.ts) */ bounty: Record<number, number> }
export function travel(): Travel { const g = game as unknown as { travel?: Travel }; const T = g.travel ??= { horse: null, riding: false, owed: {}, goodwill: {}, bounty: {} }; T.bounty ??= {}; return T; }
const tell = (t: string) => { for (const f of heroEvents) f(t, 'find'); };
export const goodwill = (id: number) => travel().goodwill[id] ?? 0;
export const hasStable = (p: Place) => p.tier === 'town' || p.tier === 'city';
export const horseNear = (r = 30) => { const H = travel().horse; return !!H && (travel().riding || Math.hypot(dX(H.x - P.x), H.y - P.y) < r); };

function newHorse(seed: number, hired: Horse['hired']): Horse {
  const a = P.yaw + Math.PI / 2; return { x: P.x + Math.cos(a) * 2.5, y: P.y + Math.sin(a) * 2.5, yaw: P.yaw, hp: STABLE.HP, coat: Math.floor(h32(seed, 3, 811) * STABLE.COATS.length), hired, away: 0 };
}
/** what the stable would do for you here: why not, or null if it can */
export function hire(p: Place): string | null {
  const T = travel(), h = hero(), cost = STABLE.DEPOSIT + STABLE.DAY; if (T.horse) return 'You have a horse already';
  if (T.owed[p.id]) return `Pay the ${T.owed[p.id]} gold you owe first`; if (h.gold < cost) return `You need ${cost} gold`;
  h.gold -= cost; T.horse = newHorse(p.id + Math.floor(hoursNow()), { from: p.id, name: p.name, deposit: STABLE.DEPOSIT, until: hoursNow() + 24 }); changed('hero'); return null;
}
export function buyHorse(p: Place): string | null {
  const T = travel(), h = hero(); if (T.horse) return 'You have a horse already'; if (h.gold < STABLE.BUY) return `You need ${STABLE.BUY} gold`;
  h.gold -= STABLE.BUY; T.horse = newHorse(p.id * 7 + Math.floor(hoursNow()), null); changed('hero'); return null;
}
/** what you'd get back for the horse here: a hire's deposit less any days overdue; your own, its price */
export function returnValue(): number { const H = travel().horse; if (!H) return 0; if (!H.hired) return STABLE.SELL;
  return H.hired.deposit - Math.max(0, Math.ceil((hoursNow() - H.hired.until) / 24)) * STABLE.DAY; }
/** gives the horse back (hired) or sells it (yours) at this stable */
export function giveBack(p: Place): string | null {
  const T = travel(), H = T.horse, h = hero(); if (!H || !horseNear()) return 'Your horse isn’t here';
  const v = returnValue(); if (v >= 0) h.gold += v; else if (H.hired) T.owed[p.id] = (T.owed[p.id] ?? 0) - v;
  T.horse = null; T.riding = false; changed('hero'); return null;
}
export function payOwed(p: Place): string | null {
  const T = travel(), h = hero(), n = T.owed[p.id] ?? 0; if (!n) return null; if (h.gold < n) return `You need ${n} gold`;
  h.gold -= n; delete T.owed[p.id]; T.goodwill[p.id] = Math.min(0, (T.goodwill[p.id] ?? 0) + STABLE.GOODWILL * .6); changed('hero'); return null;
}
/** the horse is lost: a hire is counted against you at its stable */
function lose(why: string) {
  const T = travel(), H = T.horse; if (!H) return; T.horse = null; T.riding = false;
  if (H.hired) { const n = STABLE.BUY - H.hired.deposit; T.owed[H.hired.from] = (T.owed[H.hired.from] ?? 0) + n; T.goodwill[H.hired.from] = (T.goodwill[H.hired.from] ?? 0) - STABLE.GOODWILL;
    tell(`${why} The stable in ${H.hired.name} keeps your deposit, and you owe it ${n} gold more.`); }
  else tell(`${why}`);
  changed('hero');
}
actSource(ACT.HORSE, () => {
  const T = travel(), H = T.horse; if (!H || P.fly) return null;
  if (T.riding) return { label: 'Get down', run: () => { T.riding = false; const a = P.yaw - Math.PI / 2; H.x = P.x; H.y = P.y; H.yaw = P.yaw; P.x += Math.cos(a) * 1.2; P.y += Math.sin(a) * 1.2; changed('hero'); } };
  const dx = dX(H.x - P.x), dy = H.y - P.y, d = Math.hypot(dx, dy); // (near it and facing it: beside it, the button is free for the rest)
  if (d < STABLE.REACH && (d < .8 || (dx * Math.cos(P.yaw) + dy * Math.sin(P.yaw)) / d > Math.cos(STABLE.FACING))) return { label: H.hired ? 'Ride the hired horse' : 'Ride your horse', run: () => { T.riding = true; P.x = H.x; P.y = H.y; P.yaw = H.yaw; changed('hero'); } };
  return null;
});
/** a bite meant for you: the horse takes most of it while you ride (game/combat.ts) */
export function horseTakes(dmg: number): number {
  const T = travel(), H = T.horse; if (!H || !T.riding) return dmg;
  H.hp -= dmg * STABLE.TAKES; if (H.hp <= 0) lose('Your horse is down, killed under you.');
  return dmg * (1 - STABLE.TAKES);
}
/** you were beaten: you come to on foot, wherever the horse is */
export function thrown() { travel().riding = false; }
let lastH = -1;
/** each frame in first person: a ridden horse goes where you go; one left far off too long wanders away; a hire kept
 *  far past its day is counted stolen */
export function tickHorse() {
  const T = travel(), H = T.horse, now = hoursNow(), dh = lastH < 0 ? 0 : Math.max(0, Math.min(1, now - lastH)); lastH = now;
  P.eyeUp = T.riding && H ? STABLE.EYE : 0;
  if (!H) { T.riding = false; return; }
  if (T.riding) { H.x = P.x; H.y = P.y; H.yaw = P.yaw; H.away = 0; H.hp = Math.min(STABLE.HP, H.hp + dh * 10); }
  else if (Math.hypot(dX(H.x - P.x), H.y - P.y) > STABLE.LEFT) { H.away += dh; if (H.away > STABLE.LEFT_HOURS) { lose('Your horse, left too long, has wandered off.'); return; } }
  else H.away = 0;
  if (H.hired && now > H.hired.until + STABLE.LATE * 24) lose(`You kept the hired horse too long: the stable counts it stolen.`);
}
/** reads saved travel (anything broken starts fresh) */
export function readTravel(o: unknown): Travel {
  const s = o as Partial<Travel> | null, T: Travel = { horse: null, riding: false, owed: {}, goodwill: {}, bounty: {} }; if (!s || typeof s !== 'object') return T;
  const num = (v: unknown) => Number.isFinite(v) ? Number(v) : 0, rec = (r: unknown) => Object.fromEntries(Object.entries(r && typeof r === 'object' ? r : {}).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [+k, +v]));
  const H = s.horse as Horse | null;
  if (H && typeof H === 'object') T.horse = { x: num(H.x), y: num(H.y), yaw: num(H.yaw), hp: Math.max(1, Math.min(STABLE.HP, num(H.hp) || STABLE.HP)), coat: Math.abs(Math.round(num(H.coat))) % STABLE.COATS.length,
    hired: H.hired && typeof H.hired === 'object' ? { from: num(H.hired.from), name: String(H.hired.name ?? 'the stable'), deposit: num(H.hired.deposit), until: num(H.hired.until) } : null, away: num(H.away) };
  T.riding = !!s.riding && !!T.horse; T.owed = rec(s.owed); T.goodwill = rec(s.goodwill); T.bounty = rec(s.bounty); return T;
}
