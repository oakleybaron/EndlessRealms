// input/padmenu.ts — a game controller in the windows (input/gamepad.ts asks this first): while one is open (a market,
// a find you're searching, your sheet, the travel panel, the showcase's list of views), the D-pad or the left stick
// moves a highlight from button to button the way you push (the nearest button that way), A presses it, B closes the
// window, the bumpers turn its pages (its tabs), X asks the focused thing for its main use (a 'padalt' event the window
// may answer: ui/sheet.ts wears or eats). Walking and fighting wait until it's shut.
// Windows redraw themselves (a press, a change in your pack), which loses the highlight: it's remembered (what the
// button was and where) and put back on the same button, else the nearest where it was, never thrown to the top.
/** the windows, topmost first; how long a held direction waits before stepping again (seconds) */
export const PADMENU = { WINS: ['#pactWin', '#talkWin', '#marketWin', '#lootWin', '#heroSheet', '#travelWin', '#viewMenu', '#lairInfo'], REPEAT: .22 };
const shown = (e: Element | null): e is HTMLElement => !!e && !(e as HTMLElement).hidden && e.getClientRects().length > 0; // (on screen: the windows are fixed, so no offsetParent)
/** the window the controller works now, if any */
export function padWindow(): HTMLElement | null { for (const s of PADMENU.WINS) { const e = document.querySelector(s); if (shown(e)) return e; } return null; }
/** whether a controller is plugged in (for the hints windows show) */
export function padOn(): boolean { try { return !!navigator.getGamepads && [...navigator.getGamepads()].some(g => g && g.connected); } catch (_) { return false; } }
const buttons = (w: HTMLElement) => [...w.querySelectorAll('button')].filter(b => shown(b) && !b.disabled) as HTMLButtonElement[];
/** a button's likeness: its data, label and words (the same button after a redraw has the same) */
const sig = (b: HTMLButtonElement) => `${Object.entries(b.dataset).map(([k, v]) => `${k}=${v}`).join('&')}|${b.getAttribute('aria-label') ?? ''}|${(b.textContent ?? '').trim().slice(0, 40)}`;
const mid = (b: Element) => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
/** the last highlighted button: its window, likeness and middle */
let mem: { w: HTMLElement; sig: string; x: number; y: number } | null = null;
function remember(w: HTMLElement, b: HTMLButtonElement) { const [x, y] = mid(b); mem = { w, sig: sig(b), x, y }; }
/** the button to highlight again after a redraw: the same one, else the nearest to where it was */
function recall(w: HTMLElement, bs: HTMLButtonElement[]): HTMLButtonElement | null {
  if (!mem || mem.w !== w) return null; const same = bs.filter(b => sig(b) === mem!.sig);
  const pool = same.length ? same : bs.filter(b => !b.matches('[data-close],[data-x],.x'));
  let best: HTMLButtonElement | null = null, bd = 1e9; for (const b of pool.length ? pool : bs) { const [x, y] = mid(b), d = Math.hypot(x - mem.x, y - mem.y); if (d < bd) { bd = d; best = b; } }
  return best;
}
let wait = 0;
/** one frame of the controller in window w: a direction pushed (or none), A or B just pressed */
export function padMenu(w: HTMLElement, dx: number, dy: number, press: boolean, back: boolean, dt: number) {
  const bs = buttons(w); if (!bs.length) { if (back) w.querySelector<HTMLButtonElement>('[data-close],[data-x]')?.click(); return; }
  let cur = bs.find(b => b === document.activeElement) ?? null;
  if (!cur) { cur = recall(w, bs) ?? bs.find(b => b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true') ?? bs.find(b => !b.matches('[data-close],[data-x]')) ?? bs[0]; focus(w, cur); if (!press && !back) return; }
  if (back) { const c = w.querySelector<HTMLButtonElement>('[data-close],[data-x]'); if (c) c.click(); else w.hidden = true; return; }
  if (press) { remember(w, cur); cur.click(); requestAnimationFrame(() => again(w)); return; }
  if (!dx && !dy) { wait = 0; return; } if ((wait -= dt) > 0) return; wait = PADMENU.REPEAT;
  const [cx, cy] = mid(cur); let best: HTMLButtonElement | null = null, bd = 1e9;
  for (const b of bs) { if (b === cur) continue; const [bx, by] = mid(b), ox = bx - cx, oy = by - cy, along = ox * dx + oy * dy;
    if (along <= 4) continue; const d = along + Math.abs(ox * dy - oy * dx) * 2.5; if (d < bd) { bd = d; best = b; } }
  if (best) focus(w, best);
}
/** after a press: if the window redrew, the highlight goes back where it was */
function again(w: HTMLElement) { const nb = buttons(w); if (!nb.length || nb.includes(document.activeElement as HTMLButtonElement)) return; const b = recall(w, nb) ?? nb[0]; focus(w, b); }
/** the bumpers: the window's next or last page (its tabs), the highlight staying on the page's tab */
export function padTab(w: HTMLElement, dir: 1 | -1) {
  const tabs = buttons(w).filter(b => b.matches('[role=tab],.tabs [data-tab]')); if (tabs.length < 2) return;
  const i = Math.max(0, tabs.findIndex(b => b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-pressed') === 'true'));
  const to = tabs[(i + dir + tabs.length) % tabs.length]; remember(w, to); to.click(); requestAnimationFrame(() => again(w));
}
/** X: the focused button's main use, if its window answers 'padalt' (the highlight kept as after a press) */
export function padAlt(w: HTMLElement) {
  const b = buttons(w).find(x => x === document.activeElement); if (!b) return;
  remember(w, b); b.dispatchEvent(new CustomEvent('padalt', { bubbles: true })); requestAnimationFrame(() => again(w));
}
function focus(w: HTMLElement, b: HTMLButtonElement) { b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); remember(w, b); }
