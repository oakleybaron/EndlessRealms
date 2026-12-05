// ui/compass.ts — the compass along the top of the screen in first person (the adventure): the quarters (N, E, S, W)
// sliding past as you turn, and an icon for each place near enough on the bearing it lies: settlements (grey until
// you've found them, then in colour), lairs you know of (a question mark for a rumour, its icon once found), high
// points (in colour once you've looked out from them), and where your quests send you (gold, from any distance).
// Pixel icons as on the map (ui/lairs.ts LAIR_ICON). Redrawn a few times a second.
import { P } from '../game/player';
import { app } from '../app/state';
import { extraFolk } from '../game/folk';
import { dX } from '../world/shape';
import { nearSettlements } from '../world/settlements';
import { lairsSoFar } from '../world/lairs';
import { lookoutsSoFar } from '../world/lookouts';
import { hero } from '../game/hero';
import { lore, cleared } from '../game/lore';
import { quests } from '../game/quests';
import { LAIR_ICON, LAIR_COL } from './lairs';

/** how far round it shows: half its width in radians; settlements, lairs and high points within these (units) */
export const COMPASS = { HALF: 1.75, PLACE: 900, LAIR: 450, LOOK: 700, EVERY: .2, GREY: [0x9a968c, 0x5e5a54] as [number, number] };
const ICONS: Record<string, string[]> = { ...LAIR_ICON,
  hamlet: ['.......', '...x...', '..xxx..', '.xxxxx.', '.xyxyx.', '.xxxxx.', '.xxyxx.'],
  village: ['.....x.', '..x.xxx', '.xxx.x.', 'xxxxxx.', 'xyxyxxx', 'xxxxxyx', 'xxyxxxx'],
  town: ['.x...x.', 'xxx.xxx', 'xxxxxxx', 'xyxxxyx', 'xxxxxxx', 'xxyxyxx', 'xxyxyxx'],
  city: ['x.x.x.x', 'xxxxxxx', 'x.xxx.x', 'xxxxxxx', 'xyxyxyx', 'xxxxxxx', 'xxxyxxx'],
  call: ['...x...', '...x...', '...x...', '...x...', '...x...', '.......', '...x...'], thief: ['...x...', '...x...', '...x...', '...x...', '...x...', '.......', '...x...'] };
