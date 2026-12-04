// ui/hero.ts — the adventurer on screen (game/hero.ts, game/combat.ts), first person only: health, stamina and XP
// bars beside the Level button for your sheet (ui/sheet.ts), top left and clear of both thumbs (the buttons on the
// right move up out of the right thumb's way); messages (XP, levels, skills, places found, hurts); your sword and
// shield drawn over the view, swinging and raised as you fight; a red flash when you're hurt; the Search button and
// loot window (ui/loot.ts). Gestures and mouse buttons come from input.js (fpvHooks: the right thumb taps to cut,
// holds to raise the shield, flicks to dodge; left button cuts, right blocks), a controller's from input/gamepad.ts;
// the keys are here: Q and E dodge (C back), F cuts, V holds the shield up, R searches, I or Tab opens the sheet.
import { app } from '../app/state';
import { fpvHooks } from '../input/input';
import { hero, heroEvents, maxHp, maxStamina, xpToLevel } from '../game/hero';
import { SHEET_CSS, initSheet, toggleSheet, sheetOpen } from './sheet';
import { LOOT_CSS, initLoot, lootTick, search, close as closeLoot, lootOpen } from './loot';
import { fight, strike, setBlock, dodge, inFight, MOVES } from '../game/combat';
import { onChange } from '../game/state';

const CSS = `
#heroHud{position:fixed;left:12px;top:44px;display:none;align-items:center;gap:8px;z-index:16}
body.showcase #heroHud{top:98px}body.fpv.adventure #heroHud{display:flex}
#heroBars{display:flex;flex-direction:column;gap:3px;pointer-events:none;width:min(150px,36vw)}
#heroBars .bar{height:8px;background:#1f2c38c0;box-shadow:inset 0 0 0 2px var(--ink)}
#heroBars .bar i{display:block;height:100%;transition:width .15s}
#heroBars .hp i{background:#c8503c}#heroBars .st i{background:#7aa84a}#heroBars .xp{height:5px}#heroBars .xp i{background:var(--gold)}
#heroBtn{font:inherit;font-size:15px;color:var(--ink);background:#1f2c38d0;border:0;padding:5px 9px;box-shadow:inset 0 0 0 2px var(--ink),3px 3px 0 #0006;cursor:pointer;white-space:nowrap}
#heroBtn b{color:var(--gold)}
body.fpv.adventure #hint{top:86px}body.showcase.fpv.adventure #hint{top:140px}
@media (min-height:560px){body.fpv.adventure #pad{bottom:calc(16px + 28vh)}}
#heroFeed{position:fixed;left:50%;top:28%;width:max-content;max-width:calc(100vw - 24px);text-align:center;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:3px;z-index:15;pointer-events:none}
#heroFeed div{color:var(--ink);font-size:16px;text-shadow:2px 2px 0 var(--slate);transition:opacity .6s}#heroFeed .level,#heroFeed .find{color:var(--gold);font-size:19px}#heroFeed .hurt{color:#ff9a86}
#weapon{position:fixed;inset:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none;z-index:5;display:none}
body.fpv.adventure #weapon{display:block}
#hurtFlash{position:fixed;inset:0;pointer-events:none;z-index:6;box-shadow:inset 0 0 120px 40px #b0201880;opacity:0;transition:opacity .25s}` + SHEET_CSS + LOOT_CSS;

let bars: HTMLElement, sheet: HTMLElement, feed: HTMLElement, btn: HTMLButtonElement, flash: HTMLElement, cv: HTMLCanvasElement, cx: CanvasRenderingContext2D;
export function initHeroUI() {
  document.body.classList.add('adventure');
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = (html: string) => { const d = document.createElement('div'); d.innerHTML = html.trim(); const e = d.firstElementChild as HTMLElement; document.body.appendChild(e); return e; };
  const hud = el(`<div id="heroHud" class="px"><button id="heroBtn" aria-expanded="false" aria-controls="heroSheet"></button>
    <div id="heroBars"><div class="bar hp"><i></i></div><div class="bar st"><i></i></div><div class="bar xp"><i></i></div></div></div>`);
  btn = hud.querySelector('#heroBtn')!; bars = hud.querySelector('#heroBars')!;
  sheet = el(`<div id="heroSheet" class="px" role="dialog" aria-label="Your adventurer" hidden></div>`); initSheet(sheet);
  initLoot(el(`<button id="lootPrompt" class="px"></button>`) as HTMLButtonElement, el(`<div id="lootWin" class="px" role="dialog" aria-label="Searching" hidden></div>`));
  feed = el(`<div id="heroFeed" class="px" aria-live="polite"></div>`);
  flash = el(`<div id="hurtFlash"></div>`);
  cv = document.createElement('canvas'); cv.id = 'weapon'; document.body.appendChild(cv); cx = cv.getContext('2d')!;
  btn.addEventListener('click', () => toggleSheet());
  heroEvents.push((text, kind) => { const d = document.createElement('div'); d.className = kind; d.textContent = text; feed.appendChild(d);
    while (feed.children.length > 4) feed.firstChild!.remove(); setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, kind === 'hurt' ? 700 : 2600); });
  onChange(w => { if (w === 'hero' || w === 'loaded') drawButton(); });
  initGestures(); drawButton();
}
function drawButton() { const h = hero(); btn.innerHTML = `Level <b>${h.level}</b>${h.points ? ` · <b>${h.points}</b> to spend` : ''}`; }
// ── each frame: bars, the hurt flash, the sword and shield
let shown = 0, fills: Record<string, HTMLElement> = {};
export function heroTick(dt: number) {
  if (app.mode !== 'fpv') return;
  const h = hero(), q = (n: string, v: number) => (fills[n] ??= bars.querySelector(n + ' i') as HTMLElement).style.width = Math.max(0, Math.min(100, v * 100)).toFixed(1) + '%';
  q('.hp', h.hp / maxHp(h)); q('.st', h.stamina / maxStamina(h)); q('.xp', h.xp / xpToLevel(h.level));
  flash.style.opacity = fight.hurt > 0 ? '1' : '0'; lootTick();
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
  const sx = fight.blocking ? W * .42 : W * .12, sy = fight.blocking ? H * .6 : H + 3;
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

// ── controls: gestures and mouse buttons through input.js; keys here
function initGestures() {
  const fpv = () => app.mode === 'fpv';
  Object.assign(fpvHooks, { armed: inFight, tap: strike, hold: setBlock, flick: dodge, sheet: () => toggleSheet(), use: search,
    cancel: () => { if (lootOpen()) { closeLoot(); return true; } if (sheetOpen()) { toggleSheet(false); return true; } return false; },
    button: (b: number, down: boolean) => { if (b === 0 && down) strike(); else if (b === 2) setBlock(down); } });
  addEventListener('keydown', e => { if (!fpv() || e.repeat) return;
    if (e.code === 'KeyQ') dodge(-1); else if (e.code === 'KeyE') dodge(1); else if (e.code === 'KeyC') dodge(0); else if (e.code === 'KeyF') strike(); else if (e.code === 'KeyV') setBlock(true);
    else if (e.code === 'KeyR') search(); else if (e.code === 'KeyI' || e.code === 'Tab') { e.preventDefault(); toggleSheet(); } });
  addEventListener('keyup', e => { if (e.code === 'KeyV') setBlock(false); });
}
