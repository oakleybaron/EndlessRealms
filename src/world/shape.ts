// world/shape.ts — the world's shape. A 'plane' world goes on for ever (the first worlds); a 'globe' world wraps
// east–west (walk or sail east long enough and you come back from the west) and ends north and south in polar ice,
// with the climate following latitude: the feel of a planet on flat, square grids. Terrain asks this file for its
// noise (F, R), so the same height function makes both; a globe's noise repeats once round the world.
import {fbm,ridged,pfbm,pridged} from '../core/noise';

/** a globe's circumference (east–west, units ≈ m) and how far north and south the land goes before the ice. The
 *  circumference is a whole number of every grid the world is built on (chunks 64, regions 4096, settlements 256,
 *  trees 3), so each repeats exactly once round */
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
