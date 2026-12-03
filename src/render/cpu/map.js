// render/cpu/map.js — CPU renderer — the map view: oblique column march with reflections and cloud shadows, tap picking.
import {dX} from '../../world/shape';
import {clock} from '../../app/state';
import {BAY,abgr,lightRGB,mixPix,mulPix} from '../../core/color';
import {h32} from '../../core/noise';
import {CLOUD} from './clouds';
import {H,S,W,bctx,buf,img,img32,vctx,wl,wmask} from './display';
import {drawMillsMap} from './mills';
import {BG,CALM,CEDGE,FOAM,FOAM2,GLINT,RIVC,RIVL,WC,WLINE} from './palette';
import {drawShips} from './ships';
import {CM,CSH} from '../../world/chunk';
import {SIDEPAL} from '../../world/palette';
import {L3,LXY} from '../../world/sun';
import {FY,FZ,BASEZ,MC,MV,mapFrame,REFL,SHINE,sunFace} from '../mapcam';
import {mapOverlay} from '../overlays';
import {constructionSites} from '../models/construction';

// ════════════════════════════════ MAP VIEW (oblique, high camera)
const NSP=11,SIDE1=new Uint32Array(NSP*3),SIDE2=new Uint32Array(NSP*3);
const SKY=abgr(SHINE.SKY),GLITTER=abgr(0xfffff7);
const smooth=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
/** the glitter's patches: value noise on SHINE.CELL-unit squares (as the GL view's patchAt) */
function patchAt(wx,wy){const qx=wx/SHINE.CELL,qy=wy/SHINE.CELL,i=Math.floor(qx),j=Math.floor(qy),fx=qx-i,fy=qy-j,sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
  const a=h32(i,j,17),b=h32(i+1,j,17),c=h32(i,j+1,17),d=h32(i+1,j+1,17);return(a+(b-a)*sx)*(1-sy)+(c+(d-c)*sx)*sy;}
