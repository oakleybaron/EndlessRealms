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
import { sorcery, stageOf, STAGES, powers, POWERS } from '../game/sorcery';
import { journalHtml, JOURNAL_CSS } from './journal';
import { padOn } from '../input/padmenu';

export const SHEET_CSS = `
:root{--cell:48px;--win:380px;--winfont:14px}
@media (min-width:900px) and (min-height:640px){:root{--cell:60px;--win:520px;--winfont:16px}}
@media (min-width:1400px) and (min-height:860px){:root{--cell:72px;--win:640px;--winfont:18px}}
#heroSheet,#lootWin,#marketWin{font-size:var(--winfont)!important}
.cmp{font-size:.9em}.cmp .up{color:#9ad683}.cmp .dn{color:#ff9a86}
#heroSheet{position:fixed;left:50%;transform:translateX(-50%);top:84px;width:min(var(--win),calc(100vw - 16px));max-height:calc(100vh - 94px);overflow:auto;z-index:25;background:#1f2c38;color:var(--ink);padding:8px 10px 10px;font-size:14px;line-height:1.4;box-shadow:inset 0 0 0 2px var(--ink),4px 4px 0 #0007}
body.showcase #heroSheet{top:138px;max-height:calc(100vh - 148px)}
#heroSheet[hidden],body:not(.fpv) #heroSheet{display:none}
.tabs{display:flex;gap:4px;margin-bottom:8px}.tabs button{flex:1;font:inherit;font-size:14px;color:var(--ink);background:#2c3c4a;border:0;padding:6px 4px;box-shadow:inset 0 0 0 2px #f1ece055;cursor:pointer}
.tabs button[aria-selected=true]{background:#3a4c5c;box-shadow:inset 0 0 0 2px var(--gold);color:var(--gold)}.tabs .x{flex:0 0 36px}
.doll{display:grid;grid-template-columns:auto 1fr auto;gap:6px;align-items:center}.doll .col{display:grid;gap:5px}
.doll .fig{display:grid;place-items:center;height:100%}.doll .fig img{width:min(96px,24vw);image-rendering:pixelated}
.cell{position:relative;width:var(--cell);height:var(--cell);padding:0;border:0;background:#2a3846;box-shadow:inset 0 0 0 2px #f1ece040;cursor:pointer;display:grid;place-items:center}
.cell img{width:calc(var(--cell) * .75);height:calc(var(--cell) * .75);image-rendering:pixelated;pointer-events:none}.cell .n{position:absolute;right:3px;bottom:1px;font-size:12px;color:var(--ink);text-shadow:1px 1px 0 #000}
.cell .slot{font-size:11px;opacity:.65;pointer-events:none}.cell.sel{background:#3e5060;outline:2px solid var(--gold);outline-offset:-2px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,var(--cell));gap:5px;justify-content:center}
.sums{display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:center;margin:8px 0 2px;font-size:13px}.sums b{color:var(--gold)}
.loadbar{height:6px;background:#ffffff22;margin:2px 0 8px}.loadbar i{display:block;height:100%;background:#7aa84a}.loadbar.heavy i{background:#d8a040}.loadbar.over i{background:#c8503c}
.detail{margin-top:8px;padding:8px;background:#ffffff0d;min-height:20px}.detail .nm{font-size:15px}.detail .nt{font-style:italic;opacity:.8;font-size:13px}
.detail .acts{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}.detail .acts button,.lootacts button{font:inherit;font-size:14px;color:var(--ink);background:#2c3c4a;border:0;padding:6px 12px;box-shadow:inset 0 0 0 2px var(--gold);cursor:pointer}
.note{opacity:.75;font-size:12px}#heroSheet h3{margin:8px 0 2px;font-size:15px;color:var(--gold)}#heroSheet .row{display:flex;justify-content:space-between;gap:8px;align-items:center}
#heroSheet .row button{font:inherit;width:34px;height:30px;border:0;background:#2c3c4a;color:var(--ink);box-shadow:inset 0 0 0 2px var(--gold);cursor:pointer}
.pg{height:4px;background:#ffffff22;margin:1px 0 3px}.pg i{display:block;height:100%;background:var(--gold)}
#heroSheet .padhint{text-align:center;margin-top:8px}${JOURNAL_CSS}`;

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
/** an item square (a button): its icon, a count for stacks, a border in its grade's colour */
export function cell(it: Item | null | undefined, data: string, sel = false, label = ''): string {
  if (!it) return `<button class="cell${sel ? ' sel' : ''}" ${data} aria-label="${label || 'Empty'}">${label ? `<span class="slot">${label}</span>` : ''}</button>`;
  return `<button class="cell${sel ? ' sel' : ''}" ${data} aria-label="${esc(itemName(it))}" style="box-shadow:inset 0 0 0 2px ${itemColor(it)}"><img src="${icon(def(it).icon)}" alt="">${it.n > 1 ? `<span class="n">${it.n}</span>` : ''}</button>`;
}
/** what a thing is and does, for the details box */
/** what a wearable thing would change against what you wear in its place (green better, red worse) */
function compare(it: Item): string {
  const h = hero(), sl = slotFor(h, it), now = sl ? h.equip[sl] : undefined; if (!sl || now === it || Object.values(h.equip).includes(it)) return '';
  const d = def(it), parts: string[] = [], dn = now ? def(now) : null;
  const one = (name: string, a: number, b: number, k = 1) => { const v = Math.round((a - b) * k * 10) / 10; if (v) parts.push(`<span class="${v > 0 ? 'up' : 'dn'}">${v > 0 ? '+' : ''}${v}${k === 100 ? '%' : ''} ${name}</span>`); };
  if (d.damage || dn?.damage) one('damage', d.damage ? power(it, 'damage') : 0, now && dn!.damage ? power(now, 'damage') : 4);
  if (d.block || dn?.block) one('turned', d.block ? power(it, 'block') : 0, now && dn!.block ? power(now, 'block') : 0, 100);
  if (d.protection || dn?.protection) one('protection', d.protection ? power(it, 'protection') : 0, now && dn!.protection ? power(now, 'protection') : 0);
  if (d.slots || dn?.slots) one('pack squares', d.slots ?? 0, dn?.slots ?? 0);
  for (const k of STATS) one(STAT_NAMES[k], d.bonus?.[k] ?? 0, dn?.bonus?.[k] ?? 0);
  return `<div class="cmp">${now ? `Against your ${esc(itemName(now).toLowerCase())}` : 'Nothing worn there'}: ${parts.length ? parts.join(' · ') : 'no different'}</div>`;
}
/** the best of a wearable thing, to sort what fits a slot */
const best = (it: Item) => { const d = def(it); return (d.damage ? power(it, 'damage') : 0) + (d.block ? power(it, 'block') * 20 : 0) + (d.protection ? power(it, 'protection') * 3 : 0) + (d.slots ?? 0) + Object.values(d.bonus ?? {}).reduce((a, b) => a + (b ?? 0) * 4, 0) + (d.named ? 2 : 0); };
export function describe(it: Item): string {
  const d = def(it), lines: string[] = [];
  if (d.damage) lines.push(`Damage ${f1(power(it, 'damage'))}`);
  if (d.block) lines.push(`Turns ${Math.round(power(it, 'block') * 100)}% of a blow`);
  if (d.protection) lines.push(`Protection ${f1(power(it, 'protection'))}`);
  if (d.slots) lines.push(`+${d.slots} pack squares, +${d.carry ?? 0} kg`);
  if (d.heal) lines.push(`Heals ${d.heal}`);
  for (const [k, v] of Object.entries(d.bonus ?? {})) lines.push(`+${v} ${STAT_NAMES[k as Stat]}`);
  return `<div class="nm" style="color:${itemColor(it)}">${esc(itemName(it))}${it.n > 1 ? ` ×${it.n}` : ''}</div>${lines.length ? `<div>${lines.join(' · ')}</div>` : ''}
    ${d.note ? `<div class="nt">${esc(d.note)}</div>` : ''}${d.wear ? compare(it) : ''}<div class="note">${itemWeight(it) && itemWeight(it) < .1 ? 'under 0.1' : f1(itemWeight(it))} kg · worth ${itemValue(it)} gold</div>`;
}

