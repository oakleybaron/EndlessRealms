// game/combat.ts — fighting in real time, first pass (docs/DESIGN.md, the adventure loop): wolves out in the wild,
// and your sword, shield and dodge. Rules only: positions, timers, hits, XP; render/people.ts draws the wolves and
// ui/hero.ts the sword, the bars and the messages. A wolf hunts in a pack: it closes in to a few strides off and holds
// there, crouches (the moment to block or dodge), lunges across the gap, staggers beside you for a moment (the moment
// to cut; longer if you blocked), bounds back out, and runs when it's badly hurt. The pack takes turns: one at a time
// comes in while the others circle further out. Your cut costs stamina and lands
// on the wolf in front of you; holding your shield up turns most of a bite at the cost of stamina; a dodge takes you
// out of the way. Beaten, you wake in the nearest settlement, poorer (the gold is gone with whoever beat you).
import { mulberry32 } from '../core/math';
import { dX } from '../world/shape';
import { walkAt, wadeAt } from '../world/stream';
import { nearSettlements } from '../world/settlements';
import { placeName } from '../world/names';
import { horseTakes, thrown } from './horse';
import { treeHit, P } from './player';
import { notePlace } from './journal';
import { hero, maxHp, maxStamina, strikeDamage, blockShare, armourShare, gainXp, useSkill, recover, discover, heroEvents } from './hero';
import { changed, game } from './state';
import { addContainer, containers, rolled, tickLoot } from './loot';
import { burden } from './pack';
import { hearRumours, tickLore } from './lore';
import { isNight } from '../world/daytime';
import { weather } from '../world/weather';
declare const __SHOWCASE__: boolean;

export type CreatureKind = 'wolf' | 'bandit' | 'goblin' | 'cultist' | 'dead';
/** what to call them: one, several, and the body left behind */
export const NAMES: Record<CreatureKind, [string, string, string]> = { wolf: ['a wolf', 'wolves', 'A dead wolf'], bandit: ['a bandit', 'bandits', 'A dead bandit'],
  goblin: ['a goblin', 'goblins', 'A dead goblin'], cultist: ['a cultist', 'cultists', 'A dead cultist'], dead: ['one of the dead', 'the dead', 'Bones and grave rags'] };
export type CreatureState = 'rest' | 'home' | 'prowl' | 'chase' | 'windup' | 'lunge' | 'stagger' | 'recover' | 'flee' | 'dead';
export interface Creature { id: number; kind: CreatureKind; x: number; y: number; yaw: number; hp: number; max: number; state: CreatureState;
  /** time left in this state; walk cycle; time since last hurt; its side when circling (±1) */
  t: number; anim: number; hurt: number; side: number;
  /** being knocked back (units a second; it eases off); where it stood at the last fight step (render/people.ts
   *  draws it between the two: game/combat.ts steps at a fixed rate) */
  kx?: number; ky?: number; px?: number; py?: number;
  /** where it lives (game/lairlife.ts): its lair, its spot there, how far from it it will follow you; a person's look */
  home?: { lair: number; x: number; y: number; leash: number }; look?: number;
  /** its last lunge fell short of you (it barely stumbles, and comes straight back) */ short?: boolean }
/** what happens in a fight, for the feel (render/fx.ts), the sound (audio/sound.ts) and the screen (ui/hero.ts): the
 *  rules don't know how anything looks or sounds. A hit's tier: 0 a plain cut, 1 a heavy one (it landed on a
 *  stumbling enemy: a punish), 2 a finisher (a kill). Directions are world vectors from you toward the other */
export type FightEvent =
  | { kind: 'swing'; heavy: boolean } | { kind: 'whiff' } | { kind: 'dodge' }
  | { kind: 'hit'; c: Creature; dmg: number; tier: 0 | 1 | 2; combo: number; dx: number; dy: number; /** what struck it, if not your blade */ src?: 'witchfire' | 'drain' }
  | { kind: 'block' | 'hurt'; c: Creature; dmg: number; dx: number; dy: number }
  | { kind: 'dodged' | 'windup' | 'lunge'; c: Creature };
