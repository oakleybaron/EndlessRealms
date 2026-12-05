// game/sorcery.ts — sorcery (docs/DESIGN.md, the tone): powers from relics and pacts, each use with its price, and
// corruption: one number on you that rises in stages (clean, marked, tainted, corrupt, sorcerer) and that the rest of
// the game reads: how strong your powers are (stronger the further you sink), how your hands and figure look
// (ui/hero.ts, ui/icons.ts), how places take you (game/market.ts). It creeps while you carry a hungry relic or hold a
// pact, but never unannounced: each stage is told. Open sorcery seen in a place costs you dearly there. The deeds are
// kept for the road back (later). Rules only; saved with the game.
import { dX } from '../world/shape';
import { hoursNow, advanceHours } from '../world/daytime';
import { lairsNear } from '../world/lairs';
import type { Lair } from '../world/lairs';
import { P } from './player';
import { hero, maxHp, heroEvents } from './hero';
import { def, makeItem } from './items';
import { addContainer, containers } from './loot';
import { lookOut } from './lore';
import { aimAt, sorceryHit, fight, KINDS, creatures } from './combat';
import type { Creature } from './combat';
import { groundAt } from '../world/stream';
import { placeHere, placeOf } from './market';
import { nearSettlements } from '../world/settlements';
import { nudge } from './standing';
import { game, changed } from './state';
import { actSource, ACT } from './acts';
import { lairLayout } from '../world/lairs';

export type PowerId = 'bolt' | 'ward' | 'sight' | 'drain' | 'fear';
/** the powers: their names, what they do, what each use costs (corruption always; health, stamina or hours), how long
 *  before the next, and whether they show (open: seen in a place, it costs you there) */
export const POWERS: Record<PowerId, { name: string; does: string; cost: { corruption: number; hp?: number; stamina?: number; hours?: number; /** with the place you're in or nearest */ standing?: number }; cool: number; open: boolean }> = {
  bolt: { name: 'Witchfire', does: 'a bolt of black fire at what’s in front of you', cost: { corruption: 2.5, hp: 4 }, cool: 1.2, open: true },
  ward: { name: 'The black ward', does: 'for a while, most of a blow passes you by', cost: { corruption: 2, stamina: 25 }, cool: 12, open: true },
  sight: { name: 'The far eye', does: 'the lairs round you show themselves, further the higher you stand', cost: { corruption: 3.5, hours: 1 }, cool: 20, open: false },
  drain: { name: 'The red draught', does: 'draws the life out of what’s in front of you, into you', cost: { corruption: 3.5, stamina: 10 }, cool: 6, open: true },
  fear: { name: 'The dread', does: 'everything before you sees what you are, and runs', cost: { corruption: 3, standing: 3 }, cool: 15, open: true } };
/** what each patron gives besides the ward (the black ward comes with any pact); how far the draught reaches and how
 *  wide, how hard it draws and how much of it comes to you; the dread's reach, width, and how long they run (seconds,
 *  before strength); how much stronger each favour a patron owes you makes every power */
export const GIFTS: Record<string, PowerId> = { 'Ashvar, the hunger in the flame': 'bolt', 'Mother Below': 'sight', 'The Pale Rider': 'fear', 'Ninefold, who counts the dead': 'drain', 'The Antlered One': 'sight' };
export const DRAUGHT = { RANGE: 8, ARC: .5, DMG: 14, HEALS: .6 }, DREAD = { RANGE: 12, ARC: .9, RUN: 5 }, FAVOUR_K = .1;
/** the stages: where each begins, its name, and what you're told on reaching it */
export const STAGES: [number, string, string][] = [[0, 'Clean', ''], [8, 'Marked', 'Your hand aches with a cold that isn’t the weather.'], [25, 'Tainted', 'Your veins show dark at the wrist. People glance, then look away.'],
  [50, 'Corrupt', 'Folk step back from you now, and the dogs bark.'], [80, 'Sorcerer', 'The patron’s hunger feels like your own.']];
/** how much stronger a power is per point of corruption; how much a seen sorcery costs with a place; how near a
 *  place counts as watching; the patrons (by shrine) and a pact's first price and its hunger a game hour */
