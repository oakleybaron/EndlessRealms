// game/acts.ts — what the use button does where you stand, when there's nothing to search (ui/loot.ts shows it: R on a
// keyboard, X on a controller): each part of the game that offers something here registers a source (game/horse.ts:
// ride or get down; game/lookouts.ts: climb a tower; game/market.ts: trade in a settlement; game/rest.ts: pay into
// your settlement's treasury), asked in turn, first
// come first served. Rules only.
export interface Act { label: string; run: () => void }
/** where to ask, in order (registered at load: the order of the list below is the order of priority) */
const sources: { rank: number; f: () => Act | null }[] = [];
/** ranks: lower first */
export const ACT = { HORSE: 1, LOOKOUT: 2, MARKET: 3 };
export function actSource(rank: number, f: () => Act | null) { sources.push({ rank, f }); sources.sort((a, b) => a.rank - b.rank); }
/** what the use button would do here, if anything */
export function actHere(): Act | null { for (const s of sources) { const a = s.f(); if (a) return a; } return null; }
