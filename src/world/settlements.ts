// world/settlements.ts — Villages, farms, cabins and the roads that join neighbouring settlements.
// Each 250-unit grid cell (256 on a globe, world/shape.ts gridOf) may hold a settlement. Its anchor (where the cell puts it, from the land alone) decides
// whether it exists and where roads between settlements run, so roads far away never need the water simulation.
// The settlement itself is then sited near its anchor, drawn to rivers and lakes but never on them, and a short
// spur road (part of its plan) joins it to its anchor.
import {TAU,clamp} from '../core/math';
import {h32,vn} from '../core/noise';
import {gMM,gPM,height,tempAt} from './terrain';
import {waterAt,waterDist} from './water';
import {planSettlement,placeMill,dry,lineDist} from './plan';
import {gridOf,ringCell,fq,isGlobe,GLOBE,wrapI} from './shape';

/** the anchor grid (250 units; on a globe 256, which goes round a whole number of times). Cells are hashed round the
 *  world (ringCell), so a settlement one lap over is the same settlement */
const sg=()=>gridOf(250),SETS=new Map(),ANCH=new Map();
/** towns are generated only where the build allows them (the showcase, until they're approved for the game) */
declare const __TOWNS__:boolean;
/** how far from its anchor a settlement may be sited, and how far from that centre its buildings and fields reach
 *  (the biggest tier's) */
export const SITE_R=110,SPREAD=__TOWNS__?200:140;
/** settlement sizes, proportionate to the people they hold (docs/DESIGN.md, scale; about five to a house): the share of
 *  anchors, houses, how far buildings may reach from the centre, fields (radius = base + per house), and how far
 *  apart anchors keep from anchors of the same tier or weaker (a stronger anchor suppresses a weaker one); a town
 *  keeps farmsteads and hamlets only out of its own fields (room), so they gather round it */
export type Tier='farm'|'hamlet'|'village'|'town';

export const TIERS:Record<Tier,{rank:number,above:number,houses:[number,number],min:number,reach:number,field:[number,number],apart:number,room?:number}>={
  farm:{rank:0,above:0,houses:[2,4],min:1,reach:60,field:[36,4],apart:170},
  hamlet:{rank:1,above:.5,houses:[5,10],min:4,reach:84,field:[38,1.8],apart:260},
  village:{rank:2,above:.86,houses:[25,45],min:18,reach:140,field:[50,1.45],apart:560},
  town:{rank:3,above:.955,houses:[140,220],min:80,reach:SPREAD,field:[95,.28],apart:950,room:380},
};
/** settlements stay this far from the nearest river or lake cell, and prefer to sit within REACH_W of it */
const CLEAR_V=40,CLEAR_F=24,REACH_W=70;
const landOk=(x,y)=>{const h=height(x,y);if(!(h>1.6&&h<19&&gMM<.12&&gPM<.3))return null;
  const sl=Math.abs(height(x+14,y)-h)+Math.abs(height(x,y+14)-h)+Math.abs(height(x-14,y)-h)+Math.abs(height(x,y-14)-h);return sl<10?h:null;};
const RAW=new Map();
/** where grid cell (gx, gy) would put a settlement and of which tier, from the land alone */
function rawAnchor(gx,gy){
  const key=gx*100003+gy;if(RAW.has(key))return RAW.get(key);let a=null;
  const hx=ringCell(gx,sg());
  if(h32(hx,gy,31)<.66){const x=(gx+.2+.6*h32(hx,gy,32))*sg(),y=(gy+.2+.6*h32(hx,gy,33))*sg(),h=landOk(x,y);
    if(h!==null){const big=h32(hx,gy,34),tier:Tier=__TOWNS__&&big>TIERS.town.above?'town':big>TIERS.village.above?'village':big>TIERS.hamlet.above?'hamlet':'farm';
      a={x,y,h,id:(hx*7919+gy*104729)|0,tier,village:tier!=='farm',big,gx,gy};}}
  RAW.set(key,a);return a;}
/** whether anchor A outranks anchor B: higher tier, then the higher draw, then the cell (a strict order, so the
 *  stronger of two never depends on the weaker) */
