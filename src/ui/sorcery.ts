// ui/sorcery.ts — sorcery on screen (game/sorcery.ts): a button for each power you have, on the right above your
// thumb (tap to cast; keys 1, 2, 3; a controller's D-pad left casts the chosen one, right chooses the next), a flash
// when one is cast, the corruption bar under the others, and the pact a shrine's altar offers (its patron, what it
// gives, what it costs). Your hands' look is ui/hero.ts's, your figure's ui/icons.ts's.
import { powers, cast, POWERS, sorcery, stageOf, STAGES, makePact, pactHooks, patronOf, SORCERY, castHooks, GIFTS } from '../game/sorcery';
import { demandOf, takeDemand, meetDemand } from '../game/patrons';
import { met, quests } from '../game/quests';
import type { PowerId } from '../game/sorcery';
import { fpvHooks } from '../input/input';
import { app, clock } from '../app/state';
import { heroEvents } from '../game/hero';
import type { Lair } from '../world/lairs';
import { taint } from '../render/daylight';

const CSS = `#spells{position:fixed;right:12px;bottom:200px;display:none;flex-direction:column;gap:6px;z-index:15}body.fpv.adventure #spells.on{display:flex}
#spells button{font:inherit;font-size:13px;color:#e8d8ff;background:#2a1f38d8;border:0;padding:7px 10px;box-shadow:inset 0 0 0 2px #9a7ad0,3px 3px 0 #0006;cursor:pointer;text-align:left;white-space:nowrap}
#spells button.sel{box-shadow:inset 0 0 0 2px #d8b8ff,3px 3px 0 #0006}#spells button[disabled]{opacity:.45}
#castFlash{position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;transition:opacity .35s;background:radial-gradient(ellipse at 70% 85%,#a070ff70,transparent 60%)}#castFlash.on{opacity:1;transition:none}
#heroBars .cr{height:5px}#heroBars .cr i{background:#9a6ad8}#heroBars .cr[hidden]{display:none}
#pactWin{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(var(--win,380px),calc(100vw - 16px));z-index:26;background:#1c1424f4;color:#ece0ff;padding:12px 14px;font-size:var(--winfont,14px);line-height:1.45;box-shadow:inset 0 0 0 2px #9a7ad0,4px 4px 0 #0008}
#taintEdge{position:fixed;inset:0;pointer-events:none;z-index:3;opacity:0;transition:opacity 2s;background:radial-gradient(ellipse at 50% 55%,transparent 52%,#12061c99 82%,#0a0310e0 100%)}
body:not(.fpv) #taintEdge{display:none}#taintEdge.s4{animation:taintPulse 5s ease-in-out infinite}@keyframes taintPulse{50%{filter:brightness(1.6)}}
#pactWin[hidden],body:not(.fpv) #pactWin{display:none}#pactWin h3{margin:0 0 6px;color:#d8b8ff}#pactWin .acts{display:flex;gap:8px;margin-top:10px}
#pactWin button{font:inherit;color:#ece0ff;background:#2a1f38;border:0;padding:6px 12px;box-shadow:inset 0 0 0 2px #9a7ad0;cursor:pointer}#pactWin .note{opacity:.75;font-size:.85em}`;
/** how corruption shows on the screen: the world's taint (render/daylight.ts) from where it starts to where it's full,
 *  and the dark at the edges by stage (corrupt, sorcerer; the sorcerer's slowly pulsing) */
