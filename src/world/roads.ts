// world/roads.ts — the roads between settlements (docs/DESIGN.md, road networks). Roads prefer roads: villages and
// towns are joined by main roads first; hamlets take a lane to the nearest road, farms a track; and every road may
// run along a bigger road at a fraction of the cost, so it joins it and forks off where it needs to. The network
// grows trunks, forks and crossroads instead of separate roads side by side.
//
// Each road is found over the land (ROUTE: distance, climbing, height; never into the sea) between settlement
// anchors (world/settlements.ts), which come from the land alone. A road depends only on the land, its ends, and
// roads that come before it: every main road before a lane, every lane before a track; a main road may also run
// along a stronger main road leaving the same place (bigger places first, then the shorter link), and a lane or
// track along one from a place close by with a higher draw (the anchor's `big`). The order is strict, so every chunk
// and thread finds the same network whatever it asks for first; and it is local (a road only waits on roads near
// its own ends), so working out one chunk's roads stays small. Each road is worked out once and kept.
import {h32} from '../core/noise';
import {height} from './terrain';
import {isGlobe,wrapI,GLOBE} from './shape';
import {anchorAt,anchorGrid,TIERS} from './settlements';
import type {Tier} from './settlements';

/** road finding: grid size, how far the search may stray from the straight line (at least, and as a share of the
 *  distance), what climbing costs (per unit of slope, and extra past a grade of STEEP), what height itself costs
 *  past HIGH, and how much the land's grain wobbles the way on the flat */
export const ROUTE={G:8,STRAY:110,STRAY_K:.35,CLIMB:7,STEEP:.14,STEEP_K:70,HIGH:28,HIGH_K:.025,GRAIN:.18};
/** road classes, bigger first (chunkgen paints them at their widths) */
export const ROAD={MAIN:2,LANE:1,TRACK:0} as const;
/** how half-wide each class is drawn, as a share of a main road (world/plan.ts ROAD_HALF) */
export const ROAD_WIDTH=[.6,.72,1];
/** the network: how far a main road reaches for another village or town, a hamlet's lane and a farm's track for a
 *  road; what running along an earlier road costs (share of the usual); and how near another hamlet (farm) must be
 *  for a lane (track) to run along its lane (track) */
export const NET={MAIN_REACH:2200,LANE_REACH:1100,TRACK_REACH:650,REUSE:.5,LANE_SHARE:600,TRACK_SHARE:420};

/** how much work the network has done on this thread (tests and tuning) */
export const roadStats={main:0,spur:0,cells:0};
export interface Road { pts:number[]; cls:number; x0:number; y0:number; x1:number; y1:number }
type Anchor = { x:number; y:number; id:number; tier:Tier; gx:number; gy:number; big:number };
const rank=(a:Anchor)=>TIERS[a.tier].rank;
const road=(pts:number[],cls:number):Road=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(let i=0;i<pts.length;i+=2){x0=Math.min(x0,pts[i]);x1=Math.max(x1,pts[i]);y0=Math.min(y0,pts[i+1]);y1=Math.max(y1,pts[i+1]);}return{pts,cls,x0,y0,x1,y1};};
const meets=(r:{x0:number,y0:number,x1:number,y1:number},x0:number,y0:number,x1:number,y1:number)=>r.x1>=x0&&r.x0<=x1&&r.y1>=y0&&r.y0<=y1;
const cellKey=(a:Anchor)=>a.gx*100003+a.gy,same=(a:Anchor,b:Anchor)=>a.gx===b.gx&&a.gy===b.gy;

/** anchors in a rectangle (by their grid cells) */
function anchorsIn(x0:number,y0:number,x1:number,y1:number,minRank=0,maxRank=9){
  const SG=anchorGrid(),out:Anchor[]=[];
  for(let gy=Math.floor(y0/SG);gy<=Math.floor(y1/SG);gy++)for(let gx=Math.floor(x0/SG);gx<=Math.floor(x1/SG);gx++){
    const a=anchorAt(gx,gy) as Anchor|null;if(a&&a.x>=x0&&a.x<=x1&&a.y>=y0&&a.y<=y1){const r=rank(a);if(r>=minRank&&r<=maxRank)out.push(a);}}
  return out;}

