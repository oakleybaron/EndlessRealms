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
import { treeHit, P } from './player';
import { hero, maxHp, maxStamina, strikeDamage, blockShare, armourShare, gainXp, useSkill, recover, discover, heroEvents } from './hero';
import { changed, game } from './state';
import { addContainer, containers, rolled, tickLoot } from './loot';
import { burden } from './pack';

/** what to call them: one, several */
export const NAMES = { wolf: ['a wolf', 'wolves'] } as const;
export type CreatureState = 'prowl' | 'chase' | 'windup' | 'lunge' | 'stagger' | 'recover' | 'flee' | 'dead';
export interface Creature { id: number; kind: 'wolf'; x: number; y: number; yaw: number; hp: number; max: number; state: CreatureState;
  /** time left in this state; walk cycle; time since last hurt; its side when circling (±1) */
  t: number; anim: number; hurt: number; side: number }
export const creatures: Creature[] = [];

/** a wolf: health, speeds (units a second), how far it sees; it holds off this far from you (STANDOFF; the others
 *  circle at CIRCLE), crouches for WINDUP, lunges across the gap (at most LUNGE seconds, stopping CLOSE to you), bites
 *  if you're within REACH, staggers there (longer when you blocked), then bounds back out; its bite, XP for a kill */
export const WOLF = { HP: 30, SPEED: 5.4, PROWL: 1.6, SIGHT: 30, STANDOFF: 4.2, CIRCLE: 6.5, WINDUP: .6, LUNGE: .32, LUNGE_SPEED: 12,
  CLOSE: 1.4, REACH: 2, STAGGER: .5, STAGGER_BLOCKED: .9, BITE: 9, XP: 20,
  /** after a bite the next wolf waits this long before its turn */
  TURN_REST: .6,
  /** it runs below this share of its health (slower, hurt), and you get this much XP when it gets away */
  FLEE_AT: .15, FLEE_SPEED: .8, XP_FLED: 8 };
/** your actions: a cut (how long, its cost, reach, how wide), the shield (stamina a blocked bite costs), a dodge */
export const MOVES = { STRIKE_T: .38, STRIKE_HIT: .16, STRIKE_COST: 12, STRIKE_REST: .5, REACH: 2.5, ARC: .9, BLOCK_COST: 8, DODGE_T: .26, DODGE_DIST: 3.8, DODGE_COST: 18 };
/** the wild: no settlement this near; how often a pack may come (a chance per check, every CHECK seconds, none for
 *  AFTER seconds after the last), how many; wolves this far off are gone */
export const WILD = { CLEAR: 240, CHECK: 10, CHANCE: .12, AFTER: 60, PACK: [2, 3] as [number, number], FAR: 90 };

/** what you're doing: swing (time left), cooldown, blocking, dodge (time left, which way), last time hurt */
export const fight = { swing: 0, hit: false, cooldown: 0, blocking: false, dodge: 0, dx: 0, dy: 0, hurt: 0, since: 99 };
let rng = mulberry32(1), nextCheck = 0, nextId = 1, nextLook = 0, packRest = 0, lastPack = -1e9;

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
/** no wolves now, and none waiting to come */
export function clearCreatures() { creatures.length = 0; waiting = null; }

/** a cut with your sword */
export function strike() {
  const h = hero(); if (fight.cooldown > 0 || fight.dodge > 0 || fight.blocking || h.stamina < MOVES.STRIKE_COST) return;
  h.stamina -= MOVES.STRIKE_COST; fight.swing = MOVES.STRIKE_T; fight.hit = false; fight.cooldown = MOVES.STRIKE_REST;
}
export function setBlock(on: boolean) { fight.blocking = on && fight.dodge <= 0; }
/** a dodge: -1 left, 1 right, 0 back */
export function dodge(dir: number) {
  const h = hero(); if (fight.dodge > 0 || h.stamina < MOVES.DODGE_COST) return;
  h.stamina -= MOVES.DODGE_COST; fight.dodge = MOVES.DODGE_T; fight.blocking = false;
  const fx = Math.cos(P.yaw), fy = Math.sin(P.yaw); fight.dx = dir ? -fy * dir : -fx; fight.dy = dir ? fx * dir : -fy;
}

