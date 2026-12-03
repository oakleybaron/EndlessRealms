// world/settlements.ts — Villages, farms, cabins and the roads that join neighbouring settlements.
// Each 250-unit grid cell may hold a settlement. Its anchor (where the cell puts it, from the land alone) decides
// whether it exists and where roads between settlements run, so roads far away never need the water simulation.
// The settlement itself is then sited near its anchor, drawn to rivers and lakes but never on them, and a short
// spur road joins it to its anchor.
import {TAU,clamp} from '../core/math';
import {h32,vn} from '../core/noise';
import {gMM,gPM,height,tempAt} from './terrain';
import {waterAt,waterDist} from './water';

const SG=250,SETS=new Map(),ANCH=new Map();
/** how far from its anchor a settlement may be sited, and how far from that centre its houses and windmill reach */
export const SITE_R=110,SPREAD=90;
/** settlements stay this far from the nearest river or lake cell, and prefer to sit within REACH_W of it */
const CLEAR_V=40,CLEAR_F=24,REACH_W=70;
const landOk=(x,y)=>{const h=height(x,y);if(!(h>1.6&&h<19&&gMM<.12&&gPM<.3))return null;
  const sl=Math.abs(height(x+14,y)-h)+Math.abs(height(x,y+14)-h)+Math.abs(height(x-14,y)-h)+Math.abs(height(x,y-14)-h);return sl<10?h:null;};
/** whether two buildings' footprints (rotated rectangles of half sizes a × b; a windmill is a × a) come closer than
 *  FREE units: separating axes */
const FREE=.8;
function overlaps(A,B){
  const cs=h=>{const c=Math.cos(h.rot),s=Math.sin(h.rot),a=h.a+FREE/2,b=(h.kind===4?h.a:h.b)+FREE/2;return[[a,b],[-a,b],[-a,-b],[a,-b]].map(([u,v])=>[h.x+u*c-v*s,h.y+u*s+v*c]);};
  const ca=cs(A),cb=cs(B);
  for(const R of[A,B])for(const t of[R.rot,R.rot+Math.PI/2]){const ax=Math.cos(t),ay=Math.sin(t),pa=ca.map(p=>p[0]*ax+p[1]*ay),pb=cb.map(p=>p[0]*ax+p[1]*ay);
    if(Math.max(...pa)<Math.min(...pb)||Math.max(...pb)<Math.min(...pa))return false;}
  return true;}
/** a spot is dry if neither water nor a cut river bank is there */
const dry=(x,y,h)=>{const w=waterAt(x,y,h);return!w||(!w.wet&&w.ground>h-.3&&w.bank>2);};
/** the anchor of grid cell (gx, gy), or null: decided by the land alone */
function anchor(gx,gy){
  const key=gx*100003+gy;if(ANCH.has(key))return ANCH.get(key);let a=null;
  if(h32(gx,gy,31)<.66){const x=(gx+.2+.6*h32(gx,gy,32))*SG,y=(gy+.2+.6*h32(gx,gy,33))*SG,h=landOk(x,y);
    if(h!==null){const big=h32(gx,gy,34);a={x,y,h,id:(gx*7919+gy*104729)|0,village:big>.62,big};}}
  ANCH.set(key,a);return a;}