// ── main roads: each village or town to its two nearest (within MAIN_REACH); one with none reaches for the nearest
// hamlet instead, so it isn't left alone
interface Link { a:Anchor; b:Anchor; key:string; len:number; sum:number; m:number }
const LINKS=new Map<number,Link[]>();
export function linksOf(a:Anchor):Link[]{
  const k=cellKey(a);let l=LINKS.get(k);if(l)return l;
  const R=NET.MAIN_REACH;let near=anchorsIn(a.x-R,a.y-R,a.x+R,a.y+R,2).filter(b=>b!==a&&!(b.gx===a.gx&&b.gy===a.gy)).map(b=>[Math.hypot(b.x-a.x,b.y-a.y),b] as [number,Anchor]).filter(p=>p[0]<R);
  if(!near.length)near=anchorsIn(a.x-1200,a.y-1200,a.x+1200,a.y+1200,1,1).map(b=>[Math.hypot(b.x-a.x,b.y-a.y),b] as [number,Anchor]).filter(p=>p[0]<1200);
  near.sort((p,q)=>p[0]-q[0]||p[1].id-q[1].id);
  l=near.slice(0,2).map(([d,b])=>link(a,b,d));LINKS.set(k,l);return l;}
function link(a:Anchor,b:Anchor,len:number):Link{
  const[lo,hi]=a.id<b.id||(a.id===b.id&&a.gx<b.gx)?[a,b]:[b,a];
  return{a:lo,b:hi,key:`${lo.gx},${lo.gy}|${hi.gx},${hi.gy}`,len,sum:rank(a)+rank(b),m:Math.max(ROUTE.STRAY,len*ROUTE.STRAY_K)};}
/** whether link p comes before link q: bigger places first, then the shorter, then by cells (a strict order) */
const before=(p:Link,q:Link)=>p.sum!==q.sum?p.sum>q.sum:p.len!==q.len?p.len<q.len:p.key<q.key;
/** main links whose corridor may reach a rectangle (not yet routed) */
function linksNear(x0:number,y0:number,x1:number,y1:number){
  const out=new Map<string,Link>(),R=NET.MAIN_REACH*(1+ROUTE.STRAY_K)+ROUTE.STRAY;
  for(const a of anchorsIn(x0-R,y0-R,x1+R,y1+R,2))for(const l of linksOf(a)){
    if(out.has(l.key))continue;const m=l.m;
    if(Math.max(l.a.x,l.b.x)+m>=x0&&Math.min(l.a.x,l.b.x)-m<=x1&&Math.max(l.a.y,l.b.y)+m>=y0&&Math.min(l.a.y,l.b.y)-m<=y1)out.set(l.key,l);}
  return[...out.values()];}
const MAIN=new Map<string,Road[]>();
/** the main road of a link, as the fresh pieces it adds (where it runs along an earlier road, that road serves) */
export function mainRoad(l:Link):Road[]{
  let r=MAIN.get(l.key);if(r)return r;
  const{a,b,m}=l,x0=Math.min(a.x,b.x)-m,y0=Math.min(a.y,b.y)-m,x1=Math.max(a.x,b.x)+m,y1=Math.max(a.y,b.y)+m;
  // stronger links leaving either end: two roads out of a village share their way out before they part
  const ends=(q:Link)=>same(q.a,a)||same(q.b,a)||same(q.a,b)||same(q.b,b);
  const earlier=[...linksNear(a.x,a.y,a.x,a.y),...linksNear(b.x,b.y,b.x,b.y)].filter((q,i,all)=>q.key!==l.key&&ends(q)&&before(q,l)&&all.findIndex(o=>o.key===q.key)===i).flatMap(mainRoad);
  roadStats.main++;r=way(a.x,a.y,b,x0,y0,x1,y1,earlier,Infinity).map(p=>road(p,ROAD.MAIN));MAIN.set(l.key,r);return r;}
/** main roads that may reach a rectangle */
function mainsNear(x0:number,y0:number,x1:number,y1:number){return linksNear(x0,y0,x1,y1).flatMap(mainRoad).filter(q=>meets(q,x0,y0,x1,y1));}

