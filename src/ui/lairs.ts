// ui/lairs.ts — the lairs on the map (world/lairs.ts, game/lore.ts): what the overview shows (render/overlays.ts
// draws it): a question mark where you've heard of something, an icon by kind where you've found one, faded once
// cleared, and the high points you've looked out from (world/lookouts.ts); and, for reviewing the generator, the whole
// layer (every lair, known or not, with its danger, and every high point, faded where you haven't been). The atlas
// (ui/atlas.ts) shows them too once zoomed in, which is where to look at how they spread. Tap a mark for what it is
// and why it's there. The layer's switch sits on the map's right in the adventure build (and over the atlas).
import { lairsSoFar, LAIR_NAMES } from '../world/lairs';
import type { Lair, LairKind } from '../world/lairs';
import { lookoutsSoFar, LOOK_NAMES } from '../world/lookouts';
import type { Lookout, LookKind } from '../world/lookouts';
import { quests, hoursLeft } from '../game/quests';
import type { Quest } from '../game/quests';
import { known, cleared, lore } from '../game/lore';
import { mapHooks } from '../input/input';
import { MC, MV } from '../render/mapcam';
import { app } from '../app/state';
import { changed } from '../game/state';
import { dX } from '../world/shape';

export const lairView = { all: false };
/** 7×7 icons by kind ('x' the kind's colour, 'y' its detail), a question mark for a rumour: drawn outlined, with
 *  danger pips under a known one, by render/overlays.ts on the map and ui/atlas.ts on the atlas */
export const LAIR_ICON: Record<string, string[]> = {
  den: ['.x.x.x.', '.x.x.x.', '.......', '..xxx..', '.xxxxx.', '.xxxxx.', '..x.x..'],
  camp: ['...x...', '..xxx..', '..xyx..', '.xxyxx.', '.xyyyx.', 'xxyyyxx', 'xxxxxxx'],
  warren: ['..xxx..', '.xxxxx.', 'xxxxxxx', 'xxyyyxx', 'xyyyyyx', 'xyyyyyx', 'xxxxxxx'],
  shrine: ['..xxx..', '.x...x.', 'x..y..x', 'x.yyy.x', 'x..y..x', '.x...x.', '..xxx..'],
  barrow: ['.xxxxx.', 'xxxxxxx', 'xyxxxyx', 'xyxxxyx', 'xxxyxxx', '.xxxxx.', '.x.x.x.'],
  rumour: ['.xxxx..', 'xx..xx.', '....xx.', '...xx..', '..xx...', '.......', '..xx...'],
  watch: ['.x.x.x.', '.xxxxx.', '..xyx..', '..xxx..', '..xyx..', '..xxx..', '.xxxxx.'],
  ruin: ['.x...x.', '.x..xx.', '.xx.xx.', '.xxyxx.', '.xxxxx.', '.xyxxx.', 'xxxxxxx'],
  hill: ['...x...', '..xxx..', '...x...', '..xxx..', '.yyyyy.', 'yyyyyyy', 'yyyyyyy'],
  quest: ['..xxx..', '..xxx..', '..xxx..', '..xxx..', '...x...', '.......', '..xxx..'] };
export const LAIR_COL: Record<string, [number, number]> = { den: [0x9a6a3e, 0x5a3e24], camp: [0xd8462e, 0xf6e7b8], warren: [0x58b04a, 0x1e3018], shrine: [0xb070f0, 0xf6e7b8], barrow: [0xece4cc, 0x3a3430], rumour: [0xf6e7b8, 0xf6e7b8],
  watch: [0xd8d2c0, 0x3a3430], ruin: [0xa8a294, 0x3a3430], hill: [0xd8d2c0, 0x7a9a4a], quest: [0xf2c14e, 0xf2c14e] };
export interface Mark { x: number; y: number; kind: LairKind | LookKind | 'rumour' | 'quest'; faded: boolean; danger: number; lair?: Lair; look?: Lookout; quest?: Quest }
/** where your quests send you (game/quests.ts): a gold mark where the task is (a delivery: the place it goes) */
function questMarks(): Mark[] { const out: Mark[] = [];
  for (const q of quests().taken) { const T = q.task; if (T.kind === 'bring') continue; out.push({ x: T.x, y: T.y, kind: 'quest', faded: false, danger: 0, quest: q }); } return out; }
/** how a lair shows, if at all: the whole layer while reviewing, else by what you know */
function markOf(l: Lair): Mark | null {
  const k = known(l), c = cleared(l);
  if (lairView.all || k === 2) return { x: l.x, y: l.y, kind: l.kind, faded: c, danger: l.danger, lair: l };
  return k === 1 ? { x: l.x, y: l.y, kind: 'rumour', faded: false, danger: 0, lair: l } : null;
}
/** a high point shows once you've looked out from it, faded once you've seen it from another (all of them while
 *  reviewing, the ones you haven't climbed faded) */
