// game/items.ts — things you can carry, wear and find (docs/DESIGN.md, loot). Rules and data only: what each item is
// (ITEMS), its quality grade (QUALITY: crude, plain, fine, masterwork; named finds are always masterwork and carry a
// small blessing), what it does when worn, and what a wolf or a lost traveller's pack holds (LOOT). ui/icons.ts draws
// the icons named here. An item in a pack or on you is just { id, q, n }: everything else comes from its definition.
import type { Stat } from './hero';

/** where you wear things; two ring fingers. The order is the equipment screen's: left column, then right */
export const EQUIP_SLOTS = ['head', 'cloak', 'body', 'hands', 'belt', 'feet', 'neck', 'back', 'weapon', 'offhand', 'ring1', 'ring2'] as const;
export type EquipSlot = typeof EQUIP_SLOTS[number];
export const SLOT_NAMES: Record<EquipSlot, string> = { head: 'Head', cloak: 'Cloak', body: 'Body', hands: 'Hands', belt: 'Belt', feet: 'Feet',
  neck: 'Neck', back: 'Back', weapon: 'Weapon', offhand: 'Off hand', ring1: 'Ring', ring2: 'Ring' };
export type Wear = Exclude<EquipSlot, 'ring1' | 'ring2'> | 'ring';

export interface ItemDef {
  name: string; /** ui/icons.ts draws it */ icon: string; /** in kilograms; in gold */ weight: number; value: number;
  /** where it's worn; how many make a stack in one pack square; whether it comes in grades */
  wear?: Wear; stack?: number; graded?: boolean;
  /** a weapon's damage; protection from a blow; a shield's share of a blow kept off */
  damage?: number; protection?: number; block?: number;
  /** a bag's or belt's pack squares and kilograms; health a bite of food gives back */
  slots?: number; carry?: number; heal?: number;
  /** a named find: always masterwork, with a small blessing on a stat */
  named?: boolean; bonus?: Partial<Record<Stat, number>>; note?: string;
  /** coins go straight to your purse */
  coin?: boolean;
  /** a relic (game/sorcery.ts): the power it gives whoever carries it, and the corruption it feeds a game hour */
  power?: string; hunger?: number;
}
/** what kind of goods a thing is, for who'll buy it (game/market.ts TRADES): arms (weapons, shields), armour (iron),
 *  clothes, leather (bags and belts), jewels, meat, bread, hides; anything not listed is no merchant's trade but a
 *  pedlar's */
export type Goods = 'arms' | 'armour' | 'clothes' | 'leather' | 'jewels' | 'meat' | 'bread' | 'hides';
export const GOODS: Record<Goods, string[]> = {
  arms: ['arming-sword', 'hatchet', 'falchion', 'round-shield', 'buckler'], armour: ['iron-helm', 'mail-shirt'],
  clothes: ['leather-cap', 'padded-jack', 'leather-gloves', 'boots', 'riding-boots', 'travelling-cloak', 'greywolf-cloak'], leather: ['leather-belt', 'satchel', 'rucksack'],
  jewels: ['copper-ring', 'silver-pendant', 'hollins-ring', 'saints-knot'], meat: ['wolf-meat', 'salt-pork'], bread: ['bread', 'honey-cake'], hides: ['wolf-pelt', 'wolf-fang'] };
