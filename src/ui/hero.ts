// ui/hero.ts — the adventurer on screen (game/hero.ts, game/combat.ts): health, stamina and XP bars and a button for
// the character sheet; messages (XP, levels, skills, places found, hurts); your sword and shield drawn over the first-
// person view, swinging and raised as you fight; a red flash when you're hurt; and the fighting gestures: on a touch
// screen the right thumb taps to cut, holds still to raise the shield and flicks to dodge (left, right, or back with
// a flick down) while a slow drag still looks round; with a mouse, left button cuts, right button blocks, Q and E
// dodge (C back), F cuts and V holds the shield up.
import { app } from '../app/state';
import { view } from '../render/cpu/display';
import { P } from '../game/player';
import { hero, heroEvents, maxHp, maxStamina, xpToLevel, skillXpToLevel, raise, STATS, STAT_NAMES, STAT_NOTES, SKILL_GROUPS } from '../game/hero';
import type { Stat } from '../game/hero';
import { fight, strike, setBlock, dodge, inFight, MOVES } from '../game/combat';
import { onChange } from '../game/state';

const CSS = `
#heroBars{position:fixed;left:12px;bottom:14px;display:none;flex-direction:column;gap:4px;z-index:15;pointer-events:none;width:min(220px,46vw)}
body.fpv.adventure #heroBars{display:flex}
#heroBars .bar{height:9px;background:#1f2c38c0;box-shadow:inset 0 0 0 2px var(--ink)}
#heroBars .bar i{display:block;height:100%;transition:width .15s}
#heroBars .hp i{background:#c8503c}#heroBars .st i{background:#7aa84a}#heroBars .xp{height:5px}#heroBars .xp i{background:var(--gold)}
#heroBtn{position:fixed;left:12px;bottom:50px;display:none;z-index:16;font:inherit;font-size:15px;color:var(--ink);background:#1f2c38d0;border:0;padding:5px 10px;box-shadow:inset 0 0 0 2px var(--ink),3px 3px 0 #0006;cursor:pointer}
body.fpv.adventure #heroBtn{display:block}
#heroBtn b{color:var(--gold)}
#heroSheet{position:fixed;left:12px;bottom:92px;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 200px);overflow:auto;z-index:25;background:#1f2c38f2;color:var(--ink);padding:10px 12px;font-size:14px;line-height:1.45;box-shadow:inset 0 0 0 2px var(--ink),4px 4px 0 #0007}
#heroSheet[hidden],body:not(.fpv) #heroSheet{display:none}#heroSheet h3{margin:8px 0 2px;font-size:15px;color:var(--gold)}#heroSheet .row{display:flex;justify-content:space-between;gap:8px;align-items:center}
#heroSheet .note{opacity:.75;font-size:12px}#heroSheet button{font:inherit;width:34px;height:30px;border:0;background:#2c3c4a;color:var(--ink);box-shadow:inset 0 0 0 2px var(--gold);cursor:pointer}
#heroSheet .pg{height:4px;background:#ffffff22;margin:1px 0 3px}#heroSheet .pg i{display:block;height:100%;background:var(--gold)}
#heroFeed{position:fixed;left:50%;top:76px;width:max-content;max-width:calc(100vw - 24px);text-align:center;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:3px;z-index:15;pointer-events:none}
body.showcase #heroFeed{top:140px}
#heroFeed div{color:var(--ink);font-size:16px;text-shadow:2px 2px 0 var(--slate);transition:opacity .6s}#heroFeed .level,#heroFeed .find{color:var(--gold);font-size:19px}#heroFeed .hurt{color:#ff9a86}
#weapon{position:fixed;inset:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none;z-index:5;display:none}
body.fpv.adventure #weapon{display:block}
#hurtFlash{position:fixed;inset:0;pointer-events:none;z-index:6;box-shadow:inset 0 0 120px 40px #b0201880;opacity:0;transition:opacity .25s}`;

