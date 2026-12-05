// world/settlements.ts — Villages, farms and cabins, and the roads near them (the network is world/roads.ts).
// Each 250-unit grid cell (256 on a globe, world/shape.ts gridOf) may hold a settlement. Its anchor (where the cell puts it, from the land alone) decides
// whether it exists and where roads between settlements run, so roads far away never need the water simulation.
// The settlement itself is then sited near its anchor, drawn to rivers and lakes but never on them, and a short
// spur road (part of its plan) joins it to its anchor.
import {TAU,clamp} from '../core/math';
import {h32,vn} from '../core/noise';
import {gMM,gPM,height,tempAt} from './terrain';
import {waterAt,waterDist} from './water';
import {planSettlement,placeMill,dry,lineDist} from './plan';
import {planCity,cityRoom,insideWall,CITY_PLAN} from './city';
import {networkNear,drawnNear,anchorLinked,ROAD_WIDTH,ROAD,MAX_BRIDGE} from './roads';
export {ROUTE,MAX_BRIDGE} from './roads';
import {gridOf,ringCell,fq,nearX} from './shape';
import {cityIn,capitalOf} from './kingdoms';

/** walled cities: in the showcase build only until they're approved for the game (build.mjs) */
declare const __CITIES__:boolean;
/** the anchor grid (250 units; on a globe 256, which goes round a whole number of times). Cells are hashed round the
 *  world (ringCell), so a settlement one lap over is the same settlement */
const sg=()=>gridOf(250),SETS=new Map(),ANCH=new Map();
/** the anchor grid's size and an anchor by cell, for the road network (world/roads.ts) */
export const anchorGrid=sg,anchorAt=(gx:number,gy:number)=>anchor(gx,gy);
/** how far from its anchor a settlement may be sited, and how far from that centre its buildings and fields reach
 *  (the biggest tier's) */
export const SITE_R=110,SPREAD=300;
/** settlement sizes, proportionate to the people they hold (docs/DESIGN.md, scale; about five to a house): the share of
 *  anchors, houses, how far buildings may reach from the centre, fields (radius = base + per house), and how far
 *  apart anchors keep from anchors of the same tier or weaker (a stronger anchor suppresses a weaker one); a town
 *  keeps farmsteads and hamlets only out of its own fields (room), so they gather round it. Cities aren't drawn by
 *  the anchors: world/kingdoms.ts places them (cityIn), and the anchor cell a city stands in is the city's */
export type Tier='farm'|'hamlet'|'village'|'town'|'city';

/** how big an anchor's draw must be for a village or a town (the city update makes more of both: villages
 *  gather round the market towns) */
const VILLAGE_ABOVE=__CITIES__?.77:.86,TOWN_ABOVE=__CITIES__?.945:.955;
export const TIERS:Record<Tier,{rank:number,above:number,houses:[number,number],min:number,reach:number,field:[number,number],apart:number,room?:number}>={
  farm:{rank:0,above:0,houses:[2,4],min:1,reach:60,field:[36,4],apart:170},
  hamlet:{rank:1,above:.5,houses:[5,10],min:4,reach:84,field:[38,1.8],apart:260},
  village:{rank:2,above:VILLAGE_ABOVE,houses:[25,45],min:18,reach:140,field:[50,1.45],apart:560},
  town:{rank:3,above:TOWN_ABOVE,houses:[140,220],min:80,reach:200,field:[95,.28],apart:950,room:380},
  city:{rank:4,above:2,houses:[450,550],min:200,reach:SPREAD,field:[230,0],apart:1100,room:460},
};
/** settlements stay this far from the nearest river or lake cell, and prefer to sit within REACH_W of it */
const CLEAR_V=40,CLEAR_F=24,REACH_W=70;
const landOk=(x,y)=>{const h=height(x,y);if(!(h>1.6&&h<19&&gMM<.12&&gPM<.3))return null;
  const sl=Math.abs(height(x+14,y)-h)+Math.abs(height(x,y+14)-h)+Math.abs(height(x-14,y)-h)+Math.abs(height(x,y-14)-h);return sl<10?h:null;};