const GOODS_OF = new Map<string, Goods>(); for (const [g, ids] of Object.entries(GOODS)) for (const id of ids) GOODS_OF.set(id, g as Goods);
/** the goods a thing counts as, if any */
export const goodsOf = (id: string): Goods | undefined => GOODS_OF.get(id);
export const ITEMS: Record<string, ItemDef> = {
  // weapons and shields
  'arming-sword': { name: 'Arming sword', icon: 'sword', wear: 'weapon', weight: 1.4, value: 30, damage: 13, graded: true },
  'hatchet': { name: 'Hatchet', icon: 'hatchet', wear: 'weapon', weight: 1.2, value: 8, damage: 11, graded: true },
  'falchion': { name: 'Falchion', icon: 'falchion', wear: 'weapon', weight: 1.6, value: 45, damage: 15, graded: true },
  'round-shield': { name: 'Round shield', icon: 'shield', wear: 'offhand', weight: 4, value: 12, block: .55, graded: true },
  'buckler': { name: 'Buckler', icon: 'buckler', wear: 'offhand', weight: 1.5, value: 10, block: .45, graded: true },
  // armour and clothes
  'leather-cap': { name: 'Leather cap', icon: 'cap', wear: 'head', weight: .5, value: 5, protection: 1, graded: true },
  'iron-helm': { name: 'Iron helm', icon: 'helm', wear: 'head', weight: 2.5, value: 25, protection: 3, graded: true },
  'padded-jack': { name: 'Padded jack', icon: 'jack', wear: 'body', weight: 3, value: 14, protection: 2, graded: true },
  'mail-shirt': { name: 'Mail shirt', icon: 'mail', wear: 'body', weight: 9, value: 80, protection: 5, graded: true },
  'leather-gloves': { name: 'Leather gloves', icon: 'gloves', wear: 'hands', weight: .4, value: 4, protection: .5, graded: true },
  'boots': { name: 'Boots', icon: 'boots', wear: 'feet', weight: 1.2, value: 6, protection: 1, graded: true },
  'riding-boots': { name: 'Riding boots', icon: 'tallboots', wear: 'feet', weight: 1.4, value: 14, protection: 1.5, graded: true },
  'travelling-cloak': { name: 'Travelling cloak', icon: 'cloak', wear: 'cloak', weight: 1.5, value: 8, protection: .5, graded: true },
  'leather-belt': { name: 'Leather belt', icon: 'belt', wear: 'belt', weight: .3, value: 3, slots: 2, carry: 3, graded: true },
  'satchel': { name: 'Satchel', icon: 'satchel', wear: 'back', weight: .8, value: 6, slots: 12, carry: 5 },
  'rucksack': { name: 'Rucksack', icon: 'rucksack', wear: 'back', weight: 1.6, value: 22, slots: 18, carry: 12 },
  'copper-ring': { name: 'Copper ring', icon: 'ring', wear: 'ring', weight: .02, value: 6 },
  'silver-pendant': { name: 'Silver pendant', icon: 'pendant', wear: 'neck', weight: .05, value: 30 },
  // named finds (rare): a little luck, never a fireball
  'hollins-ring': { name: "Old Hollin's ring", icon: 'ring', wear: 'ring', weight: .02, value: 120, named: true, bonus: { wits: 1 }, note: 'A plain band, warm to the touch. People listen when you wear it.' },
  'greywolf-cloak': { name: 'Greywolf cloak', icon: 'furcloak', wear: 'cloak', weight: 2.5, value: 150, protection: 1.5, named: true, bonus: { grit: 1 }, note: 'Stitched from one great pelt. The cold stays out, and so does fear.' },
  'saints-knot': { name: "Saint's knot", icon: 'charm', wear: 'neck', weight: .05, value: 90, named: true, bonus: { might: 1 }, note: 'A knot of iron nails blessed at some forgotten shrine.' },
  // what you find on beasts and in packs
  'wolf-pelt': { name: 'Wolf pelt', icon: 'pelt', weight: 3, value: 8, stack: 5, graded: true },
  'wolf-fang': { name: 'Wolf fang', icon: 'fang', weight: .05, value: 2, stack: 30 },
  'wolf-meat': { name: 'Wolf meat', icon: 'meat', weight: 1, value: 1, stack: 10, heal: 8, note: 'Tough, but it fills you.' },
  'bread': { name: 'Bread', icon: 'bread', weight: .3, value: 1, stack: 10, heal: 12 },
  'salt-pork': { name: 'Salt pork', icon: 'meat', weight: .6, value: 2, stack: 10, heal: 14, note: 'Keeps for weeks on the road.' },
  'honey-cake': { name: 'Honey cake', icon: 'bread', weight: .2, value: 3, stack: 10, heal: 20 },
  // relics (game/sorcery.ts): found in ruins and barrows; no merchant will touch them
  'ember-brand': { name: 'The ember brand', icon: 'charm', weight: .4, value: 0, named: true, power: 'bolt', hunger: .35, note: 'A black iron brand, warm in the hand. It wants to be used.' },
  'star-iron': { name: 'Star-iron', icon: 'charm', weight: 1.2, value: 150, named: true, note: 'A lump of black iron from a fallen star, still faintly warm. Smiths would kill for it.' },
  'grave-cup': { name: 'The grave cup', icon: 'charm', weight: .3, value: 0, named: true, power: 'drain', hunger: .3, note: 'A black cup from a barrow. Something dark dries in it, and never quite dries.' },
  'far-eye-stone': { name: 'The far-eye stone', icon: 'pendant', weight: .1, value: 0, named: true, power: 'sight', hunger: .25, note: 'A milky stone with a hole worn through it. Look through it and the hills come near.' },
  // things a quest gives you to carry (game/quests.ts): worth nothing to a merchant
  'sealed-letter': { name: 'Sealed letter', icon: 'charm', weight: .05, value: 0, stack: 5, note: 'For someone else’s eyes.' },
  'parcel': { name: 'Parcel', icon: 'satchel', weight: 2, value: 0, stack: 3, note: 'Wrapped and tied. Not yours to open.' },
  'keepsake': { name: 'A keepsake', icon: 'pendant', weight: .05, value: 0, stack: 1, note: 'Worth nothing to anyone but its owner.' },
  'gold': { name: 'Gold', icon: 'coins', weight: 0, value: 1, stack: 9999, coin: true },
};

