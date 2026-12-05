// game/player.js — The explorer: walking/flying physics, collision, and where the first-person camera sits
// (render/perspcam.ts holds the camera itself).
import {clamp} from '../core/math';
import {updateShips} from './ships';
import {keys} from '../input/input';
import {CSH} from '../world/chunk';
import {chunks,ck,groundAt,walkAt,wadeAt} from '../world/stream';
import {cam} from '../render/perspcam';
import {dX} from '../world/shape';

export const EYE=1.6,WALK=3.2,RUN=6.4,GRAV=22,JUMP=7.2,BACK=.55;
/** you in first person; burden: what you carry slows you (0 fine, 1 no running, 2 slow; game/pack.ts); guard: a
 *  fight is on (game/combat.ts), and you step back slower than you walk on */
export const P={x:0,y:0,z:0,vz:0,ground:true,fly:false,bob:0,bobA:0,dip:0,yaw:0,pitch:0,placed:false,burden:0,guard:false,
  /** the adventure's smoother movement (MOVE): on or off; your velocity; time off the ground; a jump waiting to come
   *  out; the jump button held; this jump already cut short */
  feel:false,vx:0,vy:0,airT:0,jumpBuf:0,jumpHeld:false,cut:false,
  /** running this frame (a sleeping camp hears it: game/combat.ts NIGHT) */
  running:false,
  /** the adventure's pace (the ground under you and your horse: game/ground.ts) and how much higher your eye is (on
   *  a horse: game/horse.ts) */
  pace:1,eyeUp:0};
/** smoother movement (adventure build, P.feel): you speed up from a standstill and slow to a stop over a moment
 *  (ACCEL, DECEL), so turning has a little weight; a jump still works a moment after you step off an edge (COYOTE);
 *  one pressed just before you land comes out as you land (JUMP_BUF); letting go early makes a short hop (JUMP_CUT) */
export const MOVE={ACCEL:10,DECEL:14,COYOTE:.12,JUMP_BUF:.14,JUMP_CUT:.45};
/** the jump button pressed and let go (keys, the on-screen button, a controller) */
export function jumpPress(){if(P.fly)return;if(!P.feel){if(P.ground){P.vz=JUMP;P.ground=false;}return;}
  P.jumpHeld=true;if(P.ground||(P.airT<MOVE.COYOTE&&P.vz<=0)){P.vz=JUMP;P.ground=false;P.airT=MOVE.COYOTE;P.cut=false;P.jumpBuf=0;}else P.jumpBuf=MOVE.JUMP_BUF;}
export function jumpRelease(){P.jumpHeld=false;if(P.feel&&!P.ground&&P.vz>0&&!P.cut){P.vz*=MOVE.JUMP_CUT;P.cut=true;}}
export function treeHit(x,y){const cx=Math.floor(x)>>CSH,cy=Math.floor(y)>>CSH;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const ch=chunks.get(ck(cx+i,cy+j));if(!ch)continue;const T=ch.trees;for(let k=0;k<T.length;k+=7){const dx=dX(T[k]-x),dy=T[k+1]-y;if(dx*dx+dy*dy<.42)return true;}}
  return false;}
