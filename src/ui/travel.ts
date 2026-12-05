// ui/travel.ts — travelling on the map (game/journey.ts), the adventure's: tap a place on the map (nothing else there
// to tap) and a panel offers the paces open to you, how long each takes and the chance of trouble on the way, by day
// and by night; pick one and your marker sets off, the map following it, a bar along the top saying where to and how
// long is left (Stop drops you in where you are). Arriving, or trouble on the way, drops you into first person. A
// cart bought at a market (ui/market.ts) plays the same way. The showcase also keeps a plain "Drop in" here.
import { journey, journeyHooks, paces, plan, setOff, halt, lairsAlong, tickJourney, overLand, roadRoute, PACE_NAMES, JOURNEY } from '../game/journey';
import type { Pace } from '../game/journey';
import { mapHooks } from '../input/input';
import { MC } from '../render/mapcam';
import { app } from '../app/state';
import { enterFPV, enterMap } from '../app/modes';
import { P } from '../game/player';
import { nearSettlements } from '../world/settlements';
import { placeName } from '../world/names';
import { dX } from '../world/shape';
import { hourNow } from '../world/daytime';
declare const __SHOWCASE__: boolean;

let panel: HTMLElement, bar: HTMLElement, want: { x: number; y: number; to: string } | null = null;
const CSS = `#travelWin{position:fixed;left:12px;bottom:16px;width:min(330px,calc(100vw - 90px));z-index:32;background:#1f2c38f2;color:var(--ink);padding:9px 12px;font-size:14px;line-height:1.4;box-shadow:inset 0 0 0 2px var(--ink),4px 4px 0 #0007}
#travelWin[hidden],body:not(.map) #travelWin{display:none}#travelWin b{color:var(--gold)}#travelWin .row{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:5px}
#travelWin button,#travelBar button{font:inherit;font-size:14px;color:var(--ink);background:#2c3c4a;border:0;padding:5px 10px;box-shadow:inset 0 0 0 2px var(--gold);cursor:pointer;white-space:nowrap}
#travelWin .note{opacity:.75;font-size:12px}#travelWin .x{box-shadow:none;background:none;padding:0 4px}
#travelBar{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:33;background:#1f2c38f0;color:var(--ink);padding:6px 12px;font-size:14px;box-shadow:inset 0 0 0 2px var(--gold),3px 3px 0 #0006;display:flex;gap:10px;align-items:center}
#travelBar[hidden]{display:none}`;
const hrs = (h: number) => h < 59.5 / 60 ? `${Math.max(1, Math.round(h * 60))} min` : `${Math.floor(h)} h${h % 1 >= .25 ? ` ${Math.round((h % 1) * 60)} min` : ''}`;
const GOING: Record<Pace, string> = { walk: 'Walking', hurry: 'Hurrying', ride: 'Riding', gallop: 'Galloping', cart: 'By cart', ship: 'Sailing' };
const pct = (p: number) => `${Math.round(p * 100)}%`;

export function initTravelUI() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  panel = document.createElement('div'); panel.id = 'travelWin'; panel.className = 'px'; panel.hidden = true; document.body.appendChild(panel);
  bar = document.createElement('div'); bar.id = 'travelBar'; bar.className = 'px'; bar.hidden = true; document.body.appendChild(bar);
  // a tap on the map that nothing else wanted: travel there (before the old drop-in)
  const prev = mapHooks.tap;
  mapHooks.tap = (hit: [number, number] | null) => {
    if (prev && prev(hit)) return true; if (!hit || journey) return false;
    let to = ''; for (const s of nearSettlements(hit[0] - 80, hit[1] - 80, hit[0] + 80, hit[1] + 80)) if (Math.hypot(dX(s.x - hit[0]), s.y - hit[1]) < Math.max(40, s.ext * .5)) { to = placeName(s.id, s.tier); hit = [s.x, s.y]; }
    want = { x: hit[0], y: hit[1], to }; draw(); return true;
  };
  panel.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || !want) return;
    if (b.dataset.x !== undefined) { want = null; panel.hidden = true; return; }
    if (b.dataset.drop !== undefined) { const w = want; want = null; panel.hidden = true; enterFPV(w.x, w.y, true); return; }
    const pace = b.dataset.pace as Pace, ls = lairsAlong(want.x, want.y); if (!pace || !ls) return;
    setOff(want.x, want.y, pace, ls, want.to, wayOf(want)); want = null; panel.hidden = true; });
  bar.addEventListener('click', e => { if ((e.target as HTMLElement).closest('button')) halt(); });
  journeyHooks.arrive = (x, y) => { bar.hidden = true; MC.a = P.yaw + Math.PI / 2; const yaw = P.yaw; enterFPV(x, y, false); P.yaw = yaw; };
}
/** the way there by road, worked out once a destination (game/journey.ts roadRoute; null: straight there) */
const WAYS = new WeakMap<object, number[] | null>();
function wayOf(w: object & { x: number; y: number }) { if (!WAYS.has(w)) WAYS.set(w, roadRoute(w.x, w.y)); return WAYS.get(w) ?? undefined; }
/** the panel's paces (worked out again each frame until the lairs along the way are known) */
function draw() {
  if (!want) return; const ls = lairsAlong(want.x, want.y), night = hourNow() > 19 || hourNow() < 6;
  let s = `<div class="row"><b>${want.to ? `To ${want.to}` : 'Travel here'}</b><button class="x" data-x aria-label="Close">✕</button></div>`;
  if (!overLand(want.x, want.y)) s += `<div class="note">There's sea in the way: no going there on foot or horse (ships come later).</div>`;
  else if (!ls) s += `<div class="note">Looking over the way…</div>`;
  else { const way = wayOf(want), P0 = plan(want.x, want.y, 'walk', ls, way); s += `<div class="note">${(P0.dist / 1000).toFixed(1)} thousand strides${way ? ', by road' : ''}${ls.length ? ` · ${ls.length} danger${ls.length > 1 ? 's' : ''} near the way` : ''}</div>`;
    for (const p of paces()) { const q = plan(want.x, want.y, p, ls, way);
      s += `<div class="row"><span>${PACE_NAMES[p]} · ${hrs(q.hours)} · trouble ${pct(night ? q.night : q.day)}${night ? ' (night)' : ''}</span><button data-pace="${p}">${PACE_NAMES[p]}</button></div>`; }
    s += `<div class="note">Faster is riskier; night more so.</div>`; }
  if (__SHOWCASE__) s += `<div class="row"><span class="note">(showcase)</span><button data-drop>Drop in</button></div>`;
  panel.innerHTML = s; panel.hidden = false;
}
let shown = '';
/** each frame (adventure): the journey moves on; the map follows it; the bar; a waiting panel fills in */
export function travelTick(dt: number) {
  if (journey && app.mode === 'fpv') enterMap(); // (a cart bought at a market sets off from first person)
  if (app.mode === 'map') tickJourney(dt);
  if (journey) { MC.x = P.x; MC.y = P.y; const j = journey, left = (j.dist - j.done) / JOURNEY.SPEED[j.pace];
    const t = `${GOING[j.pace]}${j.to ? ` to ${j.to}` : ''} · ${hrs(left)} left`; if (t !== shown) { shown = t; bar.innerHTML = `<span>${t}</span><button>Stop</button>`; } bar.hidden = false; }
  else { bar.hidden = true; shown = ''; }
  if (want && !panel.hidden && panel.textContent?.includes('Looking over')) draw();
  if (app.mode !== 'map' && want) { want = null; panel.hidden = true; }
}