// ── lanes and tracks: from a hamlet to the nearest road within LANE_REACH (main roads and earlier lanes), or to the
// nearest hamlet, village or town when there's none; from a farm to the nearest road, lane or earlier track within
// TRACK_REACH
const SPURS=new Map<number,Road[]>();
/** whether place b's lane (or track) comes before a's: the higher draw, then the cell */
const first=(b:Anchor,a:Anchor)=>b.big!==a.big?b.big>a.big:cellKey(b)<cellKey(a);
function spurOf(a:Anchor):Road[]{
  const k=cellKey(a);let r=SPURS.get(k);if(r)return r;
  const lane=rank(a)===1,reach=lane?NET.LANE_REACH:NET.TRACK_REACH,cls=lane?ROAD.LANE:ROAD.TRACK,W=reach*1.15;
  const x0=a.x-W,y0=a.y-W,x1=a.x+W,y1=a.y+W,share=lane?NET.LANE_SHARE:NET.TRACK_SHARE,before=(b:Anchor)=>!same(a,b)&&first(b,a)&&Math.hypot(b.x-a.x,b.y-a.y)<share;
  const roads=lane?[...mainsNear(x0,y0,x1,y1),...spursNear(x0,y0,x1,y1,1,before)]
    :[...mainsNear(x0,y0,x1,y1),...spursNear(x0,y0,x1,y1,1),...spursNear(x0,y0,x1,y1,0,before)];
  roadStats.spur++;let pieces=roads.length?way(a.x,a.y,null,x0,y0,x1,y1,roads,reach*1.6):[];
  if(!pieces.length){ // no road in reach: to the nearest bigger place, or else the nearest hamlet
    const R=reach*1.4,c=anchorsIn(a.x-R,a.y-R,a.x+R,a.y+R,1).filter(b=>!same(a,b)).map(b=>[Math.hypot(b.x-a.x,b.y-a.y),b] as [number,Anchor]).filter(p=>p[0]<R);
    const bigger=c.filter(p=>rank(p[1])>rank(a)),t=(bigger.length?bigger:c).sort((p,q)=>p[0]-q[0]||p[1].id-q[1].id)[0];
    if(t){const b=t[1],m=Math.max(ROUTE.STRAY,t[0]*ROUTE.STRAY_K),bx0=Math.min(a.x,b.x)-m,by0=Math.min(a.y,b.y)-m,bx1=Math.max(a.x,b.x)+m,by1=Math.max(a.y,b.y)+m;
      pieces=way(a.x,a.y,b,bx0,by0,bx1,by1,roads.filter(q=>meets(q,bx0,by0,bx1,by1)),Infinity);}}
  r=pieces.map(p=>road(p,cls));SPURS.set(k,r);return r;}
/** the lanes (rank 1) or tracks (rank 0) of places passing `which` that may reach a rectangle */
function spursNear(x0:number,y0:number,x1:number,y1:number,rk:number,which:(b:Anchor)=>boolean=()=>true){
  const R=(rk?NET.LANE_REACH:NET.TRACK_REACH)*2;
  return anchorsIn(x0-R,y0-R,x1+R,y1+R,rk,rk).filter(which).flatMap(spurOf).filter(q=>meets(q,x0,y0,x1,y1));}

/** every road that may reach a rectangle: main roads, lanes and tracks */
export function networkNear(x0:number,y0:number,x1:number,y1:number):Road[]{
  return[...mainsNear(x0,y0,x1,y1),...spursNear(x0,y0,x1,y1,1),...spursNear(x0,y0,x1,y1,0)];}
/** whether a settlement's anchor has a road (its own lane or track, or a main road from it) */
export function anchorLinked(a:Anchor){
  if(rank(a)>=2?linksOf(a).some(l=>mainRoad(l).length>0):spurOf(a).length>0)return true;
  // or a lane or track ends there (a village the sea cuts off from its neighbours, reached by its hamlets' lanes)
  return networkNear(a.x-2,a.y-2,a.x+2,a.y+2).some(q=>{const p=q.pts,n=p.length;return Math.hypot(p[0]-a.x,p[1]-a.y)<1||Math.hypot(p[n-2]-a.x,p[n-1]-a.y)<1;});}

