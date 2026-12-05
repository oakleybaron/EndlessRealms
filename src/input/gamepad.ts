// input/gamepad.ts — a game controller, through the browser's Gamepad API ("standard" mapping: the Xbox and
// PlayStation layouts; others get the same button numbers, best effort). Polled once a frame from main.ts; browsers
// only report a controller after one of its buttons is pressed.
//
// First person: the left stick moves (click it to run, until you stop), the right stick looks. RT or RB cuts, LT or
// LB holds the shield up, B dodges the way the left stick leans (back when it's centred), A jumps. Flying (D-pad up
// to take off or land): A rises, B sinks. X uses what's in reach (searches, trades, climbs…), Y opens and closes your
// sheet, Menu (Start) its journal page, View (Back, Select) goes to the map; D-pad left casts the chosen power, right
// chooses the next (game/sorcery.ts). With a window open (a market, your sheet…) the D-pad or the left stick moves
// between its buttons, A presses, B closes, the bumpers turn its pages, X does the focused thing's main use (wear or
// eat a thing in your pack) (input/padmenu.ts).
// The map: the left stick pans, the right stick turns it (left, right) and zooms (up, down, a step at a time; the
// triggers or bumpers too: right in, left out), A
// or X at the middle of the screen: what's there or travel (the adventure: ui/travel.ts), else drops in; View walks again.
// Fight moves go through input.js's fpvHooks like the touch gestures do; walking through fpvCtl.pad, which
// game/player.js reads beside the keys and the touch joystick; looking turns the view here.
import { app } from '../app/state';
import { enterFPV, enterMap } from '../app/modes';
import { clamp } from '../core/math';
import { P, fpvCtl, jumpPress, jumpRelease } from '../game/player';
import { MC } from '../render/mapcam';
import { DPR, S } from '../render/cpu/display';
import { mapPan } from './mapControls';
import { zoomStep } from './zoom';
import { fpvHooks, pickView, mapHooks } from './input';
import { say, setCruise, setFly } from '../ui/hud';
import { padWindow, padMenu, padTab, padAlt } from './padmenu';

/** dead zone; look speeds at full tilt (radians a second); how far a trigger counts as pressed; map pan speed (CSS
 *  pixels a second, up to PAN_MORE times that once held PAN_RAMP seconds), turn speed, and how often a held zoom steps */
export const PAD = { DEAD: .18, YAW: 2.8, PITCH: 1.7, TRIGGER: .35, PAN: 900, PAN_MORE: 2.5, PAN_RAMP: 1.2, TURN: 1.4, ZOOM_EVERY: .28 };
const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
let was: boolean[] = [], zoomT = 0, panT = 0, blocking = false, announced = false;

/** a stick past the dead zone, rescaled so it starts from nothing there, and curved for fine aim near the middle */
function stick(x: number, y: number): [number, number] {
  const m = Math.hypot(x, y); if (m < PAD.DEAD) return [0, 0];
  const k = Math.min(1, (m - PAD.DEAD) / (1 - PAD.DEAD)), c = k * k / m; return [x * c, y * c];
}
function first(): Gamepad | null {
  let list: (Gamepad | null)[] = [];
  try { list = navigator.getGamepads ? [...navigator.getGamepads()] : []; } catch (_) { return null; } // (a page may not be allowed)
  return list.find(g => g && g.connected && g.mapping === 'standard') ?? list.find(g => g && g.connected) ?? null;
}

