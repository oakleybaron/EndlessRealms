// render/cpu/fpv.js — CPU renderer — the perspective view (first person, and the map's close view): voxel march,
// sprites, textured 3D buildings, ships, and the map overlays in the close view. Camera: render/perspcam.ts.
import {clock} from '../../app/state';
import {BAY,abgr,lightRGB,mix,mixPix,mulPix} from '../../core/color';
import {clamp} from '../../core/math';
import {h32} from '../../core/noise';
import {cam,perspFrame,MIRROR,mirrorK} from '../perspcam';
import {blendOverlay} from './map';
import {SHIPS} from '../../game/ships';
import {CLOUD} from './clouds';
import {H,S,W,bctx,buf,img,img32,vctx,zb,wkind,wlev,emis} from './display';
import {daylight,grade,WINDOW} from '../daylight';
import {L3 as LD} from '../../world/sun';
import {millInfo} from './mills';
import {BLADE,BLD,STOCK,buildHouse,millBlades,faceLight,checkBuildings} from './models';
import {game} from '../../game/state';
import {settlementFaces,FIRE_OFFSET} from '../models/settlement';
import {constructionSites} from '../models/construction';
import {CALM,CEDGE,CLS,CLW,FOAM,FOAM2,FOGC,FOUND,GLINT,RIVC,SKYH,SKYT,WC,WLINE} from './palette';
import {shipPolys} from './ships';
import {hedgeSprite,plantSprite,treeSprite,tuftSprite,flameSprite,twiceFrame} from './sprites';
import {FAR_AT} from './trees';
/** a sprite drawn twice, at its half size when it's drawn small (render/cpu/trees.ts FAR_AT) */
const farOf=(sp,hs)=>sp.far&&hs<sp.h*FAR_AT?sp.far:sp;
import {peopleNear,PERSON_H,lairSights} from '../people';
import {CM,CS,CSH} from '../../world/chunk';
import {SIDEPAL} from '../../world/palette';
import {chunkAt,chunks,ck,focus,gndAt,groundAt,qset,queue} from '../../world/stream';
import {L3,LXY} from '../../world/sun';
import {dX,ringCell} from '../../world/shape';
import {art,SWELL,FALL_RAMP,FW} from '../artrules';
import {fallLane,fallAt,fallRes,freshRules,swellRow,swellAt,pad,seaRules,foam,waveZ,wetSand,wavePh,openK} from './water';
import {WET} from '../artrules';

// ════════════════════════════════ FIRST-PERSON VIEW
const FAR=420,TREE_R=150,BUILD_R=130,HEDGE_R=60,T0=.35,OFF=1<<22;
/** near ground steeper than this is drawn as rock: the cell type's side colour with strata fixed in the world
 *  (bands STRATA high, a darker line at the bottom of each, slight variation per band and column) */
export const CLIFF_SLOPE=1.3,STRATA=1.6;
/** which side colour a steep face takes, by cell type: pale steppe cliffs, snow and sand keep theirs, everything
 *  else (grass, trees, paths) shows bare rock */
export const STEEP_SIDE=[0,1,1,3,4,1,4,1,1,1,1,11];
/** trees and hedges dissolve (ordered dither) between FADE0 and FADE1 units from the camera, so one you walk up
 *  to doesn't fill the screen */
