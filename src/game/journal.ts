// game/journal.ts — what your journal keeps (docs/DESIGN.md, the journal): the last things that happened to you (every
// line the hero feed shows: finds, quests, fights, events), with the hour they happened, and the places you've found
// with where they are. Quests aren't copied here: the journal window reads them from game/quests.ts as they stand.
// Rules only (ui/journal.ts draws it), saved with the game.
import { hoursNow } from '../world/daytime';
import { game } from './state';
import { heroEvents } from './hero';

/** how many lines of what happened are kept; how many places */
export const JOURNAL = { LOG: 80, PLACES: 400 };
export interface Line { /** hours since the world began */ h: number; text: string; kind: string }
export interface Found { id: number; name: string; tier: string; x: number; y: number; h: number }
export interface Journal { log: Line[]; places: Found[] }

export function journal(): Journal { const g = game as unknown as { journal?: Journal }; return g.journal ??= { log: [], places: [] }; }
/** a line of what happened (the hero feed's): the same line twice running is kept once */
export function note(text: string, kind: string) {
  const J = journal(), last = J.log[J.log.length - 1]; if (last && last.text === text) { last.h = hoursNow(); return; }
  J.log.push({ h: hoursNow(), text, kind }); if (J.log.length > JOURNAL.LOG) J.log.splice(0, J.log.length - JOURNAL.LOG);
}
/** a place found for the first time, with where it is */
export function notePlace(id: number, name: string, tier: string, x: number, y: number) {
  const J = journal(); if (J.places.some(p => p.id === id)) return;
  J.places.push({ id, name, tier, x, y, h: hoursNow() }); if (J.places.length > JOURNAL.PLACES) J.places.shift();
}
/** from now on every line the hero feed shows is noted too (once, at start) */
let kept = false;
export function keepJournal() { if (!kept) { kept = true; heroEvents.push(note); } }
/** reads a saved journal (anything broken is dropped) */
export function readJournal(o: unknown): Journal {
  const s = o as Partial<Journal> | null, ok = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!s || typeof s !== 'object') return { log: [], places: [] };
  return { log: (Array.isArray(s.log) ? s.log : []).filter(l => l && ok(l.h) && typeof l.text === 'string').map(l => ({ h: l.h, text: l.text, kind: String(l.kind ?? '') })).slice(-JOURNAL.LOG),
    places: (Array.isArray(s.places) ? s.places : []).filter(p => p && ok(p.id) && ok(p.x) && ok(p.y) && typeof p.name === 'string').map(p => ({ id: p.id, name: p.name, tier: String(p.tier ?? ''), x: p.x, y: p.y, h: ok(p.h) ? p.h : 0 })).slice(-JOURNAL.PLACES) };
}
