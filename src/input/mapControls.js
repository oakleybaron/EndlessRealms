// input/mapControls.js — Map camera controls: keyboard pan/rotate, momentum, cruise.
import {clock} from '../app/state';
import {clamp} from '../core/math';
import {updateShips} from '../game/ships';
import {keys,mdrag,pinch} from './input';
import {DPR,S} from '../render/cpu/display';
import {FY,MC} from '../render/cpu/map';
import {setCruise} from '../ui/hud';
import {CM,CSH} from '../world/chunk';
import {chunkAt} from '../world/stream';

export const mapCtl={cruise:true,btnRot:0},vel={x:0,y:0};
export function mapPan(dxCss,dyCss){const k=DPR/S,du=dxCss*k,dv=-dyCss*k/FY,c=Math.cos(MC.a),s=Math.sin(MC.a);MC.x-=du*c+dv*s;MC.y-=du*s-dv*c;}
export function updateMap(dt){
  let rd=mapCtl.btnRot;if(keys.has('KeyQ'))rd+=1;if(keys.has('KeyE'))rd-=1;MC.a+=rd*1.2*dt;
  let ix=0,iy=0;if(keys.has('KeyA')||keys.has('ArrowLeft'))ix-=1;if(keys.has('KeyD')||keys.has('ArrowRight'))ix+=1;if(keys.has('KeyW')||keys.has('ArrowUp'))iy-=1;if(keys.has('KeyS')||keys.has('ArrowDown'))iy+=1;
  if(ix||iy){setCruise(false);const sp=320*dt/(S/DPR);mapPan(-ix*sp,-iy*sp);}
  if(!mdrag&&!pinch&&(vel.x||vel.y)){mapPan(vel.x*dt,vel.y*dt);const f=Math.exp(-dt*3.5);vel.x*=f;vel.y*=f;if(Math.hypot(vel.x,vel.y)<4)vel.x=vel.y=0;}
  if(mapCtl.cruise){const c=Math.cos(MC.a),s=Math.sin(MC.a),sp=34*dt;MC.x+=s*sp;MC.y-=c*sp;MC.a+=Math.sin(clock.time*.05)*.05*dt;}
  updateShips(dt,MC.x,MC.y,120,560);
  const ch=chunkAt(Math.floor(MC.x),Math.floor(MC.y));if(ch){const gh=ch.gnd[((Math.floor(MC.y)&CM)<<CSH)|(Math.floor(MC.x)&CM)],tz=clamp(gh,0,90)*.8;MC.z+=(tz-MC.z)*Math.min(1,dt*1.2);}
}