function lookMark(o: Lookout): Mark | null {
  const used = lore().looked.includes(o.id); return used || lairView.all || lore().seen.includes(o.id) ? { x: o.x, y: o.y, kind: o.kind, faded: !used, danger: 0, look: o } : null;
}
const none = () => !lairView.all && !Object.keys(lore().known).length && !lore().looked.length && !quests().taken.length;
let last: Mark[] = [], lastAtlas: Mark[] = [];
/** the marks on the atlas in a rectangle (a few milliseconds a call; done says whether they're all in) */
export function atlasMarks(x0: number, y0: number, x1: number, y1: number): { marks: Mark[]; done: boolean } {
  if (none()) return { marks: lastAtlas = [], done: true };
  const { lairs, done } = lairsSoFar(x0, y0, x1, y1, 6), lk = lookoutsSoFar(x0, y0, x1, y1, 3);
  lastAtlas = [...lk.looks.map(lookMark), ...lairs.map(markOf), ...questMarks()].filter(Boolean) as Mark[]; return { marks: lastAtlas, done: done && lk.done };
}
/** a tap on the atlas at (x, y) within reach of a mark: tell about it */
export function atlasTap(x: number, y: number, reach: number) {
  let best: Mark | null = null, bd = 1e9; for (const m of lastAtlas) { const d = Math.hypot(dX(m.x - x), m.y - y); if (d < bd) { bd = d; best = m; } }
  if (!best || bd > reach) { panel.hidden = true; return false; } show(best); return true;
}
/** the marks in view on the map overview (worked out a few milliseconds a frame; far ones fill in over a few frames) */
export function lairMarks(W: number, H: number): Mark[] {
  if (app.close || MV.Rx === undefined || none()) return last = [];
  const px = Math.hypot(MV.Rx, MV.Ry) || 1, R = Math.max(W, H * 2) / px * .75, { lairs } = lairsSoFar(MC.x - R, MC.y - R, MC.x + R, MC.y + R, 3), out: Mark[] = [];
  for (const o of lookoutsSoFar(MC.x - R, MC.y - R, MC.x + R, MC.y + R, 2).looks) { const m = lookMark(o); if (m) out.push(m); }
  for (const l of lairs) { const m = markOf(l); if (m) out.push(m); }
  out.push(...questMarks());
  return last = out;
}
let panel: HTMLElement, btn: HTMLButtonElement;
export function initLairUI() {
  const st = document.createElement('style');
  st.textContent = `#lairBtn{position:fixed;right:12px;top:64px;display:none;z-index:31;font-size:14px;color:var(--ink);background:#1f2c38d0;border:0;padding:6px 10px;box-shadow:inset 0 0 0 2px var(--ink),3px 3px 0 #0006;cursor:pointer}
body.showcase #lairBtn{top:100px}body.map.adventure #lairBtn{display:block}#lairBtn[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--gold);color:var(--gold)}
#lairInfo{position:fixed;left:12px;bottom:16px;max-width:min(320px,calc(100vw - 90px));z-index:31;background:#1f2c38f0;color:var(--ink);padding:9px 12px;font-size:14px;line-height:1.4;box-shadow:inset 0 0 0 2px var(--ink),4px 4px 0 #0007}
#lairInfo[hidden],body:not(.map) #lairInfo{display:none}#lairInfo b{color:var(--gold)}#lairInfo ul{margin:4px 0 0;padding-left:18px}#lairInfo .note{opacity:.75;font-size:12px}`;
  document.head.appendChild(st);
  btn = document.createElement('button'); btn.id = 'lairBtn'; btn.className = 'px'; btn.textContent = 'All lairs'; btn.setAttribute('aria-pressed', 'false'); document.body.appendChild(btn);
  panel = document.createElement('div'); panel.id = 'lairInfo'; panel.className = 'px'; panel.hidden = true; document.body.appendChild(panel);
  btn.addEventListener('click', () => { lairView.all = !lairView.all; btn.setAttribute('aria-pressed', String(lairView.all)); panel.hidden = true; changed('lairs'); });
  panel.addEventListener('click', () => { panel.hidden = true; });
  // a tap on a mark tells you about it (before anything else the tap would do)
  const prev = mapHooks.tap;
  mapHooks.tap = (hit: [number, number] | null) => {
    if (prev && prev(hit)) return true; if (!hit || !last.length) { panel.hidden = true; return false; }
    const px = Math.hypot(MV.Rx, MV.Ry) || 1, reach = 8 / px; // (eight low-res pixels)
    let best: Mark | null = null, bd = 1e9; for (const m of last) { const d = Math.hypot(dX(m.x - hit[0]), m.y - hit[1]); if (d < bd) { bd = d; best = m; } }
    if (!best || bd > Math.max(reach, 12)) { if (!panel.hidden) { panel.hidden = true; return true; } return false; }
    show(best); return true;
  };
}
function show(m: Mark) {
  if (m.quest) { const q = m.quest; panel.innerHTML = `<b>${q.title}</b><br>${q.text}<div class="note">${Math.round(hoursLeft(q))} hours left · ${q.reward.gold} gold · tap to close</div>`; panel.hidden = false; return; }
  if (m.look) { const o = m.look, used = lore().looked.includes(o.id);
    panel.innerHTML = `<b>${LOOK_NAMES[o.kind]}</b> · ${used ? 'you’ve looked out from here' : 'not yet climbed: look out from it'}<br>${Math.round(o.over)} over the land round
      ${lairView.all ? `<ul>${o.why.map(w => `<li>${w}</li>`).join('')}</ul><div class="note">score ${o.score.toFixed(2)} · tap to close</div>` : '<div class="note">tap to close</div>'}`;
    panel.hidden = false; return; }
  const l = m.lair!, k = known(l), c = cleared(l), what = m.kind === 'rumour' ? 'Something dangerous' : LAIR_NAMES[l.kind];
  const state = c ? 'cleared' : k === 2 ? 'found' : k === 1 ? 'heard of: go and look' : 'not yet known to you';
  panel.innerHTML = `<b>${what}</b> · ${state}${m.kind !== 'rumour' ? `<br>Danger ${'●'.repeat(l.danger)}${'○'.repeat(5 - l.danger)}` : ''}
    ${lairView.all ? `<ul>${l.why.map(w => `<li>${w}</li>`).join('')}</ul><div class="note">score ${l.score.toFixed(2)} · tap to close</div>` : '<div class="note">tap to close</div>'}`;
  panel.hidden = false;
}
