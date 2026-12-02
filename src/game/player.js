// game/player.js — The explorer: walking/flying physics, collision and the first-person camera.
import {clamp} from '../core/math';
import {updateShips} from './ships';
import {keys} from '../input/input';
import {CM,CS,CSH} from '../world/chunk';
import {chunkAt,chunks,ck,gndAt} from '../world/stream';

export const EYE=1.6,WALK=3.2,RUN=6.4,GRAV=22,JUMP=7.2;
export const cam={x:0,y:0,z:20,yaw:0,pitch:0};
export const P={x:0,y:0,z:0,vz:0,ground:true,fly:false,bob:0,bobA:0,dip:0,yaw:0,pitch:0,placed:false};
// ground under the feet: smooth terrain (continuous across chunks), building tops, floating in deep water
export function groundAt(x,y){
  const ix=Math.floor(x),iy=Math.floor(y),ch=chunkAt(ix,iy);if(!ch)return null;
  const lx=ix&CM,ly=iy&CM,ci=(ly<<CSH)|lx;if(ch.side[ci]>=8&&ch.top[ci]>=0)return ch.top[ci];
  const g=ch.gnd,a=g[ci],b=lx<CM?g[ci+1]:gndAt(ix+1,iy),c=ly<CM?g[ci+CS]:gndAt(ix,iy+1),d=(lx<CM&&ly<CM)?g[ci+CS+1]:gndAt(ix+1,iy+1),u=x-ix,v=y-iy;
  return Math.max(a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v,-1.25);
}
function treeHit(x,y){const cx=Math.floor(x)>>CSH,cy=Math.floor(y)>>CSH;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const ch=chunks.get(ck(cx+i,cy+j));if(!ch)continue;const T=ch.trees;for(let k=0;k<T.length;k+=7){const dx=T[k]-x,dy=T[k+1]-y;if(dx*dx+dy*dy<.42)return true;}}
  return false;}
export const fpvCtl={btnUp:0,btnDn:0,flySpeed:14,joy:null,look:null};
export function updateFPV(dt){
  updateShips(dt,P.x,P.y,70,400);
  let fwd=0,strafe=0,turn=0;
  if(keys.has('KeyW')||keys.has('ArrowUp'))fwd+=1;if(keys.has('KeyS')||keys.has('ArrowDown'))fwd-=1;
  if(keys.has('KeyA'))strafe-=1;if(keys.has('KeyD'))strafe+=1;if(keys.has('ArrowLeft'))turn-=1;if(keys.has('ArrowRight'))turn+=1;
  if(fpvCtl.joy){const jx=clamp((fpvCtl.joy.x-fpvCtl.joy.x0)/44,-1,1),jy=clamp((fpvCtl.joy.y-fpvCtl.joy.y0)/44,-1,1);if(Math.hypot(jx,jy)>.15){fwd-=jy;strafe+=jx;}}
  P.yaw+=turn*1.8*dt;
  const run=keys.has('ShiftLeft')||keys.has('ShiftRight');
  const fx=Math.cos(P.yaw),fy=Math.sin(P.yaw),rx=-fy,ry=fx;
  let mx=fx*fwd+rx*strafe,my=fy*fwd+ry*strafe;const ml=Math.hypot(mx,my);if(ml>1){mx/=ml;my/=ml;}
  const g0=groundAt(P.x,P.y);
  if(P.fly){
    const sp=fpvCtl.flySpeed;P.x+=mx*sp*dt;P.y+=my*sp*dt;let vert=fpvCtl.btnUp-fpvCtl.btnDn;if(keys.has('Space'))vert+=1;if(run)vert-=1;
    P.z+=vert*sp*.7*dt;const g=groundAt(P.x,P.y);if(g!==null&&P.z<g+.3)P.z=g+.3;P.bobA+=(0-P.bobA)*Math.min(1,dt*6);
  }else{
    const sp=(run?RUN:WALK)*(g0!==null&&g0<-.6?.55:1),step=Math.hypot(mx,my)*sp*dt;
    const tryAxis=(nx,ny)=>{const g=groundAt(nx,ny);if(g===null)return false;if(g-P.z>.7&&P.ground)return false;if(g-P.z>.15&&!P.ground&&P.z<g)return false;return!treeHit(nx,ny);};
    let moved=0;
    if(mx&&tryAxis(P.x+mx*sp*dt,P.y)){P.x+=mx*sp*dt;moved+=Math.abs(mx);}
    if(my&&tryAxis(P.x,P.y+my*sp*dt)){P.y+=my*sp*dt;moved+=Math.abs(my);}
    const g=groundAt(P.x,P.y);
    if(g!==null){
      if(P.ground&&P.z-g<.45&&P.vz<=0){P.z=g;P.vz=0;}
      else{P.vz-=GRAV*dt;P.z+=P.vz*dt;if(P.z<=g){if(P.vz<-7)P.dip=Math.min(.32,-P.vz*.012);P.z=g;P.vz=0;P.ground=true;}else P.ground=false;}
    }
    const walking=P.ground&&moved>0&&step>0;if(walking)P.bob+=step*2.3;
    P.bobA+=((walking?(run?1.35:1):0)-P.bobA)*Math.min(1,dt*7);
  }
  P.dip+=(0-P.dip)*Math.min(1,dt*6);
  const b=P.bobA,bz=Math.abs(Math.sin(P.bob))*.07*b-.035*b,sw=Math.sin(P.bob)*.045*b;
  cam.x=P.x+rx*sw;cam.y=P.y+ry*sw;cam.z=P.z+EYE+bz-P.dip;cam.yaw=P.yaw;cam.pitch=P.pitch+Math.sin(P.bob*2)*.004*b;
}