export function renderMap(){
  const{Rx,Ry,Fx,Fy,cx,cy,vS,steps,mcx,mcy,gw,gh,grid}=mapFrame(W,H);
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
              if(depth<7.5&&(f&8)){const ph=ch.wn[ci]+ring,fr=ph-Math.floor(ph);if(fr<(.11-depth*.01)*(op-4)*.34)p=WLINE[b];}
              if(depth>.9&&depth<2.2&&((hh+tq*71)&255)>232)p=WLINE[b];
              if(b>=4){const lane=Math.floor(iy/11);if(iy-lane*11===0){const a=ix+lane*41+t*5,seg=Math.floor(a/23),o=a-seg*23;if(o<4+h32(seg,lane,3)*5&&h32(seg,lane,4)>.55)p=WLINE[b];}}
            }
          }else{p=CALM[b];if(depth<.22)p=CEDGE;}
          if(hh===255&&((t*1.7+(ix&15)*.7)%2.4)<.22)p=GLINT;
        }
        if(cl)p=cl===2?mulPix(p,.72,.77,.85):mulPix(p,.86,.88,.92);
        const wv=depth<8?1+Math.min(254,(depth*30)|0):SHINE.DEEP;for(let y=sy;y<yb;y++){img32[y*W+sx]=p;wmask[y*W+sx]=wv;}
      }else{
        p=ch.col[ci];const sd=ch.side[ci]+cl*NSP,q1=SIDE1[sd],q2=SIDE2[sd];
        if(cl)p=cl===2?mulPix(p,.72,.77,.85):mulPix(p,.86,.88,.92);
        const top2=yb-sy<=3?yb:sy+2;
        // fresh water mirrors the land above it (still or running: the reflections below), but not where lily pads float
        const fm=ch.side[ci]===11?(ch.wf[ci]&128?255:ch.wh[ci]>=255?REFL.STILL:REFL.FLOW):0;
        for(let y=sy;y<yb;y++){img32[y*W+sx]=y<top2?p:(y-sy)<7?q1:q2;wmask[y*W+sx]=y<top2?fm:0;}
      }
      yb=sy;if(yb<=0)break;
    }
  }
  // reflections (render/mapcam.ts REFL), then the light on the water (SHINE); the same as the GL view's
  wl.fill(-9999);const rq=Math.floor(t*6),[TR,TG,TB]=REFL.TINT,face=sunFace(Fx,Fy),hs=H*SHINE.SHEEN_TO,drift=t*SHINE.DRIFT;
  for(let y=0;y<H;y++){const row=y*W,v=(cy-y)/FY,sh=y<hs?SHINE.SHEEN*(1-y/hs)**2:0;
    for(let x=0;x<W;x++){const m=wmask[row+x];
    if(m===0){wl[x]=y;continue;}if(m===255)continue;
    let col=img32[row+x];
    if(m!==SHINE.DEEP){const fresh=m>=REFL.STILL,RW=fresh?REFL.FRESH:REFL.SEA,d=y-wl[x],ym=wl[x]-d;
      if(d<=RW&&ym>=0){let xj,a;
        if(fresh){const ph=y*5+rq+(x>>3)*3,tri=(ph>>2)&7;let xo=tri<2?0:tri<4?1:tri<6?0:-1;if(m===REFL.FLOW)xo*=2;if(d*2>RW)xo*=2;xj=x+xo;
          const f=d/RW;a=(m===REFL.FLOW?REFL.K_FLOW:REFL.K)*(1-f*f);if(h32(y*13+(x>>2),rq>>1,6)>.92)a*=.25;}
        else{xj=x+((h32(y,rq,5)>.82)?1:0);a=.52*(1-d/RW);}
        if(xj<0||xj>=W)xj=x;const mi=ym*W+xj;
        if(wmask[mi]===0)col=mixPix(col,fresh?mulPix(img32[mi],TR,TG,TB):mulPix(img32[mi],.78,.83,.9),a);}}
    if(sh>0)col=mixPix(col,SKY,sh);
    if(face>0){const u=x-cx+.5,wx=MC.x+u*Rx+v*Fx+drift,wy=MC.y+u*Ry+v*Fy,dens=face*(SHINE.MAX*smooth(.55,.85,patchAt(wx,wy))+SHINE.STRAY);
      const dk=Math.floor(x/SHINE.DASH);if(h32(dk,y,(rq>>1)+40)<dens&&x-dk*SHINE.DASH<1+Math.floor(h32(dk,y,41)*SHINE.DASH))col=mixPix(col,GLITTER,.8);}
    img32[row+x]=col;}}
  drawMillsMap(grid,gw,gh);
  drawShips(Rx,Ry,Fx,Fy,cx,cy);
  for(const st of constructionSites())mapPolys(st.faces.map(f=>({pts:f.pts,tex:f.tex,lf:1,n:f.n,dbl:f.dbl})));
  drawOverlay();
  bctx.putImageData(img,0,0);
  const g=bctx.createLinearGradient(0,0,0,H*.45);g.addColorStop(0,'rgba(176,196,210,.42)');g.addColorStop(1,'rgba(176,196,210,0)');bctx.fillStyle=g;bctx.fillRect(0,0,W,H*.45);
  vctx.imageSmoothingEnabled=false;vctx.drawImage(buf,0,0,W,H,0,0,W*S,H*S);
}
// marker, settlement banner, claim border and placement preview (render/overlays.ts)
function drawOverlay(){blendOverlay(mapOverlay(W,H));}
/** blends overlay pixels ([x, y, r, g, b, a] in low-res pixels) into the frame (map and close view) */
export function blendOverlay(o){
  for(let i=0;i<o.length;i+=6){const k=o[i+1]*W+o[i],c=(0xff000000|(Math.round(o[i+4]*255)<<16)|(Math.round(o[i+3]*255)<<8)|Math.round(o[i+2]*255))>>>0;
    img32[k]=o[i+5]>=1?c:mixPix(img32[k],c,o[i+5]);}}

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
    const V=q.pts.map(p=>{const dx=dX(p[0]-MC.x),dy=p[1]-MC.y,v=dx*Fx+dy*Fy;dep+=v;return[cx+dx*Rx+dy*Ry,cy-v*FY-p[2]*FZ,p[3],p[4]];});items.push([dep/V.length,V,q]);}
  items.sort((a,b)=>b[0]-a[0]);
  for(const[,V,q]of items)for(let i=1;i<V.length-1;i++)rastOrtho(V[0],V[i],V[i+1],q.tex,q.lf);
}
