// ui/icons.ts — pixel icons for things you carry (game/items.ts names them), 12×12, drawn from little character maps
// (one letter a colour, '.' clear) and cached as image URLs; plus the figure on the equipment screen (a person sprite,
// render/cpu/sprites.js). CSS scales them up with crisp pixels.
import { personSprite } from '../render/cpu/sprites';

export const PAL: Record<string, string> = {
  S: '#b8bcc2', s: '#7d838a', W: '#eef0f2', G: '#e8c66a', g: '#a8803a', L: '#8a5a34', l: '#4c321e', B: '#9a6a3a', b: '#5a3e24',
  R: '#9a3e34', r: '#6a2a24', U: '#4a5a7a', u: '#34405a', F: '#7a7266', f: '#4e4840', H: '#b0a898', K: '#ece4cc', k: '#b8ae90',
  M: '#b04a3c', m: '#e0907c', D: '#c8964a', d: '#ecc47e', C: '#d08448', c: '#8a4e28', V: '#dde1e6', v: '#9aa0a8', P: '#a070e0',
  N: '#5a6a3a', n: '#3e4a28', E: '#3a3a3a',
};
export const ART: Record<string, string[]> = {
  sword: ['..........WS', '.........WSs', '........WSs.', '.......WSs..', '......WSs...', '.....WSs....', '.G..WSs.....', '..GWSs......', '..lGG.......', '.l...G......', 'g...........', '............'],
  falchion: ['.........WWS', '........WSSs', '.......WSSs.', '......WSSs..', '.....WSSs...', '....WSs.....', '.G.WSs......', '..GSs.......', '..lGG.......', '.l...G......', 'g...........', '............'],
  hatchet: ['............', '..sSSSb.....', '.WSSSSbb....', '.WSSSSbb....', '..sSSSb.....', '.....bb.....', '.....bb.....', '.....bb.....', '.....bb.....', '.....bb.....', '.....ll.....', '............'],
  shield: ['...bBBBBb...', '..bBLBBLBb..', '.bBBLBBLBBb.', '.BBBLBBLBBB.', 'bBBBLssLBBBb', 'bBBBsSSsBBBb', 'bBBBsSSsBBBb', 'bBBBLssLBBBb', '.BBBLBBLBBB.', '.bBBLBBLBBb.', '..bBLBBLBb..', '...bBBBBb...'],
  buckler: ['............', '....ssss....', '...sSSSSs...', '..sSSWSSSs..', '..sSWSSSSs..', '..sSSSgSSs..', '..sSSgGgSs..', '..sSSSgSSs..', '...sSSSSs...', '....ssss....', '............', '............'],
  cap: ['............', '............', '....LLLL....', '...LLLLLL...', '..LLlLLlLL..', '..LLLLLLLL..', '.lLLLLLLLLl.', '.llllllllll.', '............', '............', '............', '............'],
  helm: ['....ssss....', '...sSSWSs...', '..sSSSSWSs..', '..sSSSSSSs..', '..sSSSSSSs..', '..sssssssss.', '..sEEsEEs.s.', '..sSSsSSs...', '..sSS.SSs...', '...s...s....', '............', '............'],
  jack: ['...DD..DD...', '..DdDDDDdD..', '.DDdDDDDdDD.', 'DDDdDDDDdDDD', 'DD.DDddDD.DD', 'DD.DDDDDD.DD', '...DdDDdD...', '...DDDDDD...', '...DdDDdD...', '...DDDDDD...', '...DDDDDD...', '............'],
  mail: ['...ss..ss...', '..sSsSSsSs..', '.sSsSsSsSsS.', 'sSsSsSsSsSsS', 'Ss.sSsSsS.sS', 'sS.SsSsSs.Ss', '...sSsSsS...', '...SsSsSs...', '...sSsSsS...', '...SsSsSs...', '...ssssss...', '............'],
  gloves: ['............', '.L.L.....L.L', '.LLL.L.L.LLL', '.LLLLL.LLLLL', '.LLLLL.LLLLL', 'LLLLLL.LLLLL', 'LLLLL...LLLL', '.LLLl...lLLL', '.llll...llll', '.llll...llll', '............', '............'],
  boots: ['............', '..LL...LL...', '..LL...LL...', '..LL...LL...', '..LL...LL...', '..LL...LL...', '..LLL..LLL..', '..LLLL.LLLL.', '..LLLLLLLLLL', '..llll.llll.', '............', '............'],
  tallboots: ['..ll...ll...', '..LL...LL...', '..LL...LL...', '..LL...LL...', '..LL...LL...', '..LL...LL...', '..LLL..LLL..', '..LLLL.LLLL.', '..LLLLLLLLLL', '..llll.llll.', '............', '............'],
  cloak: ['....NNNN....', '...NnGGnN...', '..NNNNNNNN..', '..NNnNNnNN..', '.NNNnNNnNNN.', '.NNNnNNnNNN.', '.NNnNNNNnNN.', 'NNNnNNNNnNNN', 'NNNnNNNNnNNN', 'NNnNNNNNNnNN', 'nnnnnnnnnnnn', '............'],
  furcloak: ['....HHHH....', '...HFGGFH...', '..HFFFFFFH..', '..FFfFFfFF..', '.FFFfFFfFFF.', '.FFFfFFfFFF.', '.FFfFFFFfFF.', 'FFFfFFFFfFFF', 'FFFfFFFFfFFF', 'FFfFFFFFFfFF', 'HfHfHfHfHfHf', '............'],
  belt: ['............', '............', '............', '....GGG.....', 'LLLLG.GLLLLL', 'LlLLG.GLLlLL', 'LLLLGGGLLLLL', '..........L.', '..........l.', '............', '............', '............'],
  satchel: ['...l....l...', '..l......l..', '..l......l..', '.LLLLLLLLLL.', '.LllllllllL.', '.LLLLLLLLLL.', '.LLLLGGLLLL.', '.LLLLLLLLLL.', '.LLLLLLLLLL.', '.llllllllll.', '............', '............'],
  rucksack: ['....RRRR....', '...RrrrrR...', '...LLLLLL...', '..LLlllLLL..', '..LLLGGLLL..', '..LLLLLLLL..', '.lLLLLLLLLl.', '.lLLllllLLl.', '.lLLLLLLLLl.', '..LLLLLLLL..', '..llllllll..', '............'],
  ring: ['............', '............', '....CCCC....', '...C....C...', '..C......C..', '..C......c..', '..C......c..', '...c....c...', '....cccc....', '............', '............', '............'],
  pendant: ['..v......v..', '...v....v...', '....v..v....', '.....vv.....', '....VVVV....', '...VVPPVV...', '...VPPPPV...', '...VVPPVV...', '....VVVV....', '.....vv.....', '............', '............'],
  charm: ['.....ss.....', '....s..s....', '....s..s....', '...SSSSSS...', '..S.sSSs.S..', '..S.SssS.S..', '...SSSSSS...', '....S..S....', '....S..S....', '.....SS.....', '............', '............'],
  pelt: ['..f......f..', '.fFf....fFf.', '..FFFFFFFF..', '..FHHFFHHF..', '.FFFFFFFFFF.', '.FFHFFFFHFF.', '.FFFFFFFFFF.', '..FFHFFHFF..', '..FFFFFFFF..', '.fFf.ff.fFf.', '..f......f..', '............'],
  fang: ['............', '...KK.......', '...KKK......', '....KKK.....', '....KKKK....', '.....KKKK...', '.....kKKK...', '......kKK...', '.......kK...', '........k...', '............', '............'],
  meat: ['............', '...MMMMM....', '..MmmMMMM...', '.MmMMMMMMM..', '.MMMMMMMMMM.', '.MMMMMMMMMK.', '..MMMMMMMKK.', '...MMMMMKKK.', '.......KKkK.', '........KK..', '............', '............'],
  bread: ['............', '............', '...dddddd...', '..dDdDDdDd..', '.dDDdDDdDDd.', '.DDDDDDDDDD.', '.DDDDDDDDDD.', '..bDDDDDDb..', '...bbbbbb...', '............', '............', '............'],
  coins: ['............', '............', '.....GGG....', '....GGGGG...', '...gGGGGg...', '.GGGggggg...', 'GGGGG..GGG..', 'gGGGg.GGGGG.', 'ggggg.gGGGg.', '......ggggg.', '............', '............'],
};
const cache = new Map<string, string>();
/** an icon's image URL (12×12; scale it up with image-rendering: pixelated) */
export function icon(name: string): string {
  let u = cache.get(name); if (u) return u;
  const art = ART[name] ?? ART.bread, cv = document.createElement('canvas'); cv.width = cv.height = 12; const cx = cv.getContext('2d')!;
  art.forEach((row, y) => [...row].forEach((ch, x) => { const c = PAL[ch]; if (c) { cx.fillStyle = c; cx.fillRect(x, y, 1, 1); } }));
  u = cv.toDataURL(); cache.set(name, u); return u;
}
/** the figure on the equipment screen: a traveller in a cloak, from the front */
/** you, for the sheet; corruption (game/sorcery.ts stage 0–4) greys you toward violet, and from the corrupt stage
 *  your eyes burn */
export function figure(stage = 0): string {
  let u = cache.get('@figure' + stage); if (u) return u;
  const t = personSprite(4207, true, 0, 0, 0), cv = document.createElement('canvas'); cv.width = t.w; cv.height = t.h;
  const d = new Uint8ClampedArray(t.px.buffer.slice(0)), k = stage * .12;
  if (k) for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; d[i] = d[i] * (1 - k) + 0x6a * k; d[i + 1] = d[i + 1] * (1 - k) + 0x5a * k; d[i + 2] = d[i + 2] * (1 - k) + 0x8a * k; }
  if (stage >= 3) for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (d[i + 3] && r + g + b < 120 && ((i / 4) / t.w | 0) < t.h * .3 && ((i / 4) / t.w | 0) > t.h * .15) { d[i] = 0xd8; d[i + 1] = 0xa0; d[i + 2] = 0xff; } }
  cv.getContext('2d')!.putImageData(new ImageData(d, t.w, t.h), 0, 0);
  u = cv.toDataURL(); cache.set('@figure' + stage, u); return u;
}
export const ICON_NAMES = Object.keys(ART);
