// ui/hero.ts — the adventurer on screen (game/hero.ts, game/combat.ts), first person only: health, stamina and XP
// bars beside the Level button for your sheet (ui/sheet.ts), top left and clear of both thumbs (the buttons on the
// right move up out of the right thumb's way); messages (XP, levels, skills, places found, hurts); your sword and
// shield drawn over the view, swinging and raised as you fight; the screen's edges (red on the side a blow came
// from, amber where something out of sight is about to strike) and colour draining at low health; the Search button and
// loot window (ui/loot.ts). Gestures and mouse buttons come from input.js (fpvHooks: the right thumb taps to cut,
// holds to raise the shield, flicks to dodge; left button cuts, right blocks), a controller's from input/gamepad.ts;
// the keys are here: Q and E dodge (C back), F cuts, V holds the shield up, R searches, I or Tab opens the sheet.
import { app } from '../app/state';
import { fpvHooks } from '../input/input';
import { view } from '../render/cpu/display';
import { P } from '../game/player';
import { dX } from '../world/shape';
import { soundOn, setSound } from '../audio/sound';
import { hero, heroEvents, maxHp, maxStamina, xpToLevel } from '../game/hero';
import { SHEET_CSS, initSheet, toggleSheet, sheetOpen, journalKey } from './sheet';
import { keepJournal } from '../game/journal';
import { LOOT_CSS, initLoot, lootTick, search, close as closeLoot, lootOpen } from './loot';
import { MARKET_CSS, initMarket, marketTick, close as closeMarket, marketOpen } from './market';
import { TALK_CSS, initTalk, talkTick, close as closeTalk, talkOpen } from './talk';
import { travel, STABLE } from '../game/horse';
import { weather } from '../world/weather';
import { initSorcery, sorceryTick } from './sorcery';
import { sorcery } from '../game/sorcery';
import { fight, strike, setBlock, dodge, inFight, MOVES, fightEvents, creatures, KINDS } from '../game/combat';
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
#heroFeed{position:fixed;left:12px;top:84px;max-width:min(300px,calc(100vw - 24px));display:flex;flex-direction:column;align-items:flex-start;gap:3px;z-index:15;pointer-events:none}
body.showcase #heroFeed{top:138px}body:not(.fpv) #heroFeed{display:none}
#heroFeed div{color:var(--ink);font-size:13px;background:#1f2c38c8;padding:3px 8px;box-shadow:inset 0 0 0 1px #f1ece055;transition:opacity .5s,transform .5s}
#heroFeed .level,#heroFeed .find{color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold)}#heroFeed .new{transform:translateX(-8px);opacity:0}
body.fpv.adventure #hint{top:180px}body.showcase.fpv.adventure #hint{top:230px}
#combo{position:fixed;left:50%;top:36%;transform:translateX(-50%);z-index:15;pointer-events:none;color:var(--ink);font-size:15px;text-shadow:2px 2px 0 var(--slate);opacity:0;transition:opacity .3s}
#combo.hot{color:var(--gold);font-size:19px}
#soundBtn{font-size:15px;color:var(--ink);background:#1f2c38d0;border:0;width:32px;height:30px;box-shadow:inset 0 0 0 2px var(--ink),3px 3px 0 #0006;cursor:pointer}
#soundBtn[aria-pressed=false]{opacity:.55;text-decoration:line-through}
.edge{position:fixed;pointer-events:none;z-index:6;opacity:0;transition:opacity .12s}
#edgeL{left:0;top:0;bottom:0;width:22vw;background:linear-gradient(90deg,var(--c),transparent)}#edgeR{right:0;top:0;bottom:0;width:22vw;background:linear-gradient(270deg,var(--c),transparent)}
#edgeB{left:0;right:0;bottom:0;height:22vh;background:linear-gradient(0deg,var(--c),transparent)}#edgeF{left:0;right:0;top:0;height:16vh;background:linear-gradient(180deg,var(--c),transparent)}
body:not(.fpv) .edge{display:none}
#weapon{position:fixed;inset:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none;z-index:5;display:none}
body.fpv.adventure #weapon{display:block}
` + SHEET_CSS + LOOT_CSS + MARKET_CSS + TALK_CSS;

let bars: HTMLElement, sheet: HTMLElement, feed: HTMLElement, btn: HTMLButtonElement, combo: HTMLElement, cv: HTMLCanvasElement, cx: CanvasRenderingContext2D;
const edges: Record<'L' | 'R' | 'B' | 'F', HTMLElement> = {} as never, hurtAt: Record<string, number> = { L: 0, R: 0, B: 0, F: 0 };
export function initHeroUI() {
  document.body.classList.add('adventure'); P.feel = true; // (smoother movement: game/player.js MOVE)
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = (html: string) => { const d = document.createElement('div'); d.innerHTML = html.trim(); const e = d.firstElementChild as HTMLElement; document.body.appendChild(e); return e; };
  const hud = el(`<div id="heroHud" class="px"><button id="heroBtn" aria-expanded="false" aria-controls="heroSheet"></button>
    <button id="soundBtn" aria-label="Sound" aria-pressed="${soundOn()}" title="Sound (N)">♪</button><div id="heroBars"><div class="bar hp"><i></i></div><div class="bar st"><i></i></div><div class="bar xp"><i></i></div></div></div>`);
  btn = hud.querySelector('#heroBtn')!; bars = hud.querySelector('#heroBars')!;
  sheet = el(`<div id="heroSheet" class="px" role="dialog" aria-label="Your adventurer" hidden></div>`); initSheet(sheet);
  initLoot(el(`<button id="lootPrompt" class="px"></button>`) as HTMLButtonElement, el(`<div id="lootWin" class="px" role="dialog" aria-label="Searching" hidden></div>`));
  initMarket(el(`<div id="marketWin" class="px" role="dialog" aria-label="Counter" hidden></div>`));
  initTalk(el(`<div id="talkWin" class="px" role="dialog" aria-label="Talk" hidden></div>`));
  feed = el(`<div id="heroFeed" class="px" aria-live="polite"></div>`);
  initSorcery();
  for (const k of ['L', 'R', 'B', 'F'] as const) edges[k] = el(`<div class="edge" id="edge${k}"></div>`);
  combo = el(`<div id="combo" class="px" aria-hidden="true"></div>`);
  const sb = hud.querySelector('#soundBtn') as HTMLButtonElement; sb.addEventListener('click', () => { setSound(!soundOn()); sb.setAttribute('aria-pressed', String(soundOn())); });
  addEventListener('keydown', e => { if (e.code === 'KeyN') setTimeout(() => sb.setAttribute('aria-pressed', String(soundOn()))); });
  // hurt: the edge on the side the blow came from flares red (no full-screen flash)
  fightEvents.push(e => { if (e.kind === 'hurt' || e.kind === 'block') hurtAt[sideOf(e.dx, e.dy)] = performance.now() + (e.kind === 'hurt' ? 420 : 200); });
  cv = document.createElement('canvas'); cv.id = 'weapon'; document.body.appendChild(cv); cx = cv.getContext('2d')!;
  btn.addEventListener('click', () => toggleSheet());
  // news (XP, levels, finds) in a small banner in the corner: never over the fight, never in the way
  keepJournal(); // (every line the feed shows goes in the journal too)
  heroEvents.push((text, kind) => { const d = document.createElement('div'); d.className = kind + ' new'; d.textContent = text; feed.appendChild(d); requestAnimationFrame(() => d.classList.remove('new'));
    while (feed.children.length > 4) feed.firstChild!.remove(); setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 600); }, kind === 'level' ? 4000 : 2400); });
  onChange(w => { if (w === 'hero' || w === 'loaded') drawButton(); });
  initGestures(); drawButton();
}
function drawButton() { const h = hero(); btn.innerHTML = `Level <b>${h.level}</b>${h.points ? ` · <b>${h.points}</b> to spend` : ''}`; }
/** which edge of the screen a world direction comes from: front (top), left, right or behind (bottom) */
function sideOf(dx: number, dy: number): 'L' | 'R' | 'B' | 'F' {
  let a = Math.atan2(dy, dx) - P.yaw; a -= Math.PI * 2 * Math.round(a / (Math.PI * 2));
  return Math.abs(a) < Math.PI / 4 ? 'F' : Math.abs(a) > Math.PI * .75 ? 'B' : Math.sin(-a) > 0 ? 'R' : 'L';
}
/** the edges: red where a blow just came from; amber, brightening as it's about to spring, where something out of
 *  sight is getting ready to strike (a crouch, a raised sword: the tell you can't see) */
function edgesTick() {
  const warn: Record<string, number> = { L: 0, R: 0, B: 0, F: 0 }, t = performance.now();
  for (const c of creatures) { if (c.state !== 'windup' && c.state !== 'lunge') continue; const dx = dX(c.x - P.x), dy = c.y - P.y, side = sideOf(dx, dy); if (side === 'F') continue;
    const k = c.state === 'lunge' ? 1 : 1 - Math.max(0, c.t) / KINDS[c.kind].WINDUP; warn[side] = Math.max(warn[side], .35 + .6 * k); }
  for (const k of ['L', 'R', 'B', 'F'] as const) { const hurt = Math.max(0, (hurtAt[k] - t) / 420), v = Math.max(hurt, warn[k]);
    edges[k].style.setProperty('--c', hurt >= warn[k] ? '#c8301ecc' : '#f0b030aa'); edges[k].style.opacity = v.toFixed(2); }
}
/** low health: the world drains of colour (and audio/sound.ts plays a heartbeat) */
// (both canvases: the CPU view and, when the GL renderer is on, render/gl/core.ts's #glview drawn over it). Starts
// below DRAIN.FROM of your health, down to DRAIN.LEAST colour at none
const DRAIN = { FROM: .4, LEAST: .1 };
let sat = 1;
function lowHealth(k: number) {
  const want = k < DRAIN.FROM ? DRAIN.LEAST + (1 - DRAIN.LEAST) * k / DRAIN.FROM : 1; if (Math.abs(want - sat) < .005) return;
  sat = Math.abs(want - sat) < .02 ? want : sat + (want - sat) * .15; const f = sat > .995 ? '' : `saturate(${sat.toFixed(3)})`;
  view.style.filter = f; const gl = document.getElementById('glview'); if (gl) gl.style.filter = f; }
// ── each frame: bars, the edges, the combo, the sword and shield
let shown = 0, fills: Record<string, HTMLElement> = {};
export function heroTick(dt: number) {
  if (app.mode !== 'fpv') { lowHealth(1); return; }
  const h = hero(), q = (n: string, v: number) => (fills[n] ??= bars.querySelector(n + ' i') as HTMLElement).style.width = Math.max(0, Math.min(100, v * 100)).toFixed(1) + '%';
  q('.hp', h.hp / maxHp(h)); q('.st', h.stamina / maxStamina(h)); q('.xp', h.xp / xpToLevel(h.level));
  lootTick(); marketTick(); talkTick(dt); sorceryTick(); edgesTick(); lowHealth(h.hp / maxHp(h));
  combo.textContent = fight.combo >= 2 ? `×${fight.combo}` : ''; combo.style.opacity = fight.combo >= 2 && fight.comboT < 2 ? '1' : '0'; combo.classList.toggle('hot', fight.combo >= 3);
  shown += ((inFight() || fight.swing > 0 || fight.blocking ? 1 : 0) - shown) * Math.min(1, dt * 6);
  drawArms();
}
const px = (x: number, y: number, w: number, h: number, c: string) => { cx.fillStyle = c; cx.fillRect(Math.round(x), Math.round(y), w, h); };
/** the sword (right) and shield (left) over the view, in big square pixels (about a hundredth of the screen's short
 *  side, like the world's own); lowered out of sight when there's no fight */
function drawArms() {
  const u = Math.max(2, Math.round(Math.min(innerWidth, innerHeight) / 100)), W = Math.ceil(innerWidth / u), H = Math.ceil(innerHeight / u);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const low = (1 - shown) * 40; cx.clearRect(0, 0, W, H); drawRain(W, H); drawMount(W, H); if (shown < .02) return;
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
  const c = sorcery().corruption / 100, hand = c > .02 ? mixHex(0xd9a878, 0x8a7a9a, Math.min(.8, c * 1.1)) : '#d9a878';
  px(hx - 3, hy - 3, 6, 6, hand); // the hand, greying toward violet as corruption grows (ui/sorcery.ts), veins dark from the tainted on, a glow when corrupt
  if (c >= .25) { px(hx - 3, hy - 1, 6, 1, '#3a2a4a'); px(hx - 1, hy - 3, 1, 6, '#3a2a4a'); }
  if (c >= .5) for (let k = 0; k < 4; k++) { const a = performance.now() / 400 + k * 1.6; px(hx + Math.cos(a) * 6, hy + Math.sin(a) * 6, 1, 1, '#c8a0ff'); }
}

const mixHex = (a: number, b: number, t: number) => '#' + [16, 8, 0].map(s => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t).toString(16).padStart(2, '0')).join('');
/** rain (world/weather.ts): short pale streaks falling a little aslant, as many as it's raining hard */
function drawRain(W: number, H: number) {
  const n = Math.round(weather.rain * W * H / 260); if (!n) return; const t = performance.now() / 1000;
  for (let i = 0; i < n; i++) { const sx = (i * 97.13) % W, sp = 70 + (i * 13) % 50, y = ((i * 53.7 + t * sp) % (H + 8)) - 4, x = (sx - y * .18 + W) % W;
    px(x, y, 1, 3, i % 3 ? '#c4ced8' : '#e2e8ee'); }
}
/** on a horse: its neck and mane rising from the bottom of the view, its ears, nodding with its stride */
function drawMount(W: number, H: number) {
  const T = travel(); if (!T.riding || !T.horse) return; const coat = STABLE.COATS[T.horse.coat], hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
  const c0 = hex(coat), c1 = hex(((coat >> 1) & 0x7f7f7f)), c2 = hex(Math.min(0xffffff, coat + 0x181410)), nod = Math.round(Math.sin(P.bob) * 1.5 * P.bobA), cxm = Math.round(W / 2);
  for (let y = 0; y < 26; y++) { const w = 7 + y * .55, x0 = cxm - w / 2; px(x0, H - 26 + y + nod, w, 1, y % 5 === 0 ? c2 : c0); px(x0 + w * .3, H - 26 + y + nod, 2, 1, c1); } // the neck, the mane down its middle
  for (const s of [-1, 1]) { px(cxm + s * 4 - 1, H - 31 + nod, 3, 5, c0); px(cxm + s * 4, H - 33 + nod, 1, 2, c1); } // the ears
}
// ── controls: gestures and mouse buttons through input.js; keys here
function initGestures() {
  const fpv = () => app.mode === 'fpv';
  Object.assign(fpvHooks, { armed: inFight, tap: strike, hold: setBlock, flick: dodge, sheet: () => toggleSheet(), journal: journalKey, use: search,
    cancel: () => { if (lootOpen()) { closeLoot(); return true; } if (marketOpen()) { closeMarket(); return true; } if (talkOpen()) { closeTalk(); return true; } if (sheetOpen()) { toggleSheet(false); return true; } return false; },
    button: (b: number, down: boolean) => { if (b === 0 && down) strike(); else if (b === 2) setBlock(down); } });
  addEventListener('keydown', e => { if (!fpv() || e.repeat) return;
    if (e.code === 'KeyQ') dodge(-1); else if (e.code === 'KeyE') dodge(1); else if (e.code === 'KeyC') dodge(0); else if (e.code === 'KeyF') strike(); else if (e.code === 'KeyV') setBlock(true);
    else if (e.code === 'KeyR') search(); else if (e.code === 'KeyI' || e.code === 'Tab') { e.preventDefault(); toggleSheet(); } else if (e.code === 'KeyJ') journalKey(); });
  addEventListener('keyup', e => { if (e.code === 'KeyV') setBlock(false); });
}