function settlement(gx,gy){
  const key=gx*100003+gy;if(SETS.has(key))return SETS.get(key);
  const an=anchor(gx,gy);let st=null;
  if(an){
    const{big,village}=an,n=village?8+((big*97)|0)%8:2+((big*53)|0)%3,clear=village?CLEAR_V:CLEAR_F;
    // candidate centres: the anchor, then rings around it; the best is the closest to the water that keeps its
    // distance (else the anchor itself, else any dry one), and all its houses must stand on dry land
    const cands=[[an.x,an.y]];
    for(let r=1;r<=3;r++)for(let q=0;q<6;q++){const t=(q+h32(gx,gy,90+r))*TAU/6,rr=SITE_R*r/3;cands.push([an.x+Math.cos(t)*rr,an.y+Math.sin(t)*rr]);}
    const scored=[];
    for(let i=0;i<cands.length;i++){const[x,y]=cands[i],h=i?landOk(x,y):an.h;if(h===null)continue;const d=waterDist(x,y);if(d<clear)continue;
      scored.push([d<clear+REACH_W?Math.abs(d-clear-12):1e3+i,x,y,h]);}
    scored.sort((a,b)=>a[0]-b[0]);
    for(const[,x,y,h]of scored){st=build(gx,gy,an,x,y,h,n,village);if(st)break;}
  }
  SETS.set(key,st);return st;
}
/** a settlement centred on (x, y), or null if a house would stand in water */
function build(gx,gy,an,x,y,h,n,village){
  const st={x,y,h,ax:an.x,ay:an.y,a:h32(gx,gy,35)*Math.PI,n,village,rf:village?58+h32(gx,gy,36)*18:36+h32(gx,gy,36)*18,rc:village?24:9,id:an.id,houses:[]};
  const ca=Math.cos(st.a),sa=Math.sin(st.a),cold=tempAt(x,y)-h/230<.3;
  const roofs=village?[0xa84a32,0xb65a38,0x9c4430,0xa85a3c,0x7c5a3e,0x5b5e68]:[0xb08f52,0xb08f52,0x9a4e36,0x7c5a3e],walls=[0xdcd5c2,0xdcd5c2,0xe9e5da,0xb7a07c,0xa3a096];
  // the church and its bell tower stand on the square first; houses line the street and skip any spot that would
  // overlap something already placed; the barn and the windmill keep clear the same way
  if(village){st.houses.push({x,y,a:4.6,b:2.4,rot:st.a+Math.PI/2,roof:0x5b5e68,wall:0x9d9a90,h,kind:1});
    st.houses.push({x:x+Math.cos(st.a+Math.PI/2)*4.8,y:y+Math.sin(st.a+Math.PI/2)*4.8,a:1.6,b:1.6,rot:st.a,roof:0x5b5e68,wall:0x9d9a90,h,kind:2});}
  const place=hs=>{if(st.houses.some(o=>overlaps(o,hs)))return false;st.houses.push(hs);return true;};
  for(let k=0;k<n;k++){
    const q=h32(k,st.id,40),side=k&1?1:-1,along=(Math.floor(k/2)-(n-1)/4)*9+(q-.5)*3,off=side*(5.5+h32(k,st.id,41)*2.5);
    const lx=along,ly=off+(village?0:(q-.5)*10);
    const hx=x+lx*ca-ly*sa,hy=y+lx*sa+ly*ca,hh=height(hx,hy);if(!dry(hx,hy,hh))return null;
    place({x:hx,y:hy,a:2.4+q*1.6,b:1.7+h32(k,st.id,42)*.8,rot:st.a+(h32(k,st.id,43)<.25?Math.PI/2:0),roof:roofs[(h32(k,st.id,44)*roofs.length)|0],wall:walls[(h32(k,st.id,45)*walls.length)|0],h:Math.max(1,hh),kind:0});
  }
  if(!village){ // a barn beside the farmhouse
    const bx=x+ca*14-sa*(h32(gx,gy,37)<.5?9:-9),by=y+sa*14+ca*(h32(gx,gy,37)<.5?9:-9),bh=height(bx,by);
    if(bh>1&&dry(bx,by,bh))place({x:bx,y:by,a:4.3,b:2.9,rot:st.a,roof:h32(gx,gy,38)<.5?0xb08f52:0x7c5a3e,wall:h32(gx,gy,39)<.6?0x8a4a32:0x9a7a52,h:bh,kind:3});}
  if(village||h32(gx,gy,40)<.5){ // a windmill out among the fields
    for(let tries=0;tries<6;tries++){const an2=h32(gx,gy,41+tries)*TAU,rr=st.rf*(.55+.2*h32(gx,gy,48+tries)),wx=x+Math.cos(an2)*rr,wy=y+Math.sin(an2)*rr,wh=height(wx,wy);
      if(wh>1.2&&gMM<.2&&dry(wx,wy,wh)&&place({x:wx,y:wy,a:2,b:2,rot:h32(gx,gy,47)*TAU,roof:h32(gx,gy,46)<.5?0xb08f52:0x6e5440,wall:h32(gx,gy,45)<.7?0xe6e0d0:0xa3a096,h:wh,kind:4}))break;}}
  if(cold)for(const hs of st.houses)hs.snow=1;
  return st;
}
export const CG=340,CABS=new Map();
export function cabin(gx,gy){const key=gx*100003+gy;if(CABS.has(key))return CABS.get(key);let c=null;
  if(h32(gx,gy,51)<.45){const x=(gx+.2+.6*h32(gx,gy,52))*CG,y=(gy+.2+.6*h32(gx,gy,53))*CG,h=height(x,y);
    if(h>24&&h<50&&gMM>.2&&dry(x,y,h)){const sl=Math.abs(height(x+5,y)-h)+Math.abs(height(x,y+5)-h);if(sl<4)c={x,y,h,a:2.6,b:2,rot:h32(gx,gy,54)*Math.PI,roof:0x8a6a48,wall:0x9a7652,kind:0,snow:tempAt(x,y)-h/230<.3?1:0};}}
  CABS.set(key,c);return c;}