export const fightEvents: ((e: FightEvent) => void)[] = [];
const emit = (e: FightEvent) => { for (const f of fightEvents) f(e); };
/** the player's quiet advantages (docs/DESIGN.md): your cut reaches a little further and wider than it looks, their
 *  bites a little less far; and the last part of your health (SLIVER of it) takes only SLIVER_K of the damage */
export const FAVOUR = { REACH: .25, ARC: .1, HURTBOX: .25, SLIVER: .2, SLIVER_K: .5,
  /** a cut or dodge pressed too soon comes out as soon as it can, this long after (seconds) */ BUFFER: .25,
  /** hits in a row without being hurt, each within this long of the last, make a combo */ COMBO_GAP: 3 };
/** a creature killed or gone for good (game/lairlife.ts counts a lair's people down with this) */
export const creatureEvents: ((c: Creature, what: 'dead' | 'fled') => void)[] = [];
/** you were beaten (game/lairlife.ts sends everyone home) */
export const beatenHooks: (() => void)[] = [];
export const creatures: Creature[] = [];

/** a wolf: health, speeds (units a second), how far it sees; it holds off this far from you (STANDOFF; the others
 *  circle at CIRCLE), crouches for WINDUP (creeping after you if you back off), lunges at where you'll be (for at most
 *  LUNGE seconds, stopping CLOSE to you), bites if you're within REACH, then stumbles there: longest when you blocked,
 *  a good while when you dodged, a moment when it bit you, hardly at all (WHIFF) when it simply fell short; then it
 *  bounds back out. Its bite, XP for a kill */
export const WOLF = { HP: 30, SPEED: 5.4, PROWL: 1.6, SIGHT: 30, STANDOFF: 4.2, CIRCLE: 6.5, WINDUP: .6, LUNGE: .45, LUNGE_SPEED: 12,
  CLOSE: 1.4, REACH: 2, STAGGER: .5, STAGGER_BLOCKED: .9, WHIFF: .15, BITE: 9, XP: 20,
  /** after a bite the next wolf waits this long before its turn */
  TURN_REST: .6,
  /** it runs below this share of its health (slower, hurt), and you get this much XP when it gets away */
  FLEE_AT: .15, FLEE_SPEED: .8, XP_FLED: 8,
  /** resting at its lair, how near you must come before it notices; what it leaves when killed (game/items.ts LOOT) */
  NOTICE: 22, LOOT: 'wolf',
  /** (the showcase's day and night) how much further it notices you by day and by night (under SLEEP it's asleep:
   *  coming running wakes it sooner, NIGHT.SLEEP_RUN), and whether it ranges round its home at night; how tall it
   *  stands (render/fx.ts, render/people.ts) */
  DAY: 1, NIGHT: 1.6, ROAM: true, TALL: .95 };
/** a bandit fights like a wolf with a sword: a few strides off, the sword raised (the tell), a step in and a cut,
 *  a stumble after (longer when you blocked it), back out. Tougher, harder hitting, rarely runs */
export const BANDIT: typeof WOLF = { HP: 45, SPEED: 5, PROWL: 1.4, SIGHT: 30, STANDOFF: 3.4, CIRCLE: 5.5, WINDUP: .75, LUNGE: .38, LUNGE_SPEED: 9,
  CLOSE: 1.4, REACH: 2.3, STAGGER: .55, STAGGER_BLOCKED: 1, WHIFF: .15, BITE: 12, XP: 35, TURN_REST: .5, FLEE_AT: .08, FLEE_SPEED: .9, XP_FLED: 15, NOTICE: 18, LOOT: 'bandit',
  DAY: 1, NIGHT: .3, ROAM: false, TALL: 1.75 };
/** goblins: small, quick and weak, many of them, quick to run; asleep in their holes by day, out by night */
export const GOBLIN: typeof WOLF = { ...BANDIT, HP: 22, SPEED: 5.8, PROWL: 1.8, STANDOFF: 3, CIRCLE: 5, WINDUP: .55, LUNGE: .34, LUNGE_SPEED: 10, REACH: 2, STAGGER: .6, BITE: 7, XP: 18,
  TURN_REST: .35, FLEE_AT: .3, XP_FLED: 8, NOTICE: 16, LOOT: 'goblin', DAY: .3, NIGHT: 1.4, ROAM: true, TALL: 1.3 };
