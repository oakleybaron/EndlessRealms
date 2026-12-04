// ui/sheet.ts — your character sheet (game/hero.ts, game/pack.ts), three tabs: Equipment (a figure with the twelve
// places you wear things round it, and what it all adds up to), Pack (its squares, the weight you carry, your gold)
// and Skills (stats to raise, skills, the journal). Tap a thing to see it below, with what you can do with it: wear,
// take off, eat, drop. ui/loot.ts shares the item squares (cell) and the details (describe).
import { hero, maxHp, xpToLevel, skillXpToLevel, raise, STATS, STAT_NAMES, STAT_NOTES, SKILL_GROUPS, strikeDamage, blockShare, protection, packSlots, stat } from '../game/hero';
import type { Stat } from '../game/hero';
import { EQUIP_SLOTS, SLOT_NAMES, def, itemName, itemColor, power, itemValue, itemWeight } from '../game/items';
import type { EquipSlot, Item } from '../game/items';
import { carryLimit, load, burden, wear, takeOff, eat, slotFor } from '../game/pack';
import { drop } from '../game/loot';
import { onChange } from '../game/state';
import { icon, figure } from './icons';

export const SHEET_CSS = `
#heroSheet{position:fixed;left:50%;transform:translateX(-50%);top:84px;width:min(380px,calc(100vw - 16px));max-height:calc(100vh - 94px);overflow:auto;z-index:25;background:#1f2c38;color:var(--ink);padding:8px 10px 10px;font-size:14px;line-height:1.4;box-shadow:inset 0 0 0 2px var(--ink),4px 4px 0 #0007}
body.showcase #heroSheet{top:138px;max-height:calc(100vh - 148px)}
#heroSheet[hidden],body:not(.fpv) #heroSheet{display:none}
.tabs{display:flex;gap:4px;margin-bottom:8px}.tabs button{flex:1;font:inherit;font-size:14px;color:var(--ink);background:#2c3c4a;border:0;padding:6px 4px;box-shadow:inset 0 0 0 2px #f1ece055;cursor:pointer}
.tabs button[aria-selected=true]{background:#3a4c5c;box-shadow:inset 0 0 0 2px var(--gold);color:var(--gold)}.tabs .x{flex:0 0 36px}
.doll{display:grid;grid-template-columns:auto 1fr auto;gap:6px;align-items:center}.doll .col{display:grid;gap:5px}
.doll .fig{display:grid;place-items:center;height:100%}.doll .fig img{width:min(96px,24vw);image-rendering:pixelated}
.cell{position:relative;width:48px;height:48px;padding:0;border:0;background:#2a3846;box-shadow:inset 0 0 0 2px #f1ece040;cursor:pointer;display:grid;place-items:center}
.cell img{width:36px;height:36px;image-rendering:pixelated;pointer-events:none}.cell .n{position:absolute;right:3px;bottom:1px;font-size:12px;color:var(--ink);text-shadow:1px 1px 0 #000}
.cell .slot{font-size:11px;opacity:.65;pointer-events:none}.cell.sel{background:#3e5060;outline:2px solid var(--gold);outline-offset:-2px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,48px);gap:5px;justify-content:center}
.sums{display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:center;margin:8px 0 2px;font-size:13px}.sums b{color:var(--gold)}
.loadbar{height:6px;background:#ffffff22;margin:2px 0 8px}.loadbar i{display:block;height:100%;background:#7aa84a}.loadbar.heavy i{background:#d8a040}.loadbar.over i{background:#c8503c}
.detail{margin-top:8px;padding:8px;background:#ffffff0d;min-height:20px}.detail .nm{font-size:15px}.detail .nt{font-style:italic;opacity:.8;font-size:13px}
.detail .acts{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}.detail .acts button,.lootacts button{font:inherit;font-size:14px;color:var(--ink);background:#2c3c4a;border:0;padding:6px 12px;box-shadow:inset 0 0 0 2px var(--gold);cursor:pointer}
.note{opacity:.75;font-size:12px}#heroSheet h3{margin:8px 0 2px;font-size:15px;color:var(--gold)}#heroSheet .row{display:flex;justify-content:space-between;gap:8px;align-items:center}
#heroSheet .row button{font:inherit;width:34px;height:30px;border:0;background:#2c3c4a;color:var(--ink);box-shadow:inset 0 0 0 2px var(--gold);cursor:pointer}
.pg{height:4px;background:#ffffff22;margin:1px 0 3px}.pg i{display:block;height:100%;background:var(--gold)}`;

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
/** an item square (a button): its icon, a count for stacks, a border in its grade's colour */
export function cell(it: Item | null | undefined, data: string, sel = false, label = ''): string {
  if (!it) return `<button class="cell${sel ? ' sel' : ''}" ${data} aria-label="${label || 'Empty'}">${label ? `<span class="slot">${label}</span>` : ''}</button>`;
  return `<button class="cell${sel ? ' sel' : ''}" ${data} aria-label="${esc(itemName(it))}" style="box-shadow:inset 0 0 0 2px ${itemColor(it)}"><img src="${icon(def(it).icon)}" alt="">${it.n > 1 ? `<span class="n">${it.n}</span>` : ''}</button>`;
}
/** what a thing is and does, for the details box */
export function describe(it: Item): string {
  const d = def(it), lines: string[] = [];
  if (d.damage) lines.push(`Damage ${f1(power(it, 'damage'))}`);
  if (d.block) lines.push(`Turns ${Math.round(power(it, 'block') * 100)}% of a blow`);
  if (d.protection) lines.push(`Protection ${f1(power(it, 'protection'))}`);
  if (d.slots) lines.push(`+${d.slots} pack squares, +${d.carry ?? 0} kg`);
  if (d.heal) lines.push(`Heals ${d.heal}`);
  for (const [k, v] of Object.entries(d.bonus ?? {})) lines.push(`+${v} ${STAT_NAMES[k as Stat]}`);
  return `<div class="nm" style="color:${itemColor(it)}">${esc(itemName(it))}${it.n > 1 ? ` ×${it.n}` : ''}</div>${lines.length ? `<div>${lines.join(' · ')}</div>` : ''}
    ${d.note ? `<div class="nt">${esc(d.note)}</div>` : ''}<div class="note">${itemWeight(it) && itemWeight(it) < .1 ? 'under 0.1' : f1(itemWeight(it))} kg · worth ${itemValue(it)} gold</div>`;
}

