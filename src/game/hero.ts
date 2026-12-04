// game/hero.ts — the adventurer (docs/DESIGN.md, the adventure loop): four core stats, nine skills, level and XP,
// health and stamina, gold, what you wear and carry (game/items.ts; moving things about is game/pack.ts) and the
// places found. Rules only (no DOM, no renderer), saved with the game.
// Levels come from XP (kills and discoveries) and give points to spend on stats; skills grow only by use, through
// one hook (useSkill), damped so that repeating one cheap action over and over teaches little.
import { game, changed } from './state';
import { EQUIP_SLOTS, ITEMS, makeItem, power, def } from './items';
import type { EquipSlot, Item } from './items';

export const STATS = ['might', 'finesse', 'grit', 'wits'] as const;
export type Stat = typeof STATS[number];
/** each skill and the stat behind it (its group: fighting, exploring, sneaking, talking) */
export const SKILLS = {
  swordplay: 'might', block: 'grit', archery: 'finesse',
  survival: 'grit', scouting: 'wits',
  stealth: 'finesse', lockpicking: 'finesse',
  persuasion: 'wits', haggling: 'wits',
} as const;
export type Skill = keyof typeof SKILLS;
export const SKILL_GROUPS: [string, Skill[]][] = [['Fighting', ['swordplay', 'block', 'archery']], ['Exploring', ['survival', 'scouting']], ['Sneaking', ['stealth', 'lockpicking']], ['Talking', ['persuasion', 'haggling']]];
export const STAT_NAMES: Record<Stat, string> = { might: 'Might', finesse: 'Finesse', grit: 'Grit', wits: 'Wits' };
export const STAT_NOTES: Record<Stat, string> = { might: 'how hard you hit', finesse: 'quickness and a light hand', grit: 'health, stamina, taking a blow', wits: 'noticing, talking, learning' };

export interface Hero {
  name: string; level: number; xp: number; /** stat points not yet spent */ points: number;
  stats: Record<Stat, number>;
  skills: Record<Skill, { level: number; xp: number; last: number }>;
  hp: number; stamina: number; gold: number;
  /** what you wear, and your pack's squares (empty ones null; as many as packSlots, game/pack.ts) */
  equip: Partial<Record<EquipSlot, Item>>; pack: (Item | null)[];
  /** places found (settlement ids), and when you were last beaten: where, by what, what it took */
  found: number[]; beaten: { at: number; by: string; gold: number }[];
}

/** the numbers in one table: XP for things, the level curve, points a level, derived values */
export const HERO = {
  START_STAT: 3, POINTS_PER_LEVEL: 2,
  /** XP for finding a place, by its size; a capital more */
  FIND: { farm: 2, hamlet: 5, village: 15, town: 40, city: 90 } as Record<string, number>, FIND_CAPITAL: 60,
  /** a skill's XP for a use, before damping; how soon after the last use a use counts in full (seconds) */
  SKILL_USE: 1, SKILL_REST: 1.2,
};
export const xpToLevel = (level: number) => Math.round(100 * Math.pow(level, 1.5));
export const skillXpToLevel = (level: number) => Math.round(8 * Math.pow(level + 1, 1.4));
/** a stat with what you wear (a named find's blessing) */
export const stat = (h: Hero, k: Stat) => h.stats[k] + EQUIP_SLOTS.reduce((s, sl) => { const it = h.equip[sl]; return s + (it ? def(it).bonus?.[k] ?? 0 : 0); }, 0);
export const maxHp = (h: Hero) => 40 + stat(h, 'grit') * 10 + h.level * 4;
export const maxStamina = (h: Hero) => 40 + stat(h, 'grit') * 5 + stat(h, 'finesse') * 5;
/** damage of a cut: the weapon (bare fists 4), might, swordplay */
export const strikeDamage = (h: Hero) => (h.equip.weapon ? power(h.equip.weapon, 'damage') : 4) * (1 + stat(h, 'might') * .08) * (1 + h.skills.swordplay.level * .04);
/** share of a blow kept off by your shield (a sword alone turns less), block skill, grit */
export const blockShare = (h: Hero) => Math.min(.9, (h.equip.offhand ? power(h.equip.offhand, 'block') : .3) + h.skills.block.level * .025 + stat(h, 'grit') * .01);
/** protection from everything you wear */
export const protection = (h: Hero) => EQUIP_SLOTS.reduce((s, sl) => { const it = h.equip[sl]; return s + (it ? power(it, 'protection') : 0); }, 0);
/** share of a blow your armour takes */
export const armourShare = (h: Hero) => Math.min(.6, protection(h) * .045);

export function newHero(): Hero {
  const S = HERO.START_STAT, skills = {} as Hero['skills'];
  for (const k of Object.keys(SKILLS) as Skill[]) skills[k] = { level: 0, xp: 0, last: -1e9 };
  const h: Hero = { name: 'Wanderer', level: 1, xp: 0, points: 0, stats: { might: S, finesse: S, grit: S, wits: S }, skills, hp: 0, stamina: 0, gold: 20,
    equip: { ...START_GEAR() }, pack: [makeItem('bread', 1, 3)], found: [], beaten: [] };
  fitPack(h); h.hp = maxHp(h); h.stamina = maxStamina(h); return h;
}
/** what a wanderer sets out with: a crude sword, a plain shield and jack, worn boots, a cloak, a belt and a satchel */
const START_GEAR = (): Partial<Record<EquipSlot, Item>> => ({ weapon: makeItem('arming-sword', 0), offhand: makeItem('round-shield'), body: makeItem('padded-jack'),
  feet: makeItem('boots', 0), cloak: makeItem('travelling-cloak'), belt: makeItem('leather-belt'), back: makeItem('satchel') });
