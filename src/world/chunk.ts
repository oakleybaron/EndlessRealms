// world/chunk.ts — chunk layout shared by the generator, the streamer and the renderers.
// Chunks are CS×CS cells of one world unit; the cell index is (localY<<CSH)|localX.
export const CS=64,CSH=6,CM=63;

/** One generated chunk. Per-cell arrays have CS*CS entries; record arrays are flat with a fixed stride. */
export interface Chunk {
  cx: number; cy: number;
  /** surface height drawn by the views (tree crowns, roofs, hedges included); < 0 means water */
  top: Float32Array;
  /** pre-lit map colour (ABGR) */
  col: Uint32Array;
  /** side-face palette index into SIDEPAL (8/9 = building walls, 10 = hedge, 11 = fresh water) */
  side: Uint8Array;
  /** sea (top < 0): wave phase, flags (depth band | 8 wave crest | openness<<5), sparkle hash.
   *  fresh water (side 11; top = gnd = the water level): depth to the bed, flags (64 | foam 0–3 | speed 0–3 << 2 |
   *  bed 0–3 << 4: sand, gravel, cobbles, mud | LILIES), flow direction (angle in 254ths of a turn; 255 = still) */
  wn: Float32Array; wf: Uint8Array; wh: Uint8Array;
  /** bare ground height under trees/buildings, and its colour (ABGR) */
  gnd: Float32Array; gcol: Uint32Array;
  /** highest top in the chunk */
  mx: number;
  /** trees, stride TREE_STRIDE: x, y, ground, kind (bit0 deciduous, bit1 snowy), height, crown radius, colour */
  trees: Float32Array;
  /** buildings, stride BLD_STRIDE: x, y, half-length a, half-width b, rotation, roof colour, wall colour, ground height, kind,
   *  flags (BLD_FLAG in edits.ts: snow, door side, player-built), id */
  bld: Float64Array;
  /** hedge cells, stride HEDGE_STRIDE: x, y, ground, variant */
  hedge: Float32Array;
  /** plants and small stones by the water, stride PLANT_STRIDE: x, y, base (the bed for reeds in water), height,
   *  kind × 4 + variant (PLANT: reed, cattail, stones) */
  plants: Float32Array;
  /** version of the player edits this chunk was generated with (world/edits.ts) */
  v?: number;
}
export const TREE_STRIDE=7,BLD_STRIDE=11,HEDGE_STRIDE=4,PLANT_STRIDE=5;
export const PLANT={REED:0,CATTAIL:1,STONES:2} as const;
/** fresh water square flag (wf): lily pads */
export const LILIES=128;
/** building kinds stored in bld[i+8] (5–11: world/edits.ts MODEL); a city's walls (world/city.ts): a straight piece
 *  of wall (a: half its length, b: half its thickness), a round wall tower (a: its radius), a gatehouse over a road
 *  (rot: along the road; a: half its depth, b: half its width), and the keep (a square tower, a = b) */
export const KIND={HOUSE:0,CHURCH:1,BELL_TOWER:2,BARN:3,MILL:4,STALL:8,FORGE:9,PIER:11,WALL:12,TOWER:13,GATE:14,KEEP:15,TENT:16,DEN:17,CART:18,FIREPIT:19,
  // high points (world/lookouts.ts): a watchtower (a square tower, a = b, its door toward +U), a ruined tower, a cairn;
  // the lairs' shapes (world/lairs.ts): a standing stone (its height in the record's wall field), a shrine's altar, a
  // barrow (a: half its length, its stone front toward +U), a warren's hole (dug into the slope, its mouth toward +U)
  WATCH:20,RUIN:21,CAIRN:22,STONE:23,ALTAR:24,BARROW:25,HOLE:26} as const;
/** how tall a city's stonework stands over its ground: a wall's walkway and the parapet over it, a round tower's
 *  walls (its roof rises above), a gatehouse's towers and the top of its arch, the keep's walkway and its corner
 *  turrets above that (world/chunkgen.ts paints them, render/cpu/forts.js builds them) */
export const FORT={WALK:5.2,PARAPET:.9,TOWER:7.6,GATE:8,ARCH:3.6,KEEP:13,TURRET:2.8} as const;
/** how tall the high points and the lairs' shapes stand over their ground: a watchtower's walkway (its parapet
 *  FORT.PARAPET over that), a ruined tower's broken floor and the most its walls still stand, a cairn, a barrow's mound
 *  (world/chunkgen.ts paints them, render/cpu/forts.js and models.js build them) */
export const STAND={WATCH:9.5,RUIN:5.4,RUIN_WALL:8.6,CAIRN:1.6,BARROW:2.4} as const;