let root: HTMLElement, tab: 'gear' | 'pack' | 'self' | 'log' = 'gear', sel: { slot?: EquipSlot; i?: number } = {}, msg = '', peekFit = -1;
export function initSheet(el: HTMLElement) {
  root = el;
  root.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return; const h = hero(); msg = '';
    if (b.dataset.tab) { tab = b.dataset.tab as typeof tab; sel = {}; }
    else if (b.classList.contains('x')) { toggleSheet(false); return; }
    else if (b.dataset.slot) { sel = sel.slot === b.dataset.slot ? {} : { slot: b.dataset.slot as EquipSlot }; peekFit = -1; }
    else if (b.dataset.fit) { const i = +b.dataset.fit; if (peekFit !== i) peekFit = i; else { msg = wear(h, i) ?? ''; peekFit = -1; } }
    else if (b.dataset.i) sel = sel.i === +b.dataset.i ? {} : { i: +b.dataset.i };
    else if (b.dataset.raise) raise(b.dataset.raise as Stat);
    else if (b.dataset.act) { const a = b.dataset.act;
      msg = (a === 'off' && sel.slot ? takeOff(h, sel.slot) : a === 'wear' && sel.i !== undefined ? wear(h, sel.i) : a === 'eat' && sel.i !== undefined ? eat(h, sel.i) : null) ?? '';
      if (a === 'drop' && sel.i !== undefined) drop(sel.i);
      if (!msg && a !== 'eat') sel = {}; if (a === 'eat' && sel.i !== undefined && !h.pack[sel.i]) sel = {}; }
    draw();
  });
  // a controller's X on a square (input/padmenu.ts): its main thing straight away (wear, eat; take off what's worn)
  root.addEventListener('padalt', e => { const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return; const h = hero(); msg = '';
    if (b.dataset.slot) { const sl = b.dataset.slot as EquipSlot; if (h.equip[sl]) { msg = takeOff(h, sl) ?? ''; sel = {}; } }
    else if (b.dataset.i || b.dataset.fit) { const i = +(b.dataset.i ?? b.dataset.fit!), it = h.pack[i]; if (!it) return; const d = def(it);
      if (d.wear) msg = wear(h, i) ?? ''; else if (d.heal) msg = eat(h, i) ?? ''; else { msg = 'Nothing to do with that but look at it, or drop it'; } sel = {}; peekFit = -1; }
    draw(); });
  onChange(w => { if ((w === 'hero' || w === 'loaded') && !root.hidden) draw(); });
}
export const sheetOpen = () => !!root && !root.hidden;
/** the J key and the controller's Menu button: the journal page (again: shut) */
export function journalKey() { if (!root.hidden && tab === 'log') toggleSheet(false); else { tab = 'log'; toggleSheet(true); } }
export function toggleSheet(on = root.hidden) {
  root.hidden = !on; document.getElementById('heroBtn')?.setAttribute('aria-expanded', String(on)); sel = {}; msg = '';
  if (on) { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* (none) */ } draw(); }
}

