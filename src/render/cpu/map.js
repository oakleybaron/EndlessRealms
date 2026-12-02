// render/cpu/map.js — CPU renderer — the map view: oblique column march with reflections and cloud shadows, tap picking.
import {clock} from '../../app/state';
import {BAY,abgr,lightRGB,mixPix,mulPix} from '../../core/color';
import {h32} from '../../core/noise';
import {P} from '../../game/player';
import {CLOUD} from './clouds';
import {H,S,W,bctx,buf,img,img32,vctx,wl,wmask} from './display';
import {drawMillsMap} from './mills';
import {BG,CALM,CEDGE,FOAM,FOAM2,GLINT,RIVC,RIVL,WC,WLINE} from './palette';
import {drawShips} from './ships';
import {CM,CSH} from '../../world/chunk';
import {SIDEPAL} from '../../world/palette';
import {chunks,ck,focus,qset,queue,topAt} from '../../world/stream';
import {L3,LXY} from '../../world/sun';

// ════════════════════════════════ MAP VIEW (oblique, high camera)
export const FY=.72,FZ=.68,ZMAX=135,BASEZ=-10;
export const MC={x:0,y:0,a:.35,z:0};let zTop=ZMAX;
const NSP=11,SIDE1=new Uint32Array(NSP*3),SIDE2=new Uint32Array(NSP*3);
const MV={};
export function renderMap(){
  const c=Math.cos(MC.a),s=Math.sin(MC.a),Rx=c,Ry=s,Fx=s,Fy=-c;
  const cx=W/2,cy=H*.54+MC.z*FZ;
  const vS=Math.floor((cy-H-zTop*FZ)/FY),vE=Math.ceil(cy/FY)+2,steps=vE-vS;
  Object.assign(MV,{Rx,Ry,Fx,Fy,cx,cy,vS,steps});
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const u of[-cx,W-cx])for(const v of[vS,vE]){const wx=MC.x+u*Rx+v*Fx,wy=MC.y+u*Ry+v*Fy;x0=Math.min(x0,wx);x1=Math.max(x1,wx);y0=Math.min(y0,wy);y1=Math.max(y1,wy);}
  const mcx=Math.floor(x0)>>CSH,mcy=Math.floor(y0)>>CSH,Mcx=Math.floor(x1)>>CSH,Mcy=Math.floor(y1)>>CSH,gw=Mcx-mcx+1,gh=Mcy-mcy+1;
  focus.x=MC.x;focus.y=MC.y;focus.r=Math.max(gw,gh)/1.2+4;
  const grid=new Array(gw*gh).fill(null);let zm=12;
  for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const k=ck(mcx+i,mcy+j),ch=chunks.get(k);if(ch){grid[j*gw+i]=ch;if(ch.mx>zm)zm=ch.mx;}else if(!qset.has(k)){qset.add(k);queue.push([mcx+i,mcy+j]);}}
  zTop=Math.min(ZMAX,zm+4);
  const fs=.6+.42*Math.max(0,(Fx*L3.x+Fy*L3.y)/LXY);
  for(let i=0;i<NSP;i++){const a=abgr(lightRGB(SIDEPAL[i],fs)),b=abgr(lightRGB(SIDEPAL[i],fs*.82));SIDE1[i]=a;SIDE2[i]=b;SIDE1[i+NSP]=mulPix(a,.86,.88,.92);SIDE2[i+NSP]=mulPix(b,.86,.88,.92);SIDE1[i+NSP*2]=mulPix(a,.72,.77,.85);SIDE2[i+NSP*2]=mulPix(b,.72,.77,.85);}
  img32.fill(BG);wmask.fill(255);
  const t=clock.time,cox=Math.floor(t*7),coy=Math.floor(t*3.2),ring=t*.3,tq=Math.floor(t*3);
  const OFF=1<<22,mcO=mcx+(OFF>>CSH),mrO=mcy+(OFF>>CSH),CYO=cy+4096;
  for(let sx=0;sx<W;sx++){
    const u=sx-cx+.5;
    let px=MC.x+u*Rx+vS*Fx+OFF,py=MC.y+u*Ry+vS*Fy+OFF;
    let yb=H,prevVoid=true,lgi=-1e9,lgj=-1e9,ch=null,ctop=null;
    for(let k=0;k<steps;k++,px+=Fx,py+=Fy){
      const ix=px|0,iy=py|0,gi=(ix>>CSH)-mcO,gj=(iy>>CSH)-mrO;
      if(gi!==lgi||gj!==lgj){lgi=gi;lgj=gj;ch=(gi>=0&&gi<gw&&gj>=0&&gj<gh)?grid[gj*gw+gi]:null;ctop=ch?ch.top:null;}
      if(ch===null){prevVoid=true;continue;}
      const ci=((iy&CM)<<CSH)|(ix&CM),tp=ctop[ci],v=vS+k,water=tp<0;
      if(prevVoid){const b=((CYO-v*FY-BASEZ*FZ)|0)-4095;if(b<yb)yb=b;prevVoid=false;}
      let sy=((CYO-v*FY-(water?0:tp)*FZ)|0)-4096;if(sy>=yb)continue;if(sy<0)sy=0;
      const cv=CLOUD[((((iy+coy)>>2)&255)<<8)|(((ix-cox)>>2)&255)]+BAY[((iy&3)<<2)|(ix&3)]*22,cl=cv>140?2:cv>114?1:0;
      let p;
      if(water){
        const f=ch.wf[ci],b=f&7,hh=ch.wh[ci],depth=-tp;
        if(f&16){p=RIVC[b];if(((hh+tq*37)&255)>247)p=RIVL;}
        else{const op=f>>5;
          if(op>=5){p=WC[b];
            if(depth<.3)p=((hh+tq*53)&255)>90?FOAM:FOAM2;
            else{
              if(depth<7.5&&(f&8)){const ph=ch.wn[ci]-ring,fr=ph-Math.floor(ph);if(fr<(.11-depth*.01)*(op-4)*.34)p=WLINE[b];}
              if(depth>.9&&depth<2.2&&((hh+tq*71)&255)>232)p=WLINE[b];
              if(b>=4){const lane=Math.floor(iy/11);if(iy-lane*11===0){const a=ix+lane*41+t*5,seg=Math.floor(a/23),o=a-seg*23;if(o<4+h32(seg,lane,3)*5&&h32(seg,lane,4)>.55)p=WLINE[b];}}
            }
          }else{p=CALM[b];if(depth<.22)p=CEDGE;}
          if(hh===255&&((t*1.7+(ix&15)*.7)%2.4)<.22)p=GLINT;
        }
        if(cl)p=cl===2?mulPix(p,.72,.77,.85):mulPix(p,.86,.88,.92);
        const wv=depth<8?1+Math.min(254,(depth*30)|0):255;for(let y=sy;y<yb;y++){img32[y*W+sx]=p;wmask[y*W+sx]=wv;}
      }else{
        p=ch.col[ci];const sd=ch.side[ci]+cl*NSP,q1=SIDE1[sd],q2=SIDE2[sd];
        if(cl)p=cl===2?mulPix(p,.72,.77,.85):mulPix(p,.86,.88,.92);
        const top2=yb-sy<=3?yb:sy+2;
        for(let y=sy;y<yb;y++){img32[y*W+sx]=y<top2?p:(y-sy)<7?q1:q2;wmask[y*W+sx]=0;}
      }
      yb=sy;if(yb<=0)break;
    }
  }
  wl.fill(-9999);const RW=26,rq=Math.floor(t*6);
  for(let y=0;y<H;y++){const row=y*W;for(let x=0;x<W;x++){const m=wmask[row+x];
    if(m===0){wl[x]=y;continue;}if(m===255)continue;
    const d=y-wl[x];if(d>RW)continue;const ym=wl[x]-d;if(ym<0)continue;
    const xj=x+((h32(y,rq,5)>.82)?1:0);const mi=ym*W+(xj<W?xj:x);if(wmask[mi]!==0)continue;
    img32[row+x]=mixPix(img32[row+x],mulPix(img32[mi],.78,.83,.9),.52*(1-d/RW));}}
  drawMillsMap(grid,gw,gh);
  drawShips(Rx,Ry,Fx,Fy,cx,cy);
  drawMarker(Rx,Ry,Fx,Fy,cx,cy);
  bctx.putImageData(img,0,0);
  const g=bctx.createLinearGradient(0,0,0,H*.45);g.addColorStop(0,'rgba(176,196,210,.42)');g.addColorStop(1,'rgba(176,196,210,0)');bctx.fillStyle=g;bctx.fillRect(0,0,W,H*.45);
  vctx.imageSmoothingEnabled=false;vctx.drawImage(buf,0,0,W,H,0,0,W*S,H*S);
}
// which world point is under a screen pixel? (re-runs one column of the march)
export function pickMap(bx,by){
  const{Rx,Ry,Fx,Fy,cx,cy,vS,steps}=MV;if(Rx===undefined)return null;
  const u=bx-cx+.5;let px=MC.x+u*Rx+vS*Fx,py=MC.y+u*Ry+vS*Fy,yb=H,prevVoid=true;
  for(let k=0;k<steps;k++,px+=Fx,py+=Fy){
    const tp=topAt(px,py);if(tp===null){prevVoid=true;continue;}const v=vS+k;
    if(prevVoid){const b=Math.floor(cy-v*FY-BASEZ*FZ)+1;if(b<yb)yb=b;prevVoid=false;}
    let sy=Math.floor(cy-v*FY-(tp<0?0:tp)*FZ);if(sy>=yb)continue;
    if(by>=Math.max(0,sy)&&by<yb)return[px,py];yb=sy;if(yb<=0)break;}
  return null;
}
// a small explorer marker where you last stood
const MK=['..w..','.wrw.','..r..','.rrr.','.r.r.'];
function drawMarker(Rx,Ry,Fx,Fy,cx,cy){
  if(!P.placed)return;const dx=P.x-MC.x,dy=P.y-MC.y,sx=Math.round(cx+dx*Rx+dy*Ry),sy=Math.round(cy-(dx*Fx+dy*Fy)*FY-Math.max(0,P.z)*FZ);
  const bob=Math.round(Math.sin(clock.time*4)*1.2),C={w:abgr(0xf1d6b0),r:abgr(0xb8402f)};
  for(let r=0;r<5;r++)for(let c=0;c<5;c++){const ch=MK[r][c];if(ch==='.')continue;const X=sx-2+c,Y=sy-5+r;if(X>=0&&Y>=0&&X<W&&Y<H)img32[Y*W+X]=C[ch];}
  const ay=sy-10+bob;for(let r=0;r<3;r++)for(let c=-2+r;c<=2-r;c++){const X=sx+c,Y=ay+r;if(X>=0&&Y>=0&&X<W&&Y<H)img32[Y*W+X]=abgr(0xffffff);}
}

