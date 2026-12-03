// game/ships.js — Ships sailing the open water: spawning, steering and wakes (shared by both views).
import {clock} from '../app/state';
import {TAU} from '../core/math';
import {topAt} from '../world/stream';
import {dX} from '../world/shape';

export const SHIPS=[];let shipT=0;
export function updateShips(dt,cx,cy,r0,r1){
  for(let i=SHIPS.length-1;i>=0;i--)if(Math.hypot(dX(SHIPS[i].x-cx),SHIPS[i].y-cy)>r1+260)SHIPS.splice(i,1);
  if(SHIPS.length<9&&(shipT-=dt)<0){shipT=.35;const a=Math.random()*TAU,r=r0+Math.random()*(r1-r0),x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r,t=topAt(x,y);
    if(t!==null&&t<-7&&SHIPS.every(o=>Math.hypot(dX(o.x-x),o.y-y)>70))SHIPS.push({x,y,hd:Math.random()*TAU,sp:3.5+Math.random()*3.5,ph:Math.random()*9,wk:0,trail:[],v:(Math.random()*6)|0});}
  for(const sh of SHIPS){
    const tt=topAt(sh.x+Math.cos(sh.hd)*26,sh.y+Math.sin(sh.hd)*26),t2=topAt(sh.x+Math.cos(sh.hd+.5)*20,sh.y+Math.sin(sh.hd+.5)*20);
    sh.hd+=(tt===null||tt>-4)?dt*.8*((t2!==null&&t2<-4)?1:-1):Math.sin(clock.time*.13+sh.ph)*.04*dt;
    sh.x+=Math.cos(sh.hd)*sh.sp*dt;sh.y+=Math.sin(sh.hd)*sh.sp*dt;
    if((sh.wk-=dt)<0){sh.wk=.25;sh.trail.push({x:sh.x-Math.cos(sh.hd)*6.5,y:sh.y-Math.sin(sh.hd)*6.5,hd:sh.hd,t:clock.time});if(sh.trail.length>40)sh.trail.shift();}
  }
}