/** cultists: like bandits, a little tougher and fiercer, and they don't run; awake at their rites by night */
export const CULTIST: typeof WOLF = { ...BANDIT, HP: 40, BITE: 13, XP: 40, FLEE_AT: 0, NOTICE: 20, LOOT: 'cultist', DAY: 1, NIGHT: 1.2 };
/** the dead: slow and tough, a long tell before each blow, never running; they walk only by night (game/lairlife.ts) */
export const DEAD: typeof WOLF = { ...BANDIT, HP: 60, SPEED: 3.6, PROWL: 1, STANDOFF: 2.8, CIRCLE: 4.5, WINDUP: 1, LUNGE: .4, LUNGE_SPEED: 7, STAGGER: .7, STAGGER_BLOCKED: 1.2, BITE: 15, XP: 50,
  FLEE_AT: 0, NOTICE: 18, LOOT: 'dead', DAY: 1, NIGHT: 1.3, ROAM: true };
export const KINDS: Record<CreatureKind, typeof WOLF> = { wolf: WOLF, bandit: BANDIT, goblin: GOBLIN, cultist: CULTIST, dead: DEAD };
/** asleep where it rests now (a camp by night, a warren by day: render/people.ts lays them down) */
export const asleep = (c: Creature) => { const K = KINDS[c.kind]; return c.state === 'rest' && (__SHOWCASE__ && isNight() ? K.NIGHT : K.DAY) < .5; };
/** (the showcase) by night (world/daytime.ts): a lair's night-walkers (wolves, goblins, the dead: their kind's ROAM)
 *  range ROAM units round it (ROAM_SPEED units a second); how far each notices you by day and night is its kind's DAY
 *  and NIGHT; one asleep (under .5: a camp by night, a warren by day) wakes sooner if you come running (SLEEP_RUN) */
export const NIGHT = { ROAM: 16, ROAM_SPEED: 1.2, SLEEP_RUN: .75 };
/** in full rain (world/weather.ts) a resting creature notices you this much less far */
export const RAIN_HIDES = .3;
/** your actions: a cut (how long, its cost, reach, how wide), the shield (stamina a blocked bite costs), a dodge */
/** a creature's half-width: your cut reaches its near side, not its middle */
const BODY = .4;
export const MOVES = { STRIKE_T: .38, STRIKE_HIT: .16, STRIKE_COST: 12, STRIKE_REST: .5, REACH: 2.2, ARC: .9, BLOCK_COST: 8, DODGE_T: .26, DODGE_DIST: 3.8, DODGE_COST: 18 };
/** how often the dice are re-rolled (seconds); a pack's size when none is asked for; wolves this far off are gone */
export const WILD = { CHECK: 10, PACK: [2, 3] as [number, number], FAR: 90 };

/** what you're doing: swing (time left), cooldown, blocking, dodge (time left, which way), last time hurt */
export const fight = { swing: 0, hit: false, cooldown: 0, blocking: false, dodge: 0, dx: 0, dy: 0, hurt: 0, since: 99,
  /** a cut or dodge waiting to come out (and which way), and for how much longer; hits in a row, time since the last */
  queued: null as null | { what: 'strike' | 'dodge'; dir: number; t: number }, combo: 0, comboT: 99,
  /** sorcery's ward: seconds left (game/sorcery.ts) */ ward: 0 };
/** how much of a blow gets through the ward */
export const WARD_LETS = .25;
let rng = mulberry32(1), nextCheck = 0, nextId = 1, nextLook = 0, packRest = 0;
const pv = { x: 0, y: 0 }, last = { x: 0, y: 0 };

const toPlayer = (c: Creature) => { const dx = dX(P.x - c.x), dy = P.y - c.y; return { dx, dy, d: Math.hypot(dx, dy) }; };
const ground = (x: number, y: number) => { const g = walkAt(x, y); return g !== null && wadeAt(x, y) < .3 && !treeHit(x, y); };