const COLS: Record<string, [number, number]> = { ...LAIR_COL, call: [0xffe27a, 0], thief: [0xff6a4a, 0], hamlet: [0xe8dcc0, 0x6a4a34], village: [0xe8dcc0, 0x6a4a34], town: [0xf0d898, 0x6a4a34], city: [0xf6e7b8, 0x5a4a6a] };
const IMG = new Map<string, string>();
/** an icon as a picture (3× its pixels, outlined), grey or in its colours */
function icon(kind: string, lit: boolean): string {
  const key = kind + lit; let u = IMG.get(key); if (u) return u; const art = ICONS[kind] ?? ICONS.rumour, [c1, c2] = lit ? COLS[kind] ?? [0xffffff, 0] : COMPASS.GREY;
  const c = document.createElement('canvas'); c.width = c.height = 27; const g = c.getContext('2d')!, on = (r: number, q: number) => r >= 0 && q >= 0 && r < 7 && q < 7 && art[r][q] !== '.';
  const hex = (v: number) => '#' + v.toString(16).padStart(6, '0');
  for (let r = -1; r < 8; r++) for (let q = -1; q < 8; q++) { if (on(r, q)) { g.fillStyle = hex(art[r][q] === 'y' ? c2 : c1); g.fillRect((q + 1) * 3, (r + 1) * 3, 3, 3); }
    else if (on(r - 1, q) || on(r + 1, q) || on(r, q - 1) || on(r, q + 1)) { g.fillStyle = '#1f2c38'; g.fillRect((q + 1) * 3, (r + 1) * 3, 3, 3); } }
  u = c.toDataURL(); IMG.set(key, u); return u;
}
let root: HTMLElement, strip: HTMLElement, next = 0;
export function initCompass() {
  const st = document.createElement('style');
  st.textContent = `#compass{position:fixed;left:50%;top:8px;transform:translateX(-50%);width:min(440px,64vw);height:30px;z-index:19;pointer-events:none;display:none;overflow:hidden;
background:linear-gradient(90deg,transparent,#1f2c38c0 12%,#1f2c38c0 88%,transparent)}body.fpv.adventure #compass{display:block}body.fpv.adventure #title{display:none}
#compass span{position:absolute;top:50%;transform:translate(-50%,-50%);font-size:14px;color:var(--ink);text-shadow:1px 1px 0 #000}#compass span.n{color:var(--gold)}
#compass img{position:absolute;top:50%;width:21px;height:21px;transform:translate(-50%,-50%);image-rendering:pixelated}#compass i{position:absolute;left:50%;top:0;bottom:0;width:2px;background:var(--gold);opacity:.6}`;
  document.head.appendChild(st);
  root = document.createElement('div'); root.id = 'compass'; root.className = 'px'; root.setAttribute('aria-hidden', 'true'); strip = document.createElement('div'); root.append(strip, document.createElement('i')); document.body.appendChild(root);
}
/** each frame (adventure): a few times a second, the marks on the strip */
export function compassTick(t: number) {
  if (app.mode !== 'fpv' || t < next || !root) return; next = t + COMPASS.EVERY;
  const W = root.clientWidth, marks: [number, string][] = [], sx = (a: number) => { let r = a - P.yaw; r = Math.atan2(Math.sin(r), Math.cos(r)); return Math.abs(r) > COMPASS.HALF ? null : W / 2 + r / COMPASS.HALF * W / 2; };
  const at = (x: number, y: number) => sx(Math.atan2(y - P.y, dX(x - P.x))), h = hero(), L = lore();
  let s = '';
  for (const [a, n] of [[-Math.PI / 2, 'N'], [0, 'E'], [Math.PI / 2, 'S'], [Math.PI, 'W']] as [number, string][]) { const x = sx(a); if (x !== null) s += `<span class="${n === 'N' ? 'n' : ''}" style="left:${x.toFixed(0)}px">${n}</span>`; }
  const R = COMPASS.PLACE;
  for (const st of nearSettlements(P.x - R, P.y - R, P.x + R, P.y + R)) { if (Math.hypot(dX(st.x - P.x), st.y - P.y) > R || Math.hypot(dX(st.x - P.x), st.y - P.y) < Math.max(40, st.ext * .5)) continue;
    const x = at(st.x, st.y); if (x !== null) marks.push([x, icon(st.tier === 'farm' ? 'hamlet' : st.tier, h.found.includes(st.id))]); }
  const RL = COMPASS.LAIR; for (const l of lairsSoFar(P.x - RL, P.y - RL, P.x + RL, P.y + RL, 1).lairs) { const k = L.known[l.id]; if (!k || cleared(l)) continue; const x = at(l.x, l.y); if (x !== null) marks.push([x, icon(k === 2 ? l.kind : 'rumour', true)]); }
  const RO = COMPASS.LOOK; for (const o of lookoutsSoFar(P.x - RO, P.y - RO, P.x + RO, P.y + RO, 1).looks) { if (Math.hypot(dX(o.x - P.x), o.y - P.y) < 6) continue; const x = at(o.x, o.y); if (x !== null) marks.push([x, icon(o.kind, L.looked.includes(o.id))]); }
  for (const q of quests().taken) { const T = q.task; if (T.kind === 'bring') continue; const x = at(T.x, T.y); if (x !== null) marks.push([x, icon('quest', true)]); }
  for (const f of extraFolk) if (f.mark && !f.unseen) { const x = at(f.x, f.y); if (x !== null) marks.push([x, icon(f.mark, true)]); } // (someone in an event: game/events.ts)
  for (const [x, u] of marks) s += `<img src="${u}" style="left:${x.toFixed(0)}px" alt="">`;
  strip.innerHTML = s;
}