export const SORCERY = { STRONGER: 1 / 60, SEEN: 12, WATCH: 120,
  PATRONS: ['Ashvar, the hunger in the flame', 'Mother Below', 'The Pale Rider', 'Ninefold, who counts the dead', 'The Antlered One'], PACT: 10, PACT_HUNGER: .15 };
export interface Sorcery { corruption: number; /** pacts: the shrine (lair id) and its patron */ pacts: { shrine: number; patron: string }[];
  /** ruins whose relic you've taken */ relics: number[]; /** for the road back: what you did, where, when (hours) */ deeds: { kind: string; at: number; place?: number }[]; told: number;
  /** the favour each patron owes you (their demands met: game/patrons.ts) */ favour: Record<string, number> }
export function sorcery(): Sorcery { const g = game as unknown as { sorcery?: Sorcery }; const S = g.sorcery ??= { corruption: 0, pacts: [], relics: [], deeds: [], told: 0, favour: {} }; S.favour ??= {}; return S; }
const tell = (t: string, k: 'find' | 'level' = 'find') => { for (const f of heroEvents) f(t, k); };
export const stageOf = (c = sorcery().corruption) => STAGES.reduce((k, s, i) => c >= s[0] ? i : k, 0);
export const patronOf = (shrine: number) => SORCERY.PATRONS[Math.abs(shrine) % SORCERY.PATRONS.length];
/** the powers you have now: from the relics you carry, and from your pacts (a patron gives the ward and the far eye) */
export function powers(): PowerId[] {
  const out = new Set<PowerId>(), h = hero();
  for (const it of [...h.pack, ...Object.values(h.equip)]) { const p = it && def(it).power; if (p) out.add(p as PowerId); }
  for (const p of sorcery().pacts) { out.add('ward'); out.add(GIFTS[p.patron] ?? 'sight'); }
  return (['bolt', 'ward', 'sight', 'drain', 'fear'] as PowerId[]).filter(p => out.has(p));
}
/** corruption added (crossing into a new stage is told) */
export function corrupt(n: number) {
  const S = sorcery(); S.corruption = Math.max(0, Math.min(100, S.corruption + n)); const k = stageOf();
  if (k > S.told) { S.told = k; tell(`${STAGES[k][1]}. ${STAGES[k][2]}`, 'level'); } changed('hero');
}
const ready: Record<string, number> = {};
/** casts a power (t the clock): why not, or null if it was cast */
export function cast(p: PowerId, t: number): string | null {
  if (!powers().includes(p)) return 'You don’t have that power'; if ((ready[p] ?? 0) > t) return `${POWERS[p].name} isn’t ready`;
  const P0 = POWERS[p], c = P0.cost, h = hero(), S = sorcery(), k = 1 + S.corruption * SORCERY.STRONGER + Object.values(S.favour).reduce((a, b) => a + b, 0) * FAVOUR_K;
  if (c.stamina && h.stamina < c.stamina) return 'Too tired';
  const prey = p === 'bolt' ? aimAt(BOLT.RANGE, BOLT.ARC) : null; if (p === 'bolt' && !prey) return 'Nothing there to strike';
  if (prey) { const fx = Math.cos(P.yaw), fy = Math.sin(P.yaw); bolts.push({ x: P.x + fx * BOLT.FROM[0] - fy * BOLT.FROM[1], y: P.y + fy * BOLT.FROM[0] + fx * BOLT.FROM[1], z: P.z + BOLT.FROM[2], dx: fx, dy: fy, c: prey, dmg: BOLT.DMG * k, age: 0 }); }
  const drawn = p === 'drain' ? aimAt(DRAUGHT.RANGE, DRAUGHT.ARC) : null; if (p === 'drain' && !drawn) return 'Nothing there to draw from';
  const fled = p === 'fear' ? creatures.filter(c => { if (c.state === 'dead') return false; const dx = dX(c.x - P.x), dy = c.y - P.y, d = Math.hypot(dx, dy); return d < DREAD.RANGE && (dx * Math.cos(P.yaw) + dy * Math.sin(P.yaw)) > Math.cos(DREAD.ARC) * d; }) : [];
  if (p === 'fear' && !fled.length) return 'Nothing there to frighten';
  if (drawn) { const d0 = drawn.hp; sorceryHit(drawn, DRAUGHT.DMG * k, t, 'drain'); h.hp = Math.min(maxHp(h), h.hp + Math.max(0, d0 - Math.max(0, drawn.hp)) * DRAUGHT.HEALS); }
  for (const c of fled) { c.state = 'flee'; c.t = DREAD.RUN * k; }
  if (p === 'ward') fight.ward = 6 * k;
  if (p === 'sight') lookOut(P.x, P.y, 300 + Math.max(0, P.z) * 4 + S.corruption * 3, 'the far eye');
  if (c.hp) h.hp = Math.max(1, h.hp - c.hp); if (c.stamina) h.stamina -= c.stamina; if (c.hours) advanceHours(c.hours);
  if (c.standing) { const pl = placeHere() ?? placeNearest(); if (pl) { nudge(pl.id, -c.standing); if (!P0.open || !placeHere()) tell(`Word of it reaches ${pl.name}.`); } }
  ready[p] = t + P0.cool; corrupt(c.corruption); for (const f of castHooks) f(p, drawn ?? undefined);
  if (P0.open) { const pl = placeHere(); if (pl) { nudge(pl.id, -SORCERY.SEEN); S.deeds.push({ kind: 'seen', at: hoursNow(), place: pl.id }); tell(`They saw. In ${pl.name} they won’t forget it.`); } }
  changed('hero'); return null;
}
// ── witchfire in flight: a bolt leaves your hand and flies at what you aimed at, following it; it strikes when it
// reaches it (render/spells.ts draws it, its trail and where it lands)
/** how far it reaches and how wide it looks for a target (radians), how hard it hits (before corruption's strength),
 *  where it leaves from (ahead, right, up from your feet), how fast it flies, how long before it gives out, how near
 *  counts as there (units, seconds) */