/** a pack of wolves out of sight ahead of you (the showcase calls this too). The ground there may not be made yet (just
 *  dropped in): the ones that can't stand anywhere yet wait, and come as soon as it is (for half a minute at most). */
export function spawnPack(n = WILD.PACK[0] + Math.floor(rng() * (WILD.PACK[1] - WILD.PACK[0] + 1)), dist = 34) { waiting = { n, dist, left: 30 }; place(); }
let waiting: { n: number; dist: number; left: number } | null = null;
function place() {
  if (!waiting) return; const w = waiting, a0 = P.yaw + (rng() - .5) * 1.6;
  for (; w.n > 0; w.n--) { let ok = false;
    for (let k = 0; k < 12 && !ok; k++) { const a = a0 + (rng() - .5) * .8, r = w.dist + rng() * 8, x = P.x + Math.cos(a) * r, y = P.y + Math.sin(a) * r;
      if (!ground(x, y)) continue; ok = true;
      creatures.push({ id: nextId++, kind: 'wolf', x, y, yaw: a + Math.PI, hp: WOLF.HP, max: WOLF.HP, state: 'prowl', t: rng() * 2, anim: rng() * 4, hurt: 9, side: rng() < .5 ? -1 : 1 }); }
    if (!ok) return; }
  waiting = null;
}
/** a creature that lives somewhere (game/lairlife.ts): resting at home until it notices you */
export function addCreature(kind: CreatureKind, x: number, y: number, yaw: number, home: Creature['home'], look?: number) {
  const K = KINDS[kind], c: Creature = { id: nextId++, kind, x, y, yaw, hp: K.HP, max: K.HP, state: 'rest', t: 0, anim: rng() * 4, hurt: 9, side: rng() < .5 ? -1 : 1, home, look };
  creatures.push(c); return c;
}
/** no wolves now, and none waiting to come */
export function clearCreatures() { creatures.length = 0; waiting = null; }

/** a cut with your sword (pressed too soon, it waits a moment and comes out as soon as it can) */
export function strike(fromQueue = false) {
  const h = hero(); if (fight.blocking || h.stamina < MOVES.STRIKE_COST) return;
  if (fight.cooldown > 0 || fight.dodge > 0) { if (!fromQueue) fight.queued = { what: 'strike', dir: 0, t: FAVOUR.BUFFER }; return; }
  h.stamina -= MOVES.STRIKE_COST; fight.swing = MOVES.STRIKE_T; fight.hit = false; fight.cooldown = MOVES.STRIKE_REST; fight.queued = null;
  const t = target(); emit({ kind: 'swing', heavy: !!t && t.state === 'stagger' });
}
/** who a cut would land on: the nearest living creature within reach (and a little more) in front */
function target(): Creature | null {
  const fx = Math.cos(P.yaw), fy = Math.sin(P.yaw);let best: Creature | null = null, bd = 1e9;
  for (const c of creatures) { if (c.state === 'dead') continue; const { dx, dy, d } = toPlayer(c); if (d > MOVES.REACH + FAVOUR.REACH + BODY) continue;
    const cos = -(dx * fx + dy * fy) / (d || 1); if (cos < Math.cos(MOVES.ARC + FAVOUR.ARC)) continue; if (d < bd) { bd = d; best = c; } }
  return best;
}
export function setBlock(on: boolean) { fight.blocking = on && fight.dodge <= 0; }
/** a dodge: -1 left, 1 right, 0 back */
export function dodge(dir: number, fromQueue = false) {
  const h = hero(); if (h.stamina < MOVES.DODGE_COST) return;
  if (fight.dodge > 0 || fight.swing > 0) { if (!fromQueue) fight.queued = { what: 'dodge', dir, t: FAVOUR.BUFFER }; return; }
  h.stamina -= MOVES.DODGE_COST; fight.dodge = MOVES.DODGE_T; fight.blocking = false; fight.queued = null; emit({ kind: 'dodge' });
  const fx = Math.cos(P.yaw), fy = Math.sin(P.yaw); fight.dx = dir ? -fy * dir : -fx; fight.dy = dir ? fx * dir : -fy;
}