let root: HTMLElement, tab: 'gear' | 'pack' | 'self' = 'gear', sel: { slot?: EquipSlot; i?: number } = {}, msg = '';
export function initSheet(el: HTMLElement) {
  root = el;
  root.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return; const h = hero(); msg = '';
    if (b.dataset.tab) { tab = b.dataset.tab as typeof tab; sel = {}; }
    else if (b.classList.contains('x')) { toggleSheet(false); return; }
    else if (b.dataset.slot) sel = sel.slot === b.dataset.slot ? {} : { slot: b.dataset.slot as EquipSlot };
    else if (b.dataset.i) sel = sel.i === +b.dataset.i ? {} : { i: +b.dataset.i };
    else if (b.dataset.raise) raise(b.dataset.raise as Stat);
    else if (b.dataset.act) { const a = b.dataset.act;
      msg = (a === 'off' && sel.slot ? takeOff(h, sel.slot) : a === 'wear' && sel.i !== undefined ? wear(h, sel.i) : a === 'eat' && sel.i !== undefined ? eat(h, sel.i) : null) ?? '';
      if (a === 'drop' && sel.i !== undefined) drop(sel.i);
      if (!msg && a !== 'eat') sel = {}; if (a === 'eat' && sel.i !== undefined && !h.pack[sel.i]) sel = {}; }
    draw();
  });
  onChange(w => { if ((w === 'hero' || w === 'loaded') && !root.hidden) draw(); });
}
export const sheetOpen = () => !!root && !root.hidden;
export function toggleSheet(on = root.hidden) {
  root.hidden = !on; document.getElementById('heroBtn')?.setAttribute('aria-expanded', String(on)); sel = {}; msg = '';
  if (on) { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* (none) */ } draw(); }
}