const outranks=(A,B)=>TIERS[A.tier].rank!==TIERS[B.tier].rank?TIERS[A.tier].rank>TIERS[B.tier].rank:A.big!==B.big?A.big>B.big:A.id>B.id;
/** the anchor of grid cell (gx, gy), or null: decided by the land alone. An anchor too near a stronger one (closer
 *  than the stronger tier's spacing) gives way, so big villages have room round them */
function anchor(gx,gy){
  const key=gx*100003+gy;if(ANCH.has(key))return ANCH.get(key);let a=rawAnchor(gx,gy);
  if(a){const M=Math.ceil(Math.max(...Object.values(TIERS).map(t=>t.apart))/sg())+1;
    search:for(let j=-M;j<=M;j++)for(let i=-M;i<=M;i++){if(!i&&!j)continue;const B=rawAnchor(gx+i,gy+j);
      const keep=TIERS[a.tier].rank<TIERS.village.rank?TIERS[B?.tier as Tier]?.room??TIERS[B?.tier as Tier]?.apart:TIERS[B?.tier as Tier]?.apart;
      if(B&&outranks(B,a)&&Math.hypot(B.x-a.x,B.y-a.y)<keep!){a=null;break search;}}}
  ANCH.set(key,a);return a;}
/** the settlements that outrank an anchor and could reach its site (already settled: they never depend on it) */
function stronger(an){const out=[],M=Math.ceil((SITE_R*2+SPREAD*2)/sg())+1,gx=an.gx,gy=an.gy;
  for(let j=-M;j<=M;j++)for(let i=-M;i<=M;i++){if(!i&&!j)continue;const B=anchor(gx+i,gy+j);if(B&&outranks(B,an)&&Math.hypot(B.x-an.x,B.y-an.y)<SITE_R*2+TIERS[B.tier].reach+TIERS[an.tier].reach+20){const st=settlement(gx+i,gy+j);if(st)out.push(st);}}
  return out;}
/** the settlement of grid cell (gx, gy), or null. Sited near its anchor (closest to water while keeping clear of
 *  it), then laid out by world/plan.ts; a site whose plan comes out too small is passed over for the next */