/** the creatures of a lair turn on you together (one of them hurt, or you seen) */
function alarm(c: Creature) { if (c.home) for (const o of creatures) if (o.home?.lair === c.home.lair && (o.state === 'rest' || o.state === 'home')) o.state = 'chase'; if (c.state === 'rest' || c.state === 'home') c.state = 'chase'; }
/** the cut lands: on the nearest living creature within reach in front; it's knocked back (further for a heavy cut)
 *  and its pack turns on you. A crouching wolf still lunges: it's committed; block or dodge it, then cut while it
 *  stumbles */
function land(t: number) {
  const best = target(); if (!best) { emit({ kind: 'whiff' }); return; }
  const h = hero(), heavy = best.state === 'stagger', dmg = strikeDamage(h) * (.85 + rng() * .3) * (heavy ? 1.25 : 1);
  useSkill('swordplay', t, 1.5); hitCreature(best, dmg, heavy, t);
}
/** sorcery's aim (game/sorcery.ts): the nearest living creature within range and arc in front, if any */
export function aimAt(range: number, arc: number): Creature | null {
  const fx = Math.cos(P.yaw), fy = Math.sin(P.yaw); let best: Creature | null = null, bd = 1e9;
  for (const c of creatures) { if (c.state === 'dead') continue; const { dx, dy, d } = toPlayer(c); if (d > range) continue; if (-(dx * fx + dy * fy) / (d || 1) < Math.cos(arc)) continue; if (d < bd) { bd = d; best = c; } }
  return best;
}
/** a creature struck by sorcery (game/sorcery.ts: witchfire, when its bolt lands); src tells the views what struck it */
export function sorceryHit(c: Creature, dmg: number, t: number, src: 'witchfire' | 'drain') { if (c.state !== 'dead') hitCreature(c, dmg, c.state === 'stagger', t, src); }
/** a creature hit for dmg: knocked back, told, killed (its body to search) or sent running */
function hitCreature(best: Creature, dmg: number, heavy: boolean, t: number, src?: 'witchfire' | 'drain') {
  const K = KINDS[best.kind]; best.hp -= dmg; best.hurt = 0; alarm(best);
  fight.combo = fight.comboT < FAVOUR.COMBO_GAP ? fight.combo + 1 : 1; fight.comboT = 0;
  const { dx, dy, d } = toPlayer(best), kill = best.hp <= 0, push = kill ? 7 : heavy ? 5 : 3.2;
  best.kx = -dx / (d || 1) * push; best.ky = -dy / (d || 1) * push;
  emit({ kind: 'hit', c: best, dmg, tier: kill ? 2 : heavy ? 1 : 0, combo: fight.combo, dx: -dx / (d || 1), dy: -dy / (d || 1), src });
  if (kill) { best.state = 'dead'; gainXp(K.XP, NAMES[best.kind][0]); addContainer('corpse', NAMES[best.kind][2], best.x, best.y, rolled(K.LOOT, best.id * 7919 + Math.floor(t)), best.id);
    for (const f of creatureEvents) f(best, 'dead'); }
  else if (best.hp < best.max * K.FLEE_AT && best.state !== 'flee') { best.state = 'flee'; best.t = 8; }
}
/** damage taken: the last SLIVER of your health takes it at SLIVER_K (it lasts longer than it looks) */
function harm(dmg: number) {
  const h = hero(), T = maxHp(h) * FAVOUR.SLIVER, above = Math.max(0, Math.min(dmg, h.hp - T)), taken = above + (dmg - above) * FAVOUR.SLIVER_K;
  h.hp -= taken; return taken;
}
/** a bite reaches you: dodged, blocked or taken */
function bitten(c: Creature, t: number): 'dodged' | 'blocked' | 'hit' {
  if (fight.dodge > 0 || P.fly) { emit({ kind: 'dodged', c }); return 'dodged'; } // (out of the way; flying, out of reach)
  const h = hero(), fx = Math.cos(P.yaw), fy = Math.sin(P.yaw), { dx, dy, d } = toPlayer(c), facing = -(dx * fx + dy * fy) / (d || 1) > Math.cos(1.1);
  let dmg = KINDS[c.kind].BITE * (.8 + rng() * .4) * (fight.ward > 0 ? WARD_LETS : 1); // (sorcery's ward: game/sorcery.ts)
  const blocked = fight.blocking && facing && h.stamina >= MOVES.BLOCK_COST;
  if (blocked) { h.stamina -= MOVES.BLOCK_COST; dmg *= 1 - blockShare(h); useSkill('block', t, 1.5); }
  dmg = harm(horseTakes(dmg) * (1 - armourShare(h))); fight.hurt = .35; // (on a horse, the horse takes most of it) fight.since = 0; if (!blocked) fight.combo = 0;
  emit({ kind: blocked ? 'block' : 'hurt', c, dmg, dx: -dx / (d || 1), dy: -dy / (d || 1) });
  if (h.hp <= 0) beaten(c);
  return blocked ? 'blocked' : 'hit';
}
/** beaten: you wake in the nearest settlement, at half health, a quarter of your gold gone */
function beaten(by: Creature) {
  const h = hero(), lost = Math.floor(h.gold * .25); h.gold -= lost; h.hp = maxHp(h) * .5; h.stamina = maxStamina(h);
  h.beaten.push({ at: game.playTime, by: by.kind, gold: lost }); for (const f of beatenHooks) f(); clearCreatures(); thrown();
  for (const r of [400, 1200, 3000]) { const sts = nearSettlements(P.x - r, P.y - r, P.x + r, P.y + r).filter(s => s.tier !== 'farm');
    if (!sts.length) continue; const st = sts.sort((a, b) => Math.hypot(dX(a.x - P.x), a.y - P.y) - Math.hypot(dX(b.x - P.x), b.y - P.y))[0];
    P.x = st.x + 3; P.y = st.y + 3; P.z = walkAt(P.x, P.y) ?? P.z; P.vz = 0; break; }
  for (const f of heroEvents) f(`You were beaten by ${NAMES[by.kind][1]}. You wake somewhere safe${lost ? `, ${lost} gold lighter` : ''}.`, 'level');
  changed('hero');
}

