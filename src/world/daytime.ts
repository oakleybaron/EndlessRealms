// world/daytime.ts — the hour of the day (the showcase for now; the game stays at a fixed noon until the director
// takes it). A day is DAY.LENGTH seconds of real time (24 minutes: a game hour a real minute); the clock runs while
// you play, and travel and rest move it on (advanceHours). Rules only: how the hour looks is render/daylight.ts, what
// it changes in the wild is game/lairlife.ts and game/combat.ts.
declare const __SHOWCASE__: boolean;

/** seconds of real time a day lasts; the hour a session starts at; dawn and dusk (sunrise and sunset are their middles) */
export const DAY = { LENGTH: 24 * 60, START: 9, DAWN: [5, 7] as const, DUSK: [18.5, 20.5] as const };
/** the hour, 0–24 (fractional), and whether it runs by itself (the showcase can hold it) */
export const daytime = { hour: DAY.START, running: true };
/** each frame: the clock moves on by dt seconds of real time */
export function tickDay(dt: number) { if (__SHOWCASE__ && daytime.running) advanceHours(dt * 24 / DAY.LENGTH); }
/** the clock moves on by h hours (travel, rest) */
export function advanceHours(h: number) { if (__SHOWCASE__) daytime.hour = ((daytime.hour + h) % 24 + 24) % 24; }
/** the hour now (noon in the game build, which has no day and night yet) */
export const hourNow = () => __SHOWCASE__ ? daytime.hour : 12;
const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** how much it's night at hour h: 0 by day, 1 in the dark hours, easing through dawn and dusk */
export function nightness(h = hourNow()) { return h < 12 ? 1 - sm(DAY.DAWN[0], DAY.DAWN[1], h) : sm(DAY.DUSK[0], DAY.DUSK[1], h); }
/** it's night for the creatures (game/lairlife.ts): wolves out hunting, bandits asleep */
export const isNight = (h = hourNow()) => nightness(h) > .5;
/** the hour as a clock reads, "21:30" */
export const clockText = (h = hourNow()) => `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