export const BOLT = { RANGE: 14, ARC: .45, DMG: 18, FROM: [1.8, .35, 1.25], SPEED: 40, LIFE: 1, REACH: .5 };
export interface Bolt { x: number; y: number; z: number; /** which way it's flying */ dx: number; dy: number; c: Creature; dmg: number; age: number }
export const bolts: Bolt[] = [];
/** where a bolt landed (the views: black fire, a sound) */
export const landHooks: ((x: number, y: number, z: number) => void)[] = [];
/** each frame the fight runs (dt seconds, t the clock): bolts fly on, strike, or give out (their prey dead already) */
export function tickBolts(dt: number, t: number) {
  for (let i = bolts.length - 1; i >= 0; i--) { const b = bolts[i], c = b.c; b.age += dt;
    const tz = (groundAt(c.x, c.y) ?? P.z) + KINDS[c.kind].TALL * .6, dx = dX(c.x - b.x), dy = c.y - b.y, dz = tz - b.z, d = Math.hypot(dx, dy, dz), s = BOLT.SPEED * dt;
    const done = c.state === 'dead' || b.age > BOLT.LIFE, hit = !done && d <= s + BOLT.REACH;
    if (done || hit) { bolts.splice(i, 1); if (hit) { b.x += dx; b.y = c.y; b.z = tz; sorceryHit(c, b.dmg, t, 'witchfire'); } for (const f of landHooks) f(b.x, b.y, b.z); continue; }
    const h = Math.hypot(dx, dy) || 1; b.dx = dx / h; b.dy = dy / h; b.x += dx / d * s; b.y += dy / d * s; b.z += dz / d * s; }
}
/** the nearest settlement, as a place (word of what you did reaches it) */
function placeNearest() { const R = 1200; let best = null, bd = R; for (const st of nearSettlements(P.x - R, P.y - R, P.x + R, P.y + R)) { const d = Math.hypot(dX(st.x - P.x), st.y - P.y); if (d < bd) { bd = d; best = st; } } return best ? placeOf(best) : null; }
/** something cast (the views: a flash, a sound; the creature drawn from, for the draught) */
export const castHooks: ((p: PowerId, c?: Creature) => void)[] = [];
/** whether a place's people will deal with you at all (a corrupt one, unless they think well of you) */
export const shunned = (standing: number) => stageOf() >= 3 && standing < 10;