/** the cut lands: on the nearest living wolf within reach in front */
function land(t: number) {
  const fx = Math.cos(P.yaw), fy = Math.sin(P.yaw);let best: Creature | null = null, bd = 1e9;
  for (const c of creatures) { if (c.state === 'dead') continue; const { dx, dy, d } = toPlayer(c); if (d > MOVES.REACH + .6) continue;
    const cos = -(dx * fx + dy * fy) / (d || 1); if (cos < Math.cos(MOVES.ARC)) continue; if (d < bd) { bd = d; best = c; } }
  if (!best) return;
  const h = hero(), dmg = strikeDamage(h) * (.85 + rng() * .3); best.hp -= dmg; best.hurt = 0; useSkill('swordplay', t, 1.5);
  // knocked back a little (a crouching wolf still lunges: it's committed; block or dodge it, then cut while it recovers)
  const { dx, dy, d } = toPlayer(best); const nx = best.x - dx / (d || 1) * .7, ny = best.y - dy / (d || 1) * .7; if (ground(nx, ny)) { best.x = nx; best.y = ny; }
  if (best.hp <= 0) { best.state = 'dead'; gainXp(WOLF.XP, 'a wolf'); addContainer('corpse', 'A dead wolf', best.x, best.y, rolled('wolf', best.id * 7919 + Math.floor(t)), best.id); }
  else if (best.hp < best.max * WOLF.FLEE_AT && best.state !== 'flee') { best.state = 'flee'; best.t = 8; }
}
/** a bite reaches you: dodged, blocked (true) or taken */
function bitten(c: Creature, t: number) {
  if (fight.dodge > 0 || P.fly) return false; // (out of the way; flying, out of reach)
  const h = hero(), fx = Math.cos(P.yaw), fy = Math.sin(P.yaw), { dx, dy, d } = toPlayer(c), facing = -(dx * fx + dy * fy) / (d || 1) > Math.cos(1.1);
  let dmg = WOLF.BITE * (.8 + rng() * .4);
  const blocked = fight.blocking && facing && h.stamina >= MOVES.BLOCK_COST;
  if (blocked) { h.stamina -= MOVES.BLOCK_COST; dmg *= 1 - blockShare(h); useSkill('block', t, 1.5); }
  dmg *= 1 - armourShare(h); h.hp -= dmg; fight.hurt = .35; fight.since = 0;
  for (const f of heroEvents) f(`-${Math.round(dmg)}`, 'hurt');
  if (h.hp <= 0) beaten(c);
  return blocked;
}
/** beaten: you wake in the nearest settlement, at half health, a quarter of your gold gone */
function beaten(by: Creature) {
  const h = hero(), lost = Math.floor(h.gold * .25); h.gold -= lost; h.hp = maxHp(h) * .5; h.stamina = maxStamina(h);
  h.beaten.push({ at: game.playTime, by: by.kind, gold: lost }); clearCreatures();
  for (const r of [400, 1200, 3000]) { const sts = nearSettlements(P.x - r, P.y - r, P.x + r, P.y + r).filter(s => s.tier !== 'farm');
    if (!sts.length) continue; const st = sts.sort((a, b) => Math.hypot(dX(a.x - P.x), a.y - P.y) - Math.hypot(dX(b.x - P.x), b.y - P.y))[0];
    P.x = st.x + 3; P.y = st.y + 3; P.z = walkAt(P.x, P.y) ?? P.z; P.vz = 0; break; }
  for (const f of heroEvents) f(`You were beaten by ${NAMES[by.kind][1]}. You wake somewhere safe${lost ? `, ${lost} gold lighter` : ''}.`, 'level');
  changed('hero');
}