/** grades: what they do to a thing's power and price, and their colour on screen; named finds have their own colour */
export const QUALITY = [
  { name: 'Crude', power: .75, value: .4, color: '#a39e8e' },
  { name: '', power: 1, value: 1, color: '#f1ece0' },
  { name: 'Fine', power: 1.2, value: 2.5, color: '#9ad683' },
  { name: 'Masterwork', power: 1.45, value: 6, color: '#e8c66a' },
];
export const NAMED_COLOR = '#d7a6ff';

export interface Item { id: string; /** grade (QUALITY index) */ q: number; /** how many */ n: number }
export const def = (it: Item) => ITEMS[it.id];
export const makeItem = (id: string, q = 1, n = 1): Item => ({ id, q: ITEMS[id]?.named ? 3 : ITEMS[id]?.graded ? q : 1, n });
export const itemName = (it: Item) => { const d = def(it), g = QUALITY[it.q]?.name; return d.named || !d.graded || !g ? d.name : `${g} ${d.name.toLowerCase()}`; };
export const itemColor = (it: Item) => def(it).named ? NAMED_COLOR : QUALITY[it.q]?.color ?? QUALITY[1].color;
/** damage, protection or block share, by grade */
export const power = (it: Item, what: 'damage' | 'protection' | 'block') => (def(it)[what] ?? 0) * (what === 'block' ? 1 + (QUALITY[it.q].power - 1) * .4 : QUALITY[it.q].power);
export const itemValue = (it: Item) => Math.max(1, Math.round(def(it).value * (def(it).named ? 1 : QUALITY[it.q].value))) * it.n;
export const itemWeight = (it: Item) => def(it).weight * it.n;
export const stackOf = (it: Item) => def(it).stack ?? 1;
export const sameKind = (a: Item, b: Item) => a.id === b.id && a.q === b.q;

/** a grade: mostly plain, some crude, a few fine, now and then masterwork (luck tilts it) */
export function rollGrade(r: number, luck = 0) { r = Math.min(.999, Math.max(0, r + luck)); return r < .22 ? 0 : r < .86 ? 1 : r < .975 ? 2 : 3; }

/** what a find holds: each line has its chance, a count, and grades if the thing has them; `pick` chooses one of a
 *  pool. Wolves carry only what a wolf is; a lost traveller's pack what a traveller carries. */