function draw() {
  const h = hero();
  let s = `<div class="tabs" role="tablist">${([['gear', 'Equipment'], ['pack', 'Pack'], ['self', 'Skills'], ['log', 'Journal']] as const).map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${n}</button>`).join('')}<button class="x" aria-label="Close">✕</button></div>`;
  if (tab === 'gear') {
    const col = (sls: readonly EquipSlot[]) => `<div class="col">${sls.map(sl => cell(h.equip[sl], `data-slot="${sl}"`, sel.slot === sl, SLOT_NAMES[sl])).join('')}</div>`;
    s += `<div class="doll">${col(EQUIP_SLOTS.slice(0, 6))}<div class="fig"><img src="${figure(stageOf())}" alt="You"></div>${col(EQUIP_SLOTS.slice(6))}</div>
      <div class="sums"><span>Damage <b>${f1(strikeDamage(h))}</b></span><span>Shield <b>${Math.round(blockShare(h) * 100)}%</b></span><span>Protection <b>${f1(protection(h))}</b></span></div>`;
    if (sel.slot) { const sl = sel.slot, want = sl === 'ring1' || sl === 'ring2' ? 'ring' : sl, fits = h.pack.map((it, i) => [it, i] as [Item | null, number]).filter(([it]) => it && def(it).wear === want).sort((a, b) => best(b[0]!) - best(a[0]!));
      s += `<div class="detail"><div class="note">${fits.length ? `In your pack for this (${SLOT_NAMES[sl].toLowerCase()}), best first: tap one to see it, again to wear it` : `Nothing in your pack for this (${SLOT_NAMES[sl].toLowerCase()})`}</div>${fits.length ? `<div class="grid">${fits.map(([it, i]) => cell(it, `data-fit="${i}"`, peekFit === i)).join('')}</div>` : ''}${peekFit >= 0 && h.pack[peekFit] ? describe(h.pack[peekFit]!) : ''}</div>`; }
    if (sel.slot) { const it = h.equip[sel.slot]; s += `<div class="detail">${it ? describe(it) + `<div class="acts"><button data-act="off">Take off</button></div>` : `<span class="note">Nothing worn here (${SLOT_NAMES[sel.slot].toLowerCase()}). Wear something from your pack.</span>`}</div>`; }
  } else if (tab === 'pack') {
    const L = load(h), C = carryLimit(h), b = burden(h);
    s += `<div class="row"><span>Load <b>${f1(L)}</b> / ${f1(C)} kg${b ? ` · <b style="color:${b > 1 ? '#ff9a86' : '#e8c66a'}">${b > 1 ? 'overloaded: slow' : 'heavy: no running'}</b>` : ''}</span><span><b style="color:var(--gold)">${h.gold}</b> gold</span></div>
      <div class="loadbar${b > 1 ? ' over' : b ? ' heavy' : ''}"><i style="width:${Math.min(100, L / C * 100).toFixed(0)}%"></i></div>
      <div class="grid">${h.pack.map((it, i) => cell(it, `data-i="${i}"`, sel.i === i)).join('')}</div>
      <div class="note" style="text-align:center;margin-top:4px">${h.pack.filter(Boolean).length} of ${packSlots(h)} squares</div>`;
    if (sel.i !== undefined && h.pack[sel.i]) { const it = h.pack[sel.i]!, d = def(it), sl = slotFor(h, it), now = sl ? h.equip[sl] : undefined;
      s += `<div class="detail">${describe(it)}${now ? `<div class="note">Instead of ${esc(itemName(now))}</div>` : ''}<div class="acts">${d.wear ? '<button data-act="wear">Wear</button>' : ''}${d.heal ? '<button data-act="eat">Eat</button>' : ''}<button data-act="drop">Drop</button></div></div>`; }
  } else if (tab === 'log') s += journalHtml();
  else {
    const pc = (a: number, b: number) => Math.max(0, Math.min(100, a / b * 100)).toFixed(0);
    s += `<div class="row"><b>${esc(h.name)}</b><span>Level ${h.level} · ${h.xp} / ${xpToLevel(h.level)} XP</span></div><div class="pg"><i style="width:${pc(h.xp, xpToLevel(h.level))}%"></i></div>
      <div class="row note"><span>${Math.round(h.hp)} / ${maxHp(h)} health</span><span>${h.gold} gold</span></div>
      <h3>Stats${h.points ? ` · ${h.points} point${h.points > 1 ? 's' : ''} to spend` : ''}</h3>`;
    for (const k of STATS) { const bonus = stat(h, k) - h.stats[k];
      s += `<div class="row"><span>${STAT_NAMES[k]} <b>${h.stats[k]}${bonus ? `<span style="color:#d7a6ff">+${bonus}</span>` : ''}</b> <span class="note">${STAT_NOTES[k]}</span></span>${h.points ? `<button data-raise="${k}" aria-label="Raise ${STAT_NAMES[k]}">+</button>` : ''}</div>`; }
    for (const [g, ks] of SKILL_GROUPS) { s += `<h3>${g}</h3>`;
      for (const k of ks) { const v = h.skills[k]; s += `<div class="row"><span>${k[0].toUpperCase() + k.slice(1)}</span><b>${v.level}</b></div><div class="pg"><i style="width:${pc(v.xp, skillXpToLevel(v.level))}%"></i></div>`; } }
    { const S = sorcery(), k = stageOf(), ps = powers();
      if (S.corruption > 0 || ps.length) { s += `<h3>Sorcery</h3><div class="row"><span>${STAGES[k][1]}</span><span class="note">corruption ${Math.round(S.corruption)} of 100: your powers ${Math.round(S.corruption / .6)}% stronger</span></div><div class="pg"><i style="width:${S.corruption.toFixed(0)}%;background:#9a6ad8"></i></div>`;
        for (const p of ps) { const c = POWERS[p].cost; s += `<div class="note"><b style="color:#d8b8ff">${POWERS[p].name}</b>: ${POWERS[p].does}. Each use: ${c.corruption} corruption${c.hp ? `, ${c.hp} health` : ''}${c.stamina ? `, ${c.stamina} stamina` : ''}${c.hours ? `, ${c.hours} hour` : ''}${POWERS[p].open ? '; it shows' : ''}.</div>`; }
        for (const pa of S.pacts) s += `<div class="note">A pact with ${esc(pa.patron)}: it feeds on you hour by hour.</div>`; } }
    s += `<div class="note" style="margin-top:8px">Skills grow as you use them; levels come from fights and finding places.</div>`;
  }
  if (msg) s += `<div class="detail" style="color:#ff9a86">${esc(msg)}</div>`;
  if (padOn()) s += `<div class="note padhint">LB / RB: pages · A: choose · ${tab === 'pack' || tab === 'gear' ? 'X: wear, eat or take off · ' : ''}B: close</div>`;
  root.innerHTML = s;
}
