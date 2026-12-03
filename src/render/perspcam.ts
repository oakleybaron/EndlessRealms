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