export interface LootLine { chance: number; id?: string; pick?: string[]; n?: [number, number] }
export const LOOT: Record<string, LootLine[]> = {
  wolf: [{ chance: 1, id: 'wolf-pelt' }, { chance: .8, id: 'wolf-fang', n: [1, 3] }, { chance: .6, id: 'wolf-meat', n: [1, 2] }],
  traveller: [{ chance: .9, id: 'gold', n: [3, 18] }, { chance: .6, id: 'bread', n: [1, 3] },
    { chance: .75, pick: ['leather-cap', 'leather-gloves', 'hatchet', 'buckler', 'riding-boots', 'copper-ring', 'iron-helm', 'boots', 'padded-jack'] },
    { chance: .25, pick: ['mail-shirt', 'falchion', 'rucksack', 'silver-pendant'] },
    { chance: .05, pick: ['hollins-ring', 'greywolf-cloak', 'saints-knot'] }],
  // a bandit: a purse, the weapon in hand, a bit of armour, a crust
  bandit: [{ chance: .9, id: 'gold', n: [2, 14] }, { chance: .6, pick: ['hatchet', 'arming-sword', 'hatchet', 'falchion'] },
    { chance: .35, pick: ['leather-cap', 'padded-jack', 'leather-gloves', 'boots', 'buckler'] }, { chance: .4, id: 'bread', n: [1, 2] }],
  // a camp's stash: what they took off the road
  stash: [{ chance: 1, id: 'gold', n: [15, 60] }, { chance: .9, pick: ['silver-pendant', 'copper-ring', 'rucksack', 'riding-boots', 'mail-shirt', 'iron-helm', 'falchion'] },
    { chance: .5, pick: ['leather-gloves', 'leather-cap', 'buckler', 'padded-jack'] }, { chance: .7, id: 'bread', n: [2, 5] },
    { chance: .08, pick: ['hollins-ring', 'greywolf-cloak', 'saints-knot'] }],
  // what lies round a fallen star (game/events.ts); a lost camp's torn pack is a traveller's (above)
  star: [{ chance: .6, id: 'gold', n: [5, 15] }],
  // a goblin: a few coins and scraps, a crude blade; their hoard: what they took from the farms below
  goblin: [{ chance: .6, id: 'gold', n: [1, 6] }, { chance: .3, pick: ['hatchet', 'leather-cap', 'copper-ring', 'buckler'] }, { chance: .3, id: 'bread', n: [1, 1] }],
  hoard: [{ chance: 1, id: 'gold', n: [10, 40] }, { chance: .8, pick: ['copper-ring', 'silver-pendant', 'leather-gloves', 'boots', 'satchel', 'hatchet'] },
    { chance: .5, pick: ['iron-helm', 'round-shield', 'padded-jack'] }, { chance: .6, id: 'bread', n: [2, 6] }, { chance: .05, pick: ['hollins-ring', 'greywolf-cloak', 'saints-knot'] }],
  // a cultist: a purse, a blade, now and then a charm; the altar's offerings: coin and silver, and old things
  cultist: [{ chance: .8, id: 'gold', n: [4, 16] }, { chance: .4, pick: ['arming-sword', 'falchion', 'hatchet'] }, { chance: .15, pick: ['silver-pendant', 'copper-ring'] }],
  offerings: [{ chance: 1, id: 'gold', n: [25, 70] }, { chance: .9, pick: ['silver-pendant', 'copper-ring', 'silver-pendant'] }, { chance: .4, pick: ['falchion', 'iron-helm', 'mail-shirt'] },
    { chance: .1, pick: ['hollins-ring', 'greywolf-cloak', 'saints-knot'] }],
  // the dead: what they were buried in; the grave goods: old arms and treasure (the richest finds)
  dead: [{ chance: .5, id: 'gold', n: [2, 12] }, { chance: .45, pick: ['iron-helm', 'falchion', 'arming-sword', 'round-shield', 'mail-shirt'] }, { chance: .1, pick: ['silver-pendant', 'copper-ring'] }],
  grave: [{ chance: 1, id: 'gold', n: [40, 120] }, { chance: 1, pick: ['silver-pendant', 'mail-shirt', 'falchion', 'iron-helm'] }, { chance: .6, pick: ['silver-pendant', 'copper-ring', 'riding-boots'] },
    { chance: .15, pick: ['hollins-ring', 'greywolf-cloak', 'saints-knot'] }, { chance: .5, id: 'grave-cup' }], // (a grave relic: game/sorcery.ts)
  // the bones in a den: fangs, and what's left of whoever the wolves caught
  den: [{ chance: .7, id: 'wolf-fang', n: [1, 4] }, { chance: .5, id: 'gold', n: [1, 9] },
    { chance: .45, pick: ['leather-cap', 'boots', 'leather-gloves', 'buckler', 'copper-ring', 'hatchet'] }, { chance: .03, pick: ['hollins-ring', 'greywolf-cloak', 'saints-knot'] }],
};
export function rollLoot(table: string, rng: () => number, luck = 0): Item[] {
  const out: Item[] = [];
  for (const l of LOOT[table] ?? []) { if (rng() >= l.chance) continue;
    const id = l.pick ? l.pick[Math.floor(rng() * l.pick.length)] : l.id!, n = l.n ? l.n[0] + Math.floor(rng() * (l.n[1] - l.n[0] + 1)) : 1;
    out.push(makeItem(id, rollGrade(rng(), luck), n)); }
  return out;
}