/** settlements whose footprint may reach a rectangle. Only anchors within SITE_R + SPREAD of it are sited, so this
 *  reads water at most SITE_R + SPREAD + SITE_R + SPREAD + water.ts REACH from the rectangle (stream.ts GEN_REACH) */
export function nearSettlements(x0,y0,x1,y1){const out=[],R=SPREAD+SITE_R;
  for(let gy=Math.floor((y0-R)/SG);gy<=Math.floor((y1+R)/SG);gy++)for(let gx=Math.floor((x0-R)/SG);gx<=Math.floor((x1+R)/SG);gx++){
    const a=anchor(gx,gy);if(!a||a.x<x0-R||a.x>x1+R||a.y<y0-R||a.y>y1+R)continue;
    const st=settlement(gx,gy);if(st&&st.x+st.rf+8>x0&&st.x-st.rf-8<x1&&st.y+st.rf+8>y0&&st.y-st.rf-8<y1)out.push(st);}
  return out;}
export function settledAt(list,x,y){for(const st of list){const d=Math.hypot(x-st.x,y-st.y);if(d<st.rc)return[2,st];if(d<st.rf*(.82+.36*vn(x*.03+st.id%97,y*.03)))return[1,st];}return null;}
const ROADS=new Map();
/** longest stretch of water a road may bridge; a road that would need more stops at both shores */
export const MAX_BRIDGE=24;
/** the road between two anchors as a polyline [x,y,…]: a wavy line */
function roadBetween(A,B){
  const key=A.id<B.id?A.id+'_'+B.id:B.id+'_'+A.id;if(ROADS.has(key))return ROADS.get(key);
  const dx=B.x-A.x,dy=B.y-A.y,L=Math.hypot(dx,dy),nx=-dy/L,ny=dx/L,amp=L*.13,sd=(A.id^B.id)&1023,pts=[];
  const NS=Math.max(16,Math.round(L/14));for(let i=0;i<=NS;i++){const t=i/NS,o=((vn(sd+t*2.6,sd*.37)-.5)*2*amp+(vn(sd*.11,t*7.3)-.5)*8)*Math.sin(Math.PI*t);pts.push(A.x+dx*t+nx*o,A.y+dy*t+ny*o);}
  ROADS.set(key,pts);return pts;}
/** a settlement's spur: from its anchor to its centre, gently bent */
function spur(st){const dx=st.x-st.ax,dy=st.y-st.ay,L=Math.hypot(dx,dy);if(L<1)return null;const pts=[],NS=Math.max(2,Math.round(L/14)),b=(h32(st.id,5,91)-.5)*L*.25;
  for(let i=0;i<=NS;i++){const t=i/NS,o=b*Math.sin(Math.PI*t);pts.push(st.ax+dx*t-dy/L*o,st.ay+dy*t+dx/L*o);}return pts;}
/** the pieces of polyline pts within the rectangle (plus 3), as flat segments, minus water crossings longer than
 *  a bridge. Water is sampled along the road a unit at a time, only near the rectangle: a crossing that reaches the
 *  rectangle and runs past the sampled stretch is longer than a bridge anyway, so every chunk decides alike. */