function settlement(gx,gy){
  const key=gx*100003+gy;if(SETS.has(key))return SETS.get(key);
  const an=anchor(gx,gy);let st=null;
  if(an){const hx=ringCell(gx,sg());
    const{big,village}=an,T=TIERS[an.tier as Tier],n=T.houses[0]+((big*9973)|0)%(T.houses[1]-T.houses[0]+1),clear=village?CLEAR_V:CLEAR_F;
    // keep clear of the buildings of every stronger settlement nearby
    const near=stronger(an),free=(x,y)=>near.every(o=>Math.hypot(o.x-x,o.y-y)>TIERS[o.tier as Tier].reach+T.reach+20);
    const cands=[[an.x,an.y]];
    for(let r=1;r<=3;r++)for(let q=0;q<6;q++){const t=(q+h32(hx,gy,90+r))*TAU/6,rr=SITE_R*r/3;cands.push([an.x+Math.cos(t)*rr,an.y+Math.sin(t)*rr]);}
    const scored=[];
    for(let i=0;i<cands.length;i++){const[x,y]=cands[i],h=i?landOk(x,y):an.h;if(h===null||!free(x,y))continue;const d=waterDist(x,y);if(d<clear)continue;
      scored.push([d<clear+REACH_W?Math.abs(d-clear-12):1e3+i,x,y,h]);}
    scored.sort((a,b)=>a[0]-b[0]);
    const roads=roadLines(an.x,an.y,SITE_R+SPREAD),linked=nearest2(gx,gy).some(([,bx,by])=>!!roadBetween(an,anchor(bx,by)));
    // a village that can't find room for its houses settles for a hamlet
    tiers:for(const tier of(an.tier==='town'?['town','village','hamlet']:an.tier==='village'?['village','hamlet']:[an.tier]) as Tier[])for(const[,x,y,h]of scored.slice(0,4)){
      const T=TIERS[tier],houses=tier===an.tier?n:T.houses[1];
      const site={x,y,h,id:an.id,village,tier,houses,cold:tempAt(x,y)-h/230<.3,from:(Math.hypot(x-an.x,y-an.y)>1?[an.x,an.y]:null) as [number,number]|null,roads,linked};
      const p=planSettlement(site,T.reach);if((tier==='town'?p.buildings.filter(b=>b.kind===0).length:p.buildings.length)<T.min)continue; // a town counts its houses, not its stalls
      const sq=p.square,cx=sq?sq.x:x,cy=sq?sq.y:y,rf=T.field[0]+T.field[1]*p.buildings.length+h32(hx,gy,36)*12;
      if(tier!=='farm'||h32(hx,gy,37)<.3)placeMill(p,cx,cy,rf,an.id,hx,gy,roads);
      // how far it reaches: its fields, or its furthest building or street if those go further (chunks look this far)
      const ext=Math.max(rf*1.2,...p.buildings.map(b=>Math.hypot(b.x-cx,b.y-cy)+Math.hypot(b.a,b.b)),...p.streets.flatMap(l=>l.filter((_,i)=>!(i&1)).map((lx,i)=>Math.hypot(lx-cx,l[i*2+1]-cy))))+8;
      st={x:cx,y:cy,h,ax:an.x,ay:an.y,a:p.a,village,tier,rf,ext,id:an.id,houses:p.buildings,streets:p.streets,spur:p.spur,fronts:p.fronts,joins:p.joins,paved:p.paved,square:sq,yards:p.yards,n:p.buildings.length};
      break tiers;}
  }
  SETS.set(key,st);return st;
}
/** roads between settlement anchors passing within r of (x, y), as polylines */
function roadLines(x,y,r){
  const out=[],seen=new Set(),M=950+r;
  for(let gy=Math.floor((y-M)/sg());gy<=Math.floor((y+M)/sg());gy++)for(let gx=Math.floor((x-M)/sg());gx<=Math.floor((x+M)/sg());gx++){
    const A=anchor(gx,gy);if(!A)continue;
    for(const[,bx,by]of nearest2(gx,gy)){const B=anchor(bx,by),key=A.id<B.id?A.id+'_'+B.id:B.id+'_'+A.id;if(seen.has(key))continue;seen.add(key);
      const p=roadBetween(A,B);if(p&&lineDist(p,x,y)<r)out.push(p);}}
  return out;}
/** the grid of hill cabins (340 units; 320 on a globe) */
export const cabinGrid=()=>gridOf(340);
const CABS=new Map();
export function cabin(gx,gy){const key=gx*100003+gy;if(CABS.has(key))return CABS.get(key);let c=null;const CG=cabinGrid(),hx=ringCell(gx,CG);
  if(h32(hx,gy,51)<.45){const x=(gx+.2+.6*h32(hx,gy,52))*CG,y=(gy+.2+.6*h32(hx,gy,53))*CG,h=height(x,y);
    if(h>24&&h<50&&gMM>.2&&dry(x,y,h)){const sl=Math.abs(height(x+5,y)-h)+Math.abs(height(x,y+5)-h);if(sl<4)c={x,y,h,a:2.6,b:2,rot:h32(hx,gy,54)*Math.PI,roof:0x8a6a48,wall:0x9a7652,kind:0,snow:tempAt(x,y)-h/230<.3?1:0};}}
  CABS.set(key,c);return c;}
/** settlements whose footprint may reach a rectangle. Only anchors within SITE_R + SPREAD of it are sited, so this
 *  reads water at most SITE_R + SPREAD + SITE_R + SPREAD + water.ts REACH from the rectangle (stream.ts GEN_REACH) */
export function nearSettlements(x0,y0,x1,y1){const out=[],R=SPREAD+SITE_R+30;
  for(let gy=Math.floor((y0-R)/sg());gy<=Math.floor((y1+R)/sg());gy++)for(let gx=Math.floor((x0-R)/sg());gx<=Math.floor((x1+R)/sg());gx++){
    const a=anchor(gx,gy);if(!a||a.x<x0-R||a.x>x1+R||a.y<y0-R||a.y>y1+R)continue;
    const st=settlement(gx,gy);if(st&&st.x+st.ext>x0&&st.x-st.ext<x1&&st.y+st.ext>y0&&st.y-st.ext<y1)out.push(st);}
  return out;}
