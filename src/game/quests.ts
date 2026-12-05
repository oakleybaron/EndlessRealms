// game/quests.ts — quests (docs/DESIGN.md, quests): what's asked of you, by whom, by when, and how it stands. Every
// quest is one of a few kinds of task, written in code here: clear a lair, bring things, deliver a thing to a place,
// find a thing placed in the wild and bring it back, look out from a high point. The quests themselves come from
// tables of templates (game/notices.ts: a place's notice board, from what's round it), so a template is data and its
// task is one of these. A quest done is handed in where it was given (its market: ui/market.ts) for its reward; one
// not done in time fails (a little standing lost). Offered quests aren't stored (they're worked out again from the
// place and the week); taken ones are saved. Rules only.
import { dX } from '../world/shape';
import { hoursNow } from '../world/daytime';
import { hero } from './hero';
import { stow } from './pack';
import { makeItem, def } from './items';
import { addContainer, containers } from './loot';
import { lore } from './lore';
import { game, changed } from './state';
import { nudge } from './standing';
import { heroEvents } from './hero';

export type Task =
  | { kind: 'clear'; lair: number; x: number; y: number }
  | { kind: 'bring'; item: string; n: number }
  | { kind: 'deliver'; to: number; toName: string; x: number; y: number; item: string }
  | { kind: 'find'; x: number; y: number; item: string; what: string }
  | { kind: 'scout'; look: number; x: number; y: number };
export interface Quest { id: string; tpl: string; from: number; fromName: string; title: string; text: string; task: Task;
  reward: { gold: number; standing: number }; /** hours since the world began */ due: number; state: 'open' | 'done' | 'failed' }
export interface Quests { taken: Quest[]; /** ids handed in or failed (so a board doesn't offer them again) */ over: string[] }
export function quests(): Quests { const g = game as unknown as { quests?: Quests }; return g.quests ??= { taken: [], over: [] }; }
const tell = (t: string) => { for (const f of heroEvents) f(t, 'find'); };
export const QUEST = { /** a failed quest's standing lost with its giver */ FAIL: 2 };

/** whether a quest's task is met now */
export function met(q: Quest): boolean {
  const T = q.task, h = hero();
  switch (T.kind) {
    case 'clear': return lore().cleared.includes(T.lair);
    case 'scout': return lore().looked.includes(T.look);
    case 'bring': case 'find': { const want = T.kind === 'bring' ? T.n : 1, id = T.item; return h.pack.reduce((s, it) => s + (it && it.id === id ? it.n : 0), 0) >= want; }
    case 'deliver': return q.state === 'done';
  }
}
/** takes a quest from a board: a delivery's parcel goes in your pack, a lost thing is put out in the world */
export function take(q: Quest): string | null {
  const Q = quests(); if (Q.taken.some(t => t.id === q.id)) return 'You’ve taken that already';
  if (q.task.kind === 'deliver' && stow(hero(), makeItem(q.task.item))) return 'No room in your pack for it';
  Q.taken.push({ ...q, task: { ...q.task } }); placeFinds();
  if (q.task.kind === 'clear') { const L = lore(); if (!L.known[q.task.lair]) L.known[q.task.lair] = 1; } // (the board says where: a question mark on the map)
  changed('hero'); return null;
}
/** hands in what's done for this place (and delivers what's for it): what was said, or '' */
export function handIn(placeId: number): string {
  const Q = quests(), h = hero(), said: string[] = [];
  for (const q of Q.taken) {
    if (q.state !== 'open') continue;
    if (q.task.kind === 'deliver' && q.task.to === placeId) { const i = h.pack.findIndex(it => it?.id === (q.task as { item: string }).item); if (i < 0) continue;
      h.pack[i]!.n--; if (!h.pack[i]!.n) h.pack[i] = null; q.state = 'done'; h.gold += q.reward.gold; nudge(q.from, q.reward.standing); nudge(placeId, 1);
      said.push(`Delivered: ${q.title} (+${q.reward.gold} gold)`); continue; }
    if (q.from !== placeId || !met(q)) continue;
    const T = q.task; if (T.kind === 'bring' || T.kind === 'find') { let left = T.kind === 'bring' ? T.n : 1;
      for (let i = 0; i < h.pack.length && left; i++) { const it = h.pack[i]; if (!it || it.id !== T.item) continue; const k = Math.min(left, it.n); it.n -= k; left -= k; if (!it.n) h.pack[i] = null; } }
    q.state = 'done'; h.gold += q.reward.gold; nudge(q.from, q.reward.standing); said.push(`Done: ${q.title} (+${q.reward.gold} gold)`);
  }
  if (said.length) { for (const q of Q.taken) if (q.state === 'done') Q.over.push(q.id); Q.taken = Q.taken.filter(q => q.state === 'open'); for (const s of said) tell(s); changed('hero'); }
  return said.join(' · ');
}
let next = 0;
/** each second or so (first person): quests past their time fail; a met one is told once */
const told = new Set<string>();
export function tickQuests(t: number) {
  if (t < next) return; next = t + 1; const Q = quests(), now = hoursNow(); let gone = false;
  for (const q of Q.taken) { if (q.state !== 'open') continue;
    if (now > q.due) { q.state = 'failed'; Q.over.push(q.id); nudge(q.from, -QUEST.FAIL); tell(`Too late: ${q.title}`); gone = true; continue; }
    if (q.task.kind !== 'deliver' && met(q) && !told.has(q.id)) { told.add(q.id); tell(`${q.title}: done. Back to ${q.fromName} for the reward`); } }
  if (gone) { Q.taken = Q.taken.filter(q => q.state === 'open'); changed('hero'); }
  placeFinds();
}
/** the lost things of taken find-quests lie where they were lost (containers aren't saved: put back after a load) */
function placeFinds() {
  for (const q of quests().taken) { const T = q.task; if (T.kind !== 'find' || q.state !== 'open' || met(q)) continue;
    if (containers.some(c => c.name === T.what && Math.hypot(dX(c.x - T.x), c.y - T.y) < 1)) continue;
    if (hero().pack.some(it => it?.id === T.item)) continue;
    addContainer('pack', T.what, T.x, T.y, [makeItem(T.item)]); }
}
/** hours a quest has left */
export const hoursLeft = (q: Quest) => Math.max(0, q.due - hoursNow());
/** reads saved quests (anything broken is dropped) */
export function readQuests(o: unknown): Quests {
  const s = o as Partial<Quests> | null, Q: Quests = { taken: [], over: [] }; if (!s || typeof s !== 'object') return Q;
  Q.taken = Array.isArray(s.taken) ? s.taken.filter(q => q && typeof q === 'object' && typeof q.id === 'string' && q.task && typeof q.task.kind === 'string' && Number.isFinite(q.due) && (!('item' in q.task) || def({ id: (q.task as { item: string }).item, q: 1, n: 1 }))) : [];
  Q.over = Array.isArray(s.over) ? s.over.filter(x => typeof x === 'string') : []; return Q;
}