export function pollPad(dt: number) {
  const pad = fpvCtl.pad; pad.fwd = pad.strafe = pad.rise = 0;
  const g = first(); if (!g) { was = []; return; }
  if (!announced) { announced = true; say('Controller ready'); }
  const btn = (i: number) => { const b = g.buttons[i]; return !!b && (b.pressed || b.value > PAD.TRIGGER); };
  const now = g.buttons.map((_, i) => btn(i)), down = (i: number) => now[i] && !was[i];
  const [lx, ly] = stick(g.axes[0] ?? 0, g.axes[1] ?? 0), [rx, ry] = stick(g.axes[2] ?? 0, g.axes[3] ?? 0);
  if (app.atlas) { was = now; return; } // (the atlas has its own controls)
  // a window open (a market, your sheet, the travel panel…): the controller works it (input/padmenu.ts) and nothing else
  const w = padWindow();
  if (w) { const dx = (now[B.RIGHT] ? 1 : 0) - (now[B.LEFT] ? 1 : 0) || (Math.abs(lx) > .6 ? Math.sign(lx) : 0), dy = (now[B.DOWN] ? 1 : 0) - (now[B.UP] ? 1 : 0) || (Math.abs(ly) > .6 ? Math.sign(ly) : 0);
    padMenu(w, Math.abs(dx) >= Math.abs(dy) ? dx : 0, Math.abs(dy) > Math.abs(dx) ? dy : 0, down(B.A), down(B.B), dt);
    if (down(B.LB) || down(B.RB)) padTab(w, down(B.RB) ? 1 : -1); // (a window with pages: the bumpers turn them)
    if (down(B.X)) padAlt(w); // (X: the focused thing's main use, if the window has one: wear or eat in your sheet)
    if (down(B.Y) && w.id === 'heroSheet') fpvHooks.sheet?.(); if (down(B.MENU) && w.id === 'heroSheet') fpvHooks.journal?.(); was = now; return; }

  if (app.mode === 'fpv') {
    pad.fwd = -ly; pad.strafe = lx;
    if (down(B.L3)) pad.run = !pad.run; if (Math.hypot(lx, ly) < .1) pad.run = false;
    P.yaw += rx * PAD.YAW * dt; P.pitch = clamp(P.pitch - ry * PAD.PITCH * dt, -.55, .55);
    if (down(B.UP)) setFly(!P.fly);
    if (P.fly) pad.rise = (now[B.A] ? 1 : 0) - (now[B.B] ? 1 : 0);
    else {
      if (down(B.A)) jumpPress(); else if (!now[B.A] && was[B.A]) jumpRelease();
      if (down(B.RT) || down(B.RB)) fpvHooks.tap?.();
      const shield = now[B.LT] || now[B.LB];
      if (shield) { fpvHooks.hold?.(true); blocking = true; } else if (blocking) { fpvHooks.hold?.(false); blocking = false; }
      if (down(B.B) && !fpvHooks.cancel?.()) fpvHooks.flick?.(Math.abs(lx) > .4 && Math.abs(lx) > Math.abs(ly) ? Math.sign(lx) : 0);
      if (down(B.X)) fpvHooks.use?.();
      if (down(B.LEFT)) fpvHooks.spell?.(); if (down(B.RIGHT)) fpvHooks.nextSpell?.(); // (sorcery: cast the chosen power, choose the next)
    }
    if (down(B.Y)) fpvHooks.sheet?.(); if (down(B.MENU)) fpvHooks.journal?.();
    if (down(B.VIEW)) enterMap();
  } else {
    if (lx || ly) { setCruise(false); panT += dt; const sp = PAD.PAN * (1 + (PAD.PAN_MORE - 1) * Math.min(1, panT / PAD.PAN_RAMP)) * dt / (S / DPR); mapPan(-lx * sp, -ly * sp); } else panT = 0; // (held, it speeds up)
    MC.a -= rx * PAD.TURN * dt;
    const lt = !!now[B.LT] || !!now[B.LB], rt = !!now[B.RT] || !!now[B.RB], zin = rt || ry < -.5, zout = lt || ry > .5; // (the triggers zoom too: right in, left out)
    if (zin !== zout) { if ((zoomT -= dt) <= 0) { zoomStep(zin ? 1 : -1); zoomT = PAD.ZOOM_EVERY; } } else zoomT = 0;
    if (down(B.A) || down(B.X)) { const hit = pickView(innerWidth / 2, innerHeight / 2); if (hit && !mapHooks.tap?.(hit)) { say('Dropping in'); enterFPV(hit[0], hit[1], true); } } // (the adventure: what's there, or travel)
    else if (down(B.VIEW) && P.placed) enterFPV(P.x, P.y, false);
  }
  was = now;
}
addEventListener('gamepaddisconnected', () => { announced = false; fpvCtl.pad.run = false; if (blocking) { fpvHooks.hold?.(false); blocking = false; } });