/** what a settlement makes of a point: [2, st, false] on its square, [2, st, true] in a garden or yard around its
 *  buildings, [1, st] in its fields; null outside every settlement in the list */
export function settledAt(list,x,y){
  for(const st of list){const d=Math.hypot(x-st.x,y-st.y);if(d>st.rf*1.2+8)continue;
    const sq=st.square;if(sq&&Math.hypot(x-sq.x,y-sq.y)<sq.r)return[2,st,false];
    const Y=st.yards;for(let i=0;i<Y.length;i+=3)if(Math.hypot(x-Y[i],y-Y[i+1])<Y[i+2])return[2,st,true];
    if(d<st.rf*(.82+.36*vn(x*fq(.03)+st.id%97,y*.03)))return[1,st];}
  return null;}
const ROADS=new Map();
/** longest stretch of water a road may bridge; a road that would need more stops at both shores */
export const MAX_BRIDGE=24;
/** the road between two anchors as a polyline [x,y,…], or null when there's no way over land: found over the
 *  land itself (ROUTE), so it follows valleys and gentle ground, goes round hills and takes a pass only when there's
 *  no lower way, crosses rivers where they're narrow (bridges, MAX_BRIDGE) and never the sea. The same for every
 *  chunk and thread: it depends on the two anchors and the height of the land alone. */
function roadBetween(A,B){
  const key=(A.id<B.id?A.id+'_'+B.id:B.id+'_'+A.id)+(isGlobe()?'@'+Math.min(A.gx,B.gx):''); // a globe's ids repeat each lap
  if(ROADS.has(key))return ROADS.get(key);
  const pts=A.id<B.id?route(A,B):route(B,A); // the same either way round
  ROADS.set(key,pts);return pts;}
/** road finding: grid size, how far the search may stray from the straight line (at least, and as a share of the
 *  distance), what climbing costs (per unit of slope, and extra past a grade of STEEP), what height itself costs
 *  past HIGH, and how much the land's grain wobbles the way on the flat */
