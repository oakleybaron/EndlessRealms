// render/mapcam.ts — the map view's camera, shared by every renderer and by input (picking, panning).
// The map uses a parallel oblique projection: one world unit = one low-res pixel across, FY pixels per unit
// of depth and FZ pixels per unit of height. screenX = cx + u, screenY = cy - v·FY - z·FZ, where u/v are the
// offsets from the camera centre along its right (R) and forward (F) axes.
import {dX} from '../world/shape';
import {CSH} from '../world/chunk';
import {L3,LXY} from '../world/sun';
import type {Chunk} from '../world/chunk';
import {chunks,ck,focus,qset,queue,topAt} from '../world/stream';

export const FY=.72,FZ=.68,ZMAX=135,BASEZ=-10;
/** the map view's reflections, in both renderers (render/cpu/map.js, render/gl/mapgl.ts): each water pixel mirrors
 *  the land just above it on screen, about the shore between them. The water mask holds 0 for land, 255 for no
 *  reflection (deep sea, the background), 1–241 for shallow sea (by depth), STILL for a lake or still river and FLOW
 *  for running water. How far down from the shore the sea and fresh water mirror (scene pixels), how strongly still
 *  and running water do at the shore, and the tint of what they mirror. */
export const REFL={SEA:26,FRESH:40,STILL:250,FLOW:251,K:.62,K_FLOW:.34,TINT:[.74,.8,.82]};
/** the light on the water, after the reflections (the same in both renderers). Sea too deep to mirror anything (its
 *  mask value DEEP) takes it as well. A sheen of sky over the far water (up to SHEEN, fading out SHEEN_TO of the way
 *  down the screen); and sun glitter: short bright dashes, in patches (value noise on a CELL-unit grid, drifting
 *  DRIFT units a second with the wind) at up to MAX of the pixels, and a few strays anywhere, both the more the
 *  more the view faces the sun (sunFace). A dash is 1 to DASH pixels long. */
export const SHINE={DEEP:242,SHEEN:.16,SHEEN_TO:.7,SKY:0xcedce4,CELL:80,DRIFT:1.5,MAX:.22,STRAY:.006,DASH:3};
/** how much the map view faces the sun, 0–1 (the glitter's strength) */
export function sunFace(Fx:number,Fy:number){const f=(Fx*L3.x+Fy*L3.y)/(Math.hypot(Fx,Fy)*LXY),k=Math.max(0,Math.min(1,(f+.25)/1.25));return k*k;}
/** map camera: centre x/y, rotation a, smoothed ground height z */
export const MC={x:0,y:0,a:.35,z:0};
let zTop=ZMAX;

export interface MapFrame { Rx:number;Ry:number;Fx:number;Fy:number;cx:number;cy:number;vS:number;vE:number;steps:number;
  mcx:number;mcy:number;gw:number;gh:number;grid:(Chunk|null)[]; }
/** last frame's view parameters (used by pickMap) */
export const MV={} as MapFrame;

/** Works out what the map camera sees this frame, requests missing chunks, and points the streamer at it. */
export function mapFrame(W:number,H:number):MapFrame{
  const c=Math.cos(MC.a),s=Math.sin(MC.a),Rx=c,Ry=s,Fx=s,Fy=-c;
  const cx=W/2,cy=H*.54+MC.z*FZ;
  const vS=Math.floor((cy-H-zTop*FZ)/FY),vE=Math.ceil(cy/FY)+2,steps=vE-vS;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const u of[-cx,W-cx])for(const v of[vS,vE]){const wx=MC.x+u*Rx+v*Fx,wy=MC.y+u*Ry+v*Fy;x0=Math.min(x0,wx);x1=Math.max(x1,wx);y0=Math.min(y0,wy);y1=Math.max(y1,wy);}
  const mcx=Math.floor(x0)>>CSH,mcy=Math.floor(y0)>>CSH,Mcx=Math.floor(x1)>>CSH,Mcy=Math.floor(y1)>>CSH,gw=Mcx-mcx+1,gh=Mcy-mcy+1;
  focus.x=MC.x;focus.y=MC.y;focus.r=Math.max(gw,gh)/1.2+4;
  const grid:(Chunk|null)[]=new Array(gw*gh).fill(null);let zm=12;
  for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const k=ck(mcx+i,mcy+j),ch=chunks.get(k);if(ch){grid[j*gw+i]=ch;if(ch.mx>zm)zm=ch.mx;}else if(!qset.has(k)){qset.add(k);queue.push([mcx+i,mcy+j]);}}
  zTop=Math.min(ZMAX,zm+4);
  return Object.assign(MV,{Rx,Ry,Fx,Fy,cx,cy,vS,vE,steps,mcx,mcy,gw,gh,grid});
}

/** Which world point is under low-res pixel (bx,by)? Re-runs one column of the map's column march. */
export function pickMap(bx:number,by:number,H:number):[number,number]|null{
  const{Rx,Ry,Fx,Fy,cx,cy,vS,steps}=MV;if(Rx===undefined)return null;
  const u=bx-cx+.5;let px=MC.x+u*Rx+vS*Fx,py=MC.y+u*Ry+vS*Fy,yb=H,prevVoid=true;
  for(let k=0;k<steps;k++,px+=Fx,py+=Fy){
    const tp=topAt(px,py);if(tp===null){prevVoid=true;continue;}const v=vS+k;
    if(prevVoid){const b=Math.floor(cy-v*FY-BASEZ*FZ)+1;if(b<yb)yb=b;prevVoid=false;}
    let sy=Math.floor(cy-v*FY-(tp<0?0:tp)*FZ);if(sy>=yb)continue;
    if(by>=Math.max(0,sy)&&by<yb)return[px,py];yb=sy;if(yb<=0)break;}
  return null;
}

/** low-res screen position of a world point in the last map frame */
export function projectMap(x:number,y:number,z:number):[number,number]{
  const{Rx,Ry,Fx,Fy,cx,cy}=MV,dx=dX(x-MC.x),dy=y-MC.y;
  return[Math.round(cx+dx*Rx+dy*Ry),Math.round(cy-(dx*Fx+dy*Fy)*FY-z*FZ)];
}
