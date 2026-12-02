// render/models/settlement.ts — the founded settlement in first person: a banner on a pole and a campfire.
// Renderer-neutral: returns textured faces in world space plus the campfire's flame sprite; both renderers draw them.
import {mkTex,boxFaces} from './tex';
import type {Face,Tex} from './tex';

const BLUE=0x2f4f9a,BLUE_D=0x253f7c,GOLD=0xe0b84a,WOOD=0x6b4a2c,WOOD_D=0x4e3520,STONE=0x8c8a84,STONE_D=0x6a6965,ASH=0x3a3430;
const pole=mkTex(4,48,(x,y)=>y%9===8?WOOD_D:x===0?0x7f5a36:x===3?WOOD_D:WOOD);
const gold=mkTex(4,4,()=>GOLD);
// flag: blue field, gold border and a small tower emblem, swallowtail cut at the free end
const flag=mkTex(28,16,(x,y)=>{const cut=x>=22&&Math.abs(y-7.5)<(x-21)*1.15;if(cut)return-1;
  if(y<1||y>14||x<1)return GOLD;
  const ex=x-9,ey=y-4;if(ex>=0&&ex<6&&ey>=0&&ey<8&&(ey>1||ex%2===0))return ey>5&&ex>1&&ex<4?BLUE_D:GOLD;
  return (x+y)%7===0?BLUE_D:BLUE;});
const stone=mkTex(6,6,(x,y)=>(x+y*3)%5===0?STONE_D:STONE);
const log=mkTex(16,4,(x,y)=>y===0?0x8a6440:y===3?0x3e2a19:x%5===0?WOOD_D:WOOD);
const ash=mkTex(8,8,(x,y)=>(x*7+y*3)%4===0?0x5a4a3c:ASH);
export const SETTLEMENT_TEXTURES:Tex[]=[pole,gold,flag,stone,log,ash];
// flame frames for the campfire (billboard sprite, 10×14)
export const FLAME:Tex[]=[0,1,2].map(k=>mkTex(10,14,(x,y)=>{
  const cx=4.5+Math.sin(k*2.1+y*.7)*.8,w=(14-y)*.33+(y>9?-1.2:0),d=Math.abs(x-cx);if(y<2+k%2||d>w)return-1;
  return d<w*.35&&y>5?0xfff3b0:d<w*.7?0xffb347:0xe0582a;}));

/** where the campfire sits relative to the banner */
export const FIRE_OFFSET:[number,number]=[1.9,.9];
/** faces of the banner and campfire for a banner at (x,y) on ground height gz, at time t (the flag waves) */
export function settlementFaces(x:number,y:number,gz:number,t:number,gzFire:number):Face[]{
  const f:Face[]=[],r=.08;
  boxFaces(f,x-r,y-r,x+r,y+r,gz,gz+4.7,pole);
  boxFaces(f,x-.13,y-.13,x+.13,y+.13,gz+4.7,gz+4.95,gold);
  // the flag, in four strips that ripple in the wind
  const dx=.92,dy=.38,L=1.9,N=4,z0=gz+3.25,z1=gz+4.45;let px=x,py=y;
  for(let i=0;i<N;i++){const a=(i+1)/N,o=Math.sin(t*3.1-a*2.6)*.16*a,qx=x+dx*L*a-dy*o,qy=y+dy*L*a+dx*o;
    f.push({pts:[[px,py,z1,flag.w*i/N,0],[qx,qy,z1,flag.w*a,0],[qx,qy,z0,flag.w*a,flag.h],[px,py,z0,flag.w*i/N,flag.h]],tex:flag,n:[-dy,dx,0],dbl:1});px=qx;py=qy;}
  // campfire: a ring of stones, two crossed logs on a bed of ash
  const fx=x+FIRE_OFFSET[0],fy=y+FIRE_OFFSET[1],g=gzFire;
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2,sx=fx+Math.cos(a)*.55,sy=fy+Math.sin(a)*.55;boxFaces(f,sx-.12,sy-.12,sx+.12,sy+.12,g,g+.2,stone);}
  f.push({pts:[[fx-.45,fy-.45,g+.03,0,0],[fx+.45,fy-.45,g+.03,8,0],[fx+.45,fy+.45,g+.03,8,8],[fx-.45,fy+.45,g+.03,0,8]],tex:ash,n:[0,0,1]});
  boxFaces(f,fx-.42,fy-.06,fx+.42,fy+.06,g+.05,g+.17,log);boxFaces(f,fx-.06,fy-.42,fx+.06,fy+.42,g+.12,g+.24,log);
  return f;
}