export const ROUTE={G:8,STRAY:110,STRAY_K:.35,CLIMB:7,STEEP:.14,STEEP_K:70,HIGH:28,HIGH_K:.025,GRAIN:.18};
function route(A,B){
  const{G,STRAY,STRAY_K,CLIMB,STEEP,STEEP_K,HIGH,HIGH_K,GRAIN}=ROUTE,L=Math.hypot(B.x-A.x,B.y-A.y),m=Math.max(STRAY,L*STRAY_K);
  const x0=Math.min(A.x,B.x)-m,y0=Math.min(A.y,B.y)-m,W=Math.ceil((Math.abs(B.x-A.x)+2*m)/G)+1,H=Math.ceil((Math.abs(B.y-A.y)+2*m)/G)+1,N=W*H;
  const hc=new Float32Array(N).fill(NaN),hAt=(i:number)=>{let v=hc[i];if(v!==v){v=hc[i]=height(x0+(i%W)*G,y0+((i/W)|0)*G);}return v;};
  const cell=(x:number,y:number)=>Math.max(0,Math.min(H-1,Math.round((y-y0)/G)))*W+Math.max(0,Math.min(W-1,Math.round((x-x0)/G)));
  const s0=cell(A.x,A.y),goal=cell(B.x,B.y),gx=(B.x-x0)/G,gy=(B.y-y0)/G;
  const g=new Float32Array(N).fill(Infinity),from=new Int32Array(N).fill(-1),heap:number[]=[],fs:number[]=[];
  const push=(i:number,f:number)=>{heap.push(i);fs.push(f);let c=heap.length-1;while(c){const p=(c-1)>>1;if(fs[p]<fs[c]||fs[p]===fs[c]&&heap[p]<=heap[c])break;[heap[p],heap[c]]=[heap[c],heap[p]];[fs[p],fs[c]]=[fs[c],fs[p]];c=p;}};
  const pop=()=>{const top=heap[0],last=heap.pop()!,lf=fs.pop()!;if(heap.length){heap[0]=last;fs[0]=lf;let c=0;for(;;){const l=2*c+1,r=l+1;let q=c;
    if(l<heap.length&&(fs[l]<fs[q]||fs[l]===fs[q]&&heap[l]<heap[q]))q=l;if(r<heap.length&&(fs[r]<fs[q]||fs[r]===fs[q]&&heap[r]<heap[q]))q=r;if(q===c)break;[heap[q],heap[c]]=[heap[c],heap[q]];[fs[q],fs[c]]=[fs[c],fs[q]];c=q;}}return top;};
  g[s0]=0;push(s0,Math.hypot((s0%W)-gx,((s0/W)|0)-gy)*G);
  let found=false;
  while(heap.length){const i=pop();if(i===goal){found=true;break;}const ix=i%W,iy=(i/W)|0,hi=hAt(i),gi=g[i];
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const jx=ix+dx,jy=iy+dy;if(jx<0||jy<0||jx>=W||jy>=H)continue;
      const j=jy*W+jx,hj=hAt(j);if(hj<.2&&j!==goal)continue; // never into the sea
      const d=(dx&&dy?1.4142:1)*G,sl=Math.abs(hj-hi)/d,grain=1+GRAIN*(h32(isGlobe()?wrapI(Math.floor(x0/G+jx),GLOBE.C/G):x0/G+jx|0,y0/G+jy|0,95)-.5);
      const c=gi+d*grain*(1+CLIMB*sl+STEEP_K*Math.max(0,sl-STEEP)+HIGH_K*Math.max(0,hj-HIGH));
      if(c<g[j]){g[j]=c;from[j]=i;push(j,c+Math.hypot(jx-gx,jy-gy)*G);}}}
  if(!found)return null;
  // the cells walked, then smoothed into a road: corners cut twice (Chaikin), the ends kept on the anchors
  const cells:number[]=[];for(let i=goal;i>=0;i=from[i])cells.push(i);cells.reverse();
  let pts:number[]=[A.x,A.y];for(let k=1;k<cells.length-1;k++)pts.push(x0+(cells[k]%W)*G,y0+((cells[k]/W)|0)*G);pts.push(B.x,B.y);
  for(let it=0;it<2;it++){const o=[pts[0],pts[1]];for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],bx=pts[i+2],by=pts[i+3];o.push(ax*.75+bx*.25,ay*.75+by*.25,ax*.25+bx*.75,ay*.25+by*.75);}
    o.push(pts[pts.length-2],pts[pts.length-1]);pts=o;}
  return pts;}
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
// ── bridges: every wet run along a road short enough to bridge (the rest of a road over water is dropped,
// clipRoad), as a deck from bank to bank: a building record of kind 10 (world/edits.ts MODEL.BRIDGE). Water is
// sampled only within a bridge's length of the rectangle, as clipRoad does, so chunks read no water further out.
function bridgesOf(p:number[],x0:number,y0:number,x1:number,y1:number,out:any[]){
  const S=.5,M=MAX_BRIDGE+6,inW=(x:number,y:number)=>x>x0-M&&x<x1+M&&y>y0-M&&y<y1+M;
  // a run that starts where the window does may have started outside it: too long, or its middle is outside
  let run:number[]|null=null,runEdge=false,prevOut=false;
  const close=(ex:number,ey:number,dx:number,dy:number)=>{const[sx,sy,len]=run!;run=null;if(len>MAX_BRIDGE||runEdge)return;
    const ax=sx-dx*1.5,ay=sy-dy*1.5,bx=ex+dx*1.5,by=ey+dy*1.5,mx=(ax+bx)/2,my=(ay+by)/2;if(mx<x0||mx>=x1||my<y0||my>=y1)return;
    const h0=height(mx,my),w=h0<0?null:waterAt(mx,my,h0);
    out.push({x:mx,y:my,a:Math.hypot(bx-ax,by-ay)/2,b:2,rot:Math.atan2(by-ay,bx-ax),roof:0,wall:0,h:(w&&w.wet?w.wl:0)+.8,kind:10});};
  for(let i=0;i+3<p.length;i+=2){const ax=p[i],ay=p[i+1],vx=p[i+2]-ax,vy=p[i+3]-ay,L=Math.hypot(vx,vy),dx=vx/(L||1),dy=vy/(L||1);
    if(Math.max(ax,ax+vx)<x0-M||Math.min(ax,ax+vx)>x1+M||Math.max(ay,ay+vy)<y0-M||Math.min(ay,ay+vy)>y1+M){run=null;prevOut=true;continue;}
    for(let t=0;t<L;t+=S){const x=ax+dx*t,y=ay+dy*t;
      if(!inW(x,y)){run=null;prevOut=true;continue;}
      if(wetAt(x,y)){if(!run){run=[x,y,0];runEdge=prevOut;}run[2]+=S;}else if(run)close(x-dx*S,y-dy*S,dx,dy);
      prevOut=false;}}
}
/** the bridges whose middles lie in the rectangle (roads between settlements and the spurs to them) */
export function bridgesNear(x0:number,y0:number,x1:number,y1:number){
  const out:any[]=[],M=950,seen=new Set(),take=(p:number[])=>bridgesOf(p,x0,y0,x1,y1,out);
  for(let gy=Math.floor((y0-M)/sg());gy<=Math.floor((y1+M)/sg());gy++)for(let gx=Math.floor((x0-M)/sg());gx<=Math.floor((x1+M)/sg());gx++){
    const A=anchor(gx,gy);if(!A)continue;
    for(const[,bx,by]of nearest2(gx,gy)){const B=anchor(bx,by),key=A.id<B.id?A.id+'_'+B.id:B.id+'_'+A.id;if(seen.has(key))continue;seen.add(key);
      const L=Math.hypot(B.x-A.x,B.y-A.y);if(Math.min(A.x,B.x)-L*.2>x1||Math.max(A.x,B.x)+L*.2<x0||Math.min(A.y,B.y)-L*.2>y1||Math.max(A.y,B.y)+L*.2<y0)continue;
      const p=roadBetween(A,B);if(p)take(p);}}
  for(const st of nearSettlements(x0,y0,x1,y1))if(st.spur)take(st.spur);
  return out;}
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
  for(let gy=Math.floor((y0-M)/sg());gy<=Math.floor((y1+M)/sg());gy++)for(let gx=Math.floor((x0-M)/sg());gx<=Math.floor((x1+M)/sg());gx++){
    const A=anchor(gx,gy);if(!A)continue;
    for(const[,bx,by]of nearest2(gx,gy)){const B=anchor(bx,by),key=A.id<B.id?A.id+'_'+B.id:B.id+'_'+A.id;if(seen.has(key))continue;seen.add(key);
      const L=Math.hypot(B.x-A.x,B.y-A.y);
      if(Math.min(A.x,B.x)-L*.2>x1||Math.max(A.x,B.x)+L*.2<x0||Math.min(A.y,B.y)-L*.2>y1||Math.max(A.y,B.y)+L*.2<y0)continue;
      const p=roadBetween(A,B);if(p)clipRoad(p,x0,y0,x1,y1,out);}}
  // each settlement's own streets, and the spur from its anchor
  for(const st of nearSettlements(x0,y0,x1,y1)){for(const p of st.streets)clipRoad(p,x0,y0,x1,y1,out);if(st.spur)clipRoad(st.spur,x0,y0,x1,y1,out);}
  return out;}
export function roadDist(seg,x,y){let best=99;for(let i=0;i<seg.length;i+=4){const ax=seg[i],ay=seg[i+1],vx=seg[i+2]-ax,vy=seg[i+3]-ay,L2=vx*vx+vy*vy||1,t=clamp(((x-ax)*vx+(y-ay)*vy)/L2,0,1),d=Math.hypot(x-ax-vx*t,y-ay-vy*t);if(d<best)best=d;}return best;}
export function findSet(wantVillage,from){for(let r=0;r<40;r++)for(let gy=-r;gy<=r;gy++)for(let gx=-r;gx<=r;gx++){if(Math.max(Math.abs(gx),Math.abs(gy))!==r)continue;const st=settlement(gx+from,gy);if(st&&st.village===wantVillage)return[st.x,st.y,st.n];}return null;}