// ── finding a way over the land
/** the cheapest way from (sx, sy) to anchor `to` (or, with to null, to any of `roads`), inside the rectangle, never
 *  into the sea; stretches along `roads` cost NET.REUSE of the usual. Returns the fresh stretches (the rest runs
 *  along an existing road), each smoothed, with ends that meet a road placed on it. Empty when there's no way. */
function way(sx:number,sy:number,to:Anchor|null,x0:number,y0:number,x1:number,y1:number,roads:Road[],maxCost:number):number[][]{
  const{G,CLIMB,STEEP,STEEP_K,HIGH,HIGH_K,GRAIN}=ROUTE;
  x0=Math.floor(x0/G)*G;y0=Math.floor(y0/G)*G; // on the routing grid, so heights are shared between searches
  const W=Math.ceil((x1-x0)/G)+1,H=Math.ceil((y1-y0)/G)+1,N=W*H,gx0=x0/G,gy0=y0/G;
  const hc=new Float32Array(N).fill(NaN),hAt=(i:number)=>{let v=hc[i];if(v!==v){v=hc[i]=gridHeight(gx0+i%W,gy0+((i/W)|0));}return v;};
  const cell=(x:number,y:number)=>Math.max(0,Math.min(H-1,Math.round((y-y0)/G)))*W+Math.max(0,Math.min(W-1,Math.round((x-x0)/G)));
  // the existing roads, on the grid
  const on=new Uint8Array(N);
  for(const r of roads){const p=r.pts;for(let i=0;i+3<p.length;i+=2){const ax=p[i],ay=p[i+1],bx=p[i+2],by=p[i+3],n=Math.max(1,Math.ceil(Math.hypot(bx-ax,by-ay)/(G*.5)));
    for(let s=0;s<=n;s++){const x=ax+(bx-ax)*s/n,y=ay+(by-ay)*s/n;if(x>=x0&&x<=x1&&y>=y0&&y<=y1)on[cell(x,y)]=1;}}}
  const s0=cell(sx,sy),goal=to?cell(to.x,to.y):-1,gx=to?(to.x-x0)/G:0,gy=to?(to.y-y0)/G:0,heur=(i:number)=>to?Math.hypot((i%W)-gx,((i/W)|0)-gy)*G:0;
  const isGoal=(i:number)=>to?i===goal:on[i]===1;
  const g=new Float32Array(N).fill(Infinity),from=new Int32Array(N).fill(-1),heap:number[]=[],fs:number[]=[];
  const push=(i:number,f:number)=>{heap.push(i);fs.push(f);let c=heap.length-1;while(c){const p=(c-1)>>1;if(fs[p]<fs[c]||fs[p]===fs[c]&&heap[p]<=heap[c])break;[heap[p],heap[c]]=[heap[c],heap[p]];[fs[p],fs[c]]=[fs[c],fs[p]];c=p;}};
  const pop=()=>{const top=heap[0],last=heap.pop()!,lf=fs.pop()!;if(heap.length){heap[0]=last;fs[0]=lf;let c=0;for(;;){const l=2*c+1,r=l+1;let q=c;
    if(l<heap.length&&(fs[l]<fs[q]||fs[l]===fs[q]&&heap[l]<heap[q]))q=l;if(r<heap.length&&(fs[r]<fs[q]||fs[r]===fs[q]&&heap[r]<heap[q]))q=r;if(q===c)break;[heap[q],heap[c]]=[heap[c],heap[q]];[fs[q],fs[c]]=[fs[c],fs[q]];c=q;}}return top;};
  const NG=GLOBE.C/G,gi=(jx:number)=>isGlobe()?wrapI(Math.floor(x0/G+jx),NG):x0/G+jx|0;
  g[s0]=0;push(s0,heur(s0));let end=-1;
  if(!to&&on[s0])return[]; // already on a road
  while(heap.length){const i=pop();roadStats.cells++;if(isGoal(i)){end=i;break;}const ix=i%W,iy=(i/W)|0,hi=hAt(i),gc=g[i];if(gc>maxCost)break;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const jx=ix+dx,jy=iy+dy;if(jx<0||jy<0||jx>=W||jy>=H)continue;
      const j=jy*W+jx,hj=hAt(j);if(hj<.2&&!isGoal(j))continue; // never into the sea
      const d=(dx&&dy?1.4142:1)*G,sl=Math.abs(hj-hi)/d,grain=1+GRAIN*(h32(gi(jx),y0/G+jy|0,95)-.5);
      let c=d*grain*(1+CLIMB*sl+STEEP_K*Math.max(0,sl-STEEP)+HIGH_K*Math.max(0,hj-HIGH));if(on[i]&&on[j])c*=NET.REUSE;
      const n=gc+c;if(n<g[j]){g[j]=n;from[j]=i;push(j,n+heur(j));}}}
  if(end<0)return[];
  const cells:number[]=[];for(let i=end;i>=0;i=from[i])cells.push(i);cells.reverse();
  // the fresh stretches: cells off the roads, with the road cell at either end where they join one
  const pieces:number[][]=[];let cur:number[]=[];
  for(let k=0;k<cells.length;k++){const c=cells[k];
    if(on[c]){if(cur.length){cur.push(c);pieces.push(cur);cur=[];}else if(k+1<cells.length&&!on[cells[k+1]])cur=[c];}
    else cur.push(c);}
  if(cur.length>1)pieces.push(cur);
  const xy=(c:number)=>[x0+(c%W)*G,y0+((c/W)|0)*G];
  return pieces.filter(p=>p.length>1).map(p=>{
    let pts:number[]=[];for(const c of p)pts.push(...xy(c));
    // the true ends: the start and the goal anchor, or the nearest point of the road joined
    if(p[0]===s0){pts[0]=sx;pts[1]=sy;}else{const q=onRoad(roads,pts[0],pts[1]);pts[0]=q[0];pts[1]=q[1];}
    const e=p[p.length-1],n=pts.length;if(to&&e===goal){pts[n-2]=to.x;pts[n-1]=to.y;}else if(on[e]){const q=onRoad(roads,pts[n-2],pts[n-1]);pts[n-2]=q[0];pts[n-1]=q[1];}
    return smooth(pts);});}
