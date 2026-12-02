// render/cpu/clouds.js — CPU renderer — tiling cloud texture used for sky clouds and ground shadows.
import {clamp} from '../../core/math';
import {PERM,VAL} from '../../core/noise';

// ════════════════ clouds: one texture drives sky clouds and ground shadows
export const CT=256,CLOUD=new Uint8Array(CT*CT);
export function buildClouds(){const vp=(x,y,Lp)=>{const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,X=((xi%Lp)+Lp)%Lp,Y=((yi%Lp)+Lp)%Lp,X1=(X+1)%Lp,Y1=(Y+1)%Lp;
  const a=VAL[PERM[PERM[X]+Y]],b=VAL[PERM[PERM[X1]+Y]],c=VAL[PERM[PERM[X]+Y1]],d=VAL[PERM[PERM[X1]+Y1]],u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;};
 for(let y=0;y<CT;y++)for(let x=0;x<CT;x++){let s=0,a=.5,n=0;for(const Lp of[6,12,24,48,96]){s+=a*vp(x*Lp/CT,y*Lp/CT,Lp);n+=a;a*=.5;}s/=n;CLOUD[y*CT+x]=clamp(Math.round((s-.4)*640),0,255);}}