// orthographic triangle fill for the map view (painter's order, affine texture)
function rastOrtho(A,B,C,tex,lf){
  const minX=Math.max(0,Math.floor(Math.min(A[0],B[0],C[0]))),maxX=Math.min(W-1,Math.ceil(Math.max(A[0],B[0],C[0]))),minY=Math.max(0,Math.floor(Math.min(A[1],B[1],C[1]))),maxY=Math.min(H-1,Math.ceil(Math.max(A[1],B[1],C[1])));
  if(minX>maxX||minY>maxY)return;const area=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0]);if(Math.abs(area)<1e-7)return;const inv=1/area;
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){const px=x+.5,py=y+.5,w0=((C[0]-B[0])*(py-B[1])-(C[1]-B[1])*(px-B[0]))*inv,w2=((B[0]-A[0])*(py-A[1])-(B[1]-A[1])*(px-A[0]))*inv,w1=1-w0-w2;
    if(w0<0||w1<0||w2<0)continue;let u=(w0*A[2]+w1*B[2]+w2*C[2])|0,v=(w0*A[3]+w1*B[3]+w2*C[3])|0;u=u<0?0:u>=tex.w?tex.w-1:u;v=v<0?0:v>=tex.h?tex.h-1:v;
    let c=tex.px[v*tex.w+u];if(!c)continue;if(lf!==1)c=mulPix(c,lf,lf,lf*1.02);img32[y*W+x]=c;}
}
export function mapPolys(list){ // list of {pts(world xyz uv), tex, lf, n, dbl}; projected with the map's oblique camera, far to near
  const{Rx,Ry,Fx,Fy,cx,cy}=MV,DX=Fx*FZ,DY=Fy*FZ,DZ=-FY;
  const items=[];for(const q of list){if(!q.dbl&&q.n&&q.n[0]*DX+q.n[1]*DY+q.n[2]*DZ>=0)continue;let dep=0;
    const V=q.pts.map(p=>{const dx=p[0]-MC.x,dy=p[1]-MC.y,v=dx*Fx+dy*Fy;dep+=v;return[cx+dx*Rx+dy*Ry,cy-v*FY-p[2]*FZ,p[3],p[4]];});items.push([dep/V.length,V,q]);}
  items.sort((a,b)=>b[0]-a[0]);
  for(const[,V,q]of items)for(let i=1;i<V.length-1;i++)rastOrtho(V[0],V[i],V[i+1],q.tex,q.lf);
}
