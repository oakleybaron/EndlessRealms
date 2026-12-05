// ui/journal.ts — the journal page of your sheet (ui/sheet.ts): the quests you've taken, each with what's left to do,
// which way it is and how long you have; the places you've found, nearest first; and what happened lately, by day
// (game/journal.ts keeps those). Plain words throughout: "a thousand strides north-east", "two days left".
import { P } from '../game/player';
import { dX } from '../world/shape';
import { hoursNow } from '../world/daytime';
import { quests, met, hoursLeft } from '../game/quests';
import type { Quest } from '../game/quests';
import { journal } from '../game/journal';
import { hero } from '../game/hero';
import { lore } from '../game/lore';
import { def } from '../game/items';

/** how many places and lines of what happened the page shows */
export const JOURNAL_PAGE = { PLACES: 12, LINES: 30 };
export const JOURNAL_CSS = `
.jq{padding:5px 0;border-bottom:1px solid #ffffff14}.jq b{color:var(--gold)}.jq .done{color:#9ad683}.jq .late{color:#ff9a86}
.jl{display:flex;gap:8px;font-size:13px;padding:1px 0}.jl .t{opacity:.6;flex:0 0 3.2em}.jl.level{color:var(--gold)}.jday{font-size:12px;opacity:.7;margin-top:5px}`;

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const WAYS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];
/** which way and how far a place is from you, in words */
export function whereFrom(x: number, y: number): string {
  const dx = dX(x - P.x), dy = y - P.y, d = Math.hypot(dx, dy); if (d < 40) return 'right here';
  const way = WAYS[((Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) % 8) + 8) % 8]; // (north is up the map: -y)
  return `${d < 1000 ? `${Math.round(d / 10) * 10} strides` : `${(d / 1000).toFixed(1)} thousand strides`} ${way}`;
}
/** hours left, in words */
function due(h: number): string {
  if (h < 1) return 'due within the hour'; if (h < 24) return `${Math.floor(h)} hour${Math.floor(h) === 1 ? '' : 's'} left`;
  const d = Math.floor(h / 24); return `${d} day${d === 1 ? '' : 's'}${h % 24 >= 1 ? ` ${Math.floor(h % 24)} h` : ''} left`;
}
const itemOf = (id: string) => def({ id, q: 1, n: 1 })?.name.toLowerCase() ?? id;
/** what's left to do for a quest, in words */
function left(q: Quest): string {
  const T = q.task;
  if (met(q) && T.kind !== 'deliver') return `<span class="done">Done: back to ${esc(q.fromName)} for the reward</span>`;
  switch (T.kind) {
    case 'clear': return `Clear the lair, ${whereFrom(T.x, T.y)}`;
    case 'scout': return `Look out from the high place, ${whereFrom(T.x, T.y)}`;
    case 'find': return `Find ${esc(T.what)}, ${whereFrom(T.x, T.y)}`;
    case 'deliver': return `Take the ${esc(itemOf(T.item))} to ${esc(T.toName)}, ${whereFrom(T.x, T.y)}`;
    case 'bring': { const have = hero().pack.reduce((s, it) => s + (it && it.id === T.item ? it.n : 0), 0);
      return `Bring ${T.n} ${esc(itemOf(T.item))} to ${esc(q.fromName)}: you have ${have}`; }
  }
}
/** the hour as a clock */
const clock = (h: number) => { const m = ((h % 24) + 24) % 24; return `${Math.floor(m)}:${String(Math.floor((m % 1) * 60)).padStart(2, '0')}`; };

/** the page */
export function journalHtml(): string {
  let s = '<h3>Quests</h3>';
  const qs = quests().taken.filter(q => q.state === 'open');
  if (!qs.length) s += `<div class="note">None taken. Notice boards and people with trouble have work.</div>`;
  for (const q of qs) { const h = hoursLeft(q);
    s += `<div class="jq"><b>${esc(q.title)}</b> <span class="note">for ${esc(q.fromName)} · <span class="${h < 12 ? 'late' : ''}">${due(h)}</span></span><div>${left(q)}</div></div>`; }
  const J = journal(), h = hero(), L = lore(), lairsFound = Object.values(L.known).filter(v => v === 2).length;
  s += `<h3>Places</h3><div class="note">${h.found.length} place${h.found.length === 1 ? '' : 's'} found · ${lairsFound} lair${lairsFound === 1 ? '' : 's'} found, ${L.cleared.length} cleared${h.beaten.length ? ` · beaten ${h.beaten.length} time${h.beaten.length > 1 ? 's' : ''}` : ''}</div>`;
  const near = [...J.places].sort((a, b) => Math.hypot(dX(a.x - P.x), a.y - P.y) - Math.hypot(dX(b.x - P.x), b.y - P.y)).slice(0, JOURNAL_PAGE.PLACES);
  for (const p of near) s += `<div class="jl"><span>${esc(p.name)}, <span class="note">${esc(p.tier)}</span></span><span class="note" style="margin-left:auto">${whereFrom(p.x, p.y)}</span></div>`;
  s += '<h3>Lately</h3>';
  const lines = J.log.slice(-JOURNAL_PAGE.LINES).reverse(); if (!lines.length) s += `<div class="note">Nothing yet.</div>`;
  let day = -1; const today = Math.floor(hoursNow() / 24);
  for (const l of lines) { const d = Math.floor(l.h / 24); if (d !== day) { day = d; s += `<div class="jday">${d === today ? 'Today' : d === today - 1 ? 'Yesterday' : `Day ${d + 1}`}</div>`; }
    s += `<div class="jl ${l.kind === 'level' ? 'level' : ''}"><span class="t">${clock(l.h)}</span><span>${esc(l.text)}</span></div>`; }
  return s;
}
