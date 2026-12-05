// ui/market.ts — a settlement's market (game/market.ts), opened with the use button where you stand in a place: Sell
// (your pack: tap a thing for what the merchant pays, tap again to sell it), Buy (today's stock: tap for the price,
// again to buy one), and in a town or a city the Stable (game/horse.ts: hire or buy a horse, give it back, pay what you
// owe), Carts where a road runs on to other places (game/journey.ts: passage, played on the map), and the Inn in a
// hamlet or bigger (game/rest.ts: a bed for the night). It closes when you walk off.
import { hero } from '../game/hero';
import { wares, sell, buy, sellPrice, buyPrice } from '../game/market';
import type { Place } from '../game/market';
import { marketHooks } from '../game/market';
import { travel, hire, buyHorse, giveBack, payOwed, returnValue, hasStable, horseNear, goodwill, STABLE } from '../game/horse';
import { passages, takePassage, ports, takeShip } from '../game/journey';
import { hasInn, sleepAtInn, REST } from '../game/rest';
import { collectBounty, standingWords } from '../game/standing';
import { shunned } from '../game/sorcery';
import { notices } from '../game/notices';
import { quests, take, handIn, hoursLeft, met } from '../game/quests';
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
#marketWin .msg{color:#ffd38a;margin-top:6px}`;

let win: HTMLElement, at: Place | null = null, tab: 'notices' | 'sell' | 'buy' | 'stable' | 'cart' | 'ship' | 'inn' = 'sell', peek = -1, msg = '', ox = 0, oy = 0;
export function initMarket(w: HTMLElement) {
  win = w; marketHooks.open = p => { at = p; tab = 'sell'; peek = -1; ox = P.x; oy = P.y; win.hidden = false;
    const b = collectBounty(p.id), done = handIn(p.id); msg = [b ? `The reeve pays you ${b} gold for the lairs you cleared near ${p.name}` : '', done].filter(Boolean).join(' · ');
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* (none) */ } draw(); };
  win.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || !at) return; const d = b.dataset;
    if (d.close !== undefined) { close(); return; }
    if (d.tab) { tab = d.tab as typeof tab; peek = -1; msg = ''; }
    else if (d.k !== undefined) { const k = +d.k; if (peek !== k) { peek = k; msg = ''; } else { msg = tab === 'sell' ? sell(at, k, clock.time) : buy(at, k, clock.time); peek = -1; } }
    else if (d.take !== undefined) { const q = notices(at)[+d.take]; msg = q ? take(q) ?? `Taken: ${q.title}` : 'Gone'; }
    else if (d.sleep !== undefined) msg = sleepAtInn(at) ?? 'You sleep the night through and wake rested';
    else if (d.go !== undefined) { const r = takePassage(at, +d.go); if (!r) { close(); return; } msg = r; }
    else if (d.sail !== undefined) { const r = takeShip(at, +d.sail); if (!r) { close(); return; } msg = r; }
    else if (d.act) { const r = d.act === 'hire' ? hire(at) : d.act === 'buy' ? buyHorse(at) : d.act === 'back' ? giveBack(at) : payOwed(at);
      msg = r ?? (d.act === 'hire' ? 'Your horse is saddled beside you' : d.act === 'buy' ? 'The horse is yours: it waits beside you' : d.act === 'back' ? 'The stable takes the horse back' : 'Paid. They nod at you again'); }
    draw();
  });
}
export function close() { at = null; win.hidden = true; }
export const marketOpen = () => !!at;
/** each frame: shut when you walk off or leave first person */
export function marketTick() { if (at && (app.mode !== 'fpv' || Math.hypot(dX(ox - P.x), oy - P.y) > 12)) close(); }
function draw() {
  if (!at) return; const h = hero(), p = at, gw = goodwill(p.id);
  let s = `<h3><span>${p.name} · market</span><button data-close aria-label="Close">✕</button></h3>`;
  if (shunned(gw)) { win.innerHTML = s + `<div class="msg">They bar their doors and won’t meet your eyes. Corruption like yours isn’t welcome in ${p.name}.</div>`; return; } // (game/sorcery.ts)
  s += `<div class="tabs"><button data-tab="notices" aria-pressed="${tab === 'notices'}">Notices</button><button data-tab="sell" aria-pressed="${tab === 'sell'}">Sell</button><button data-tab="buy" aria-pressed="${tab === 'buy'}">Buy</button>${hasStable(p) ? `<button data-tab="stable" aria-pressed="${tab === 'stable'}">Stable</button>` : ''}${passages(p).length ? `<button data-tab="cart" aria-pressed="${tab === 'cart'}">Carts</button>` : ''}${ports(p).length ? `<button data-tab="ship" aria-pressed="${tab === 'ship'}">Ships</button>` : ''}${hasInn(p) ? `<button data-tab="inn" aria-pressed="${tab === 'inn'}">Inn</button>` : ''}</div>`;
  if (tab === 'notices') {
    const ns = notices(p), mine = quests().taken; s += `<div class="stable">`;
    if (!ns.length) s += `<p>Nothing new on the board this week.</p>`;
    ns.forEach((q, k) => { s += `<p><b>${q.title}</b><br>${q.text}<br><span class="note">${q.reward.gold} gold · ${Math.round(hoursLeft(q) / 24 * 10) / 10} days</span><br><button data-take="${k}">Take it</button></p>`; });
    if (mine.length) s += `<p class="note">Yours: ${mine.map(q => `${q.title} (${met(q) ? 'done: back to ' + q.fromName : Math.round(hoursLeft(q)) + ' h left'})`).join(' · ')}</p>`;
    s += `</div>`;
  } else if (tab === 'sell') {
    s += `<div class="grid">${h.pack.map((it, k) => cell(it, `data-k="${k}"`, peek === k)).join('')}</div>`;
    const it = h.pack[peek]; if (it) s += `<div class="detail">${describe(it)}<div class="note">They’ll pay ${sellPrice(it, p)} gold. Tap again to sell.</div></div>`;
  } else if (tab === 'buy') {
    const w = wares(p); s += `<div class="grid">${w.map((it, k) => it.n ? cell(it, `data-k="${k}"`, peek === k) : '').join('')}</div>`;
    const it = w[peek]; if (it && it.n) s += `<div class="detail">${describe({ ...it, n: 1 })}<div class="note">${buyPrice({ ...it, n: 1 }, p)} gold${it.n > 1 ? ` each (${it.n} left)` : ''}. Tap again to buy.</div></div>`;
  } else if (tab === 'inn') {
    s += `<div class="stable"><p>A bed for the night: you sleep till morning and wake rested.</p><button data-sleep>Sleep (${REST.BED[p.tier]} gold)</button></div>`;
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
  win.innerHTML = s;
}
