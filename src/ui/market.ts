// ui/market.ts — a counter (game/folk.ts: who you're talking to, ui/talk.ts opens it from what they say): what one
// person offers, in tabs: Buy and Sell at a merchant's (their trade's goods only: game/market.ts; what they won't buy
// shows dimmed), the Stable (game/horse.ts: hire or buy a horse, give it back, pay what you owe), Carts where roads run
// on to other places and Ships from a port (game/journey.ts: passage, played on the map), and the Notices at the
// board (game/notices.ts; bounties are paid and quests handed in as you read it). Back returns to the talk; it closes
// when you walk off.
import { hero } from '../game/hero';
import { wares, sell, buy, sellPrice, buyPrice, buysIt } from '../game/market';
import type { Place, Trade } from '../game/market';
import { travel, hire, buyHorse, giveBack, payOwed, returnValue, horseNear, goodwill, STABLE } from '../game/horse';
import { passages, takePassage, ports, takeShip } from '../game/journey';
import { collectBounty, standingWords } from '../game/standing';
import { notices } from '../game/notices';
import { quests, take, handIn, hoursLeft, met } from '../game/quests';
import { ROLES } from '../game/folk';
import type { Folk } from '../game/folk';
import { tradeOf } from '../game/folk';
import { dX } from '../world/shape';
import { P } from '../game/player';
import { cell, describe } from './sheet';
import { app, clock } from '../app/state';

export const MARKET_CSS = `
#marketWin{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);width:min(var(--win),calc(100vw - 16px));max-height:calc(100vh - 150px);overflow:auto;z-index:24;background:#1f2c38f4;color:var(--ink);padding:10px;font-size:14px;box-shadow:inset 0 0 0 2px var(--ink),4px 4px 0 #0007}
#marketWin[hidden],body:not(.fpv) #marketWin{display:none}#marketWin h3{margin:0 0 6px;font-size:16px;color:var(--gold);display:flex;justify-content:space-between}
#marketWin h3 button{font:inherit;color:var(--ink);background:none;border:0;cursor:pointer;font-size:16px}
#marketWin .tabs{display:flex;gap:6px;margin-bottom:8px}#marketWin .tabs button,#marketWin .stable button{font:inherit;font-size:14px;color:var(--ink);background:#2c3c4a;border:0;padding:5px 10px;box-shadow:inset 0 0 0 2px #f1ece060;cursor:pointer}
#marketWin .tabs button[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--gold);color:var(--gold)}#marketWin .stable p{margin:4px 0}#marketWin .stable button{margin:3px 6px 3px 0;box-shadow:inset 0 0 0 2px var(--gold)}
#marketWin .msg{color:#ffd38a;margin-top:6px}#marketWin .grid .no{opacity:.35}#marketWin .back{margin-top:8px}`;

