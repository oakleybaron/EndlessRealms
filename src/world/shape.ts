// world/shape.ts — the world's shape. A 'plane' world goes on for ever (the first worlds); a 'globe' world wraps
// east–west (walk or sail east long enough and you come back from the west) and ends north and south in polar ice,
// with the climate following latitude: the feel of a planet on flat, square grids. Terrain asks this file for its
// noise (F, R), so the same height function makes both; a globe's noise repeats once round the world.
//
// How a globe repeats (docs/ARCHITECTURE.md, World shape): the world has one copy, x in [-C/2, C/2). Whatever is
// worked out over an area (chunks, water regions) is worked out for that copy and keyed by it; whatever is placed on
// a grid (settlement anchors, trees, rocks) uses a grid the circumference is a whole number of (gridOf), and hashes
// its cells round the world (ringCell), so the copy one lap over comes out the same. Views draw everything at its copy
// nearest the camera (dX, nearX). Every helper here is the identity on a plane, so plane worlds stay bit for bit.
import {fbm,ridged,pfbm,pridged} from '../core/noise';

/** a globe's circumference (east–west, units ≈ m) and how far north and south the land goes before the ice */
export const GLOBE={C:61440,Y:15360};
export const world={shape:'plane' as 'plane'|'globe'};
export const isGlobe=()=>world.shape==='globe';

/** fbm at frequency f (per unit), o octaves, offset (ox, oy) in noise space; a globe's repeats once round the world */
export function F(x:number,y:number,f:number,o:number,ox=0,oy=0){
  if(world.shape==='plane')return fbm(x*f+ox,y*f+oy,o);
  const P=Math.max(1,Math.round(GLOBE.C*f));return pfbm(x*P/GLOBE.C+ox,y*f+oy,o,P);}
/** ridged noise, likewise */
export function R(x:number,y:number,f:number,o:number,ox=0,oy=0){
  if(world.shape==='plane')return ridged(x*f+ox,y*f+oy,o);
  const P=Math.max(1,Math.round(GLOBE.C*f));return pridged(x*P/GLOBE.C+ox,y*f+oy,o,P);}
/** latitude: 0 at the equator, ±1 at the edge of the polar ice (0 for a plane world) */
export const latOf=(y:number)=>world.shape==='globe'?y/GLOBE.Y:0;

// ── wrapping
/** x brought into the world's one copy, [-C/2, C/2) */
export const wrapX=(x:number)=>world.shape==='plane'?x:x-GLOBE.C*Math.floor((x+GLOBE.C/2)/GLOBE.C);
/** a difference in x taken the short way round */
export const dX=(d:number)=>world.shape==='plane'?d:d-GLOBE.C*Math.round(d/GLOBE.C);
/** x moved to its copy nearest ref */
export const nearX=(x:number,ref:number)=>world.shape==='plane'?x:x+GLOBE.C*Math.round((ref-x)/GLOBE.C);
/** index i on a ring of n, brought into [-n/2, n/2) */
export const wrapI=(i:number,n:number)=>world.shape==='plane'?i:i-n*Math.floor((i+n/2)/n);
/** a difference of indices on a ring of n, the short way round */
export const dI=(d:number,n:number)=>world.shape==='plane'?d:d-n*Math.round(d/n);
/** cell g of a grid of size G, for hashing: the same cell one lap over hashes alike (G must be a gridOf size) */
export const ringCell=(g:number,G:number)=>world.shape==="plane"?g:wrapI(g,Math.round(GLOBE.C/G));
const GRIDS=new Map<number,number>();
/** a grid size for a globe: the size nearest g that the circumference is a whole number of (g itself on a plane) */
export function gridOf(g:number){
  if(world.shape==='plane')return g;let s=GRIDS.get(g);if(s!==undefined)return s;
  let best=g,bd=Infinity;for(let n=1;n<=GLOBE.C;n++){if(GLOBE.C%n)continue;const d=Math.abs(GLOBE.C/n-g);if(d<bd){bd=d;best=GLOBE.C/n;}}
  GRIDS.set(g,best);return best;}
/** an east–west frequency for value noise (core/noise vn repeats every 256): the nearest one that repeats a whole
 *  number of times round a globe (f itself on a plane), so detail noise has no seam */
export const fq=(f:number)=>world.shape==='plane'?f:Math.max(1,Math.round(GLOBE.C*f/256))*256/GLOBE.C;
/** chunks round a globe (64-unit chunks, world/chunk.ts CS) */
export const RING_CHUNKS=GLOBE.C/64;