/** pack squares: a few in your pockets, more from a belt's pouches and the bag on your back */
export const PACK = { POCKETS: 6, CARRY: 20, CARRY_MIGHT: 4, CARRY_GRIT: 2, HEAVY: 1, OVER: 1.5 };
export const packSlots = (h: Hero) => PACK.POCKETS + (h.equip.belt ? def(h.equip.belt).slots ?? 0 : 0) + (h.equip.back ? def(h.equip.back).slots ?? 0 : 0);
/** the pack has packSlots squares: empty ones added, and when it shrinks the items in the lost squares move into free
 *  ones (game/pack.ts never lets it shrink below what you carry) */
export function fitPack(h: Hero) {
  const n = packSlots(h); while (h.pack.length < n) h.pack.push(null);
  if (h.pack.length > n) { const cut = h.pack.slice(n).filter(Boolean) as Item[]; h.pack = h.pack.slice(0, n);
    for (const it of cut) { const i = h.pack.indexOf(null); if (i >= 0) h.pack[i] = it; else h.pack.push(it); } }
}
/** the live hero (in the game state; made the first time it's asked for) */
export function hero(): Hero { const g = game as unknown as { hero?: Hero }; if (!g.hero) g.hero = newHero(); return g.hero; }

/** someone to tell about progress (ui/hero.ts shows it) */
export const heroEvents: ((text: string, kind: 'xp' | 'level' | 'skill' | 'find' | 'hurt') => void)[] = [];
const tell = (text: string, kind: Parameters<typeof heroEvents[0]>[1]) => { for (const f of heroEvents) f(text, kind); };

/** XP for something done: levels up (with points to spend) as it passes each threshold */
export function gainXp(n: number, why: string) {
  const h = hero(); h.xp += n; tell(`+${n} XP · ${why}`, 'xp');
  while (h.xp >= xpToLevel(h.level)) { h.xp -= xpToLevel(h.level); h.level++; h.points += HERO.POINTS_PER_LEVEL; h.hp = maxHp(h); h.stamina = maxStamina(h); tell(`Level ${h.level}: ${HERO.POINTS_PER_LEVEL} points to spend`, 'level'); }
  changed('hero');
}
/** a skill used (at time t, seconds): it learns, less if it was used again too soon */
export function useSkill(k: Skill, t: number, amount = HERO.SKILL_USE) {
  const s = hero().skills[k], since = t - s.last; s.last = t;
  s.xp += amount * Math.min(1, Math.max(.1, since / HERO.SKILL_REST));
  while (s.xp >= skillXpToLevel(s.level)) { s.xp -= skillXpToLevel(s.level); s.level++; tell(`${k[0].toUpperCase() + k.slice(1)} ${s.level}`, 'skill'); }
}
/** a stat point spent */
export function raise(st: Stat) { const h = hero(); if (h.points <= 0) return false; h.points--; h.stats[st]++; changed('hero'); return true; }
/** a place found for the first time: XP by its size */
export function discover(id: number, tier: string, capital: boolean, name: string) {
  const h = hero(); if (h.found.includes(id)) return false; h.found.push(id);
  const n = (HERO.FIND[tier] ?? 0) + (capital ? HERO.FIND_CAPITAL : 0); if (n) { tell(`Found ${name}`, 'find'); gainXp(n, 'a new place'); } else changed('hero');
  return true;
}
/** health and stamina come back over time (dt seconds); stamina fast, health slowly (survival speeds it) */
export function recover(dt: number, busy: boolean) {
  const h = hero(); h.stamina = Math.min(maxStamina(h), h.stamina + dt * (busy ? 6 : 14));
  h.hp = Math.min(maxHp(h), h.hp + dt * (busy ? 0 : .5 + h.skills.survival.level * .1));
}
/** reads a saved hero (missing or broken parts start fresh) */
export function readHero(o: unknown): Hero {
  const h = newHero(), s = o as Partial<Hero> | null;
  if (!s || typeof s !== 'object') return h;
  const num = (v: unknown, d: number) => Number.isFinite(v) ? Number(v) : d;
  h.name = typeof s.name === 'string' ? s.name : h.name; h.level = Math.max(1, num(s.level, 1)); h.xp = num(s.xp, 0); h.points = num(s.points, 0);
  for (const k of STATS) h.stats[k] = Math.max(1, num(s.stats?.[k], HERO.START_STAT));
  for (const k of Object.keys(SKILLS) as Skill[]) { const v = s.skills?.[k]; h.skills[k] = { level: Math.max(0, num(v?.level, 0)), xp: num(v?.xp, 0), last: -1e9 }; }
  h.gold = num(s.gold, h.gold);
  const ok = (it: unknown): it is Item => !!it && typeof it === 'object' && (it as Item).id in ITEMS && Number.isFinite((it as Item).n) && (it as Item).n > 0;
  const fix = (it: Item) => ({ ...makeItem(it.id, Math.min(3, Math.max(0, Math.round(it.q ?? 1)))), n: Math.round(it.n) });
  if (s.equip && typeof s.equip === 'object') { h.equip = {}; for (const sl of EQUIP_SLOTS) { const it = (s.equip as Record<string, unknown>)[sl]; if (ok(it)) h.equip[sl] = fix(it); } }
  h.pack = Array.isArray(s.pack) ? s.pack.map(it => ok(it) ? fix(it) : null) : h.pack; fitPack(h);
  h.found = Array.isArray(s.found) ? s.found.filter(Number.isFinite) : []; h.beaten = Array.isArray(s.beaten) ? s.beaten : [];
  h.hp = Math.min(maxHp(h), num(s.hp, maxHp(h))); h.stamina = maxStamina(h);
  return h;
}