let bars: HTMLElement, sheet: HTMLElement, feed: HTMLElement, btn: HTMLButtonElement, flash: HTMLElement, cv: HTMLCanvasElement, cx: CanvasRenderingContext2D;
export function initHeroUI() {
  document.body.classList.add('adventure');
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = (html: string) => { const d = document.createElement('div'); d.innerHTML = html.trim(); const e = d.firstElementChild as HTMLElement; document.body.appendChild(e); return e; };
  bars = el(`<div id="heroBars" class="px"><div class="bar hp"><i></i></div><div class="bar st"><i></i></div><div class="bar xp"><i></i></div></div>`);
  btn = el(`<button id="heroBtn" class="px" aria-expanded="false" aria-controls="heroSheet"></button>`) as HTMLButtonElement;
  sheet = el(`<div id="heroSheet" class="px" role="dialog" aria-label="Your adventurer" hidden></div>`);
  feed = el(`<div id="heroFeed" class="px" aria-live="polite"></div>`);
  flash = el(`<div id="hurtFlash"></div>`);
  cv = document.createElement('canvas'); cv.id = 'weapon'; document.body.appendChild(cv); cx = cv.getContext('2d')!;
  btn.addEventListener('click', () => { sheet.hidden = !sheet.hidden; btn.setAttribute('aria-expanded', String(!sheet.hidden)); drawSheet(); });
  sheet.addEventListener('click', e => { const s = (e.target as HTMLElement).dataset.raise as Stat | undefined; if (s && raise(s)) drawSheet(); });
  heroEvents.push((text, kind) => { const d = document.createElement('div'); d.className = kind; d.textContent = text; feed.appendChild(d);
    while (feed.children.length > 4) feed.firstChild!.remove(); setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, kind === 'hurt' ? 700 : 2600); });
  onChange(w => { if (w === 'hero' || w === 'loaded') { drawButton(); if (!sheet.hidden) drawSheet(); } });
  initGestures(); drawButton();
}
function drawButton() { const h = hero(); btn.innerHTML = `Level <b>${h.level}</b>${h.points ? ` · <b>${h.points}</b> to spend` : ''}`; }
function drawSheet() {
  const h = hero(), pc = (a: number, b: number) => Math.max(0, Math.min(100, a / b * 100)).toFixed(0);
  let s = `<div class="row"><b>${h.name}</b><span>Level ${h.level}</span></div><div class="pg"><i style="width:${pc(h.xp, xpToLevel(h.level))}%"></i></div>`;
  s += `<div class="row note"><span>${h.xp} / ${xpToLevel(h.level)} XP</span><span>${Math.round(h.hp)} / ${maxHp(h)} health · ${h.gold} gold</span></div>`;
  s += `<h3>Stats${h.points ? ` · ${h.points} point${h.points > 1 ? 's' : ''} to spend` : ''}</h3>`;
  for (const k of STATS) s += `<div class="row"><span>${STAT_NAMES[k]} <b>${h.stats[k]}</b> <span class="note">${STAT_NOTES[k]}</span></span>${h.points ? `<button data-raise="${k}" aria-label="Raise ${STAT_NAMES[k]}">+</button>` : ''}</div>`;
  for (const [g, ks] of SKILL_GROUPS) { s += `<h3>${g}</h3>`;
    for (const k of ks) { const v = h.skills[k]; s += `<div class="row"><span>${k[0].toUpperCase() + k.slice(1)}</span><b>${v.level}</b></div><div class="pg"><i style="width:${pc(v.xp, skillXpToLevel(v.level))}%"></i></div>`; } }
  s += `<h3>Gear</h3><div class="row"><span>${h.gear.weapon.name}</span><span class="note">damage ${h.gear.weapon.power}</span></div>`;
  if (h.gear.armour) s += `<div class="row"><span>${h.gear.armour.name}</span><span class="note">protection ${h.gear.armour.power}</span></div>`;
  s += `<h3>Journal</h3><div class="note">${h.found.length} place${h.found.length === 1 ? '' : 's'} found${h.beaten.length ? ` · beaten ${h.beaten.length} time${h.beaten.length > 1 ? 's' : ''}` : ''}. Skills grow as you use them; levels come from fights and finding places.</div>`;
  sheet.innerHTML = s;
}

// ── each frame: bars, the hurt flash, the sword and shield
let shown = 0, fills: Record<string, HTMLElement> = {};
export function heroTick(dt: number) {
  if (app.mode !== 'fpv') return;
  const h = hero(), q = (n: string, v: number) => (fills[n] ??= bars.querySelector(n + ' i') as HTMLElement).style.width = Math.max(0, Math.min(100, v * 100)).toFixed(1) + '%';
  q('.hp', h.hp / maxHp(h)); q('.st', h.stamina / maxStamina(h)); q('.xp', h.xp / xpToLevel(h.level));
  flash.style.opacity = fight.hurt > 0 ? '1' : '0';
  shown += ((inFight() || fight.swing > 0 || fight.blocking ? 1 : 0) - shown) * Math.min(1, dt * 6);
  drawArms();
}
const px = (x: number, y: number, w: number, h: number, c: string) => { cx.fillStyle = c; cx.fillRect(Math.round(x), Math.round(y), w, h); };
/** the sword (right) and shield (left) over the view, in big square pixels (about a hundredth of the screen's short
 *  side, like the world's own); lowered out of sight when there's no fight */
