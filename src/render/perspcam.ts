// render/perspcam.ts — the perspective camera, shared by the first-person view and the map's close view, by both
// renderers and by input (picking). First person (game/player.js) and the close view (render/closecam.ts) set it.
// Projection, in low-res pixels: with d the depth along the view direction and l the offset to the right,
// screenX = W/2 + l·f/d and screenY = hz + (cam.z − z)·f/d. Pitch moves the horizon line hz instead of tilting
// the camera, so verticals stay vertical.
import {dX} from '../world/shape';
import {groundAt} from '../world/stream';

export interface PerspCam { x:number; y:number; z:number; yaw:number; pitch:number;
  /** set by the close view (null in first person): grass tufts are scattered within r of (x, y) instead of
   *  around the camera, and trees and hedges nearer than `cut` are left out (they would stand between the
   *  camera and the ground on screen) */
  closeView:{x:number,y:number,r:number,cut:number}|null }
export const cam:PerspCam={x:0,y:0,z:20,yaw:0,pitch:0,closeView:null};

/** water reflections in the perspective views (render/gl/fpvgl.ts SSR_FS, render/cpu/fpv.js reflectFPV). Each water
 *  pixel knows its kind (SEA, STILL fresh water, FLOW for running water; 0 for none: the sea's foam) and its level.
 *  Because verticals stay vertical, the mirrored view ray stays in the pixel's column: at row y it is at depth
 *  2hf/(r(y)+a), with h the camera's height over the water and a, r how far the pixel's and y's rows are below the
 *  horizon, so the reflection is found by stepping up the column (at most ROWS rows) to the first pixel whose depth
 *  is within THICK + THICK_K of the ray's. With no hit, the sky at the mirrored height. The reflection is mixed in
 *  by how flat the view meets the water (K_FLAT near the horizon, K_DOWN looking straight down, flat until the
 *  slope's tangent passes FLAT_TAN), scaled for the sea and running water, and tinted (things darker than the sky,
 *  SKY_TINT). Water hidden behind
 *  something (a tree, a house) is found by its depth: further than the water there would be. */
export const MIRROR={SEA:1,STILL:2,FLOW:3,ROWS:128,THICK:2,THICK_K:.25,K_FLAT:.75,K_DOWN:.16,FLAT_TAN:.45,K_SEA:.7,K_FLOW:.55,TINT:[.76,.81,.84],SKY_TINT:[.96,.98,1]};
/** how strongly a water pixel a rows below the horizon mirrors (MIRROR), for a focal length f and its kind */
export function mirrorK(a:number,f:number,kind:number){const g=1-Math.min(1,a/f/MIRROR.FLAT_TAN);
  return (MIRROR.K_DOWN+(MIRROR.K_FLAT-MIRROR.K_DOWN)*g*g)*(kind===MIRROR.SEA?MIRROR.K_SEA:kind===MIRROR.FLOW?MIRROR.K_FLOW:1);}
/** focal length in low-res pixels for a W×H frame */
export const focal=(W:number,H:number)=>Math.max(W*.72,H*.5);

export interface PerspFrame { fx:number;fy:number;rx:number;ry:number;f:number;hz:number;W:number;H:number }
/** this frame's projection (also used by picking and the overlays) */
export const PF={} as PerspFrame;
export function perspFrame(W:number,H:number):PerspFrame{
  const fx=Math.cos(cam.yaw),fy=Math.sin(cam.yaw);
  return Object.assign(PF,{fx,fy,rx:-fy,ry:fx,f:focal(W,H),hz:Math.round(H*.4+cam.pitch*H),W,H});
}

/** low-res screen position of a world point and its scale (pixels per world unit there); null when behind */
export function projectPersp(x:number,y:number,z:number):[number,number,number]|null{
  const{fx,fy,rx,ry,f,hz,W}=PF;if(fx===undefined)return null;
  const ox=dX(x-cam.x),oy=y-cam.y,d=ox*fx+oy*fy;if(d<.3)return null;const k=f/d;
  return[W/2+(ox*rx+oy*ry)*k,hz+(cam.z-z)*k,k];
}

const PICK_FAR=420;
/** Which ground point (or building top) is under low-res pixel (bx,by)? Marches the pixel's ray, then refines. */
export function pickPersp(bx:number,by:number):[number,number]|null{
  const{fx,fy,rx,ry,f,hz,W}=PF;if(fx===undefined)return null;
  const kx=(bx+.5-W/2)/f,ky=(by+.5-hz)/f;if(ky<=0)return null; // at or above the horizon
  const dx=fx+rx*kx,dy=fy+ry*kx;
  // height of the ray above the surface at depth d (null where the world isn't loaded)
  const above=(d:number)=>{const g=groundAt(cam.x+dx*d,cam.y+dy*d);return g===null?null:cam.z-ky*d-Math.max(0,g);};
  let prev=.3,d=.3;const a0=above(d);if(a0!==null&&a0<=0)return[cam.x+dx*d,cam.y+dy*d];
  while(d<PICK_FAR){prev=d;d+=Math.max(.04,d*.004);const a=above(d);if(a===null||a>0)continue;
    let lo=prev,hi=d;for(let i=0;i<10;i++){const m=(lo+hi)/2,am=above(m);if(am!==null&&am<=0)hi=m;else lo=m;}
    return[cam.x+dx*hi,cam.y+dy*hi];}
  return null;
}