const RAW=new Map();
/** where grid cell (gx, gy) would put a settlement and of which tier, from the land alone */
function rawAnchor(gx,gy){
  const key=gx*100003+gy;if(RAW.has(key))return RAW.get(key);let a=null;
  const hx=ringCell(gx,sg()),cx=(gx+.5)*sg(),cy=(gy+.5)*sg(),c=__CITIES__?cityIn(cx,cy):null;
  if(c&&Math.floor(nearX(c.x,cx)/sg())===gx&&Math.floor(c.y/sg())===gy){const x=nearX(c.x,cx);
    const cap=capitalOf(c),capital=!!cap&&cap.cx===c.cx&&cap.cy===c.cy,capDist=cap?Math.hypot(nearX(cap.x,x)-x,cap.y-c.y):Infinity;
    a={x,y:c.y,h:height(x,c.y),id:(hx*7919+gy*104729)|0,tier:'city',village:true,big:1+h32(hx,gy,34),gx,gy,capital,capDist};}
  else if(h32(hx,gy,31)<.66){const x=(gx+.2+.6*h32(hx,gy,32))*sg(),y=(gy+.2+.6*h32(hx,gy,33))*sg(),h=landOk(x,y);
    if(h!==null){const big=h32(hx,gy,34),tier:Tier=big>TIERS.town.above?'town':big>TIERS.village.above?'village':big>TIERS.hamlet.above?'hamlet':'farm';
      a={x,y,h,id:(hx*7919+gy*104729)|0,tier,village:tier!=='farm',big,gx,gy};}}
  RAW.set(key,a);return a;}
/** whether anchor A outranks anchor B: higher tier, then the higher draw, then the cell (a strict order, so the
 *  stronger of two never depends on the weaker) */
const outranks=(A,B)=>TIERS[A.tier].rank!==TIERS[B.tier].rank?TIERS[A.tier].rank>TIERS[B.tier].rank:A.big!==B.big?A.big>B.big:A.id>B.id;
/** the anchor of grid cell (gx, gy), or null: decided by the land alone. An anchor too near a stronger one (closer
 *  than the stronger tier's spacing) gives way, so big villages have room round them. Farmsteads and hamlets (and,
 *  with the city update, villages too) keep only out of a town's or city's own fields (room), so they gather round
 *  it: many villages to a market town */
export function anchor(gx,gy){
  const key=gx*100003+gy;if(ANCH.has(key))return ANCH.get(key);let a=rawAnchor(gx,gy);
  if(a){const M=Math.ceil(Math.max(...Object.values(TIERS).map(t=>t.apart))/sg())+1;
    search:for(let j=-M;j<=M;j++)for(let i=-M;i<=M;i++){if(!i&&!j)continue;const B=rawAnchor(gx+i,gy+j);
      const keep=TIERS[a.tier].rank<(__CITIES__?TIERS.town.rank:TIERS.village.rank)?TIERS[B?.tier as Tier]?.room??TIERS[B?.tier as Tier]?.apart:TIERS[B?.tier as Tier]?.apart;
      if(B&&outranks(B,a)&&Math.hypot(B.x-a.x,B.y-a.y)<keep!){a=null;break search;}}}
  ANCH.set(key,a);return a;}
/** the settlements that outrank an anchor and could reach its site (already settled: they never depend on it) */
function stronger(an){const out=[],M=Math.ceil((SITE_R*2+SPREAD*2)/sg())+1,gx=an.gx,gy=an.gy;
  for(let j=-M;j<=M;j++)for(let i=-M;i<=M;i++){if(!i&&!j)continue;const B=anchor(gx+i,gy+j);if(B&&outranks(B,an)&&Math.hypot(B.x-an.x,B.y-an.y)<SITE_R*2+TIERS[B.tier].reach+TIERS[an.tier].reach+20){const st=settlement(gx+i,gy+j);if(st)out.push(st);}}
  return out;}