function draw() {
  const h = hero();
  let s = `<div class="tabs" role="tablist">${([['gear', 'Equipment'], ['pack', 'Pack'], ['self', 'Skills']] as const).map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${n}</button>`).join('')}<button class="x" aria-label="Close">✕</button></div>`;
  if (tab === 'gear') {
    const col = (sls: readonly EquipSlot[]) => `<div class="col">${sls.map(sl => cell(h.equip[sl], `data-slot="${sl}"`, sel.slot === sl, SLOT_NAMES[sl])).join('')}</div>`;
    s += `<div class="doll">${col(EQUIP_SLOTS.slice(0, 6))}<div class="fig"><img src="${figure()}" alt="You"></div>${col(EQUIP_SLOTS.slice(6))}</div>
      <div class="sums"><span>Damage <b>${f1(strikeDamage(h))}</b></span><span>Shield <b>${Math.round(blockShare(h) * 100)}%</b></span><span>Protection <b>${f1(protection(h))}</b></span></div>`;
    if (sel.slot) { const it = h.equip[sel.slot]; s += `<div class="detail">${it ? describe(it) + `<div class="acts"><button data-act="off">Take off</button></div>` : `<span class="note">Nothing worn here (${SLOT_NAMES[sel.slot].toLowerCase()}). Wear something from your pack.</span>`}</div>`; }
  } else if (tab === 'pack') {
    const L = load(h), C = carryLimit(h), b = burden(h);
    s += `<div class="row"><span>Load <b>${f1(L)}</b> / ${f1(C)} kg${b ? ` · <b style="color:${b > 1 ? '#ff9a86' : '#e8c66a'}">${b > 1 ? 'overloaded: slow' : 'heavy: no running'}</b>` : ''}</span><span><b style="color:var(--gold)">${h.gold}</b> gold</span></div>
      <div class="loadbar${b > 1 ? ' over' : b ? ' heavy' : ''}"><i style="width:${Math.min(100, L / C * 100).toFixed(0)}%"></i></div>
      <div class="grid">${h.pack.map((it, i) => cell(it, `data-i="${i}"`, sel.i === i)).join('')}</div>
      <div class="note" style="text-align:center;margin-top:4px">${h.pack.filter(Boolean).length} of ${packSlots(h)} squares</div>`;
    if (sel.i !== undefined && h.pack[sel.i]) { const it = h.pack[sel.i]!, d = def(it), sl = slotFor(h, it), now = sl ? h.equip[sl] : undefined;
      s += `<div class="detail">${describe(it)}${now ? `<div class="note">Instead of ${esc(itemName(now))}</div>` : ''}<div class="acts">${d.wear ? '<button data-act="wear">Wear</button>' : ''}${d.heal ? '<button data-act="eat">Eat</button>' : ''}<button data-act="drop">Drop</button></div></div>`; }
  } else {
    const pc = (a: number, b: number) => Math.max(0, Math.min(100, a / b * 100)).toFixed(0);
    s += `<div class="row"><b>${esc(h.name)}</b><span>Level ${h.level} · ${h.xp} / ${xpToLevel(h.level)} XP</span></div><div class="pg"><i style="width:${pc(h.xp, xpToLevel(h.level))}%"></i></div>
      <div class="row note"><span>${Math.round(h.hp)} / ${maxHp(h)} health</span><span>${h.gold} gold</span></div>
      <h3>Stats${h.points ? ` · ${h.points} point${h.points > 1 ? 's' : ''} to spend` : ''}</h3>`;
    for (const k of STATS) { const bonus = stat(h, k) - h.stats[k];
      s += `<div class="row"><span>${STAT_NAMES[k]} <b>${h.stats[k]}${bonus ? `<span style="color:#d7a6ff">+${bonus}</span>` : ''}</b> <span class="note">${STAT_NOTES[k]}</span></span>${h.points ? `<button data-raise="${k}" aria-label="Raise ${STAT_NAMES[k]}">+</button>` : ''}</div>`; }
    for (const [g, ks] of SKILL_GROUPS) { s += `<h3>${g}</h3>`;
      for (const k of ks) { const v = h.skills[k]; s += `<div class="row"><span>${k[0].toUpperCase() + k.slice(1)}</span><b>${v.level}</b></div><div class="pg"><i style="width:${pc(v.xp, skillXpToLevel(v.level))}%"></i></div>`; } }
    s += `<h3>Journal</h3><div class="note">${h.found.length} place${h.found.length === 1 ? '' : 's'} found${h.beaten.length ? ` · beaten ${h.beaten.length} time${h.beaten.length > 1 ? 's' : ''}` : ''}. Skills grow as you use them; levels come from fights and finding places.</div>`;
  }
  if (msg) s += `<div class="detail" style="color:#ff9a86">${esc(msg)}</div>`;
  root.innerHTML = s;
}
