// ui/talk.ts — talking to someone (game/folk.ts who, game/talk.ts what they say): a window at the bottom with their
// portrait (render/cpu/portrait.ts: their mood; the mouth moves as they speak, they blink), their name and trade, the
// line typed out in their voice (audio/voice.ts: a blip a syllable; a tap shows the rest at once), and your choices
// (tap, keys 1–9, a controller's D-pad and A: input/padmenu.ts). A choice goes on in the talk, or opens their counter
// (ui/market.ts: Back returns here), or is done here (a bed). The notice board opens straight to its notices. It
// closes when you walk off or say goodbye.
import { talkHooks, talking, offers, folkAround, titleOf } from '../game/folk';
import { eventHooks, eventDo } from '../game/events';
import { heroEvents } from '../game/hero';
import { inFight } from '../game/combat';
import { amb } from '../audio/sound';
import type { Folk, Board } from '../game/folk';
import { ctxOf, say, meet } from '../game/talk';
import type { Ctx, Said } from '../game/talk';
import { sleepAtInn } from '../game/rest';
import { portrait } from '../render/cpu/portrait';
import { voiceOf, syllable, syllableAt } from '../audio/voice';
import type { Voice } from '../audio/voice';
import { openCounter, close as closeCounter, marketOpen } from './market';
import type { Tab } from './market';
import { dX } from '../world/shape';
import { P } from '../game/player';
import { app, clock } from '../app/state';

export const TALK_CSS = `
#talkWin{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);width:min(var(--win),calc(100vw - 16px));z-index:24;background:#1f2c38f4;color:var(--ink);padding:10px;display:flex;gap:10px;box-shadow:inset 0 0 0 2px var(--ink),4px 4px 0 #0007;font-size:var(--winfont,14px)}
#talkWin[hidden],body:not(.fpv) #talkWin{display:none}#talkWin canvas{width:calc(var(--cell,44px) * 2.2);height:calc(var(--cell,44px) * 2.2);image-rendering:pixelated;flex:none;background:#2c3c4a;box-shadow:inset 0 0 0 2px #f1ece040}
#talkWin .body{flex:1;min-width:0}#talkWin h3{margin:0 0 4px;font-size:1.1em;color:var(--gold);display:flex;justify-content:space-between}#talkWin h3 button{font:inherit;color:var(--ink);background:none;border:0;cursor:pointer}
#talkWin .said{margin:0 0 8px;line-height:1.4;min-height:2.8em;cursor:pointer}#talkWin .said i{opacity:.75}#talkWin .choices{display:flex;flex-direction:column;gap:4px}
#barkLine{position:fixed;left:50%;bottom:120px;transform:translateX(-50%);max-width:min(560px,calc(100vw - 24px));z-index:6;pointer-events:none;color:var(--ink);font-size:var(--winfont,14px);text-align:center;text-shadow:1px 1px 0 #000,-1px 1px 0 #000,1px -1px 0 #000,-1px -1px 0 #000}
#barkLine[hidden],body:not(.fpv) #barkLine{display:none}#barkLine b{color:var(--gold)}#barkLine i{opacity:.8}
#talkWin .choices button{font:inherit;text-align:left;color:var(--ink);background:#2c3c4a;border:0;padding:5px 9px;box-shadow:inset 0 0 0 2px #f1ece060;cursor:pointer}#talkWin .choices button:hover,#talkWin .choices button:focus{box-shadow:inset 0 0 0 2px var(--gold)}`;

/** typing: characters a second (by the voice's speed), and the pause after a comma and after the end of a sentence (s) */
export const TYPE = { PER_RATE: 3.2, COMMA: .1, STOP: .22, MOUTH: .08, BLINK: [2.5, 4.5], BLINK_T: .12 };
let win: HTMLElement, cv: HTMLCanvasElement, who: HTMLElement, said: HTMLElement, choices: HTMLElement;
let cur: { f: Folk; c: Ctx; s: Said; v: Voice; node: string } | null = null, shown = 0, wait = 0, mouthT = 0, blinkIn = 3, blinkT = 0, face = '', ox = 0, oy = 0, note = '';
/** barks: what folk say as you pass (game/talk.ts, each script's bark node; no choices): how near, how long between
 *  any two (s), how long before the same person barks again (s), how long a line stays up once said (s), how loud */