/** the settlement of grid cell (gx, gy), or null. Sited near its anchor (closest to water while keeping clear of
 *  it), then laid out by world/plan.ts; a site whose plan comes out too small is passed over for the next */
/** the settlement at anchor cell (gx, gy), or null */
export function settlement(gx,gy){
  const key=gx*100003+gy;if(SETS.has(key))return SETS.get(key);
  const an=anchor(gx,gy);let st=null;
  if(an){const hx=ringCell(gx,sg());
    const{big,village}=an,T=TIERS[an.tier as Tier],n=T.houses[0]+((big*9973)|0)%(T.houses[1]-T.houses[0]+1),clear=village?CLEAR_V:CLEAR_F;
    // keep clear of the buildings of every stronger settlement nearby
    const near=stronger(an),free=(x,y)=>near.every(o=>Math.hypot(o.x-x,o.y-y)>TIERS[o.tier as Tier].reach+T.reach+20);
    const cands=[[an.x,an.y]];
    for(let r=1;r<=3;r++)for(let q=0;q<6;q++){const t=(q+h32(hx,gy,90+r))*TAU/6,rr=SITE_R*r/3;cands.push([an.x+Math.cos(t)*rr,an.y+Math.sin(t)*rr]);}
    const scored=[];
    for(let i=0;i<cands.length;i++){const[x,y]=cands[i],h=i?landOk(x,y):an.h;if(h===null||!free(x,y))continue;const d=waterDist(x,y);
      if(an.tier==='city'){if(d>=CITY_PLAN.SQUARE+6)scored.push([-cityRoom(x,y),x,y,h]);continue;} // a city where its wall has most room
      if(d<clear)continue;
      scored.push([d<clear+REACH_W?Math.abs(d-clear-12):1e3+i,x,y,h]);}
    scored.sort((a,b)=>a[0]-b[0]);
    const roads=roadLines(an.x,an.y,SITE_R+T.reach),linked=anchorLinked(an);
    // a village that can't find room for its houses settles for a hamlet
    // a city that can't find room settles for a town (it tries two sites: a city takes a while to plan)
    tiers:for(const tier of(an.tier==='city'?['city','town','village']:an.tier==='town'?['town','village','hamlet']:an.tier==='village'?['village','hamlet']:[an.tier]) as Tier[])for(const[,x,y,h]of scored.slice(0,tier==='city'?2:4)){
      const T=TIERS[tier],houses=tier===an.tier?n:T.houses[1];
      const site={x,y,h,id:an.id,village,tier,houses,cold:tempAt(x,y)-h/230<.3,from:(Math.hypot(x-an.x,y-an.y)>1?[an.x,an.y]:null) as [number,number]|null,roads,linked,capital:an.capital,capDist:an.capDist};
      const p=tier==='city'?planCity(site,T.reach):planSettlement(site,T.reach);if(p.buildings.filter(b=>b.kind===0).length<T.min)continue; // houses count, not the church, stalls or barns
      const sq=p.square,cx=sq?sq.x:x,cy=sq?sq.y:y,rf=T.field[0]+T.field[1]*p.buildings.length+h32(hx,gy,36)*12;
      if(tier!=='farm'||h32(hx,gy,37)<.3)placeMill(p,cx,cy,rf,an.id,hx,gy,roads);
      // how far it reaches: its fields, or its furthest building or street if those go further (chunks look this far)
      const ext=Math.max(rf*1.2,...p.buildings.map(b=>Math.hypot(b.x-cx,b.y-cy)+Math.hypot(b.a,b.b)),...p.streets.flatMap(l=>l.filter((_,i)=>!(i&1)).map((lx,i)=>Math.hypot(lx-cx,l[i*2+1]-cy))))+8;
      st={x:cx,y:cy,h,ax:an.x,ay:an.y,a:p.a,village,tier,rf,ext,id:an.id,houses:p.buildings,streets:p.streets,spur:p.spur,fronts:p.fronts,joins:p.joins,paved:p.paved,square:sq,yards:p.yards,wall:p.wall,city:p.city,wards:p.wards,n:p.buildings.length};
      break tiers;}
  }
  SETS.set(key,st);return st;
}
/** roads between settlements passing within r of (x, y), as polylines */
function roadLines(x,y,r){return networkNear(x-r,y-r,x+r,y+r).filter(q=>lineDist(q.pts,x,y)<r).map(q=>q.pts);}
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
 *  buildings (anywhere inside a city's wall), [1, st] in its fields; null outside every settlement in the list */
export function settledAt(list,x,y){
  for(const st of list){const d=Math.hypot(x-st.x,y-st.y);if(d>st.rf*1.2+8)continue;
    const sq=st.square;if(sq&&Math.hypot(x-sq.x,y-sq.y)<sq.r)return[2,st,false];
    if(st.wards)for(const z of st.wards){const dx=x-z.x,dy=y-z.y;if(Math.abs(dx*z.U[0]+dy*z.U[1])<z.h&&Math.abs(-dx*z.U[1]+dy*z.U[0])<z.h)return[2,st,!!z.lawn];} // a ward's yard or a market square: cobbled like the square (a close: lawn)
    if(st.wall&&insideWall(st.wall,x,y))return[2,st,true]; // inside a city's wall: yards and gardens, no fields
    const Y=st.yards;for(let i=0;i<Y.length;i+=3)if(Math.hypot(x-Y[i],y-Y[i+1])<Y[i+2])return[2,st,true];
    if(d<st.rf*(.82+.36*vn(x*fq(.03)+st.id%97,y*.03)))return[1,st];}
  return null;}
/** a settlement's fields at cell (x, y) (its corner): which field (row, col) and where in it (eu along its row, ev
 *  across), in one scratch object (read it before the next call). Rows of fields run along the settlement's angle;
 *  hedges run along a field's first unit on the sides hedged() picks (world/chunkgen.ts paints them, leaving roads
 *  clear; world/people.ts keeps townsfolk off them). */
export const FIELD={row:0,col:0,eu:0,ev:0};
let fa=NaN,fc=1,fs=0; // (the last settlement angle's cosine and sine: fields are asked for square by square)
export function fieldAt(st,x,y){if(st.a!==fa){fa=st.a;fc=Math.cos(fa);fs=Math.sin(fa);}const ca=fc,sn=fs,dx=x+.5-st.x,dy=y+.5-st.y,lu=dx*ca+dy*sn,lv=-dx*sn+dy*ca,rh=15+h32(st.id,3,46)*8,row=Math.floor(lv/rh),fw=18+h32(row,st.id,46)*24,uo=lu+h32(row,st.id,47)*60,col=Math.floor(uo/fw);
  FIELD.row=row;FIELD.col=col;FIELD.eu=uo-col*fw;FIELD.ev=lv-row*rh;return FIELD;}
export const hedged=(st,f:typeof FIELD)=>(f.eu<1&&h32(f.col,f.row+st.id,60)<.45)||(f.ev<1&&h32(f.row,f.col+st.id,61)<.4);
/** the showcase's gaps in the hedges: none hugs a building (ROUND units clear all round) or runs across the ground
 *  before a house's door (FRONT units out from its front; any other building's door may be on any side, so FRONT all
 *  round it), so no hedge stands between a door and its street */
export const HEDGE_GAP={ROUND:1.5,FRONT:6};
export function hedgeGap(st,x,y){const px=x+.5,py=y+.5,G=HEDGE_GAP;
  for(const h of st.houses){const dx=px-h.x,dy=py-h.y,R=h.a+h.b+G.FRONT;if(dx>R||dx<-R||dy>R||dy<-R)continue;
    const c=Math.cos(h.rot),s=Math.sin(h.rot),u=dx*c+dy*s,v=-dx*s+dy*c,B=h.kind===4?h.a:h.b;
    const r=h.kind===0?G.ROUND:G.FRONT;if(Math.abs(u)<h.a+r&&v>-B-r&&v<B+(h.kind===0?G.FRONT:r))return true;}
  return false;}
/** the pieces of polyline pts within the rectangle (plus 3), as flat segments, minus water crossings longer than
 *  a bridge (those a road found no way round: world/roads.ts drawnNear). Water is sampled along the road a unit at a time, only near the rectangle: a crossing that reaches the
 *  rectangle and runs past the sampled stretch is longer than a bridge anyway, so every chunk decides alike. */
function clipRoad(pts,x0,y0,x1,y1,out,w?:number){
  const M=3+MAX_BRIDGE+6,inR=(x,y,m)=>x>x0-m&&x<x1+m&&y>y0-m&&y<y1+m;
  for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],bx=pts[i+2],by=pts[i+3];
    if(Math.max(ax,bx)+M<x0||Math.min(ax,bx)-M>x1||Math.max(ay,by)+M<y0||Math.min(ay,by)-M>y1)continue;
    // walk this segment and its neighbours' stretch within M: wet runs (sea or fresh water)
    const sl=Math.hypot(bx-ax,by-ay),n=Math.max(1,Math.ceil(sl));
    for(let j=0;j<n;j++){const f0=j/n,f1=(j+1)/n,px=ax+(bx-ax)*f0,py=ay+(by-ay)*f0,qx=ax+(bx-ax)*f1,qy=ay+(by-ay)*f1;
      if(!inR(px,py,3)&&!inR(qx,qy,3))continue;
      if(wetAt(px,py)&&longRun(pts,i,f0*sl,sl,x0,y0,x1,y1,M))continue;
      if(w===undefined)out.push(px,py,qx,qy);else out.push(px,py,qx,qy,w);}}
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
  const out:any[]=[],M=MAX_BRIDGE+6,take=(p:number[])=>bridgesOf(p,x0,y0,x1,y1,out);
  for(const q of drawnNear(x0-M,y0-M,x1+M,y1+M))take(q.pts);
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
/** road segments [ax,ay,bx,by,…] near a rectangle: the road network, and each settlement's streets and the spur
 *  from its anchor */
