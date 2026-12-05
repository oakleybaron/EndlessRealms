// world/names.ts — names for places (settlements for now): a pure function of the place's id, so every thread and
// every visit agree. Two parts in the old country's way (Ash + ford); the second suits the place's size (a farm a
// -stead or a -croft, a city a -bury or a -chester).
import { h32 } from '../core/noise';

const FIRST = ['Ash', 'Brack', 'Cald', 'Dun', 'Elm', 'Fen', 'Gar', 'Hol', 'Ilk', 'Kel', 'Lang', 'Mar', 'Nor', 'Oak', 'Pen', 'Rook',
  'Stan', 'Thorn', 'Wick', 'Wold', 'Bram', 'Crow', 'Har', 'Lyn', 'Mill', 'Red', 'Sel', 'Wester', 'Ald', 'Bur', 'Hazel', 'Ten'];
const LAST: Record<string, string[]> = {
  farm: ['stead', 'croft', 'ley', 'hope'], hamlet: ['ley', 'thorpe', 'by', 'well', 'hope'], village: ['ton', 'ham', 'ford', 'well', 'by', 'field'],
  town: ['ford', 'wick', 'bridge', 'mouth', 'ham', 'market'], city: ['bury', 'chester', 'minster', 'bridge', 'ford'] };
/** a settlement's name: from its id, the ending by its size */
export function placeName(id: number, tier: string): string {
  const a = FIRST[Math.floor(h32(id, 1, 701) * FIRST.length)], ends = LAST[tier] ?? LAST.village, b = ends[Math.floor(h32(id, 2, 701) * ends.length)];
  return a.toLowerCase().endsWith(b[0]) ? a + b.slice(1) : a + b;
}
