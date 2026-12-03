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
/** building kinds stored in bld[i+8] */
export const KIND={HOUSE:0,CHURCH:1,BELL_TOWER:2,BARN:3,MILL:4} as const;