export function roadsNear(x0,y0,x1,y1){return roadSegs(x0,y0,x1,y1,false);}
/** the same with each segment's width as a share of a main road's ([ax,ay,bx,by,w,…]; lanes and tracks are narrower) */
export function roadsNearW(x0,y0,x1,y1){return roadSegs(x0,y0,x1,y1,true);}
const SPUR_W:Record<Tier,number>={farm:ROAD_WIDTH[ROAD.TRACK],hamlet:ROAD_WIDTH[ROAD.LANE],village:1,town:1,city:1};
function roadSegs(x0,y0,x1,y1,wide:boolean){
  const out:number[]=[],M=MAX_BRIDGE+9;
  for(const q of drawnNear(x0-M,y0-M,x1+M,y1+M))clipRoad(q.pts,x0,y0,x1,y1,out,wide?ROAD_WIDTH[q.cls]:undefined);
  for(const st of nearSettlements(x0,y0,x1,y1)){for(const p of st.streets)clipRoad(p,x0,y0,x1,y1,out,wide?1:undefined);if(st.spur)clipRoad(st.spur,x0,y0,x1,y1,out,wide?SPUR_W[st.tier as Tier]:undefined);}
  return out;}
/** distance from (x, y) to the nearest segment's line (stride 4, or 5 with widths) */
export function roadDist(seg,x,y,stride=4){let best=99;for(let i=0;i<seg.length;i+=stride){const ax=seg[i],ay=seg[i+1],vx=seg[i+2]-ax,vy=seg[i+3]-ay,L2=vx*vx+vy*vy||1,t=clamp(((x-ax)*vx+(y-ay)*vy)/L2,0,1),d=Math.hypot(x-ax-vx*t,y-ay-vy*t);if(d<best)best=d;}return best;}
export function findSet(wantVillage,from){for(let r=0;r<40;r++)for(let gy=-r;gy<=r;gy++)for(let gx=-r;gx<=r;gx++){if(Math.max(Math.abs(gx),Math.abs(gy))!==r)continue;const st=settlement(gx+from,gy);if(st&&st.village===wantVillage)return[st.x,st.y,st.n];}return null;}