export type Tab = 'notices' | 'buy' | 'sell' | 'stable' | 'cart' | 'ship';
/** a counter: the place, who's behind it (none: the notice board), the tabs it has, and what Back does */
export interface Counter { place: Place; folk: Folk | null; tabs: Tab[]; back?: () => void }
const NAMES: Record<Tab, string> = { notices: 'Notices', buy: 'Buy', sell: 'Sell', stable: 'Stable', cart: 'Carts', ship: 'Ships' };
let win: HTMLElement, at: Counter | null = null, tab: Tab = 'buy', peek = -1, msg = '', ox = 0, oy = 0;
export function initMarket(w: HTMLElement) {
  win = w;
  win.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || !at) return; const d = b.dataset, p = at.place, f = at.folk, tr: Trade = f ? tradeOf(f) : 'folk', who = f?.id ?? 0;
    if (d.close !== undefined) { close(); return; }
    if (d.back !== undefined) { const bk = at.back; close(); bk?.(); return; }
    if (d.tab) { tab = d.tab as Tab; peek = -1; msg = tab === 'notices' ? settle(p) : ''; }
    else if (d.k !== undefined) { const k = +d.k; if (peek !== k) { peek = k; msg = ''; } else { msg = tab === 'sell' ? sell(p, tr, k, clock.time) : buy(p, tr, who, k, clock.time); peek = -1; } }
    else if (d.take !== undefined) { const q = notices(p)[+d.take]; msg = q ? take(q) ?? `Taken: ${q.title}` : 'Gone'; }
    else if (d.go !== undefined) { const r = takePassage(p, +d.go); if (!r) { close(); return; } msg = r; }
    else if (d.sail !== undefined) { const r = takeShip(p, +d.sail); if (!r) { close(); return; } msg = r; }
    else if (d.act) { const r = d.act === 'hire' ? hire(p) : d.act === 'buy' ? buyHorse(p) : d.act === 'back' ? giveBack(p) : payOwed(p);
      msg = r ?? (d.act === 'hire' ? 'Your horse is saddled beside you' : d.act === 'buy' ? 'The horse is yours: it waits beside you' : d.act === 'back' ? 'The stable takes the horse back' : 'Paid. They nod at you again'); }
    draw();
  });
}
/** bounties paid and quests handed in (as you read the notices) */
function settle(p: Place): string { const b = collectBounty(p.id), done = handIn(p.id); return [b ? `The reeve’s clerk pays you ${b} gold for the lairs you cleared near ${p.name}` : '', done].filter(Boolean).join(' · '); }
/** opens a counter at a tab */
export function openCounter(c: Counter, t: Tab) {
  at = c; tab = c.tabs.includes(t) ? t : c.tabs[0]; peek = -1; ox = P.x; oy = P.y; win.hidden = false; msg = tab === 'notices' ? settle(c.place) : '';
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* (none) */ } draw();
}
export function close() { at = null; win.hidden = true; }
export const marketOpen = () => !!at;
/** each frame: shut when you walk off or leave first person */
export function marketTick() { if (at && (app.mode !== 'fpv' || Math.hypot(dX(ox - P.x), oy - P.y) > 12)) close(); }
function draw() {
  if (!at) return; const h = hero(), p = at.place, f = at.folk, gw = goodwill(p.id), tr: Trade = f ? tradeOf(f) : 'folk', who = f?.id ?? 0, title = f ? ROLES[f.role].title : '';
  let s = `<h3><span>${f ? `${f.name}${title ? `, ${title}` : ''}` : 'The notice board'} · ${p.name}</span><button data-close aria-label="Close">✕</button></h3>`;
  if (at.tabs.length > 1) s += `<div class="tabs">${at.tabs.map(t => `<button data-tab="${t}" aria-pressed="${tab === t}">${NAMES[t]}</button>`).join('')}</div>`;
  if (tab === 'notices') {
    const ns = notices(p), mine = quests().taken; s += `<div class="stable">`;
    if (!ns.length) s += `<p>Nothing new on the board this week.</p>`;
    ns.forEach((q, k) => { s += `<p><b>${q.title}</b><br>${q.text}<br><span class="note">${q.reward.gold} gold · ${Math.round(hoursLeft(q) / 24 * 10) / 10} days</span><br><button data-take="${k}">Take it</button></p>`; });
    if (mine.length) s += `<p class="note">Yours: ${mine.map(q => `${q.title} (${met(q) ? 'done: back to ' + q.fromName : Math.round(hoursLeft(q)) + ' h left'})`).join(' · ')}</p>`;
    s += `</div>`;
  } else if (tab === 'sell') {
    s += `<div class="grid">${h.pack.map((it, k) => it && !buysIt(tr, it) ? `<span class="no">${cell(it, `data-k="${k}"`, peek === k)}</span>` : cell(it, `data-k="${k}"`, peek === k)).join('')}</div>`;
    const it = h.pack[peek]; if (it) s += `<div class="detail">${describe(it)}<div class="note">${buysIt(tr, it) ? `They’ll pay ${sellPrice(it, p, tr)} gold. Tap again to sell.` : 'Not their trade.'}</div></div>`;
  } else if (tab === 'buy') {
    const w = wares(p, tr, who); s += `<div class="grid">${w.map((it, k) => it.n ? cell(it, `data-k="${k}"`, peek === k) : '').join('')}</div>`;
    const it = w[peek]; if (it && it.n) s += `<div class="detail">${describe({ ...it, n: 1 })}<div class="note">${buyPrice({ ...it, n: 1 }, p)} gold${it.n > 1 ? ` each (${it.n} left)` : ''}. Tap again to buy.</div></div>`;
  } else if (tab === 'ship') {
    s += `<div class="stable"><p>Ships sail from the pier to the ports along the coast: quick, and the sea's quiet for now.</p>`;
    ports(p).forEach((q, k) => { s += `<p>${q.name} (${q.tier}) · ${(q.dist / 1000).toFixed(1)} thousand strides · ${Math.round(q.hours)} h<br><button data-sail="${k}">Sail (${q.fare} gold)</button></p>`; });
    s += `</div>`;
  } else if (tab === 'cart') {
    s += `<div class="stable"><p>Carts leave for the places the roads run to: slower than riding hard, and safer.</p>`;
    passages(p).forEach((q, k) => { s += `<p>${q.name} (${q.tier}) · ${(q.dist / 1000).toFixed(1)} thousand strides · ${Math.round(q.hours)} h<br><button data-go="${k}">Go (${q.fare} gold)</button></p>`; });
    s += `</div>`;
  } else {
    const T = travel(), H = T.horse, owed = T.owed[p.id] ?? 0; s += `<div class="stable">`;
    if (owed) s += `<p>You owe this stable ${owed} gold.</p><button data-act="pay">Pay ${owed} gold</button>`;
    if (!H) s += `<p>Hire a horse: ${STABLE.DEPOSIT} gold deposit and ${STABLE.DAY} a day, paid a day ahead; bring it back to any stable for the deposit. Lose it and you owe the rest of its price.</p>
      <button data-act="hire">Hire (${STABLE.DEPOSIT + STABLE.DAY} gold)</button><button data-act="buy">Buy one (${STABLE.BUY} gold)</button>`;
    else if (horseNear()) { const v = returnValue(); s += H.hired ? `<p>Your hired horse, from ${H.hired.name}. Back here: ${v >= 0 ? `${v} gold of the deposit returned` : `${-v} gold owed for the days over`}.</p><button data-act="back">Give it back</button>`
      : `<p>Your own horse. The stable would give ${v} gold for it.</p><button data-act="back">Sell it (${v} gold)</button>`; }
    else s += `<p>Your horse is somewhere else.</p>`;
    s += `</div>`;
  }
  const words = standingWords(gw); if (words) s += `<div class="note">${words}.</div>`;
  s += `<div class="note" style="margin-top:6px">Your purse: ${h.gold} gold</div>`;
  if (msg) s += `<div class="msg">${msg}</div>`;
  if (at.back) s += `<div class="tabs back"><button data-back>‹ Back</button></div>`;
  win.innerHTML = s;
}