// ── pacts: at a shrine's altar the use button lets you kneel (ui/sorcery.ts asks); a pact gives its powers, costs a
// first price and feeds its patron from then on
export const pactHooks: { offer?: (shrine: Lair) => void; /** kneeling again: the patron's demand (game/patrons.ts) */ demand?: (shrine: Lair) => void } = {};
function altarNear(): Lair | null {
  for (const l of lairsNear(P.x - 12, P.y - 12, P.x + 12, P.y + 12)) { if (l.kind !== 'shrine') continue; const a = lairLayout(l)?.houses.find(h => h.kind === 24);
    if (a && Math.hypot(dX(a.x - P.x), a.y - P.y) < 2.6) return l; } return null;
}
actSource(ACT.LOOKOUT, () => { const l = altarNear(); if (!l || !pactHooks.offer) return null;
  if (sorcery().pacts.some(p => p.shrine === l.id)) return pactHooks.demand ? { label: `Kneel before ${patronOf(l.id)}`, run: () => pactHooks.demand!(l) } : null;
  return { label: 'Kneel at the altar', run: () => pactHooks.offer!(l) }; });
export function makePact(l: Lair) {
  const S = sorcery(); if (S.pacts.some(p => p.shrine === l.id)) return; const patron = patronOf(l.id);
  S.pacts.push({ shrine: l.id, patron }); S.deeds.push({ kind: 'pact', at: hoursNow() }); tell(`A pact with ${patron}. ${POWERS.ward.name} and ${POWERS[GIFTS[patron] ?? 'sight'].name.toLowerCase()} are yours.`, 'level'); corrupt(SORCERY.PACT);
}

// ── relics in the rubble of ruined towers (game/lookouts.ts calls this on reaching a ruin's top)
const RELICS = ['ember-brand', 'far-eye-stone'];
export function ruinTop(id: number, x: number, y: number) {
  const S = sorcery(); if (S.relics.includes(id) || containers.some(c => c.name === 'Something in the rubble')) return;
  const it = RELICS[Math.abs(id) % RELICS.length]; addContainer('bundle', 'Something in the rubble', x + .6, y + .4, [makeItem(it)]); relicAt = id;
}
let relicAt = 0, last = -1;
/** each frame (first person): a relic taken is told; relics carried and pacts held feed corruption by the hour */
export function tickSorcery() {
  const S = sorcery(), h = hero(), now = hoursNow(), dh = last < 0 ? 0 : Math.max(0, Math.min(2, now - last)); last = now;
  if (relicAt && h.pack.some(it => it && def(it).power)) { S.relics.push(relicAt); relicAt = 0; tell('It’s warm, and it wants to be used. (A power: see your sheet.)', 'level'); }
  let hunger = S.pacts.length * SORCERY.PACT_HUNGER; for (const it of [...h.pack, ...Object.values(h.equip)]) hunger += it ? def(it).hunger ?? 0 : 0;
  if (hunger && dh) corrupt(hunger * dh);
  void maxHp;
}
/** reads saved sorcery (anything broken starts clean) */
export function readSorcery(o: unknown): Sorcery {
  const s = o as Partial<Sorcery> | null, S: Sorcery = { corruption: 0, pacts: [], relics: [], deeds: [], told: 0, favour: {} }; if (!s || typeof s !== 'object') return S;
  S.corruption = Math.max(0, Math.min(100, Number(s.corruption) || 0)); S.told = stageOf(S.corruption);
  S.pacts = Array.isArray(s.pacts) ? s.pacts.filter(p => p && Number.isFinite(p.shrine)).map(p => ({ shrine: p.shrine, patron: String(p.patron) })) : [];
  S.relics = Array.isArray(s.relics) ? s.relics.filter(Number.isFinite) : []; S.deeds = Array.isArray(s.deeds) ? s.deeds.filter(d => d && typeof d.kind === 'string') : [];
  S.favour = {}; if (s.favour && typeof s.favour === 'object') for (const [k, v] of Object.entries(s.favour)) if (Number.isFinite(v)) S.favour[k] = Math.max(0, Math.min(20, v as number)); return S;
}