/** one step of the fight (dt seconds, t the clock), in first person only */
export function updateCombat(dt: number, t: number) {
  const h = hero();fight.since += dt;P.burden = burden(h);tickLoot();
  // your moves
  if (fight.cooldown > 0) fight.cooldown -= dt;
  if (fight.swing > 0) { fight.swing -= dt; if (!fight.hit && MOVES.STRIKE_T - fight.swing >= MOVES.STRIKE_HIT) { fight.hit = true; land(t); } }
  if (fight.dodge > 0) { const step = MOVES.DODGE_DIST / MOVES.DODGE_T * Math.min(dt, fight.dodge); fight.dodge -= dt;
    const nx = P.x + fight.dx * step, ny = P.y + fight.dy * step, g = walkAt(nx, ny); if (g !== null && g - P.z < .7 && !treeHit(nx, ny)) { P.x = nx; P.y = ny; } }
  if (fight.blocking && h.stamina <= 0) fight.blocking = false;
  if (fight.hurt > 0) fight.hurt -= dt;
  recover(dt, fight.since < 6 || creatures.some(c => c.state !== 'dead' && c.state !== 'flee'));
  if (waiting && (waiting.left -= dt) > 0) place(); else waiting = null;
  // the wild: now and then a pack, far from any settlement
  if (t >= nextCheck) { nextCheck = t + WILD.CHECK; rng = mulberry32((game.seed ^ Math.floor(t * 1000)) >>> 0);
    if (!P.fly && !waiting && t - lastPack > WILD.AFTER && !creatures.some(c => c.state !== 'dead') && !nearSettlements(P.x - WILD.CLEAR, P.y - WILD.CLEAR, P.x + WILD.CLEAR, P.y + WILD.CLEAR).length && rng() < WILD.CHANCE) { spawnPack(); lastPack = t; } }
  // places found: any settlement you walk into
  if (t >= nextLook) { nextLook = t + 1;
    for (const st of nearSettlements(P.x - 60, P.y - 60, P.x + 60, P.y + 60)) if (Math.hypot(dX(st.x - P.x), st.y - P.y) < Math.max(40, (st.ext ?? 80) * .5))
      discover(st.id, st.tier, !!st.city && st.city.type === 'capital', st.tier === 'city' ? (st.city?.type === 'capital' ? 'a capital city' : `a ${st.city?.type ?? 'walled'} city`) : `a ${st.tier}`); }
  // the wolves
  for (let i = creatures.length - 1; i >= 0; i--) { const c = creatures[i]; if (!c) continue; // (a bite that beats you clears them all)
    const { dx, dy, d } = toPlayer(c);c.hurt += dt;c.t -= dt;
    if (c.state === 'dead') { if (!containers.some(k => k.creature === c.id)) creatures.splice(i, 1); continue; } // (it lies there until searched)
    if (d > WILD.FAR) { if (c.state === 'flee') gainXp(WOLF.XP_FLED, 'a wolf driven off'); creatures.splice(i, 1); continue; }
    const face = Math.atan2(dy, dx);let speed = 0, dir = face;
    switch (c.state) {
      case 'prowl': speed = WOLF.PROWL; dir = face + Math.sin(t * .5 + c.id * 2.1) * 1.1; if (d < WOLF.SIGHT) c.state = 'chase'; break; // (drifting your way)
      case 'chase': { // closing in from a side to a few strides off; if another has its turn, circling further out
        const wait = t < packRest || creatures.some(o => o !== c && (o.state === 'windup' || o.state === 'lunge' || o.state === 'stagger')), want = wait ? WOLF.CIRCLE : WOLF.STANDOFF;
        if (d > want + .4) { speed = WOLF.SPEED; dir = face + c.side * Math.min(.5, 8 / Math.max(d, 1)); }
        else if (d < want - 1) { speed = WOLF.PROWL * 2; dir = face + Math.PI + c.side * .5; } // (you came closer: it gives ground)
        else if (wait) { speed = WOLF.PROWL * 1.2; dir = face + c.side * Math.PI * .5; }
        if (!wait && d <= WOLF.STANDOFF + .4) { c.state = 'windup'; c.t = WOLF.WINDUP; } break; }
      case 'windup': dir = face; if (c.t <= 0) { c.state = 'lunge'; c.t = WOLF.LUNGE; } break;
      case 'lunge': speed = d > WOLF.CLOSE ? WOLF.LUNGE_SPEED : 0; dir = c.yaw;
        if (c.t <= 0 || d <= WOLF.CLOSE) { const blocked = d < WOLF.REACH && bitten(c, t); if (!creatures.length) break;
          c.state = 'stagger'; c.t = blocked ? WOLF.STAGGER_BLOCKED : WOLF.STAGGER; c.side = -c.side; } break;
      case 'stagger': dir = face; if (c.t <= 0) { c.state = 'recover'; c.t = 1.5; packRest = t + WOLF.TURN_REST; } break; // (beside you: the moment to cut)
      case 'recover': speed = WOLF.SPEED; dir = face + Math.PI + c.side * .5; if (d >= WOLF.STANDOFF || c.t <= 0) c.state = 'chase'; break; // (bounding back out)
      case 'flee': speed = WOLF.SPEED * WOLF.FLEE_SPEED; dir = face + Math.PI; if (c.t <= 0) { gainXp(WOLF.XP_FLED, 'a wolf driven off'); creatures.splice(i, 1); continue; } break;
    }
    c.yaw = c.state === 'lunge' ? c.yaw : dir;
    // a step that way, or round a tree or a rock (turning a little, then more); not into you, not through each other
    if (speed > 0) for (const turn of [0, .7, -.7, 1.4, -1.4]) { const a = dir + turn * c.side, nx = c.x + Math.cos(a) * speed * dt, ny = c.y + Math.sin(a) * speed * dt;
      if (Math.hypot(dX(P.x - nx), P.y - ny) < WOLF.CLOSE - .2) break;
      if (creatures.some(o => o !== c && o.state !== 'dead' && Math.hypot(o.x - nx, o.y - ny) < .9 && Math.hypot(o.x - c.x, o.y - c.y) > Math.hypot(o.x - nx, o.y - ny))) continue;
      if (ground(nx, ny)) { c.x = nx; c.y = ny; c.anim += speed * dt; if (turn && c.state !== 'lunge') c.yaw = a; break; } }
  }
}
/** whether there's a fight on (the UI shows the sword) */
export const inFight = () => creatures.some(c => c.state !== 'dead' && c.state !== 'flee' && c.state !== 'prowl') || fight.since < 4;