export const FADE0=1.2,FADE1=3;
/** a square's side-face palette index (11: fresh water), or 0 where not loaded */
const sideAt=(x,y)=>{const c=chunkAt(x,y);return c?c.side[((y&CM)<<CSH)|(x&CM)]:0;};
let RF,RFX,RFY,RRX,RRY,RHZ;const FSIDE=new Uint32Array(16);
function drawFace(F,cloudK,cache){
  const n=F.n,p0=F.pts[0];if(n[0]*dX(cam.x-p0[0])+n[1]*(cam.y-p0[1])+n[2]*(cam.z-p0[2])<=0)return;
  // to camera space, then clip against the near plane
  let poly=F.pts.map(p=>{const ox=dX(p[0]-cam.x),oy=p[1]-cam.y;return[ox*RFX+oy*RFY,ox*RRX+oy*RRY,p[2],p[3],p[4]];});
  const NEAR=.12,out=[];
  for(let i=0;i<poly.length;i++){const A=poly[i],B=poly[(i+1)%poly.length],ia=A[0]>=NEAR,ib=B[0]>=NEAR;if(ia)out.push(A);
    if(ia!==ib){const t=(NEAR-A[0])/(B[0]-A[0]);out.push(A.map((v,k)=>v+(B[k]-v)*t));}}
  if(out.length<3)return;
  const V=out.map(q=>{const iz=1/q[0];return[W/2+q[1]*RF*iz,RHZ+(cam.z-q[2])*RF*iz,iz,q[3]*iz,q[4]*iz];});
  for(let i=1;i<V.length-1;i++)rastTri(V[0],V[i],V[i+1],F.tex,cloudK);
}
function drawPoly(pts,tex,lf,cull,cloudK){ // pts: [x,y,z,u,v] in world space
  if(cull){const p0=pts[0];if(cull[0]*dX(cam.x-p0[0])+cull[1]*(cam.y-p0[1])+cull[2]*(cam.z-p0[2])<=0)return;}
  let poly=pts.map(p=>{const ox=dX(p[0]-cam.x),oy=p[1]-cam.y;return[ox*RFX+oy*RFY,ox*RRX+oy*RRY,p[2],p[3],p[4]];});
  const NEAR=.12,out=[];
  for(let i=0;i<poly.length;i++){const A=poly[i],B=poly[(i+1)%poly.length],ia=A[0]>=NEAR,ib=B[0]>=NEAR;if(ia)out.push(A);if(ia!==ib){const t=(NEAR-A[0])/(B[0]-A[0]);out.push(A.map((v,k)=>v+(B[k]-v)*t));}}
  if(out.length<3)return;
  const V=out.map(q=>{const iz=1/q[0];return[W/2+q[1]*RF*iz,RHZ+(cam.z-q[2])*RF*iz,iz,q[3]*iz,q[4]*iz];});
  for(let i=1;i<V.length-1;i++)rastTri(V[0],V[i],V[i+1],tex,cloudK,lf);
}
function rastTri(A,B,C,tex,cloudK,lf){
  const minX=Math.max(0,Math.floor(Math.min(A[0],B[0],C[0]))),maxX=Math.min(W-1,Math.ceil(Math.max(A[0],B[0],C[0])));
  const minY=Math.max(0,Math.floor(Math.min(A[1],B[1],C[1]))),maxY=Math.min(H-1,Math.ceil(Math.max(A[1],B[1],C[1])));
  if(minX>maxX||minY>maxY)return;
  const area=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0]);if(Math.abs(area)<1e-7)return;const inv=1/area;
  // barycentric weights are linear in x,y
  const a0x=-(C[1]-B[1])*inv,a0y=(C[0]-B[0])*inv,a2x=-(B[1]-A[1])*inv,a2y=(B[0]-A[0])*inv;
  const tw=tex.w,th=tex.h,tp=tex.px;
  for(let y=minY;y<=maxY;y++){const py=y+.5;let px=minX+.5;
    let w0=((C[0]-B[0])*(py-B[1])-(C[1]-B[1])*(px-B[0]))*inv,w2=((B[0]-A[0])*(py-A[1])-(B[1]-A[1])*(px-A[0]))*inv;
    for(let x=minX;x<=maxX;x++,w0+=a0x,w2+=a2x){const w1=1-w0-w2;if(w0<0||w1<0||w2<0)continue;
      const iz=w0*A[2]+w1*B[2]+w2*C[2],z=1/iz,i=y*W+x;if(z>=zb[i])continue;
      let u=((w0*A[3]+w1*B[3]+w2*C[3])*z)|0,v=((w0*A[4]+w1*B[4]+w2*C[4])*z)|0;if(u<0)u=0;else if(u>=tw)u=tw-1;if(v<0)v=0;else if(v>=th)v=th-1;
      let c=tp[v*tw+u];if(!c)continue;
      if((c>>>24)!==255){c=(c|0xff000000)>>>0;if(DL.win>0&&(tp[v*tw+u]>>>24)===254){img32[i]=mixPix(z>70?mixPix(c,FOGC,Math.pow((z-70)/(FAR-70),1.25)):c,WINA,DL.win);zb[i]=z;emis[i]=1;continue;}} // (a window's glass: lit at night, render/daylight.ts)
      if(lf&&lf!==1)c=mulPix(c,lf,lf,lf*1.02);
      if(cloudK)c=cloudK===2?mulPix(c,.72,.77,.85):mulPix(c,.86,.88,.92);
      if(z>70)c=mixPix(c,FOGC,Math.pow((z-70)/(FAR-70),1.25));
      img32[i]=c;zb[i]=z;}}
}
// ── the hour's light (render/daylight.ts): this frame's, the window light, the sky's horizon and top (reflections)
let DL=daylight(),WINA=0,SKY0=SKYH,SKY1=SKYT;
/** grades every lit pixel by the hour (not the sky, drawn in the hour's colours, nor what glows: fires, lit windows) */
function gradeFrame(){const T=DL.tint,ds=DL.desat,r0=T[0],g0=T[1],b0=T[2];
  for(let i=0;i<img32.length;i++){if(zb[i]>=1e9||emis[i])continue;const c=img32[i],r=c&255,g=(c>>8)&255,b=(c>>16)&255,y=r*.3+g*.59+b*.11;
    img32[i]=(0xff000000|(Math.min(255,(b+(y-b)*ds)*b0)<<16)|(Math.min(255,(g+(y-g)*ds)*g0)<<8)|Math.min(255,(r+(y-r)*ds)*r0))>>>0;}}
/** the sun by day, the moon and stars by night, in the sky pixel looking along (dx, dy) and up by tan e: the sun and
 *  the moon where the light comes from (world/sun.ts L3) */
function skyBody(p,dx,dy,e){const l=Math.hypot(dx,dy,e),a=(dx*LD.x+dy*LD.y+e*LD.z)/l;
  if(a>.99935)return DL.stars>.5?(a>.99975?abgr(0xeef0f2):abgr(0xc8ccd8)):mixPix(p,abgr(0xfff8e0),Math.max(0,DL.sun));
  if(DL.stars>0&&e/l>.04){const az=Math.atan2(dy,dx),el=Math.asin(e/l),h=h32(Math.floor(az*160),Math.floor(el*160),77);if(h>1-.0035*DL.stars)return mixPix(p,abgr(h>1-.0012?0xffffff:0xb8c4dc),DL.stars);}
  return p;}
/** draws the perspective view; overlay: map overlay pixels ([x, y, r, g, b, a] in low-res pixels) for the close view */
/** this frame's people sprites (list kind 500 indexes it) */
const PPL=[];
const TINT=MIRROR.TINT,SKY_TINT=MIRROR.SKY_TINT;
/** the last frame's reflections: water pixels, those not hidden, and those that met something (tests) */
export const reflStats={water:0,open:0,hit:0};
/** reflections (render/perspcam.ts MIRROR; the GL view's SSR_FS): each water pixel steps up its column for what its
 *  mirrored view meets, else the sky at the mirrored height (where the frame shows it there, else its colour without
 *  clouds), wavering in short runs (more on running water and the sea) */
