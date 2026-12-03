// world/palette.ts — Ground, side-face and tree colours used by the chunk generator.

// palettes
export const P={sand:0xd2ccb4,wet:0xaea793,meadow:0xa6ae6a,dry:0xb7b673,lush:0x93a25c,floor:0x4d5835,heath:0x6a4f80,lime:0xdad9cd,rock:0x8a8d88,drock:0x60656f,alp:0x8e967f,snow:0xe4e7e3,ssand:0xd9dcd6};
export const SIDEPAL=[0xe4e3d8,0x7a7e7a,0x75684a,0xb8ae96,0xc9d0d4,0x2a3523,0x55636a,0x7c8448,0xd8d0bc,0x9a978e,0x34432a,0xdde9ea]; // 11: fresh water (its steep faces are waterfalls)
/** fresh water by depth: clear water over the bed near the shore, then a grey teal that deepens slowly (lakes are
 *  seen into, not painted over; render/gl/glsl.ts FRESHW) */
export const FRESH=[0x98a487,0x76968a,0x678c82,0x597f78,0x4c726e];
/** where each band of FRESH ends (depth in units; the last runs on), and how much of the bed shows through each */
export const FRESH_DEPTH=[.3,.9,1.8,3.5],FRESH_BED=[.55,.22,.08,0,0];
/** the band of FRESH at depth dp */
export const freshBand=(dp:number)=>dp<FRESH_DEPTH[0]?0:dp<FRESH_DEPTH[1]?1:dp<FRESH_DEPTH[2]?2:dp<FRESH_DEPTH[3]?3:4;
/** shore and bed materials, [wet, dry]: 0 sand and silt, 1 gravel, 2 cobbles, 3 mud */
export const BED=[[0x9c8c68,0xbcab82],[0x857e6c,0xa69d88],[0x77756e,0x9a978e],[0x6d6047,0x8a7a58]];
export const CONIF=[0x33452b,0x2c3c27,0x3b4d30],DECID=[0x5c6c35,0x6b7a3a,0x55663a],AUT=[0xb8763a,0x9a4a30,0xc2a64a,0xa6603a];
