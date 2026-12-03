// render/cpu/ships.js — CPU renderer — ship models and their drawing in the map view.
import {dX} from '../../world/shape';
import {clock} from '../../app/state';
import {abgr,mix,mixPix} from '../../core/color';
import {SHIPS} from '../../game/ships';
import {H,W,img32,wmask} from './display';
import {mapPolys} from './map';
import {FY,MC} from '../mapcam';
import {faceLight} from './models';
import {FOAM} from './palette';

// ════════════════ ships: 3D cogs shared by both views
const mkTex=(w,h,f)=>{const px=new Uint32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const c=f(x,y);px[y*w+x]=c<0?0:abgr(c);}return{w,h,px};};
const SHIPM=[];
export function shipModel(variant){
  if(SHIPM[variant])return SHIPM[variant];
  const stripe=[0xb8862e,0xa8452f,0x3e5a7a][variant%3],sailK=variant%3,faces=[];
  const hull=mkTex(96,20,(x,y)=>y<2?0x7a5a3c:(y>=7&&y<9)?stripe:((y%3===2)?0x2e2016:((Math.floor(y/3)+Math.floor(x/14))&1)?0x5a3e28:0x4e3522));
  const deck=mkTex(48,24,(x,y)=>(y%4===3)?0x6e5234:(Math.floor(x/9)+Math.floor(y/4))&1?0x9a7a52:0x8a6a48);
  const wood=mkTex(24,24,(x,y)=>(x>=9&&x<15&&y>=6&&y<12)?((x===12||y===9)?0x3e2c1e:0x2f3d4b):(y%4===3?0x4a3424:0x6e4c31));
  const mast=mkTex(4,40,(x,y)=>x===0?0x7a5a3c:0x553b27);
  const sail=mkTex(40,40,(x,y)=>{let c=0xe9e2cf;if(x%7===0)c=0xd3cab2;if(sailK===1&&((x>>3)&1))c=0xa8452f;if(sailK===2&&(Math.abs(x-20)<3||Math.abs(y-18)<3))c=0xa8452f;if(y>36)c=mix(c,0x1b2346,.12);if(y<2)c=0x5a4028;return c;});
  const flag=mkTex(8,4,()=>0xb8402f);
  const F=(pts,uv,tex,n,dbl)=>faces.push({pts:pts.map((p,i)=>[p[0],p[1],p[2],uv[i][0],uv[i][1]]),tex,n,dbl});
  const TOP=1.6,DECK=1.45,WL=-.3,O=[[7,0],[5.2,1.5],[2.5,2.15],[-3.5,2.15],[-5.8,1.8],[-6.6,1.2],[-6.6,-1.2],[-5.8,-1.8],[-3.5,-2.15],[2.5,-2.15],[5.2,-1.5]];
  let su=0;
  for(let i=0;i<O.length;i++){const A=O[i],B=O[(i+1)%O.length],L=Math.hypot(B[0]-A[0],B[1]-A[1]);
    const nx=(B[1]-A[1])/L,ny=-(B[0]-A[0])/L; // outward for this winding
    F([[A[0],A[1],TOP],[B[0],B[1],TOP],[B[0]*.92,B[1]*.62,WL],[A[0]*.92,A[1]*.62,WL]],[[su,0],[su+L*12,0],[su+L*12,20],[su,20]],hull,[nx*.9,ny*.9,.2]);su+=L*12;}
  F(O.map(p=>[p[0],p[1],DECK]),O.map(p=>[(p[0]+7)*3.4,(p[1]+2.2)*5]),deck,[0,0,1]);
  const box=(x0,x1,y0,y1,z0,z1)=>{const c=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];for(let i=0;i<4;i++){const A=c[i],B=c[(i+1)%4],L=Math.hypot(B[0]-A[0],B[1]-A[1]),nx=(B[1]-A[1])/L,ny=-(B[0]-A[0])/L;
      F([[A[0],A[1],z1],[B[0],B[1],z1],[B[0],B[1],z0],[A[0],A[1],z0]],[[0,0],[24,0],[24,24],[0,24]],wood,[nx,ny,0]);}
    F([[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],[[0,0],[24,0],[24,24],[0,24]],deck,[0,0,1]);};
  box(-6.3,-3.4,1.7,-1.7,DECK,3.5);box(3.4,5.5,1.15,-1.15,DECK,2.8);
  const mastAt=(mx,z1,sw,z0s,z1s,bul)=>{
    for(const[ax,ay,bx,by]of[[-.16,-.16,.16,-.16],[.16,-.16,.16,.16],[.16,.16,-.16,.16],[-.16,.16,-.16,-.16]]){const L=.32,nx=(by-ay)/L,ny=-(bx-ax)/L;
      F([[mx+ax,ay,z1],[mx+bx,by,z1],[mx+bx,by,DECK],[mx+ax,ay,DECK]],[[0,0],[4,0],[4,40],[0,40]],mast,[nx,ny,0]);}
    for(const sd of[1,-1])F([[mx+.25,sd*sw,z1s],[mx+.25+bul,0,z1s],[mx+.25+bul,0,z0s],[mx+.25,sd*sw,z0s]],sd>0?[[0,0],[20,0],[20,40],[0,40]]:[[40,0],[20,0],[20,40],[40,40]],sail,[1,sd*.25,0],1);};
  mastAt(-.2,12.4,3.4,5,11.3,.9);
  if(variant%2)mastAt(3.9,8.6,1.9,4.2,8.2,.5);
  F([[-.2,0,12.4],[-2.4,0,12.1],[-.2,0,11.8]],[[0,0],[8,2],[0,4]],flag,[0,1,0],1);
  return SHIPM[variant]=faces;
}
export const shipPose=sh=>({c:Math.cos(sh.hd),s:Math.sin(sh.hd),z:Math.sin(clock.time*1.3+sh.ph)*.15,rl:Math.sin(clock.time*.9+sh.ph*2)*.04});
const toWorld=(sh,ps,p)=>{const y=p[1],z=p[2]+ps.z+y*ps.rl;return[sh.x+p[0]*ps.c-y*ps.s,sh.y+p[0]*ps.s+y*ps.c,z];};
export function shipPolys(sh){const ps=shipPose(sh),out=[];
  for(const f of shipModel(sh.v)){const n=[f.n[0]*ps.c-f.n[1]*ps.s,f.n[0]*ps.s+f.n[1]*ps.c,f.n[2]];
    out.push({pts:f.pts.map(p=>{const w=toWorld(sh,ps,p);return[w[0],w[1],w[2],p[3],p[4]];}),tex:f.tex,n,dbl:f.dbl,lf:faceLight(n[0],n[1],n[2])});}
  return out;}