function clipRoad(pts,x0,y0,x1,y1,out){
  const M=3+MAX_BRIDGE+6,inR=(x,y,m)=>x>x0-m&&x<x1+m&&y>y0-m&&y<y1+m;
  for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],bx=pts[i+2],by=pts[i+3];
    if(Math.max(ax,bx)+M<x0||Math.min(ax,bx)-M>x1||Math.max(ay,by)+M<y0||Math.min(ay,by)-M>y1)continue;
    // walk this segment and its neighbours' stretch within M: wet runs (sea or fresh water)
    const sl=Math.hypot(bx-ax,by-ay),n=Math.max(1,Math.ceil(sl));
    for(let j=0;j<n;j++){const f0=j/n,f1=(j+1)/n,px=ax+(bx-ax)*f0,py=ay+(by-ay)*f0,qx=ax+(bx-ax)*f1,qy=ay+(by-ay)*f1;
      if(!inR(px,py,3)&&!inR(qx,qy,3))continue;
      if(wetAt(px,py)&&longRun(pts,i,f0*sl,sl,x0,y0,x1,y1,M))continue;
      out.push(px,py,qx,qy);}}
}
const wetAt=(x,y)=>{const h=height(x,y);if(h<0)return true;const w=waterAt(x,y,h);return!!(w&&w.wet);};
/** whether the wet run through arc position s of segment i is longer than a bridge (looking at most M past the rectangle) */
function longRun(pts,i,s,sl,x0,y0,x1,y1,M){
  let len=0;const inR=(x,y)=>x>x0-M&&x<x1+M&&y>y0-M&&y<y1+M;
  for(const dir of[-1,1]){let k=i,pos=s;
    for(;;){const ax=pts[k],ay=pts[k+1],bx=pts[k+2],by=pts[k+3],L=Math.hypot(bx-ax,by-ay);pos+=dir;
      if(pos<0){k-=2;if(k<0)break;pos+=Math.hypot(pts[k+2]-pts[k],pts[k+3]-pts[k+1]);continue;}
      if(pos>L){pos-=L;k+=2;if(k+3>=pts.length)break;continue;}
      const x=ax+(bx-ax)*pos/L,y=ay+(by-ay)*pos/L;if(!inR(x,y))return true;if(!wetAt(x,y))break;len++;if(len>MAX_BRIDGE)return true;}}
  void sl;return false;
}
const NEIGH=new Map();
function nearest2(gx,gy){const key=gx*100003+gy;if(NEIGH.has(key))return NEIGH.get(key);const A=anchor(gx,gy),c=[];
  if(A)for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){if(!i&&!j)continue;const B=anchor(gx+i,gy+j);if(!B)continue;const d=Math.hypot(B.x-A.x,B.y-A.y);if(d<950)c.push([d,gx+i,gy+j]);}
  c.sort((a,b)=>a[0]-b[0]);const r=c.slice(0,2);NEIGH.set(key,r);return r;}
/** road segments [ax,ay,bx,by,…] near a rectangle: roads between settlement anchors and the spurs into settlements */
export function roadsNear(x0,y0,x1,y1){
  const out=[],M=950,seen=new Set();
  for(let gy=Math.floor((y0-M)/SG);gy<=Math.floor((y1+M)/SG);gy++)for(let gx=Math.floor((x0-M)/SG);gx<=Math.floor((x1+M)/SG);gx++){
    const A=anchor(gx,gy);if(!A)continue;
    for(const[,bx,by]of nearest2(gx,gy)){const B=anchor(bx,by),key=A.id<B.id?A.id+'_'+B.id:B.id+'_'+A.id;if(seen.has(key))continue;seen.add(key);
      const L=Math.hypot(B.x-A.x,B.y-A.y);
      if(Math.min(A.x,B.x)-L*.2>x1||Math.max(A.x,B.x)+L*.2<x0||Math.min(A.y,B.y)-L*.2>y1||Math.max(A.y,B.y)+L*.2<y0)continue;
      clipRoad(roadBetween(A,B),x0,y0,x1,y1,out);}}
  for(const st of nearSettlements(x0,y0,x1,y1)){if(!roadOf(st))continue;const sp=spur(st);if(sp)clipRoad(sp,x0,y0,x1,y1,out);}
  return out;}
/** whether a settlement's anchor has a road to it (so it gets a spur) */
function roadOf(st){const gx=Math.floor(st.ax/SG),gy=Math.floor(st.ay/SG);return nearest2(gx,gy).length>0;}
export function roadDist(seg,x,y){let best=99;for(let i=0;i<seg.length;i+=4){const ax=seg[i],ay=seg[i+1],vx=seg[i+2]-ax,vy=seg[i+3]-ay,L2=vx*vx+vy*vy||1,t=clamp(((x-ax)*vx+(y-ay)*vy)/L2,0,1),d=Math.hypot(x-ax-vx*t,y-ay-vy*t);if(d<best)best=d;}return best;}
export function findSet(wantVillage,from){for(let r=0;r<40;r++)for(let gy=-r;gy<=r;gy++)for(let gx=-r;gx<=r;gx++){if(Math.max(Math.abs(gx),Math.abs(gy))!==r)continue;const st=settlement(gx+from,gy);if(st&&st.village===wantVillage)return[st.x,st.y,st.n];}return null;}