// land heights on the routing grid, kept in 64×64 tiles (searches overlap a lot); the oldest tiles go past TILES
const TILE=64,TILES=1600,tiles=new Map<number,Float32Array>();
function gridHeight(i:number,j:number){
  const tx=Math.floor(i/TILE),ty=Math.floor(j/TILE),k=(tx+32768)*65536+(ty+32768);let t=tiles.get(k);
  if(!t){t=new Float32Array(TILE*TILE).fill(NaN);tiles.set(k,t);if(tiles.size>TILES)tiles.delete(tiles.keys().next().value!);}
  const q=(j-ty*TILE)*TILE+(i-tx*TILE);let v=t[q];if(v!==v)v=t[q]=height(i*ROUTE.G,j*ROUTE.G);return v;}
/** the nearest point on any of the roads to (x, y) */
function onRoad(roads:Road[],x:number,y:number):[number,number]{let best=1e9,r:[number,number]=[x,y];
  for(const q of roads){if(x<q.x0-12||x>q.x1+12||y<q.y0-12||y>q.y1+12)continue;const p=q.pts;
    for(let i=0;i+3<p.length;i+=2){const ax=p[i],ay=p[i+1],vx=p[i+2]-ax,vy=p[i+3]-ay,L2=vx*vx+vy*vy||1e-9,t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/L2)),px=ax+vx*t,py=ay+vy*t,d=Math.hypot(x-px,y-py);if(d<best){best=d;r=[px,py];}}}
  return r;}
/** corners cut twice (Chaikin), the ends kept */
function smooth(p:number[]){for(let it=0;it<2;it++){const o=[p[0],p[1]];for(let i=0;i+3<p.length;i+=2){const ax=p[i],ay=p[i+1],bx=p[i+2],by=p[i+3];o.push(ax*.75+bx*.25,ay*.75+by*.25,ax*.25+bx*.75,ay*.25+by*.75);}
  o.push(p[p.length-2],p[p.length-1]);p=o;}return p;}
