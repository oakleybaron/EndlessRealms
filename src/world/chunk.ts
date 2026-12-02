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
  /** side-face palette index into SIDEPAL (8/9 = building walls, 10 = hedge) */
  side: Uint8Array;
  /** water: wave phase, flags (depth band | 8 wave crest | 16 river | openness<<5), sparkle hash */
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
  /** version of the player edits this chunk was generated with (world/edits.ts) */
  v?: number;
}
export const TREE_STRIDE=7,BLD_STRIDE=11,HEDGE_STRIDE=4;
/** building kinds stored in bld[i+8] */
export const KIND={HOUSE:0,CHURCH:1,BELL_TOWER:2,BARN:3,MILL:4} as const;
