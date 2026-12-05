// ui/loot.ts — searching things (game/loot.ts): a button at the bottom middle, between your thumbs, when something is in
// reach ("Search the dead wolf"; R on a keyboard, X on a controller), and the window that opens on it: what's inside
// as item squares (tap one to take it), Take all, and how full your pack is. It closes when you walk off. Searching
// again with the window open takes everything. With nothing to search, the same button climbs a tower you stand at
// the foot of, or climbs down from its top (game/lookouts.ts).
import { hero, packSlots } from '../game/hero';
import { carryLimit, load } from '../game/pack';
import { within, take, takeAll, LOOT } from '../game/loot';
import type { Container } from '../game/loot';
import { dX } from '../world/shape';
import { P } from '../game/player';
import { cell, describe } from './sheet';
import { app } from '../app/state';
import { lookoutAct, doLookout } from '../game/lookouts';

export const LOOT_CSS = `
#lootPrompt{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);display:none;z-index:16;font-size:16px;color:var(--ink);background:#1f2c38e0;border:0;padding:9px 16px;box-shadow:inset 0 0 0 2px var(--gold),3px 3px 0 #0006;cursor:pointer;white-space:nowrap}
body.fpv.adventure #lootPrompt.on{display:block}
#lootWin{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);width:min(340px,calc(100vw - 16px));z-index:24;background:#1f2c38f4;color:var(--ink);padding:10px;font-size:14px;box-shadow:inset 0 0 0 2px var(--ink),4px 4px 0 #0007}
#lootWin[hidden],body:not(.fpv) #lootWin{display:none}#lootWin h3{margin:0 0 8px;font-size:16px;color:var(--gold);display:flex;justify-content:space-between}
#lootWin h3 button{font:inherit;color:var(--ink);background:none;border:0;cursor:pointer;font-size:16px}
.lootacts{display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:8px}`;

let prompt: HTMLButtonElement, win: HTMLElement, open: Container | null = null, msg = '', peek = -1;
export function initLoot(p: HTMLButtonElement, w: HTMLElement) {
  prompt = p; win = w;
  prompt.addEventListener('click', () => search());
  win.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || !open) return;
    if (b.dataset.close !== undefined) { close(); return; }
    if (b.dataset.all !== undefined) { msg = takeAll(open) ?? ''; if (!open.items.length) { close(); return; } }
    else if (b.dataset.k !== undefined) { const k = +b.dataset.k; if (peek !== k) peek = k; else { msg = take(open, k) ?? ''; peek = -1; } }
    draw();
  });
}
/** search what's in reach (or, with its window open, take everything; or, with nothing to search, climb) */
export function search() {
  if (open) { msg = takeAll(open) ?? ''; if (!open.items.length) close(); else draw(); return; }
  const c = within(), a = (!c || (!c.items.length && c.searched)) && lookoutAct(); if (a) { doLookout(a); return; } if (!c) return; open = c; c.searched = true; msg = ''; peek = -1; win.hidden = false;
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* (none) */ }
  draw();
}
export function close() { open = null; win.hidden = true; }
export const lootOpen = () => !!open;
/** each frame: the button when something's in reach; the window shuts when you walk off */
export function lootTick() {
  if (app.mode !== 'fpv') { if (open) close(); prompt.classList.remove('on'); return; }
  if (open && Math.hypot(dX(open.x - P.x), open.y - P.y) > LOOT.REACH + 1.5) close();
  const c = open ? null : within(), label = c && (c.items.length || !c.searched) ? `Search: ${c.name.replace(/^A /, 'a ').replace(/^Your /, 'your ')}` : open ? '' : lookoutAct()?.label ?? '';
  if (prompt.textContent !== label) prompt.textContent = label; prompt.classList.toggle('on', !!label);
}
function draw() {
  if (!open) return; const h = hero(), c = open;
  // a first tap shows what a thing is, a second takes it
  let s = `<h3><span>${c.name}</span><button data-close aria-label="Close">✕</button></h3>`;
  s += c.items.length ? `<div class="grid">${c.items.map((it, k) => cell(it, `data-k="${k}"`, peek === k)).join('')}</div>` : `<div class="note">Nothing ${c.kind === 'corpse' ? 'worth taking' : 'left'}.</div>`;
  if (peek >= 0 && c.items[peek]) s += `<div class="detail">${describe(c.items[peek])}<div class="note">Tap again to take it.</div></div>`;
  s += `<div class="lootacts"><span class="note">Pack ${h.pack.filter(Boolean).length}/${packSlots(h)} · ${Math.round(load(h) * 10) / 10}/${Math.round(carryLimit(h))} kg</span>${c.items.length ? '<button data-all>Take all</button>' : ''}</div>`;
  if (msg) s += `<div class="note" style="color:#ff9a86;margin-top:4px">${msg}</div>`;
  win.innerHTML = s;
}