export const BARK = { R: 4, GAP: 7, AGAIN: 180, HOLD: 3, GAIN: .45 };
let barkEl: HTMLElement, bark: { f: Folk; text: string; shown: number; wait: number; v: Voice; hold: number } | null = null, barkGap = 3, barkLook = 0;
const barked = new Map<number, number>();
function barkTick(dt: number) {
  if (bark) { const b = bark, per = 1 / (b.v.rate * TYPE.PER_RATE); let changed = false;
    if (b.shown < b.text.length) { b.wait -= dt; while (b.wait <= 0 && b.shown < b.text.length) { const i = b.shown++, inBr = b.text.lastIndexOf('(', i) > b.text.lastIndexOf(')', i - 1);
      if (!inBr && syllableAt(b.text, i) && amb.live()) syllable(b.v, b.text, i, BARK.GAIN, amb.at(b.f.x, b.f.y, 1)); b.wait += per + ('.!?'.includes(b.text[i]) ? TYPE.STOP : 0); changed = true; } }
    else if ((b.hold -= dt) <= 0 || cur) { bark = null; barkEl.hidden = true; return; }
    if (changed) { const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;'); barkEl.innerHTML = `<b>${esc(b.f.name)}:</b> ${esc(b.text.slice(0, b.shown)).replace(/\(([^)]*)\)?/g, (m, x) => `<i>(${x}${m.endsWith(')') ? ')' : ''}</i>`)}`; }
    return; }
  barkGap -= dt; barkLook -= dt; if (barkGap > 0 || barkLook > 0 || cur || app.mode !== 'fpv' || inFight()) return; barkLook = .4;
  const now = clock.time, f = folkAround(BARK.R).filter(o => !o.script && now - (barked.get(o.id) ?? -1e9) > BARK.AGAIN).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0]; if (!f) return;
  const text = say(ctxOf(f), 'bark').text; barked.set(f.id, now); if (!text) return;
  barkGap = BARK.GAP; bark = { f, text, shown: 0, wait: 0, v: voiceOf(f.look, f.woman, f.role), hold: BARK.HOLD }; barkEl.hidden = false; barkEl.textContent = '';
}
export function initTalk(w: HTMLElement) {
  barkEl = document.createElement('div'); barkEl.id = 'barkLine'; barkEl.hidden = true; document.body.appendChild(barkEl);
  win = w; win.innerHTML = `<canvas width="48" height="48"></canvas><div class="body"><h3><span></span><button data-close aria-label="Close">✕</button></h3><p class="said"></p><div class="choices"></div></div>`;
  cv = win.querySelector('canvas')!; who = win.querySelector('h3 span')!; said = win.querySelector('.said')!; choices = win.querySelector('.choices')!;
  win.addEventListener('click', e => { const t = e.target as HTMLElement, b = t.closest('button') as HTMLButtonElement | null;
    if (t.closest('.said') && cur && shown < cur.s.text.length) { shown = cur.s.text.length; paint(); return; }
    if (!b) return; if (b.dataset.close !== undefined) { close(); return; } if (b.dataset.to) choose(b.dataset.to); });
  addEventListener('keydown', e => { if (!cur || win.hidden || e.repeat) return; const k = /^Digit([1-9])$/.exec(e.code); if (!k) return; const c = cur.s.choices[+k[1] - 1]; if (c) { e.stopImmediatePropagation(); choose(c.to); } }, true);
  eventHooks.call = f => { if (bark || cur) return; const text = say(ctxOf(f), 'call').text; if (text) { bark = { f, text, shown: 0, wait: 0, v: voiceOf(f.look, f.woman, f.role), hold: BARK.HOLD }; barkEl.hidden = false; barkEl.textContent = ''; } };
  eventHooks.talk = f => open(f); eventHooks.over = t => { for (const h of heroEvents) h(t, 'find'); };
  talkHooks.folk = open; talkHooks.board = (b: Board) => { close(); openCounter({ place: b.place, folk: null, tabs: ['notices'] }, 'notices'); };
}
export const talkOpen = () => !!cur && !win.hidden;
function open(f: Folk) {
  closeCounter(); cur = { f, c: ctxOf(f), s: { text: '', choices: [], mood: 0 }, v: voiceOf(f.look, f.woman, f.role), node: 'hello' }; talking.folk = f; ox = P.x; oy = P.y; note = '';
  const title = titleOf(f); who.textContent = `${f.name}${title ? `, ${title}` : ''}`; win.hidden = false;
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* (none) */ }
  show('hello'); meet(f.id);
}
/** goes to a node: what they say there, typed out */
function show(node: string) { if (!cur) return; cur.node = node; cur.s = say(cur.c, node); shown = 0; wait = 0; render(); }
function render() { if (!cur) return;
  choices.innerHTML = cur.s.choices.map((c, i) => `<button data-to="${c.to}">${i + 1}. ${c.label}</button>`).join(''); paint(); }
