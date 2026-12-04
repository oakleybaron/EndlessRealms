// game/hero.ts — the adventurer (docs/DESIGN.md, the adventure loop): four core stats, nine skills, level and XP,
// health and stamina, gold, gear and the places found. Rules only (no DOM, no renderer), saved with the game.
// Levels come from XP (kills and discoveries) and give points to spend on stats; skills grow only by use, through
// one hook (useSkill), damped so that repeating one cheap action over and over teaches little.
import { game, changed } from './state';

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

export interface Gear { name: string; kind: 'weapon' | 'armour'; /** a weapon's damage, armour's protection */ power: number }
export interface Hero {
  name: string; level: number; xp: number; /** stat points not yet spent */ points: number;
  stats: Record<Stat, number>;
  skills: Record<Skill, { level: number; xp: number; last: number }>;
  hp: number; stamina: number; gold: number;
  gear: { weapon: Gear; armour: Gear | null }; pack: Gear[];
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
export const maxHp = (h: Hero) => 40 + h.stats.grit * 10 + h.level * 4;
export const maxStamina = (h: Hero) => 40 + h.stats.grit * 5 + h.stats.finesse * 5;
/** damage of a sword cut: the weapon, might, swordplay */
export const strikeDamage = (h: Hero) => h.gear.weapon.power * (1 + h.stats.might * .08) * (1 + h.skills.swordplay.level * .04);
/** share of a blow kept off by your shield (block skill, grit) */
export const blockShare = (h: Hero) => Math.min(.9, .55 + h.skills.block.level * .025 + h.stats.grit * .01);
/** share of a blow your armour takes */
export const armourShare = (h: Hero) => Math.min(.6, (h.gear.armour?.power ?? 0) * .05);

export function newHero(): Hero {
  const S = HERO.START_STAT, skills = {} as Hero['skills'];
  for (const k of Object.keys(SKILLS) as Skill[]) skills[k] = { level: 0, xp: 0, last: -1e9 };
  const h: Hero = { name: 'Wanderer', level: 1, xp: 0, points: 0, stats: { might: S, finesse: S, grit: S, wits: S }, skills, hp: 0, stamina: 0, gold: 20,
    gear: { weapon: { name: 'Old sword', kind: 'weapon', power: 10 }, armour: { name: 'Padded jack', kind: 'armour', power: 2 } }, pack: [], found: [], beaten: [] };
  h.hp = maxHp(h); h.stamina = maxStamina(h); return h;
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
  h.gold = num(s.gold, h.gold); if (s.gear?.weapon) h.gear.weapon = s.gear.weapon; if (s.gear && 'armour' in s.gear) h.gear.armour = s.gear.armour ?? null;
  h.pack = Array.isArray(s.pack) ? s.pack : []; h.found = Array.isArray(s.found) ? s.found.filter(Number.isFinite) : []; h.beaten = Array.isArray(s.beaten) ? s.beaten : [];
  h.hp = Math.min(maxHp(h), num(s.hp, maxHp(h))); h.stamina = maxStamina(h);
  return h;
}
