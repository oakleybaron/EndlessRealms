// world/weather.ts — the weather (docs/DESIGN.md, weather; the showcase for now): cloud and rain that drift over the
// world, the same for everyone at a place and an hour (a slow noise over position and time: fronts about WEATHER.CELL
// wide that come and go over some hours). What it does: render/daylight.ts greys and darkens the light under cloud,
// ui/hero.ts draws the rain, game/ground.ts slows you in it a little, game/combat.ts lets it hide you a little. The
// showcase can hold it (clear, overcast, rain) as it holds the hour. Rules only.
import { vn } from '../core/noise';
declare const __SHOWCASE__: boolean;

export type Sky = 'clear' | 'overcast' | 'rain';
/** a front's size (units) and how many hours it takes to pass; where cloud and rain begin and are full (noise) */
export const WEATHER = { CELL: 3500, HOURS: 6, CLOUD: [.48, .68], RAIN: [.64, .8], EASE: .5 };
/** what the sky is doing where you are: cloud 0–1, rain 0–1 (eased toward what the place and hour say); hold: the
 *  showcase's held sky, or null to let it run */
export const weather = { cloud: 0, rain: 0, hold: null as Sky | null };
const sm = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** the sky at (x, y) at hour t (hours since the world began) */
export function skyAt(x: number, y: number, t: number): { cloud: number; rain: number } {
  const n = vn(x / WEATHER.CELL + t / WEATHER.HOURS * .7, y / WEATHER.CELL - t / WEATHER.HOURS * .4) * .7 + vn(x / WEATHER.CELL * 2.3 + 31, y / WEATHER.CELL * 2.3 + t / WEATHER.HOURS) * .3;
  return { cloud: sm(WEATHER.CLOUD[0], WEATHER.CLOUD[1], n), rain: sm(WEATHER.RAIN[0], WEATHER.RAIN[1], n) };
}
const HELD: Record<Sky, { cloud: number; rain: number }> = { clear: { cloud: 0, rain: 0 }, overcast: { cloud: .85, rain: 0 }, rain: { cloud: 1, rain: 1 } };
/** each frame (dt seconds): the sky where you stand, eased (none in the game build yet) */
export function tickWeather(x: number, y: number, t: number, dt: number) {
  if (!__SHOWCASE__) return; const w = weather.hold ? HELD[weather.hold] : skyAt(x, y, t), k = weather.hold ? 1 : Math.min(1, dt * WEATHER.EASE);
  weather.cloud += (w.cloud - weather.cloud) * k; weather.rain += (w.rain - weather.rain) * k;
}
