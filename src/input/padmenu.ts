// input/padmenu.ts — a game controller in the windows (input/gamepad.ts asks this first): while one is open (a market,
// a find you're searching, your sheet, the travel panel, the showcase's list of views), the D-pad or the left stick
// moves a highlight from button to button the way you push (the nearest button that way), A presses it, B closes the
// window. Walking and fighting wait until it's shut.
/** the windows, topmost first; how long a held direction waits before stepping again (seconds) */
export const PADMENU = { WINS: ['#pactWin', '#talkWin', '#marketWin', '#lootWin', '#heroSheet', '#travelWin', '#viewMenu', '#lairInfo'], REPEAT: .22 };
const shown = (e: Element | null): e is HTMLElement => !!e && !(e as HTMLElement).hidden && e.getClientRects().length > 0; // (on screen: the windows are fixed, so no offsetParent)
/** the window the controller works now, if any */
export function padWindow(): HTMLElement | null { for (const s of PADMENU.WINS) { const e = document.querySelector(s); if (shown(e)) return e; } return null; }
const buttons = (w: HTMLElement) => [...w.querySelectorAll('button')].filter(b => shown(b) && !b.disabled) as HTMLButtonElement[];
let wait = 0;
/** one frame of the controller in window w: a direction pushed (or none), A or B just pressed */
export function padMenu(w: HTMLElement, dx: number, dy: number, press: boolean, back: boolean, dt: number) {
  const bs = buttons(w); if (!bs.length) { if (back) w.querySelector<HTMLButtonElement>('[data-close],[data-x]')?.click(); return; }
  let cur = bs.find(b => b === document.activeElement) ?? null;
  if (!cur) { cur = bs.find(b => b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true') ?? bs.find(b => !b.matches('[data-close],[data-x]')) ?? bs[0]; focus(cur); if (!press && !back) return; }
  if (back) { const c = w.querySelector<HTMLButtonElement>('[data-close],[data-x]'); if (c) c.click(); else w.hidden = true; return; }
  if (press) { cur.click(); requestAnimationFrame(() => { const nb = buttons(w); if (nb.length && !nb.includes(document.activeElement as HTMLButtonElement)) focus(nb[0]); }); return; }
  if (!dx && !dy) { wait = 0; return; } if ((wait -= dt) > 0) return; wait = PADMENU.REPEAT;
  const r0 = cur.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2; let best: HTMLButtonElement | null = null, bd = 1e9;
  for (const b of bs) { if (b === cur) continue; const r = b.getBoundingClientRect(), ox = r.left + r.width / 2 - cx, oy = r.top + r.height / 2 - cy, along = ox * dx + oy * dy;
    if (along <= 4) continue; const d = along + Math.abs(ox * dy - oy * dx) * 2.5; if (d < bd) { bd = d; best = b; } }
  if (best) focus(best);
}
function focus(b: HTMLButtonElement) { b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