export function drawShips(Rx,Ry,Fx,Fy,cx,cy){
  for(const sh of SHIPS){
    const dx=dX(sh.x-MC.x),dy=sh.y-MC.y,sx=Math.round(cx+dx*Rx+dy*Ry),sy=Math.round(cy-(dx*Fx+dy*Fy)*FY);
    if(sx<-30||sx>W+30||sy<-40||sy>H+20)continue;
    if(sy>=0&&sy<H&&sx>=0&&sx<W&&wmask[sy*W+sx]===0)continue;
    for(const tp of sh.trail){const age=clock.time-tp.t;if(age>8)continue;const a=(1-age/8)*.8,spread=1.5+age*1.1,px=-Math.sin(tp.hd),py=Math.cos(tp.hd);
      for(const sd of[-1,1]){const wx=dX(tp.x+px*spread*sd-MC.x),wy=tp.y+py*spread*sd-MC.y,qx=Math.round(cx+wx*Rx+wy*Ry),qy=Math.round(cy-(wx*Fx+wy*Fy)*FY);
        if(qx<0||qy<0||qx>=W||qy>=H)continue;const i=qy*W+qx;if(wmask[i]===0)continue;img32[i]=mixPix(img32[i],FOAM,a);}}
    mapPolys(shipPolys(sh));
  }
}