function drawArms() {
  const u = Math.max(2, Math.round(Math.min(innerWidth, innerHeight) / 100)), W = Math.ceil(innerWidth / u), H = Math.ceil(innerHeight / u);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const low = (1 - shown) * 40; cx.clearRect(0, 0, W, H); if (shown < .02) return;
  // shield: a round wooden one with an iron rim and boss, brought up in front while blocking
  const sx = fight.blocking ? W * .42 : W * .14, sy = fight.blocking ? H * .6 : H - 6;
  for (let y = -13; y <= 13; y++) for (let x = -13; x <= 13; x++) { const d = Math.hypot(x, y); if (d > 13) continue;
    px(sx + x, sy + y + low, 1, 1, d > 11.5 ? '#6a6e72' : d < 2.5 ? '#8a8e92' : (x + 20) % 5 === 0 ? '#5a3a22' : '#7a5634'); }
  // sword: up from the hand at the bottom right. A cut raises it to the right, then sweeps it down across to the left;
  // it comes back to rest as the cut's pause starts
  const R = MOVES.STRIKE_REST - .12, back = fight.swing <= 0 && fight.cooldown > R ? (fight.cooldown - R) / .12 : 0;
  const sw = fight.swing > 0 ? 1 - fight.swing / MOVES.STRIKE_T : back, cut = Math.max(0, (sw - .3) / .7);
  const e = fight.swing > 0 || back ? (sw < .3 ? sw / .3 * .9 : .9 - cut * 2.5) : 0;
  const ang = -2.05 + e + (fight.blocking ? .4 : 0), hx = W - 26 - cut * W * .3, hy = H - 3 - Math.sin(Math.min(1, sw) * Math.PI) * 8 + low;
  const dx = Math.cos(ang), dy = Math.sin(ang);
  for (let t = 0; t < 46; t++) { const x = hx + dx * t, y = hy + dy * t;
    if (t < 6) px(x, y, 2, 2, '#4a301c'); else if (t < 8) { px(x - dy * 4, y + dx * 4, 2, 2, '#c8a24a'); px(x + dy * 4, y - dx * 4, 2, 2, '#c8a24a'); px(x, y, 2, 2, '#c8a24a'); }
    else { px(x, y, 2, 2, '#b8bcc2'); px(x - dy, y + dx, 1, 1, '#eef0f2'); } }
  px(hx - 3, hy - 3, 6, 6, '#d9a878'); // the hand
}

// ── gestures
function initGestures() {
  const fpv = () => app.mode === 'fpv';
  const locked = () => document.pointerLockElement === view;
  let touch: { id: number; t0: number; x0: number; y0: number; yaw: number; pitch: number; hold: number; done: boolean } | null = null;
  view.addEventListener('pointerdown', e => {
    if (!fpv()) return;
    if (e.pointerType === 'mouse') { if (!locked()) return; if (e.button === 0) strike(); else if (e.button === 2) setBlock(true); return; }
    if (e.clientX < innerWidth * .45 || touch) return;
    touch = { id: e.pointerId, t0: performance.now(), x0: e.clientX, y0: e.clientY, yaw: P.yaw, pitch: P.pitch, hold: 0, done: false };
    const me = touch; me.hold = window.setTimeout(() => { if (touch === me && !me.done) { setBlock(true); me.done = true; } }, 260);
  });
  view.addEventListener('pointermove', e => {
    if (!touch || touch.id !== e.pointerId) return;
    const dx = e.clientX - touch.x0, dy = e.clientY - touch.y0, dt = performance.now() - touch.t0, d = Math.hypot(dx, dy);
    if (d > 12 && !touch.done) clearTimeout(touch.hold);
    // a flick: far and fast; it dodges instead of looking (the view goes back where it was)
    if (!touch.done && dt < 200 && d > 55) { touch.done = true; P.yaw = touch.yaw; P.pitch = touch.pitch; dodge(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0); }
  });
  const up = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { if (e.button === 2) setBlock(false); return; }
    if (!touch || touch.id !== e.pointerId) return; clearTimeout(touch.hold);
    if (fight.blocking) setBlock(false);
    else if (!touch.done && performance.now() - touch.t0 < 240 && Math.hypot(e.clientX - touch.x0, e.clientY - touch.y0) < 12) strike();
    touch = null;
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  addEventListener('keydown', e => { if (!fpv() || e.repeat) return; if (e.code === 'KeyQ') dodge(-1); else if (e.code === 'KeyE') dodge(1); else if (e.code === 'KeyC') dodge(0); else if (e.code === 'KeyF') strike(); });
  addEventListener('keydown', e => { if (fpv() && e.code === 'KeyV' && !e.repeat) setBlock(true); });
  addEventListener('keyup', e => { if (e.code === 'KeyV') setBlock(false); });
}