export const TAINT_SHOWS = { FROM: 25, FULL: 100, EDGE: [0, 0, 0, .35, .65] };
let edge: HTMLElement, box: HTMLElement, flash: HTMLElement, bar: HTMLElement, win: HTMLElement, sel = 0, shown = '', shrine: Lair | null = null;
const say = (t: string) => { for (const f of heroEvents) f(t, 'find'); };
const isTaken = (id: string) => quests().taken.some(q => q.id === id);
export function castIt(p: PowerId) { const r = cast(p, clock.time); if (r) say(r); }
export function initSorcery() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  box = document.createElement('div'); box.id = 'spells'; box.className = 'px'; document.body.appendChild(box);
  flash = document.createElement('div'); flash.id = 'castFlash'; document.body.appendChild(flash);
  edge = document.createElement('div'); edge.id = 'taintEdge'; document.body.appendChild(edge);
  win = document.createElement('div'); win.id = 'pactWin'; win.className = 'px'; win.hidden = true; document.body.appendChild(win);
  const bars = document.getElementById('heroBars'); bar = document.createElement('div'); bar.className = 'bar cr'; bar.hidden = true; bar.innerHTML = '<i></i>'; bars?.appendChild(bar);
  box.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (b?.dataset.p) castIt(b.dataset.p as PowerId); });
  addEventListener('keydown', e => { const tw = document.getElementById('talkWin'); if (app.mode !== 'fpv' || e.repeat || (tw && !tw.hidden)) return; /* (in a talk, the number keys choose) */ const k = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code); const ps = powers(); if (k >= 0 && ps[k]) castIt(ps[k]); });
  castHooks.push(() => { flash.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => flash.classList.remove('on'))); });
  // the controller (input/gamepad.ts calls these): D-pad left casts the chosen power, right chooses the next
  Object.assign(fpvHooks, { spell: () => { const ps = powers(); if (ps.length) castIt(ps[sel % ps.length]); }, nextSpell: () => { sel++; shown = ''; } });
  // kneeling again: the patron's demand (game/patrons.ts): take it, or hand it in once it's met
  pactHooks.demand = l => { shrine = l; const pn = patronOf(l.id), q = demandOf(l), mine = !!q && q.state === 'open' && isTaken(q.id) && met(q);
    win.innerHTML = `<h3>${pn}</h3>${!q ? '<p>The stones are silent. It asks nothing more of you this week.</p>' : mine ? `<p>It knows what you’ve done. ${q.title}: met.</p>` : isTaken(q.id) ? `<p>${q.text}</p><p class="note">Not yet done.</p>` : `<p><b>${q.title}</b><br>${q.text}</p><p class="note">Meet it and kneel here again. It pays from the offerings, and owes you: every power grows stronger. It takes its due.</p>`}
      <div class="acts">${q && !isTaken(q.id) ? '<button data-take>It will be done</button>' : ''}${mine ? '<button data-meet>Offer it up</button>' : ''}<button data-close>Rise and go</button></div>`; win.hidden = false;
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* (none) */ } };
  pactHooks.offer = l => { shrine = l; const pn = patronOf(l.id);
    win.innerHTML = `<h3>${pn}</h3><p>Something old listens at these stones. It offers ${POWERS.ward.name.toLowerCase()} (${POWERS.ward.does}) and ${POWERS[GIFTS[pn] ?? 'sight'].name.toLowerCase()} (${POWERS[GIFTS[pn] ?? 'sight'].does}).</p>
      <p class="note">The price: corruption now (${SORCERY.PACT}) and its hunger every hour after, and each use costs more. Folk will know. The stronger you grow, the further you fall.</p>
      <div class="acts"><button data-yes>Make the pact</button><button data-close>Rise and go</button></div>`; win.hidden = false;
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* (none) */ } };
  win.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    if (b.dataset.yes !== undefined && shrine) makePact(shrine);
    if (b.dataset.take !== undefined && shrine) { const r = takeDemand(shrine); if (r) say(r); }
    if (b.dataset.meet !== undefined && shrine) meetDemand(shrine);
    shrine = null; win.hidden = true; });
}
/** each frame (adventure): the buttons for the powers you have now, the bar */
export function sorceryTick() {
  if (!box) return; const ps = powers(), key = ps.join(',') + ':' + (sel % Math.max(1, ps.length));
  if (key !== shown) { shown = key; box.innerHTML = ps.map((p, i) => `<button data-p="${p}" class="${i === sel % ps.length ? 'sel' : ''}" title="${POWERS[p].does}">${i + 1} · ${POWERS[p].name}</button>`).join(''); box.classList.toggle('on', ps.length > 0); }
  const c = sorcery().corruption, st = stageOf(); bar.hidden = c <= 0;
  taint.k = Math.max(0, Math.min(1, (c - TAINT_SHOWS.FROM) / (TAINT_SHOWS.FULL - TAINT_SHOWS.FROM))); edge.style.opacity = String(TAINT_SHOWS.EDGE[st]); edge.classList.toggle('s4', st >= 4); (bar.firstChild as HTMLElement).style.width = `${c.toFixed(1)}%`; bar.title = `${STAGES[stageOf()][1]} (${Math.round(c)})`;
  if (app.mode !== 'fpv' && !win.hidden) win.hidden = true;
}