function reflectFPV(hz,f,t){
  const rq=Math.floor(t*6),zc=cam.z,TH=MIRROR.THICK,TK=MIRROR.THICK_K,rules=art.rules;reflStats.water=reflStats.open=reflStats.hit=0;
  for(let y=Math.max(0,hz);y<H;y++){const a=y+.5-hz;if(a<=0)continue;const row=y*W;let sh=-1e9; // (sh: the height the swell's filtering was set for on this row)
    for(let x=0;x<W;x++){const i=row+x,kind=wkind[i];if(!kind)continue;const h=zc-wlev[i];if(h<=.05)continue;reflStats.water++;
      const dw=h*f/a;if(zb[i]<dw-Math.max(.6,dw*.04))continue; // something in front of the water here
      reflStats.open++;
      const ph=y*5+rq+(x>>3)*3,tri=(ph>>2)&7;let xo=tri<2?0:tri<4?1:tri<6?0:-1,yo=0;if(kind!==MIRROR.STILL)xo*=2;
      if(rules){const lat=(x+.5-W/2)/f*dw,amp=kind===MIRROR.STILL?1:kind===MIRROR.SEA?SWELL.SEA:SWELL.FLOW;if(Math.abs(h-sh)>.05){sh=h;swellRow(dw/f,dw*dw/(h*f));}
        swellAt(cam.x+RFX*dw+RRX*lat,cam.y+RFY*dw+RRY*lat,t,SW);SW[0]*=amp;SW[1]*=amp;
        const px=f/dw;xo=Math.floor(clamp((SW[0]+SW[1])*SWELL.WOB*px,-3,3)+.5);yo=Math.floor(clamp(SW[0]*SWELL.WOB_Y*px,-2,2)+.5);}
      const xs=Math.max(0,Math.min(W-1,x+xo));
      let rc=-1,tn=TINT;
      for(let k=1;k<=MIRROR.ROWS;k++){const yy=y-k;if(yy<0)break;const den=yy+.5-hz+a;if(den<=0)break;const D=2*h*f/den;if(D>FAR)break;
        const s=zb[yy*W+xs];if(s<=D&&s>=D-(TH+D*TK)){rc=img32[(yo?Math.max(0,Math.min(y-1,yy+yo)):yy)*W+xs];reflStats.hit++;break;}}
      if(rc<0){const ym=2*hz-1-y;tn=SKY_TINT;
        rc=ym>=0&&zb[ym*W+xs]>=1e9?img32[ym*W+xs]:abgr(mix(SKY0,SKY1,clamp((hz-ym)/(H*.5),0,1)));}
      const m=mulPix(rc,tn[0],tn[1],tn[2]),c=img32[i];let k=mirrorK(a,f,kind);
      if(rules){ // the swell's bands (render/artrules.ts SWELL; the GL view's SSR_FS): troughs, crests, dithered where they meet
        const n=SW[0]*SWELL.MIX+SW[1]*(1-SWELL.MIX)+(BAY[((y&3)<<2)|(x&3)]-.5)*SWELL.DITH;k*=SWELL.MIRROR;
        if(n<SWELL.TROUGH_AT){img32[i]=mixPix(mulPix(c,SWELL.TROUGH[0],SWELL.TROUGH[1],SWELL.TROUGH[2]),m,k*SWELL.TROUGH_MIRROR);continue;}
        if(n>SWELL.CREST_AT){img32[i]=mixPix(mixPix(c,m,k),CREST,SWELL.CREST);continue;}}
      img32[i]=mixPix(c,m,k);}}
}
const SW=[0,0],CREST=abgr(FALL_RAMP[FW.PALE]),SKYHA=abgr(SKYH);
export function renderFPV(overlay=null){
  twiceFrame(6); // (render/cpu/sprites.js: sprites drawn twice within a budget a frame)
  const{fx,fy,rx,ry,f,hz}=perspFrame(W,H);
  RF=f;RFX=fx;RFY=fy;RRX=rx;RRY=ry;RHZ=hz;
  const t=clock.time,cox=Math.floor(t*7),coy=Math.floor(t*3.2),ring=t*.3,tq=Math.floor(t*3);
  const mcx=Math.floor((cam.x-FAR)/CS),mcy=Math.floor((cam.y-FAR)/CS),gw=Math.floor((cam.x+FAR)/CS)-mcx+1,gh=Math.floor((cam.y+FAR)/CS)-mcy+1;
  focus.x=cam.x;focus.y=cam.y;focus.r=FAR/CS+3;
  const grid=new Array(gw*gh).fill(null);
  for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const cx=mcx+i,cy=mcy+j;const dx=Math.max(0,Math.abs(cam.x-(cx+.5)*CS)-CS/2),dy=Math.max(0,Math.abs(cam.y-(cy+.5)*CS)-CS/2);if(dx*dx+dy*dy>FAR*FAR)continue;
    const k=ck(cx,cy),ch=chunks.get(k);if(ch)grid[j*gw+i]=ch;else if(!qset.has(k)){qset.add(k);queue.push([cx,cy]);}}
  const mcO=mcx+(OFF>>CSH),mrO=mcy+(OFF>>CSH);
  wkind.fill(0); // the water info, for the reflections (reflectFPV)
  // sky with clouds overhead
  const CHt=260;DL=daylight();WINA=abgr(WINDOW);emis.fill(0);
  const SKT=DL.top,SKH=DL.horizon,CW=DL.on?DL.clw:CLW,CS2=DL.on?DL.cls:CLS,FOGS=DL.on?abgr(DL.horizon):FOGC;SKY0=SKH;SKY1=SKT;
  for(let y=0;y<H;y++){const row=y*W;
    if(y>=hz){for(let x=0;x<W;x++){img32[row+x]=FOGS;zb[row+x]=1e9;}continue;}
    // the sky by the hour (render/daylight.ts): warmed near the horizon at dawn and dusk
    const dyp=hz-y,el=clamp(dyp/(H*.5),0,1),hor=DL.glowK>0?mix(SKH,DL.glow,DL.glowK*clamp(1-el*2.5,0,1)):SKH,skyc=abgr(mix(hor,SKT,el)),tc=(CHt-cam.z)*f/dyp,haze=clamp(tc/2600,0,1);
    for(let x=0;x<W;x++){const k=(x+.5-W/2)/f,wx=cam.x+(fx+rx*k)*tc+OFF,wy=cam.y+(fy+ry*k)*tc+OFF;
      const cv=CLOUD[(((((wy|0)+coy)>>2)&255)<<8)|((((wx|0)-cox)>>2)&255)]+BAY[(((wy|0)&3)<<2)|((wx|0)&3)]*22;
      let p=skyc;if(cv>114){p=abgr(cv>140?CW:CS2);if(haze>0)p=mixPix(p,skyc,haze);}else if(DL.on)p=skyBody(p,fx+rx*k,fy+ry*k,dyp/f);img32[row+x]=p;zb[row+x]=1e9;}}
  // terrain columns
  const sunR=(L3.x*rx+L3.y*ry)>0,fsd=.62+.42*Math.max(0,-(fx*L3.x+fy*L3.y)/LXY);
  for(let i=0;i<SIDEPAL.length;i++)FSIDE[i]=abgr(lightRGB(SIDEPAL[i],fsd));
  for(let x=0;x<W;x++){
    const k=(x+.5-W/2)/f,dx=fx+rx*k,dy=fy+ry*k;
    let tt=T0,yb=H,lgi=-1e9,lgj=-1e9,ch=null,lz=1e9;
    while(tt<FAR){
      const px=cam.x+dx*tt+OFF,py=cam.y+dy*tt+OFF,ix=px|0,iy=py|0,gi=(ix>>CSH)-mcO,gj=(iy>>CSH)-mrO;
      if(gi!==lgi||gj!==lgj){lgi=gi;lgj=gj;ch=(gi>=0&&gi<gw&&gj>=0&&gj<gh)?grid[gj*gw+gi]:null;}
      const step=tt<3.2?.03:tt*.0095;
      if(ch===null){tt+=step;continue;}
      const lx=ix&CM,ly=iy&CM,ci=(ly<<CSH)|lx,tp=ch.top[ci],sdc=ch.side[ci],near=tt<TREE_R&&!(sdc===10&&tt>HEDGE_R),bld=sdc>=8&&sdc<10&&tp>=0;
      let z,p,water=false,steep=false,smooth=false,fall=false,fgx=0,fgy=0,flo=0,fhi=0; // (fall…fhi: a near falls, its slope, foot and lip)
      if(tp<0||(near&&ch.gnd[ci]<0)){water=true;if(art.rules){const ph=wavePh(ch.wn[ci],t);z=waveZ(ph-Math.floor(ph),-Math.min(tp,ch.gnd[ci]),openK(ch.wf[ci]>>5));}else z=0;} // (the art rules: the sea stands up in waves)
      else if(bld&&tt<BUILD_R){z=ch.gnd[ci];p=FOUND;}
      else if(!near||bld){z=tp;p=ch.col[ci];}
      else{ // close range: smooth ground (continuous across chunk borders), dithered sub-cell colour, fine texture
        const fxr=px-ix,fyr=py-iy,g=ch.gnd,a=g[ci];
        const b=lx<CM?g[ci+1]:gndAt(ix+1-OFF,iy-OFF),c=ly<CM?g[ci+CS]:gndAt(ix-OFF,iy+1-OFF),d=(lx<CM&&ly<CM)?g[ci+CS+1]:gndAt(ix+1-OFF,iy+1-OFF);
        z=Math.max(0,a+(b-a)*fxr+(c-a)*fyr+(a-b-c+d)*fxr*fyr);smooth=true;
        fgx=(b-a)+(a-b-c+d)*fyr;fgy=(c-a)+(a-b-c+d)*fxr;steep=Math.hypot(fgx,fgy)>CLIFF_SLOPE&&ch.gnd[ci]>=0;flo=Math.min(a,b,c,d);fhi=Math.max(a,b,c,d);
        // (art rules: a steep face of fresh water is a falls only where its lip and its foot are both water, as the GL view
        // draws it; else rock, like a bank)
        if(steep&&sdc===11&&art.rules){const sd=[11,sideAt(ix+1-OFF,iy-OFF),sideAt(ix-OFF,iy+1-OFF),sideAt(ix+1-OFF,iy+1-OFF)],lv=[a,b,c,d];
          fall=lv.some((v,k)=>v===fhi&&sd[k]===11)&&lv.some((v,k)=>v===flo&&sd[k]===11);}
        let cj=ci,cc=ch;
        if(tt<40){const sx8=(px*6)|0,sy8=(py*6)|0,o=BAY[((sy8&3)<<2)|(sx8&3)]-.5,jx=fxr+o*.9,jy=fyr+o*.9;
          const nx=lx+(jx>=1?1:jx<0?-1:0),ny=ly+(jy>=1?1:jy<0?-1:0);
          if(nx>=0&&ny>=0&&nx<CS&&ny<CS)cj=(ny<<CSH)|nx;else{const q=chunkAt(ix-OFF+(nx-lx),iy-OFF+(ny-ly));if(q){cc=q;cj=((ny&CM)<<CSH)|(nx&CM);}}}
        p=cc.gcol[cj];if(!p||cc.gnd[cj]<0||(cc.side[cj]>=8&&cc.side[cj]<10))p=ch.gcol[ci]||ch.col[ci];
        if(tt<55){const sub=tt<9?16:8,hq=h32((px*sub)|0,(py*sub)|0,5);const kf=.9+hq*.1;p=mulPix(p,kf,kf,kf);}
        if(art.rules&&z<WET.HIGH&&tt<70){ // the beach after each wave (render/cpu/water.ts wetSand): the nearest sea square's waves
          let bd=99,wn=0,op=0;const F=WET.FIND,wx=ix-OFF,wy=iy-OFF;
          for(let dy=-F;dy<=F;dy++)for(let dx=-F;dx<=F;dx++){const q=chunkAt(wx+dx,wy+dy);if(!q)continue;const j=(((wy+dy)&CM)<<CSH)|((wx+dx)&CM);if(q.top[j]>=0)continue;
            const ox=dx+.5-fxr,oy=dy+.5-fyr,dd=ox*ox+oy*oy;if(dd<bd){bd=dd;wn=q.wn[j];op=q.wf[j]>>5;}}
          if(bd<99)p=wetSand(p,px-OFF,py-OFF,Math.max(Math.sqrt(bd)-.5,0),wn,op,t);}
      }
      if(water){
        const fw=ch.wf[ci],b=fw&7,hh=ch.wh[ci],depth=-Math.min(tp,ch.gnd[ci]);
        if(fw&16)p=RIVC[b];
        else if((fw>>5)>=5){p=WC[b];if(depth<.3)p=((hh+tq*53)&255)>90?FOAM:FOAM2;else if(depth<7.5&&(fw&8)){const ph=ch.wn[ci]+ring,fr=ph-Math.floor(ph);if(fr<.11-depth*.01)p=WLINE[b];}}
        else{p=CALM[b];if(depth<.22)p=CEDGE;}
        if(hh===255&&((t*1.7+(ix&15)*.7)%2.4)<.22)p=GLINT;
        const fres=clamp((tt-12)/180,0,.55);if(fres>0)p=mixPix(p,abgr(SKYH),fres);
      }
      let sy=Math.floor(hz+(cam.z-z)*f/tt);
      if(sy<yb){
        // fresh water by the art rules (render/cpu/water.ts): its colour by depth, streaks and foam dashes along the current
        pad.on=false;foam.on=false;
        if(art.rules&&water){ // the sea by the art rules (render/cpu/water.ts): depth and wave phase smooth across the square
          const fx=px-ix,fy=py-iy,wx=ix-OFF,wy=iy-OFF,W0=ch.wn[ci],D0=-ch.gnd[ci],nb=(dx,dy)=>{const q=chunkAt(wx+dx,wy+dy);if(!q)return null;const j=(((wy+dy)&CM)<<CSH)|((wx+dx)&CM);return q.gnd[j]<0?q:null;};
          const c1=nb(1,0),c2=nb(0,1),c3=nb(1,1),J=(dx,dy)=>((((wy+dy)&CM)<<CSH)|((wx+dx)&CM));
          const w1=c1?c1.wn[J(1,0)]:W0,w2=c2?c2.wn[J(0,1)]:W0,w3=c3?c3.wn[J(1,1)]:W0,d1=c1?-c1.gnd[J(1,0)]:0,d2=c2?-c2.gnd[J(0,1)]:0,d3=c3?-c3.gnd[J(1,1)]:0;
          const dep=(D0+(d1-D0)*fx)+((d2+(d3-d2)*fx)-(D0+(d1-D0)*fx))*fy,wn=(W0+(w1-W0)*fx)+((w2+(w3-w2)*fx)-(W0+(w1-W0)*fx))*fy;
          const O0=ch.wf[ci]>>5,so=(q,j)=>q&&q.top[j]<0&&q.side[j]!==11?q.wf[j]>>5:O0,o1=so(c1,J(1,0)),o2=so(c2,J(0,1)),o3=so(c3,J(1,1)); // (the swell's reach, the land's left out)
          p=seaRules(px-OFF,py-OFF,Math.max(dep,0),wn,(w1-W0)+(W0-w1-w2+w3)*fy,(w2-W0)+(W0-w1-w2+w3)*fx,(O0+(o1-O0)*fx)+((o2+(o3-o2)*fx)-(O0+(o1-O0)*fx))*fy,fallRes(tt),tt<30,RRX,RRY,t);
          const fr=clamp((tt-12)/180,0,.55);if(fr>0)p=mixPix(p,SKYHA,fr);}
        if(art.rules&&sdc===11&&!steep&&!water){p=freshRules(px-OFF,py-OFF,ch.wf[ci],ch.wh[ci],ch.wn[ci],BAY[((iy&3)<<2)|(ix&3)],fallRes(tt),t);
          const fr=clamp((tt-12)/180,0,.55);if(fr>0)p=mixPix(p,SKYHA,fr);}
        // the water's kind and level, for the reflections (render/perspcam.ts MIRROR)
        let wk=0,wlv=0;
        if(water)wk=-Math.min(tp,ch.gnd[ci])<.3||foam.on?0:MIRROR.SEA;
        else if(sdc===11&&!steep&&!(art.rules&&pad.on)){wk=ch.wh[ci]>=255?MIRROR.STILL:MIRROR.FLOW;wlv=tp;}
        const cv=CLOUD[((((iy+coy)>>2)&255)<<8)|(((ix-cox)>>2)&255)]+BAY[((iy&3)<<2)|(ix&3)]*22;
        if(cv>114)p=cv>140?mulPix(p,.72,.77,.85):mulPix(p,.86,.88,.92);
        const fg=tt>70?Math.pow((tt-70)/(FAR-70),1.25):0;if(fg>0)p=mixPix(p,FOGC,fg);
        if(sy<0)sy=0;
        if(steep&&!water&&fall){ // a falls by the art rules (render/cpu/water.ts): lanes along the world axis nearest the face
          const k=tt/f,res=fallRes(tt);fallLane(Math.abs(fgx)>Math.abs(fgy)?py-OFF:px-OFF,flo,fhi,res,t);
          for(let y=sy;y<yb;y++){let q=fallAt(cam.z-(y+.5-hz)*k);if(cv>114)q=cv>140?mulPix(q,.72,.77,.85):mulPix(q,.86,.88,.92);if(fg>0)q=mixPix(q,FOGC,fg);
            const i=y*W+x;img32[i]=q;zb[i]=tt;}}
        else if(steep&&!water){ // near rock face: strata by world height, so it looks the same from any distance
          const q0=FSIDE[art.rules&&sdc===11?1:STEEP_SIDE[ch.side[ci]]??1],off=((ix*7+iy*3)&3)*.25,k=tt/f;
          for(let y=sy;y<yb;y++){const t=(cam.z-(y+.5-hz)*k)/STRATA+off,bnd=Math.floor(t),kf=.92+h32(ix,iy*131+bnd,23)*.12;
            let q=mulPix(q0,kf,kf,kf);if(t-bnd<.1)q=mulPix(q,.82,.82,.88);if(cv>114)q=cv>140?mulPix(q,.72,.77,.85):mulPix(q,.86,.88,.92);if(fg>0)q=mixPix(q,FOGC,fg);
            const i=y*W+x;img32[i]=q;zb[i]=tt;}}
        else if(yb-sy>4&&!water&&!smooth&&z-lz>Math.max(.5,step*1.5)&&art.rules&&sdc===11){const k=tt/f;fallLane(px-OFF,lz,z,2,t); // a far falls, by the art rules
          for(let y=sy;y<yb;y++){const i=y*W+x;zb[i]=tt;if(y-sy<2){img32[i]=p;continue;}let q=fallAt(cam.z-(y+.5-hz)*k);if(cv>114)q=cv>140?mulPix(q,.72,.77,.85):mulPix(q,.86,.88,.92);if(fg>0)q=mixPix(q,FOGC,fg);img32[i]=q;}}
        else if(yb-sy>4&&!water&&!smooth&&z-lz>Math.max(.5,step*1.5)){let q=FSIDE[ch.side[ci]];if(cv>114)q=cv>140?mulPix(q,.72,.77,.85):mulPix(q,.86,.88,.92);if(fg>0)q=mixPix(q,FOGC,fg);
          const q2=mulPix(q,.88,.88,.92),stripe=(ix*7+iy*3)&3;for(let y=sy;y<yb;y++){const i=y*W+x;img32[i]=(y-sy)<2?p:((y+stripe)&7)===0?q2:q;zb[i]=tt;}}
        else for(let y=sy;y<yb;y++){const i=y*W+x;img32[i]=p;zb[i]=tt;if(wk){wkind[i]=wk;wlev[i]=wlv;}}
        yb=sy;if(yb<=0)break;
      }
      lz=z;tt+=step;
    }
  }
  // buildings within range, as textured 3D models (the most recently drawn kept: at least 220, more while more are in view)
  let bldSeen=0;const b0x=Math.floor((cam.x-BUILD_R)/CS),b1x=Math.floor((cam.x+BUILD_R)/CS),b0y=Math.floor((cam.y-BUILD_R)/CS),b1y=Math.floor((cam.y+BUILD_R)/CS);
  checkBuildings(); // (built by the other art rules: drop them)
  for(let cy=b0y;cy<=b1y;cy++)for(let cx=b0x;cx<=b1x;cx++){const ch=chunks.get(ck(cx,cy));if(!ch||!ch.bld.length)continue;const Bl=ch.bld;
    for(let i=0;i<Bl.length;i+=11){const ox=dX(Bl[i]-cam.x),oy=Bl[i+1]-cam.y,d=ox*fx+oy*fy;if(d<-14||d>BUILD_R)continue;if(Math.abs(ox*rx+oy*ry)>d*W/f+14)continue;
      if(cam.closeView&&d+Math.hypot(Bl[i+2],Bl[i+3])<cam.closeView.cut)continue; // wholly nearer than the close view's cut, like the trees
      const id=Bl[i+10]*7+Bl[i+8];let model=BLD.get(id);if(model){BLD.delete(id);BLD.set(id,model);}else{model=buildHouse(Array.from(Bl.subarray(i,i+11)));BLD.set(id,model);}bldSeen++; // most recently drawn last
      const wx=(Bl[i]|0)+OFF,wy=(Bl[i+1]|0)+OFF,cv=CLOUD[((((wy+coy)>>2)&255)<<8)|(((wx-cox)>>2)&255)],cl=cv>140?2:cv>114?1:0;
      for(const F of model)drawFace(F,cl);
      if(Bl[i+8]===4){const qs=millBlades(millInfo(Bl,i),clock.time,[]);qs.forEach((q,k)=>drawPoly(q.map((p,j)=>[p[0],p[1],p[2],k&1?[0,3,3,0][j]:[0,0,BLADE.w,BLADE.w][j],k&1?[0,0,8,8][j]:[0,BLADE.h,BLADE.h,0][j]]),k&1?STOCK:BLADE,1,null,cl));}}}
  for(let keep=Math.max(220,Math.ceil(bldSeen*1.3));BLD.size>keep;)BLD.delete(BLD.keys().next().value);
  // the player's settlement: banner and campfire
  const town=game.settlement;let fire=null;
  if(town){const x=town.cell[0]+.5,y=town.cell[1]+.5,ox=dX(x-cam.x),oy=y-cam.y,d=ox*fx+oy*fy;
    if(d>-10&&d<BUILD_R){const gz=groundAt(x,y)??0,fxw=x+FIRE_OFFSET[0],fyw=y+FIRE_OFFSET[1],gzF=groundAt(fxw,fyw)??gz;
      const wx=(x|0)+OFF,wy=(y|0)+OFF,cv=CLOUD[((((wy+coy)>>2)&255)<<8)|(((wx-cox)>>2)&255)],cl=cv>140?2:cv>114?1:0;
      for(const F of settlementFaces(x,y,gz,clock.time,gzF))drawPoly(F.pts,F.tex,faceLight(F.n[0],F.n[1],F.n[2]),F.dbl?null:F.n,cl);
      fire=[fxw,fyw,gzF];}}
  // buildings going up
  for(const st of constructionSites()){const ox=dX(st.x-cam.x),oy=st.y-cam.y,d=ox*fx+oy*fy;if(d<-14||d>FAR)continue;
    const wx=(st.x|0)+OFF,wy=(st.y|0)+OFF,cv=CLOUD[((((wy+coy)>>2)&255)<<8)|(((wx-cox)>>2)&255)],cl=cv>140?2:cv>114?1:0;
    for(const F of st.faces)drawPoly(F.pts,F.tex,1,F.dbl?null:F.n,cl);}
  // ships, with their wakes
  for(const sh of SHIPS){const ox=dX(sh.x-cam.x),oy=sh.y-cam.y,d=ox*fx+oy*fy;if(d<-10||d>FAR)continue;
    for(const q of shipPolys(sh))drawPoly(q.pts,q.tex,q.lf,q.dbl?null:q.n,0);
    for(const tp of sh.trail){const age=clock.time-tp.t;if(age>8)continue;const a=(1-age/8)*.8,spread=1.5+age*1.1,px=-Math.sin(tp.hd),py=Math.cos(tp.hd);
      for(const sd of[-1,1])for(let k=-1;k<=1;k++){const wx=dX(tp.x+px*spread*sd+Math.cos(tp.hd)*k*.6-cam.x),wy=tp.y+py*spread*sd+Math.sin(tp.hd)*k*.6-cam.y,dz=wx*fx+wy*fy;if(dz<.5)continue;
        const X=Math.round(W/2+(wx*rx+wy*ry)*f/dz),Y=Math.round(hz+cam.z*f/dz);if(X<0||Y<0||X>=W||Y>=H)continue;const i=Y*W+X;if(zb[i]<dz)continue;img32[i]=mixPix(img32[i],FOAM,a);}}}
  // sprites: trees and ground clutter, depth-tested
  const list=[],cut=Math.max(.6,cam.closeView?cam.closeView.cut:0);
  const c0x=Math.floor((cam.x-TREE_R)/CS),c1x=Math.floor((cam.x+TREE_R)/CS),c0y=Math.floor((cam.y-TREE_R)/CS),c1y=Math.floor((cam.y+TREE_R)/CS);
  for(let cy=c0y;cy<=c1y;cy++)for(let cx=c0x;cx<=c1x;cx++){const ch=chunks.get(ck(cx,cy));if(!ch)continue;const T=ch.trees;
    for(let i=0;i<T.length;i+=7){const ox=dX(T[i]-cam.x),oy=T[i+1]-cam.y,d=ox*fx+oy*fy;if(d<cut||d>=TREE_R)continue;const lat=ox*rx+oy*ry,sc=f/d,sx=W/2+lat*sc;
      const hs=T[i+4]*sc;if(sx<-hs||sx>W+hs)continue;list.push(d,sx,hz+(cam.z-T[i+2])*sc,hs,T[i+3],T[i+6],(T[i]*7+T[i+1]*13)&3,T[i],T[i+1]);}}
  const h0x=Math.floor((cam.x-HEDGE_R)/CS),h1x=Math.floor((cam.x+HEDGE_R)/CS),h0y=Math.floor((cam.y-HEDGE_R)/CS),h1y=Math.floor((cam.y+HEDGE_R)/CS);
  for(let cy=h0y;cy<=h1y;cy++)for(let cx=h0x;cx<=h1x;cx++){const ch=chunks.get(ck(cx,cy));if(!ch||!ch.hedge.length)continue;const Hg=ch.hedge;
    for(let i=0;i<Hg.length;i+=4){const ox=dX(Hg[i]-cam.x),oy=Hg[i+1]-cam.y,d=ox*fx+oy*fy;if(d<cut||d>=HEDGE_R)continue;const lat=ox*rx+oy*ry,sc=f/d,sx=W/2+lat*sc;if(sx<-30||sx>W+30)continue;
      const ht=1.7+Hg[i+3]*.18;list.push(d,sx,hz+(cam.z-Hg[i+2])*sc,ht*sc,200,0,Hg[i+3],Hg[i],Hg[i+1]);}}
  // plants by the water (world/chunk.ts plants)
  for(let cy=h0y;cy<=h1y;cy++)for(let cx=h0x;cx<=h1x;cx++){const ch=chunks.get(ck(cx,cy));if(!ch||!ch.plants.length)continue;const Pl=ch.plants;
    for(let i=0;i<Pl.length;i+=5){const ox=dX(Pl[i]-cam.x),oy=Pl[i+1]-cam.y,d=ox*fx+oy*fy;if(d<cut||d>=HEDGE_R)continue;const lat=ox*rx+oy*ry,sc=f/d,sx=W/2+lat*sc;if(sx<-20||sx>W+20)continue;
      list.push(d,sx,hz+(cam.z-Pl[i+2])*sc,Pl[i+3]*sc,400,0,Pl[i+4],Pl[i],Pl[i+1]);}}
  // grass tufts around the camera (first person) or around the close view's focus
  const CRr=17,CG=.8,det=cam.closeView,tx0=det?det.x:cam.x,ty0=det?det.y:cam.y,TR=det?det.r:CRr;
  if(TR>0)for(let gy=Math.floor((ty0-TR)/CG);gy<=Math.floor((ty0+TR)/CG);gy++)for(let gx=Math.floor((tx0-TR)/CG);gx<=Math.floor((tx0+TR)/CG);gx++){
    const hx=ringCell(gx,CG),hp=h32(hx,gy,70);if(hp>.42)continue;
    const wx=(gx+.1+.8*h32(hx,gy,71))*CG,wy=(gy+.1+.8*h32(hx,gy,72))*CG,ox=wx-cam.x,oy=wy-cam.y,d=ox*fx+oy*fy;if(d<1.1)continue;
    if(det?(wx-tx0)**2+(wy-ty0)**2>TR*TR:d>CRr)continue;
    const lat=ox*rx+oy*ry,sc=f/d,sx=W/2+lat*sc;if(sx<-20||sx>W+20)continue;
    const ix=Math.floor(wx),iy=Math.floor(wy),ch=chunkAt(ix,iy);if(!ch)continue;const ci=((iy&CM)<<CSH)|(ix&CM),sd=ch.side[ci],g=ch.gnd[ci];
    if(g<.15||sd===2||sd===4||sd===0||sd>=8||(sd===1&&g>40))continue; // no tufts on paths, snow, cliffs, buildings
    if(Math.hypot(gndAt(ix+1,iy)-g,gndAt(ix,iy+1)-g)>CLIFF_SLOPE)continue; // nor on ground drawn as rock
    let cls;if(sd===3){if(hp>.22||g<.5)continue;cls=3;}else{const q=ch.gcol[ci],r=q&255,gg=q>>8&255,bb=q>>16&255,L=(r+gg+bb)/3;if(r>gg+12&&bb>gg+18)cls=4;else{if(L>175||gg<r-14||(Math.max(r,gg,bb)-Math.min(r,gg,bb))<14)continue;cls=L<105?2:r>gg*.97?1:0;}}
    const z=groundAt(wx,wy);if(z===null)continue;const ht=cls===3?.7+h32(hx,gy,73)*.4:cls===4?.4:.28+h32(hx,gy,73)*.24;
    list.push(d,sx,hz+(cam.z-z)*sc,ht*sc,100+cls,0,(gx*3+gy)&3,wx,wy);}
  // people (render/people.ts), each with its own sprite (kind 500: index into PPL)
  PPL.length=0;{const det=cam.closeView;for(const p of peopleNear(det?det.x:cam.x,det?det.y:cam.y,det?90:70,t,fx,fy,rx,ry)){const ox=dX(p.x-cam.x),oy=p.y-cam.y,d=ox*fx+oy*fy;if(d<cut)continue;
    const lat=ox*rx+oy*ry,sc=f/d,sx=W/2+lat*sc;if(sx<-20||sx>W+20)continue;PPL.push(p.tex);list.push(d,sx,hz+(cam.z-p.z)*sc,(p.h??PERSON_H)*sc,500,0,PPL.length-1,p.x,p.y);}}
  // fires: your settlement's, and the lairs' (render/people.ts lairSights) with their smoke, seen from afar
  const sights=lairSights(cam.x,cam.y,clock.time),fires=fire?[fire,...sights.fires]:sights.fires;
  for(const fr of fires){const ox=dX(fr[0]-cam.x),oy=fr[1]-cam.y,d=ox*fx+oy*fy;if(d>.6){const sc=f/d;list.push(d,W/2+(ox*rx+oy*ry)*sc,hz+(cam.z-fr[2]-.05)*sc,.95*sc,300,0,Math.floor(clock.time*8)%3,fr[0],fr[1]);}}
  for(const p of sights.puffs){const ox=dX(p.x-cam.x),oy=p.y-cam.y,d=ox*fx+oy*fy;if(d<1)continue;const sc=f/d,sx=W/2+(ox*rx+oy*ry)*sc;if(sx<-60||sx>W+60)continue;
    PPL.push(p.tex);list.push(d,sx,hz+(cam.z-p.z)*sc,(p.h??1)*sc,500,0,PPL.length-1,p.x,p.y);}
  const n=list.length/9,ord=new Int32Array(n).map((_,i)=>i);ord.sort((a,b)=>list[b*9]-list[a*9]);
  for(const o of ord){const q=o*9,d=list[q],sx=list[q+1],by=list[q+2],hs=list[q+3],kind=list[q+4],col=list[q+5],vr=list[q+6]%3;
    const sp=farOf(kind===500?PPL[list[q+6]]:kind===400?plantSprite(list[q+6]>>2,list[q+6]&3):kind===300?flameSprite(list[q+6]):kind===200?hedgeSprite(list[q+6]):kind>=100?tuftSprite(kind-100,vr):treeSprite(kind,col,vr),hs),ws=hs*sp.w/sp.h,x0=sx-ws/2,y0=by-hs;
    const X0=Math.max(0,Math.ceil(x0)),X1=Math.min(W-1,Math.floor(x0+ws)),Y0=Math.max(0,Math.ceil(y0)),Y1=Math.min(H-1,Math.floor(by));if(X1<X0||Y1<Y0)continue;
    const fg=d>70?Math.pow((d-70)/(FAR-70),1.25):0,wx=(list[q+7]|0)+OFF,wy=(list[q+8]|0)+OFF,fade=(kind<100||kind===200)&&d<FADE1?clamp((d-FADE0)/(FADE1-FADE0),0,1):1;
    const cv=CLOUD[((((wy+coy)>>2)&255)<<8)|(((wx-cox)>>2)&255)],cl=cv>140?2:cv>114?1:0;
    for(let X=X0;X<=X1;X++){let u=((X-x0)/ws*sp.w)|0;if(u>=sp.w)u=sp.w-1;if(sunR&&kind!==500)u=sp.w-1-u;
      for(let Y=Y0;Y<=Y1;Y++){if(fade<1&&BAY[((Y&3)<<2)|(X&3)]>=fade)continue;const v=Math.min(sp.h-1,((Y-y0)/hs*sp.h)|0);let c=sp.px[v*sp.w+u];if(!c)continue;const i=Y*W+X;if(zb[i]<=d)continue;
        if(cl&&kind!==300)c=cl===2?mulPix(c,.72,.77,.85):mulPix(c,.86,.88,.92);if(fg>0)c=mixPix(c,FOGC,fg);img32[i]=c;zb[i]=d;emis[i]=kind===300?1:0;}}}
  if(DL.on&&(DL.desat>0||DL.tint[0]!==1||DL.tint[1]!==1||DL.tint[2]!==1))gradeFrame(); // (the hour's light: render/daylight.ts; by day nothing to do)
  reflectFPV(hz,f,t);
  if(overlay)blendOverlay(overlay);
  bctx.putImageData(img,0,0);
  vctx.imageSmoothingEnabled=false;vctx.drawImage(buf,0,0,W,H,0,0,W*S,H*S);
}