/** on-screen buttons, fly speed, the touch joystick and look pointers, and a game controller's walking (input/gamepad.ts) */
export const fpvCtl={btnUp:0,btnDn:0,flySpeed:14,joy:null,look:null,pad:{fwd:0,strafe:0,run:false,rise:0}};
export function updateFPV(dt){
  updateShips(dt,P.x,P.y,70,400);
  let fwd=0,strafe=0,turn=0;
  if(keys.has('KeyW')||keys.has('ArrowUp'))fwd+=1;if(keys.has('KeyS')||keys.has('ArrowDown'))fwd-=1;
  if(keys.has('KeyA'))strafe-=1;if(keys.has('KeyD'))strafe+=1;if(keys.has('ArrowLeft'))turn-=1;if(keys.has('ArrowRight'))turn+=1;
  if(fpvCtl.joy){const jx=clamp((fpvCtl.joy.x-fpvCtl.joy.x0)/44,-1,1),jy=clamp((fpvCtl.joy.y-fpvCtl.joy.y0)/44,-1,1);if(Math.hypot(jx,jy)>.15){fwd-=jy;strafe+=jx;}}
  fwd+=fpvCtl.pad.fwd;strafe+=fpvCtl.pad.strafe;if(P.guard&&fwd<0)fwd*=BACK;
  P.yaw+=turn*1.8*dt;
  const run=(keys.has('ShiftLeft')||keys.has('ShiftRight')||fpvCtl.pad.run)&&(P.burden<1||P.eyeUp>0); // (a horse carries the load)P.running=run;
  const fx=Math.cos(P.yaw),fy=Math.sin(P.yaw),rx=-fy,ry=fx;
  let mx=fx*fwd+rx*strafe,my=fy*fwd+ry*strafe;const ml=Math.hypot(mx,my);if(ml>1){mx/=ml;my/=ml;}
  if(P.fly){
    const sp=fpvCtl.flySpeed;P.x+=mx*sp*dt;P.y+=my*sp*dt;let vert=fpvCtl.btnUp-fpvCtl.btnDn+fpvCtl.pad.rise;if(keys.has('Space'))vert+=1;if(run&&!fpvCtl.pad.run)vert-=1;
    P.z+=vert*sp*.7*dt;const g=groundAt(P.x,P.y);if(g!==null&&P.z<g+.3)P.z=g+.3;P.bobA+=(0-P.bobA)*Math.min(1,dt*6);
  }else{
    // wading: slower in water above the knee, slower still above the waist (fresh water: you walk on the bed)
    const wd=wadeAt(P.x,P.y),sp=(run?RUN:WALK)*(wd>.6?.55:wd>.25?.8:1)*(P.burden>1&&!P.eyeUp?.6:1)*P.pace,step=Math.hypot(mx,my)*sp*dt;
    const tryAxis=(nx,ny)=>{const g=walkAt(nx,ny);if(g===null)return false;if(g-P.z>.7&&P.ground)return false;if(g-P.z>.15&&!P.ground&&P.z<g)return false;return!treeHit(nx,ny);};
    let moved=0;
    if(P.feel){ // velocity eases toward where you steer (MOVE), and stops at what you walk into
      const tx=mx*sp,ty=my*sp,k=Math.hypot(tx,ty)>=Math.hypot(P.vx,P.vy)?MOVE.ACCEL:MOVE.DECEL,f=Math.min(1,dt*k);P.vx+=(tx-P.vx)*f;P.vy+=(ty-P.vy)*f;
      if(Math.abs(P.vx)>.01){if(tryAxis(P.x+P.vx*dt,P.y)){P.x+=P.vx*dt;moved+=Math.abs(P.vx)/sp;}else P.vx=0;}
      if(Math.abs(P.vy)>.01){if(tryAxis(P.x,P.y+P.vy*dt)){P.y+=P.vy*dt;moved+=Math.abs(P.vy)/sp;}else P.vy=0;}}
    else{
      if(mx&&tryAxis(P.x+mx*sp*dt,P.y)){P.x+=mx*sp*dt;moved+=Math.abs(mx);}
      if(my&&tryAxis(P.x,P.y+my*sp*dt)){P.y+=my*sp*dt;moved+=Math.abs(my);}}
    const g=walkAt(P.x,P.y),was=P.ground;
    if(g!==null){
      if(P.ground&&P.z-g<.45&&P.vz<=0){P.z=g;P.vz=0;}
      else{P.vz-=GRAV*dt;P.z+=P.vz*dt;if(P.z<=g){if(P.vz<-7)P.dip=Math.min(.32,-P.vz*.012);P.z=g;P.vz=0;P.ground=true;}else P.ground=false;}
    }
    if(P.feel){P.airT=P.ground?0:P.airT+dt;if(P.jumpBuf>0){P.jumpBuf-=dt;if(P.ground&&!was){const held=P.jumpHeld;P.jumpBuf=0;jumpPress();P.jumpHeld=held;if(!held)jumpRelease();}}}
    const walking=P.ground&&moved>0&&step>0;if(walking)P.bob+=step*2.3;
    P.bobA+=((walking?(run?1.35:1):0)-P.bobA)*Math.min(1,dt*7);
  }
  P.dip+=(0-P.dip)*Math.min(1,dt*6);
  const b=P.bobA,bz=Math.abs(Math.sin(P.bob))*.07*b-.035*b,sw=Math.sin(P.bob)*.045*b;
  cam.x=P.x+rx*sw;cam.y=P.y+ry*sw;cam.z=P.z+EYE+P.eyeUp+bz-P.dip;cam.yaw=P.yaw;cam.pitch=P.pitch+Math.sin(P.bob*2)*.004*b;cam.closeView=null;
}