/** a choice: on in the talk, a counter (Back returns here), a bed, goodbye */
function choose(to: string) {
  if (!cur) return; const f = cur.f; cur.c.met = true; note = '';
  if (!to.startsWith('/')) { show(to); return; }
  const a = to.slice(1); if (a === 'bye') { close(); return; }
  if (a.startsWith('do:')) { const o = eventDo(a.slice(3)); note = o.say; if (o.end) { cur.s = { text: '', choices: [{ label: 'Go on.', to: '/bye' }], mood: cur.s.mood }; shown = 0; render(); } else show('hello'); return; } // (an event's choice: game/events.ts)
  if (a === 'bed') { const r = sleepAtInn(f.place); note = r ?? 'You sleep the night through and wake rested.'; show('hello'); return; }
  const tabs: Tab[] = [], of = offers(f); if (of.includes('trade')) tabs.push('buy', 'sell'); if (of.includes('stable')) tabs.push('stable'); if (of.includes('carts')) tabs.push('cart'); if (of.includes('ships')) tabs.push('ship'); if (of.includes('notices')) tabs.push('notices');
  const first: Tab = a === 'trade' ? 'buy' : a === 'carts' ? 'cart' : a === 'ships' ? 'ship' : a as Tab;
  win.hidden = true; openCounter({ place: f.place, folk: f, tabs, back: () => { if (cur) { win.hidden = false; show('hello'); } } }, first);
}
export function close() { cur = null; talking.folk = null; if (win) win.hidden = true; }
/** the line as far as it's typed (a stage direction in brackets in italics), and the portrait */
function paint() { if (!cur) return; const t = cur.s.text.slice(0, shown), esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  said.innerHTML = (note ? `<i>${esc(note)}</i><br>` : '') + esc(t).replace(/\(([^)]*)\)?/g, (m, x) => `<i>(${x}${m.endsWith(')') ? ')' : ''}</i>`); drawFace(); }
function drawFace() { if (!cur) return; const open = mouthT > 0, blink = blinkT > 0, key = `${cur.f.id}:${cur.s.mood}:${+open}:${+blink}`; if (key === face) return; face = key;
  const t = portrait(cur.f.look, cur.f.role, cur.s.mood, open, blink, cur.f.cold), g = cv.getContext('2d')!, img = g.createImageData(t.w, t.h); new Uint32Array(img.data.buffer).set(t.px); g.clearRect(0, 0, 48, 48); g.putImageData(img, 0, 0); }
/** each frame: type on (a syllable's blip as it appears, the mouth open a moment), blink now and then, shut when you
 *  walk off or leave first person */
export function talkTick(dt: number) {
  barkTick(dt); if (!cur) return; if (app.mode !== 'fpv' || Math.hypot(dX(ox - P.x), oy - P.y) > 4 || (win.hidden && !marketOpen())) { close(); return; } // (the counter shut without Back: the talk's over too)
  const text = cur.s.text; mouthT = Math.max(0, mouthT - dt); blinkT = Math.max(0, blinkT - dt); blinkIn -= dt;
  if (blinkIn < 0) { blinkT = TYPE.BLINK_T; blinkIn = TYPE.BLINK[0] + Math.random() * (TYPE.BLINK[1] - TYPE.BLINK[0]); }
  if (!win.hidden && shown < text.length) { wait -= dt; let changed = false; const per = 1 / (cur.v.rate * TYPE.PER_RATE);
    while (wait <= 0 && shown < text.length) { const i = shown++, ch = text[i], inBr = text.lastIndexOf('(', i) > text.lastIndexOf(')', i - 1);
      if (!inBr && syllableAt(text, i)) { syllable(cur.v, text, i); mouthT = TYPE.MOUTH; }
      wait += per + (ch === ',' ? TYPE.COMMA : '.!?'.includes(ch) ? TYPE.STOP : 0); changed = true; }
    if (changed) paint(); }
  drawFace();
}
