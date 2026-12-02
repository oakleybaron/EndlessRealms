// render/cpu/mills.js — CPU renderer — windmill sail geometry and its drawing in the map view.
import {clock} from '../../app/state';
import {TAU} from '../../core/math';
import {h32} from '../../core/noise';
import {mapPolys} from './map';
import {BLADE,STOCK,millBlades} from './models';

export function drawMillsMap(grid,gw,gh){ // turning windmill sails seen from above
  const list=[];for(const ch of grid){if(!ch||!ch.bld.length)continue;const Bl=ch.bld;
    for(let i=0;i<Bl.length;i+=11){if(Bl[i+8]!==4)continue;const m=millInfo(Bl,i);const quads=millBlades(m,clock.time,[]);
      quads.forEach((q,k)=>list.push({pts:q.map((p,j)=>[p[0],p[1],p[2],k&1?[0,3,3,0][j]:[0,0,BLADE.w,BLADE.w][j],k&1?[0,0,8,8][j]:[0,BLADE.h,BLADE.h,0][j]]),tex:k&1?STOCK:BLADE,lf:1,dbl:1}));}}
  if(list.length)mapPolys(list);
}
const MILLS=new Map();
export function millInfo(Bl,i){const id=Bl[i+10];let m=MILLS.get(id);if(m)return m;const x=Bl[i],y=Bl[i+1],rot=Bl[i+4],h=Bl[i+7],U=[Math.cos(rot),Math.sin(rot)],V=[-Math.sin(rot),Math.cos(rot)];
  m={hub:[x+U[0]*2.15,y+U[1]*2.15,h+9.5],U,V,ph:h32(id,2,9)*TAU,spd:.55+h32(id,3,9)*.3};MILLS.set(id,m);if(MILLS.size>400)MILLS.delete(MILLS.keys().next().value);return m;}