/** one step of the fight (dt seconds, t the clock), in first person only */
export function updateCombat(dt: number, t: number) {
  const h = hero();fight.since += dt;P.burden = burden(h);tickLoot();
  // how you're moving (a lunge leads you by it); and in a fight you step back slower than you walk on (game/player.js)
  if (dt > 0) { const vx = dX(P.x - last.x) / dt, vy = (P.y - last.y) / dt, k = Math.min(1, dt * 8); if (Math.hypot(vx, vy) < 20) { pv.x += (vx - pv.x) * k; pv.y += (vy - pv.y) * k; } }
  last.x = P.x; last.y = P.y; P.guard = inFight();
  // your moves
  if (fight.cooldown > 0) fight.cooldown -= dt;
  fight.comboT += dt; if (fight.comboT > FAVOUR.COMBO_GAP) fight.combo = 0;
  if (fight.queued && (fight.queued.t -= dt) <= 0) fight.queued = null;
  if (fight.queued) { const q = fight.queued; if (q.what === 'strike') strike(true); else dodge(q.dir, true); }
  if (fight.swing > 0) { fight.swing -= dt; if (!fight.hit && MOVES.STRIKE_T - fight.swing >= MOVES.STRIKE_HIT) { fight.hit = true; land(t); } }
  if (fight.dodge > 0) { const step = MOVES.DODGE_DIST / MOVES.DODGE_T * Math.min(dt, fight.dodge); fight.dodge -= dt;
    const nx = P.x + fight.dx * step, ny = P.y + fight.dy * step, g = walkAt(nx, ny); if (g !== null && g - P.z < .7 && !treeHit(nx, ny)) { P.x = nx; P.y = ny; } }
  if (fight.blocking && h.stamina <= 0) fight.blocking = false;
  if (fight.hurt > 0) fight.hurt -= dt; if (fight.ward > 0) fight.ward -= dt;
  recover(dt, fight.since < 6 || creatures.some(c => c.state !== 'dead' && c.state !== 'flee'));
  if (waiting && (waiting.left -= dt) > 0) place(); else waiting = null;
  // (the dice for what happens next; wolves no longer come out of nowhere: they live in dens, world/lairs.ts)
  if (t >= nextCheck) { nextCheck = t + WILD.CHECK; rng = mulberry32((game.seed ^ Math.floor(t * 1000)) >>> 0); }
  // places found: any settlement you walk into
  if (t >= nextLook) { nextLook = t + 1;
    for (const st of nearSettlements(P.x - 60, P.y - 60, P.x + 60, P.y + 60)) if (Math.hypot(dX(st.x - P.x), st.y - P.y) < Math.max(40, (st.ext ?? 80) * .5)) {
      const name = st.tier === 'city' ? (st.city?.type === 'capital' ? 'a capital city' : `a ${st.city?.type ?? 'walled'} city`) : `a ${st.tier}`;
      if (discover(st.id, st.tier, !!st.city && st.city.type === 'capital', `${placeName(st.id, st.tier)}, ${name}`)) { hearRumours(st.x, st.y, st.tier, placeName(st.id, st.tier)); notePlace(st.id, placeName(st.id, st.tier), name, st.x, st.y); } } }
  tickLore(t);
  // the wolves
  for (let i = creatures.length - 1; i >= 0; i--) { const c = creatures[i]; if (!c) continue; // (a bite that beats you clears them all)
    c.px = c.x; c.py = c.y; // (where it was: the renderers draw it between this and where it ends up)
    // knocked back: it slides away and the push eases off
    if (c.kx || c.ky) { const nx = c.x + c.kx! * dt, ny = c.y + c.ky! * dt; if (ground(nx, ny)) { c.x = nx; c.y = ny; } const f = Math.exp(-dt * 9); c.kx! *= f; c.ky! *= f; if (Math.hypot(c.kx!, c.ky!) < .1) c.kx = c.ky = 0; }
    const { dx, dy, d } = toPlayer(c);c.hurt += dt;c.t -= dt;
    if (c.state === 'dead') { if (!containers.some(k => k.creature === c.id)) creatures.splice(i, 1); continue; } // (it lies there until searched)
    const K = KINDS[c.kind];
    if (d > WILD.FAR && !c.home) { if (c.state === 'flee') { gainXp(K.XP_FLED, `${NAMES[c.kind][0]} driven off`); for (const f of creatureEvents) f(c, 'fled'); } creatures.splice(i, 1); continue; }
    const face = Math.atan2(dy, dx), hd = c.home ? Math.hypot(dX(c.home.x - c.x), c.home.y - c.y) : 0;let speed = 0, dir = face;
    // a lair's creature won't follow you far from home: back it goes (and rests there until it sees you again)
    if (c.home && hd > c.home.leash && d > 8 && c.state !== 'flee' && c.state !== 'home') c.state = 'home';
    switch (c.state) {
      case 'rest': { dir = c.yaw; const night = __SHOWCASE__ && isNight(), k = night ? K.NIGHT : K.DAY; // (the showcase: by night wolves range round their den, bandits sleep)
        if (night && K.ROAM && c.home) { const a = t * NIGHT.ROAM_SPEED / NIGHT.ROAM + c.id * 2.3, tx = c.home.x + Math.cos(a) * NIGHT.ROAM - c.x, ty = c.home.y + Math.sin(a) * NIGHT.ROAM - c.y;
          if (Math.hypot(tx, ty) > 1) { speed = K.PROWL; dir = Math.atan2(ty, tx); } }
        if (d < K.NOTICE * (k < .5 && P.running ? NIGHT.SLEEP_RUN : k) * (1 - RAIN_HIDES * weather.rain)) alarm(c); break; } // (rain hides you a little)
      case 'home': { const hx = dX(c.home!.x - c.x), hy = c.home!.y - c.y; speed = K.SPEED * .6; dir = Math.atan2(hy, hx); if (Math.hypot(hx, hy) < 1.5) { c.state = 'rest'; c.yaw = face; } break; }
      case 'prowl': speed = K.PROWL; dir = face + Math.sin(t * .5 + c.id * 2.1) * 1.1; if (d < K.SIGHT) c.state = 'chase'; break; // (drifting your way)
      case 'chase': { // closing in from a side to a few strides off; if another has its turn, circling further out
        const wait = t < packRest || creatures.some(o => o !== c && (o.state === 'windup' || o.state === 'lunge' || o.state === 'stagger')), want = wait ? K.CIRCLE : K.STANDOFF;
        if (d > want + .4) { speed = K.SPEED; dir = face + c.side * Math.min(.5, 8 / Math.max(d, 1)); }
        else if (d < want - 1) { speed = K.PROWL * 2; dir = face + Math.PI + c.side * .5; } // (you came closer: it gives ground)
        else if (wait) { speed = K.PROWL * 1.2; dir = face + c.side * Math.PI * .5; }
        if (!wait && d <= K.STANDOFF + .4) { c.state = 'windup'; c.t = K.WINDUP; emit({ kind: 'windup', c }); } break; }
      case 'windup': dir = face; if (d > K.STANDOFF) speed = Math.min(K.SPEED * .75, (d - K.STANDOFF) * 4); // (backing off doesn't shake it)
        if (c.t <= 0) { c.state = 'lunge'; c.t = K.LUNGE; emit({ kind: 'lunge', c }); const lead = Math.min(.4, Math.max(0, d - K.CLOSE) / K.LUNGE_SPEED); // aimed where you'll be
          c.yaw = Math.atan2(dy + pv.y * lead, dx + pv.x * lead); } break;
      case 'lunge': { speed = d > K.CLOSE ? K.LUNGE_SPEED : 0; // it holds its line, turning only a little after you (a dodge still takes you out of it)
        let da = face - c.yaw; da -= Math.PI * 2 * Math.round(da / (Math.PI * 2)); c.yaw += Math.max(-2 * dt, Math.min(2 * dt, da)); dir = c.yaw;
        if (c.t <= 0 || d <= K.CLOSE) { const how = d < K.REACH - FAVOUR.HURTBOX ? bitten(c, t) : 'short'; if (!creatures.length) break;
          c.state = 'stagger'; c.t = how === 'blocked' ? K.STAGGER_BLOCKED : how === 'dodged' ? K.STAGGER : how === 'hit' ? K.STAGGER * .5 : K.WHIFF; c.side = -c.side; c.short = how === 'short'; }
        break; }
      case 'stagger': dir = face; if (c.t <= 0) { packRest = t + K.TURN_REST; if (c.short) c.state = 'chase'; else { c.state = 'recover'; c.t = 1.5; } } break; // (beside you: the moment to cut)
      case 'recover': speed = K.SPEED; dir = face + Math.PI + c.side * .5; if (d >= K.STANDOFF || c.t <= 0) c.state = 'chase'; break; // (bounding back out)
      case 'flee': speed = K.SPEED * K.FLEE_SPEED; dir = face + Math.PI; if (c.t <= 0) { gainXp(K.XP_FLED, `${NAMES[c.kind][0]} driven off`); for (const f of creatureEvents) f(c, 'fled'); creatures.splice(i, 1); continue; } break;
    }
    c.yaw = c.state === 'lunge' || (c.state === 'rest' && speed === 0) ? c.yaw : dir;
    // a step that way, or round a tree or a rock (turning a little, then more); not into you, not through each other
    if (speed > 0) for (const turn of [0, .7, -.7, 1.4, -1.4]) { const a = dir + turn * c.side, nx = c.x + Math.cos(a) * speed * dt, ny = c.y + Math.sin(a) * speed * dt;
      if (Math.hypot(dX(P.x - nx), P.y - ny) < K.CLOSE - .2) break;
      if (creatures.some(o => o !== c && o.state !== 'dead' && Math.hypot(o.x - nx, o.y - ny) < .9 && Math.hypot(o.x - c.x, o.y - c.y) > Math.hypot(o.x - nx, o.y - ny))) continue;
      if (ground(nx, ny)) { c.x = nx; c.y = ny; c.anim += speed * dt; if (turn && c.state !== 'lunge') c.yaw = a; break; } }
  }
}
/** whether there's a fight on (the UI shows the sword) */
export const inFight = () => creatures.some(c => c.state !== 'dead' && c.state !== 'flee' && c.state !== 'prowl' && c.state !== 'rest' && c.state !== 'home') || fight.since < 4;
