// world/plan.ts — the layout of a settlement: its streets, square, plots and buildings. One model for every size
// (farms, villages and towns here; walled cities in world/city.ts; the player's own settlement later), so buildings never
// overlap: each one stands on a plot along a street, facing it, on dry land clear of every street and road.
// Pure and deterministic: settlements.ts gives the site (centre, size, the roads passing nearby) and caches the plan.
// Every road inside a settlement belongs to its plan (streets, and the spur that joins it to its anchor's roads), so
// one rule keeps every building's walls a verge clear of every road's drawn edge (clearOf).
import {TAU} from '../core/math';
import {h32,vn} from '../core/noise';
import {gMM,gPM,height} from './terrain';
import {waterAt} from './water';
declare const __SHOWCASE__:boolean;

/** a building record, as chunks and renderers read it (world/chunkgen.ts houses): centre, half length a along rot,
 *  half width b, roof and wall colours, ground height, kind (0 house, 1 church, 2 bell tower, 3 barn, 4 windmill) */
export interface Bld { x:number; y:number; a:number; b:number; rot:number; roof:number; wall:number; h:number; kind:number; snow?:number;
  /** what it is for, beyond a home ('smithy', 'inn', 'stall'): shops and services hang off this later */
  role?:string;
  /** 2: a town house of two storeys */
  storeys?:number;
  /** a farmstead's yard, for one out among a town's fields (world/people.ts walks from here) */
  yard?:[number,number];
  /** 1: the door is on the +V side (V = rot + 90°), facing the street or yard; else the renderer picks a side */
  door?:number;
  /** a house on a street: which of the plan's fronts it faces, and how far along it its plot is (world/people.ts
   *  walks from here) */
  on?:number; at?:number }
export interface Plan {
  /** streets of the settlement itself, polylines [x,y,…] (roads.ts-style: drawn and treated as roads) */
  streets:number[][];
  /** the square (packed earth) */
  square:{x:number,y:number,r:number}|null;
  /** gardens and yards around buildings, as discs [x,y,r] */
  yards:number[];
  buildings:Bld[];
  /** direction of the main street (field rows follow it) */
  a:number;
  /** the road from the site's anchor to the settlement (null when the anchor has no roads or is on a street) */
  spur:number[]|null;
  /** the lines houses face: [0] the main street (or the road through), then the other streets */
  fronts:number[][];
  /** where each front starts on another: [front it joins, arc position there] ([0] joins nothing: [-1, 0]) */
  joins:[number,number][];
  /** streets laid with cobbles (a town's main streets) */
  paved?:number[][];
  /** a city's wall (world/city.ts): its centre, and its radius along RAYS rays evenly round from angle a0 */
  wall?:{x:number,y:number,a0:number,r:number[]};
  /** a city's keep-out zones (its castle's or keep's ward, a market square, a cathedral close): centre, the frame's
   *  U, half the side; cobbled, or a lawn (settlements.ts settledAt) */
  wards?:{x:number,y:number,U:[number,number],h:number,lawn?:boolean}[];
  /** a city's type and the districts it got (world/districts.ts) */
  city?:{type:string,kinds:string[],districts:{kind:string,x:number,y:number,t?:number,w?:number,r0?:number,r1?:number}[]};
}
export interface Site { x:number; y:number; h:number; id:number;
  /** laid out along streets (hamlets and villages) rather than round a farmyard */
  village:boolean;
  /** settlements.ts TIERS: only a village has a square, a church and a smithy */
  tier:'farm'|'hamlet'|'village'|'town'|'city';
  houses:number; cold:boolean;
  /** where the spur road from the anchor comes in from (null: the settlement is on its anchor) */
  from:[number,number]|null;
  /** roads between settlements passing nearby, polylines: the plan lines its houses along one that runs through it */
  roads:number[][];
  /** whether the anchor has roads to other settlements: then a spur joins the settlement to it */
  linked:boolean;
  /** a city: whether it's its kingdom's capital, and how far its capital is (world/kingdoms.ts) */
  capital?:boolean; capDist?:number }

/** keeps clear of each other by this much (units) */
const FREE=.8;
/** a road or street is drawn on every ground square whose centre lies within ROAD_HALF of its line
 *  (world/chunkgen.ts), so its paint reaches up to half a square's diagonal further */
export const ROAD_HALF=1.6;
export const PAINT=ROAD_HALF+.71;
/** how far a roof reaches past the walls (render/cpu/models.js), and the strip of grass left between a road's
 *  drawn edge and the eaves */
export const EAVE=.35,VERGE=.8;
/** points round a building's walls, at most a unit apart (a windmill is a × a) */
export function rim(b:Bld){const c=Math.cos(b.rot),s=Math.sin(b.rot),A=b.a,B=b.kind===4?b.a:b.b,pts:number[]=[b.x,b.y];
  for(const[u0,v0,u1,v1]of[[-A,-B,A,-B],[A,-B,A,B],[A,B,-A,B],[-A,B,-A,-B]]){const n=Math.ceil(Math.hypot(u1-u0,v1-v0));
    for(let i=0;i<n;i++){const u=u0+(u1-u0)*i/n,v=v0+(v1-v0)*i/n;pts.push(b.x+u*c-v*s,b.y+u*s+v*c);}}
  return pts;}
/** whether a building's eaves stay a verge (plus extra) clear of the drawn edge of every line */
export function clearOf(b:Bld,lines:number[][],extra=0){const m=PAINT+EAVE+VERGE+extra,R=Math.hypot(b.a,b.b)+m,P=rim(b);
  for(const l of lines){if(lineDist(l,b.x,b.y)>R)continue;for(let i=0;i<P.length;i+=2)if(lineDist(l,P[i],P[i+1])<m)return false;}
  return true;}
/** the part of a polyline within r of (x, y) (its points, plus the step either side) */
function clipNear(p:number[],x:number,y:number,r:number){let i0=-1,i1=-1;for(let i=0;i<p.length;i+=2)if(Math.hypot(p[i]-x,p[i+1]-y)<r){if(i0<0)i0=i;i1=i;}
  return i0<0?[]:p.slice(Math.max(0,i0-2),Math.min(p.length,i1+4));}
/** a street cut short before it comes within a road's width (and a verge) of a building; null if too short */
function cutAt(pts:number[],bs:Bld[]){
  for(let i=2;i<pts.length;i+=2){const x=pts[i],y=pts[i+1];
    if(bs.some(b=>Math.hypot(b.x-x,b.y-y)<Math.hypot(b.a,b.kind===4?b.a:b.b)+PAINT+EAVE+VERGE))return i>=6?pts.slice(0,i):null;}
  return pts;}
/** the spur from (ax, ay) to (bx, by): gently bent, null when shorter than a few units */
export function spurLine(ax:number,ay:number,bx:number,by:number,id:number){const dx=bx-ax,dy=by-ay,L=Math.hypot(dx,dy);if(L<3)return null;
  const pts:number[]=[],NS=Math.max(2,Math.round(L/14)),o0=(h32(id,5,91)-.5)*L*.25;
  for(let i=0;i<=NS;i++){const t=i/NS,o=o0*Math.sin(Math.PI*t);pts.push(ax+dx*t-dy/L*o,ay+dy*t+dx/L*o);}
  return pts;}
/** whether two buildings' footprints (rotated rectangles; a windmill is a × a) come closer than FREE: separating axes */
export function overlaps(A:Bld,B:Bld){
  const cs=(h:Bld)=>{const c=Math.cos(h.rot),s=Math.sin(h.rot),a=h.a+FREE/2,b=(h.kind===4?h.a:h.b)+FREE/2;return[[a,b],[-a,b],[-a,-b],[a,-b]].map(([u,v])=>[h.x+u*c-v*s,h.y+u*s+v*c]);};
  const ca=cs(A),cb=cs(B);
  for(const R of[A,B])for(const t of[R.rot,R.rot+Math.PI/2]){const ax=Math.cos(t),ay=Math.sin(t),pa=ca.map(p=>p[0]*ax+p[1]*ay),pb=cb.map(p=>p[0]*ax+p[1]*ay);
    if(Math.max(...pa)<Math.min(...pb)||Math.max(...pb)<Math.min(...pa))return false;}
  return true;}
/** dry land: no water and no cut river bank */
export const dry=(x:number,y:number,h:number)=>{const w=waterAt(x,y,h);return!w||(!w.wet&&w.ground>h-.3&&w.bank>2);};
/** land a settlement may use: lowland, not mountain or mesa */
export const usable=(h:number)=>h>1.2&&h<24&&gMM<.2&&gPM<.3;

/** distance from (x,y) to a polyline */
function lineDist(pts:number[],x:number,y:number){let d=1e9;
  for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],vx=pts[i+2]-ax,vy=pts[i+3]-ay,L2=vx*vx+vy*vy||1e-6,t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/L2));d=Math.min(d,Math.hypot(x-ax-vx*t,y-ay-vy*t));}
  return d;}
/** the point of a polyline nearest (x,y): [x, y, tangent angle, arc position] */
function nearestOn(pts:number[],x:number,y:number):[number,number,number,number]{let best=1e9,r:[number,number,number,number]=[x,y,0,0],s=0;
  for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],vx=pts[i+2]-ax,vy=pts[i+3]-ay,L=Math.hypot(vx,vy)||1e-6,t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/(L*L)));
    const px=ax+vx*t,py=ay+vy*t,d=Math.hypot(x-px,y-py);if(d<best){best=d;r=[px,py,Math.atan2(vy,vx),s+t*L];}s+=L;}
  return r;}
/** point and tangent at arc position s along a polyline (clamped) */
function along(pts:number[],s:number):[number,number,number]|null{
  if(s<0)return null;for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],vx=pts[i+2]-ax,vy=pts[i+3]-ay,L=Math.hypot(vx,vy);
    if(s<=L){const t=s/(L||1);return[ax+vx*t,ay+vy*t,Math.atan2(vy,vx)];}s-=L;}
  return null;}
/** a polyline's points in reverse order */
const reversed=(pts:number[])=>{const o:number[]=[];for(let i=pts.length-2;i>=0;i-=2)o.push(pts[i],pts[i+1]);return o;};
const arcLen=(pts:number[])=>{let L=0;for(let i=0;i+3<pts.length;i+=2)L+=Math.hypot(pts[i+2]-pts[i],pts[i+3]-pts[i+1]);return L;};

/** a street walked out from (x,y) heading a: 5-unit steps that wander a little and prefer level ground, stopping at
 *  water, steep or unusable land, or beyond reach r of the centre (cx,cy) */
export function walkStreet(x:number,y:number,a:number,len:number,cx:number,cy:number,r:number,seed:number){
  const pts=[x,y];let h=height(x,y);
  for(let s=0;s<len;s+=5){let best:[number,number,number,number]|null=null;
    for(const da of[-.28,0,.28]){const b=a+da+(vn(seed*.13+s*.05,seed*.07)-.5)*.3,nx=x+Math.cos(b)*5,ny=y+Math.sin(b)*5,nh=height(nx,ny);
      if(!usable(nh)||!dry(nx,ny,nh)||Math.hypot(nx-cx,ny-cy)>r)continue;const cost=Math.abs(nh-h)+Math.abs(da)*.6;if(!best||cost<best[0])best=[cost,nx,ny,b];}
    if(!best||best[0]>2.2)break;x=best[1];y=best[2];a=best[3];h=height(x,y);pts.push(x,y);}
  return pts.length>=4?pts:null;}

export const ROOFS_V=[0xa84a32,0xb65a38,0x9c4430,0xa85a3c,0x7c5a3e,0x5b5e68],ROOFS_F=[0xb08f52,0xb08f52,0x9a4e36,0x7c5a3e],WALLS=[0xdcd5c2,0xdcd5c2,0xe9e5da,0xb7a07c,0xa3a096];

/** lays out a village or farm on a site */
export function planSettlement(s:Site,reach:number):Plan{
  const{x,y,id,village}=s,R=reach-6;
  if(s.tier==='town')return planTown(s,reach);
  const out:Plan={streets:[],square:null,yards:[],buildings:[],a:0,spur:null,fronts:[],joins:[]};
  const fronts=out.fronts; // polylines houses may face: the village's own streets and a road through it
  /** every road and street a building must keep clear of */
  const all=():number[][]=>[...s.roads,...out.streets,...(out.spur?[out.spur]:[])];
  const far=s.from&&Math.hypot(x-s.from[0],y-s.from[1])>20;
  // the main street: a road between settlements running through the village if there is one; else a street of
  // its own, along the spur road's direction or across the slope
  let cx=x,cy=y,a0:number;
  const road=s.roads.map(p=>({p,d:lineDist(p,x,y)})).filter(r=>r.d<26).sort((a,b)=>a.d-b.d)[0];
  if(road&&(village||!far)){const[px,py,ta]=nearestOn(road.p,x,y),ph=height(px,py);a0=ta;
    if(village){if(usable(ph)&&dry(px,py,ph)){cx=px;cy=py;}fronts.push(road.p);}}
  else if(far)a0=Math.atan2(y-s.from![1],x-s.from![0]);
  else{const gx=height(x+4,y)-height(x-4,y),gy=height(x,y+4)-height(x,y-4);a0=Math.hypot(gx,gy)>.4?Math.atan2(gx,-gy):h32(id,1,70)*TAU;}
  if(village&&!fronts.length){const L=24+s.houses*2.5,A=walkStreet(x,y,a0,L,x,y,R,id),B=walkStreet(x,y,a0+Math.PI,L,x,y,R,id+17);
    // one street from B's far end through the centre to A's far end (B was walked outward, so its points reverse)
    let main=[...(B?reversed(B.slice(2)):[]),x,y,...(A?A.slice(2):[])];
    if(main.length<4)main=[x-Math.cos(a0)*10,y-Math.sin(a0)*10,x+Math.cos(a0)*10,y+Math.sin(a0)*10]; // a stub
    out.streets.push(main);fronts.push(main);}
  out.a=a0;
  // the spur from the anchor: to the nearest point of the main street, or into a farm's yard
  if(s.linked&&s.from){const[ex,ey]=village?nearestOn(fronts[0],s.from[0],s.from[1]):[x,y];out.spur=spurLine(s.from[0],s.from[1],ex,ey,id);}
  const place=(b:Bld)=>{if(out.buildings.some(o=>overlaps(o,b)))return false;out.buildings.push(b);return true;};
  const footOk=(b:Bld)=>{const c=Math.cos(b.rot),sn=Math.sin(b.rot);let lo=1e9,hi=-1e9;
    for(const[u,v]of[[0,0],[b.a,b.b],[-b.a,b.b],[-b.a,-b.b],[b.a,-b.b]]){const px=b.x+u*c-v*sn,py=b.y+u*sn+v*c,hh=height(px,py);
      if(!usable(hh)||!dry(px,py,hh)||Math.hypot(px-x,py-y)>R)return false;lo=Math.min(lo,hh);hi=Math.max(hi,hh);}
    return hi-lo<1.8;};
  /** whether a building may stand where it is: dry, level enough, in reach, off every road */
  const fits=(b:Bld)=>footOk(b)&&clearOf(b,all());
  if(village){
    // a village's square on the main street, the church on one side of it with its bell tower at the far end
    const big=s.tier==='village',sr=big?6+s.houses*.15:0;if(big)out.square={x:cx,y:cy,r:sr};
    if(big)for(const side of h32(id,2,71)<.5?[1,-1]:[-1,1]){const nx=-Math.sin(a0)*side,ny=Math.cos(a0)*side,ch:Bld={x:cx+nx*(sr+5.1),y:cy+ny*(sr+5.1),a:4.6,b:2.4,rot:a0+Math.PI/2,roof:0x5b5e68,wall:0x9d9a90,h:0,kind:1};
      const tw:Bld={x:ch.x+nx*4.8,y:ch.y+ny*4.8,a:1.6,b:1.6,rot:a0,roof:0x5b5e68,wall:0x9d9a90,h:0,kind:2};
      // the tower stands against the church's far gable, so it joins the plan with it rather than through place()
      if(fits(ch)&&fits(tw)&&place(ch)){ch.h=tw.h=height(ch.x,ch.y);out.buildings.push(tw);break;}}
    // side lanes off the main street (or the road through), alternating either way from the centre: two to four
    // in a village, one in a bigger hamlet
    const lanes=big?2+Math.min(2,Math.floor((s.houses-25)/8)):s.houses>=9?1:0,main=fronts[0],mid=nearestOn(main,cx,cy)[3];
    for(let k=0;k<lanes;k++){const at=along(main,mid+(k&1?-1:1)*(sr+8+(k>>1)*30+h32(id,k,72)*10));if(!at)continue;
      const side=h32(id,k,73)<.5?1:-1,walked=walkStreet(at[0],at[1],at[2]+side*(Math.PI/2+(h32(id,k,74)-.5)*.5),(big?30:22)+h32(id,k,75)*(big?24:14),x,y,R,id+31*k+5);
      const lane=walked&&cutAt(walked,out.buildings); // cut short of the church, as a town's lanes are
      if(lane){out.streets.push(lane);fronts.push(lane);}}
    // plots along the streets, nearest the square first, both sides; each house faces its street, a verge and a
    // front garden back from it
    const slots:[number,number,number][]=[];// [distance from square, street index, arc position]
    fronts.forEach((p,fi)=>{const L=arcLen(p),m=nearestOn(p,cx,cy)[3];for(let o=sr+4;o<Math.min(L,R*2);o+=8.5){for(const sg of[1,-1]){const sp=m+sg*o;if(sp>0&&sp<L)slots.push([o+fi*3,fi,sp]);}}});
    slots.sort((a,b)=>a[0]-b[0]);
    const roofs=ROOFS_V;let n=0,k=0,smithy=false;
    for(const[,fi,sp]of slots){if(n>=s.houses)break;const at=along(fronts[fi],sp);if(!at)continue;
      for(const side of[1,-1]){if(n>=s.houses)break;k++;const q=h32(k,id,40);if(q<.12)continue; // the odd empty plot
        const a=2.4+q*1.6,b=1.7+h32(k,id,42)*.8,set=PAINT+EAVE+VERGE+.05+h32(k,id,41)*1.4,nx=-Math.sin(at[2])*side,ny=Math.cos(at[2])*side;
        // turned so that its +V side (the door) faces the street
        const hs:Bld={x:at[0]+nx*(set+b),y:at[1]+ny*(set+b),a,b,rot:at[2]+(side>0?Math.PI:0),roof:roofs[(h32(k,id,44)*roofs.length)|0],wall:WALLS[(h32(k,id,45)*WALLS.length)|0],h:0,kind:0,door:1};
        // a village's first plot by the square is its smithy: stone walls under a shingle roof (render/cpu/models.js
        // styleOf picks wall and roof styles by colour); a forge model of its own comes with the town buildings
        if(big&&!smithy){hs.role='smithy';hs.wall=0xa3a096;hs.roof=0x7c5a3e;}
        if(!fits(hs))continue;hs.h=Math.max(1,height(hs.x,hs.y));hs.on=fi;hs.at=sp;if(place(hs)){n++;if(hs.role)smithy=true;out.yards.push(hs.x+nx*1.5,hs.y+ny*1.5,a+2.5);}}}
  }else{
    // a farmstead round its yard, where the spur and any road arrive: the farmhouse on one side, the barn across
    // it, a cottage or two in a row with the farmhouse. Turned and mirrored until it keeps clear of the roads
    let best:Bld[]=[];
    for(let t=0;t<8&&best.length<1+s.houses;t++){const ang=a0+(t>>1)*Math.PI/2,side=(t&1)^(h32(id,3,37)<.5?1:0)?1:-1;
      const ca=Math.cos(ang),sa=Math.sin(ang),nx=-sa*side,ny=ca*side,face=side>0?0:Math.PI,got:Bld[]=[];
      const fh:Bld={x:x-nx*6,y:y-ny*6,a:2.6+h32(id,0,40)*1.2,b:2,rot:ang+face,roof:ROOFS_F[(h32(id,0,44)*4)|0],wall:WALLS[(h32(id,0,45)*5)|0],h:0,kind:0,door:1};
      if(!fits(fh))continue;got.push(fh);
      const barn:Bld={x:x+ca*4+nx*7,y:y+sa*4+ny*7,a:4.3,b:2.9,rot:ang+face+Math.PI,roof:h32(id,3,38)<.5?0xb08f52:0x7c5a3e,wall:h32(id,3,39)<.6?0x8a4a32:0x9a7a52,h:0,kind:3};
      if(fits(barn))got.push(barn);
      for(let k=1;k<s.houses;k++){const o=(k%2?1:-1)*(7+k*3),q=h32(k,id,40);
        const hs:Bld={x:fh.x+ca*o,y:fh.y+sa*o,a:2.2+q*1,b:1.6+q*.5,rot:ang+face,roof:ROOFS_F[(h32(k,id,44)*4)|0],wall:WALLS[(h32(k,id,45)*5)|0],h:0,kind:0,door:1};
        if(fits(hs)&&!got.some(o=>overlaps(o,hs)))got.push(hs);}
      if(got.length>best.length)best=got;}
    for(const b of best){b.h=b.kind===0?Math.max(1,height(b.x,b.y)):height(b.x,b.y);place(b);}
    out.yards.push(x,y,9);
  }
  if(village)addPier(out,cx,cy,id);
  return finish(out,s);
}
/** (the showcase) whether a pier from the shore at (sx, sy) heading (ux, uy) reaches open water: water all the way out
 *  REACH units and to either side of the way out (SIDE radians off it, at the two distances in WIDE), and a boat's
 *  depth (DEEP) within the pier's reach (PIER), so not out over flats, up a channel or into a lagoon behind a bar */
export const OPEN={REACH:40,SIDE:.55,WIDE:[22,34],DEEP:.6,PIER:22};
function openWater(sx:number,sy:number,ux:number,uy:number){let deep=false;
  for(let d=2;d<=OPEN.REACH;d+=2){const h=height(sx+ux*d,sy+uy*d);if(h>=0)return false;if(d<=OPEN.PIER&&-h>=OPEN.DEEP)deep=true;}
  for(const s of[-OPEN.SIDE,OPEN.SIDE]){const c=Math.cos(s),n=Math.sin(s),vx=ux*c-uy*n,vy=ux*n+uy*c;for(const d of OPEN.WIDE)if(height(sx+vx*d,sy+vy*d)>=0)return false;}
  return deep;}
/** a pier out into the sea from the nearest shore within reach of a hamlet, village or town, with a path down to it
 *  from the nearest street: a kind 10 deck (world/edits.ts MODEL.PIER) on piles, standing in the water */
function addPier(out:Plan,x:number,y:number,id:number){
  let best:{d:number,a:number,sx:number,sy:number}|null=null;
  for(let k=0;k<32;k++){const a=k/32*TAU+h32(id,k,98)*.1,ux=Math.cos(a),uy=Math.sin(a);let last:number[]|null=null;
    for(let d=6;d<=96;d+=2){const px=x+ux*d,py=y+uy*d;if(height(px,py)<0){if(last&&(!best||d<best.d)&&(!__SHOWCASE__||openWater(last[0],last[1],ux,uy)))best={d,a,sx:last[0],sy:last[1]};break;}last=[px,py];}}
  if(!best)return;
  const ux=Math.cos(best.a),uy=Math.sin(best.a);let len=10;while(len<22&&height(best.sx+ux*len,best.sy+uy*len)>-1.4)len+=2;
  const pier:Bld={x:best.sx+ux*(len/2-1.5),y:best.sy+uy*(len/2-1.5),a:len/2+1.5,b:1.3,rot:best.a,roof:0,wall:0,h:.9,kind:11};
  if(out.buildings.some(o=>overlaps(o,pier)))return;
  // the path: from the nearest point of any street (or the middle) to the pier's landward end, clear of buildings
  const root=[best.sx-ux*2.5,best.sy-uy*2.5];let start=[x,y],sd=Math.hypot(root[0]-x,root[1]-y);
  for(const f of out.fronts){const q=nearestOn(f,root[0],root[1]),d=Math.hypot(q[0]-root[0],q[1]-root[1]);if(d<sd){sd=d;start=[q[0],q[1]];}}
  const path=[start[0],start[1],root[0],root[1]];
  if(out.buildings.some(b=>{const P=rim(b);for(let i=0;i<P.length;i+=2)if(lineDist(path,P[i],P[i+1])<PAINT+EAVE)return true;return false;}))return;
  out.streets.push(path);out.buildings.push(pier);
}
/** where each front starts: on the main street [0] at its nearest point (lanes are walked out from it) */
function finish(out:Plan,s:Site){
  out.joins=out.fronts.map((l,i)=>i?[0,nearestOn(out.fronts[0],l[0],l[1])[3]] as [number,number]:[-1,0] as [number,number]);
  if(s.cold)for(const b of out.buildings)b.snow=1;
  return out;
}

/** a town (settlements.ts TIERS.town): a market square where main streets meet, lanes off them, a church, an inn on
 *  the square, a row of forges, stalls on the square, and houses packed along every street, two storeys near the
 *  middle. Same rules as a village: plots face their street, every eave a verge clear of every road */
function planTown(s:Site,reach:number):Plan{
  const{x,y,id}=s,R=reach-6,out:Plan={streets:[],square:null,yards:[],buildings:[],a:0,spur:null,fronts:[],joins:[]};
  const all=():number[][]=>[...s.roads,...out.streets,...(out.spur?[out.spur]:[])];
  const place=(b:Bld)=>{if(out.buildings.some(o=>overlaps(o,b)))return false;out.buildings.push(b);return true;};
  const footOk=(b:Bld)=>{const c=Math.cos(b.rot),sn=Math.sin(b.rot);let lo=1e9,hi=-1e9;
    for(const[u,v]of[[0,0],[b.a,b.b],[-b.a,b.b],[-b.a,-b.b],[b.a,-b.b]]){const px=b.x+u*c-v*sn,py=b.y+u*sn+v*c,hh=height(px,py);
      if(!usable(hh)||!dry(px,py,hh)||Math.hypot(px-x,py-y)>R)return false;lo=Math.min(lo,hh);hi=Math.max(hi,hh);}
    return hi-lo<2.2;};
  // town houses stand closer to the street than village houses: half a verge
  const TV=-VERGE*.5,fits=(b:Bld)=>footOk(b)&&clearOf(b,all(),TV);
  // the main streets: walked out from the market square in four directions (the first toward the anchor's roads)
  const far=s.from&&Math.hypot(x-s.from[0],y-s.from[1])>20;
  const gx=height(x+4,y)-height(x-4,y),gy=height(x,y+4)-height(x,y-4);
  const a0=far?Math.atan2(s.from![1]-y,s.from![0]-x):Math.hypot(gx,gy)>.4?Math.atan2(gx,-gy):h32(id,1,70)*TAU;out.a=a0;
  const sr=14+Math.min(6,s.houses*.02);out.square={x,y,r:sr};
  for(let k=0;k<4;k++){const a=a0+k*Math.PI/2+(h32(id,k,76)-.5)*.35,m=walkStreet(x,y,a,R,x,y,R,id+11*k);
    if(m){out.streets.push(m);out.fronts.push(m);out.joins.push(out.fronts.length===1?[-1,0]:[0,0]);}}
  if(!out.fronts.length)return out;
  // a road through town is a street too
  const road=s.roads.map(p=>({p,d:lineDist(p,x,y)})).filter(r=>r.d<30).sort((a,b)=>a.d-b.d)[0];
  if(road){out.fronts.push(road.p);out.joins.push([0,0]);}
  // the main streets are cobbled, and a road through town as far as the houses go
  out.paved=[...out.streets,...(road?[clipNear(road.p,x,y,R*.8)]:[])];
  // on the square: the church across from the first main street, the inn beside it, stalls in two rows
  const onSquare=(ang:number,a:number,b:number,extra=0):Bld=>{const d=sr+b+PAINT+EAVE+VERGE+extra;return{x:x+Math.cos(ang)*d,y:y+Math.sin(ang)*d,a,b,rot:ang+Math.PI/2,roof:0,wall:0,h:0,kind:0,door:1};}; // +V (the door) faces the square
  church:for(const extra of[0,8])for(const da of[.75,1.25,.25,-.25,.625,.875,1.125,1.375,.375,.125,-.125,-.375].map(f=>f*Math.PI)){const ang=a0+da,d=sr+6.2+PAINT+extra,ch:Bld={x:x+Math.cos(ang)*d,y:y+Math.sin(ang)*d,a:6.2,b:3.3,rot:ang+Math.PI,roof:0x5b5e68,wall:0x9d9a90,h:0,kind:1}; // its door gable to the square
    const tw:Bld={x:ch.x+Math.cos(ang)*6.4,y:ch.y+Math.sin(ang)*6.4,a:2,b:2,rot:ang,roof:0x5b5e68,wall:0x9d9a90,h:0,kind:2};
    if(fits(ch)&&fits(tw)&&place(ch)){ch.h=tw.h=height(ch.x,ch.y);out.buildings.push(tw);break church;}}
  inn:for(const extra of[0,8])for(const da of[-.25,.25,-.75,-.125,.125,-.375,.375,-.625,.625].map(f=>f*Math.PI)){const inn=onSquare(a0+da,4.4,3.1,extra);inn.roof=0x7c5a3e;inn.wall=0xdcd5c2;inn.storeys=2;inn.role='inn';
    if(fits(inn)&&place(inn)){inn.h=height(inn.x,inn.y);break inn;}}
  const ca=Math.cos(a0+Math.PI/2),sa=Math.sin(a0+Math.PI/2),ua=Math.cos(a0),va=Math.sin(a0);
  for(const side of[1,-1])for(let k=-4;k<=4;k++){const off=k*3.4,lat=side*sr*.5,st:Bld={x:x+ua*off+ca*lat,y:y+va*off+sa*lat,a:1.3,b:.9,rot:a0+(side>0?Math.PI:0),
      roof:[0xb03a2e,0x3a6a9a,0x8a9a3a,0xc08a2a][(h32(id,k+9,side+80)*4)|0],wall:0x8a6a48,h:0,kind:8,role:'stall'};
    if(Math.hypot(st.x-x,st.y-y)<sr-1.5&&fits(st)&&place(st))st.h=height(st.x,st.y);} // (none on the streets crossing the square)
  // cross lanes off the main streets every block, out to both sides, stopping short of the buildings on the square
  const mains=out.fronts.length;
  for(let fi=0;fi<mains;fi++){const m=out.fronts[fi],L=arcLen(m);
    for(let k=0,o=sr+16;o<Math.min(L,R)-10;o+=34+h32(id,fi*16+k,77)*8,k++){const at=along(m,o);if(!at)continue;
      for(const side of[1,-1]){const j=fi*32+k*2+(side>0?1:0),lane=walkStreet(at[0],at[1],at[2]+side*(Math.PI/2+(h32(id,j,78)-.5)*.3),40+h32(id,j,79)*35,x,y,R,id+97*j);
        const cut=lane&&cutAt(lane,out.buildings);if(cut){out.streets.push(cut);out.fronts.push(cut);out.joins.push([fi,o]);}}}}
  // and a back lane off each of those, partway along, to one side
  for(let li=mains,n0=out.fronts.length;li<n0;li++){const l=out.fronts[li],at=along(l,26+h32(id,li,85)*6);if(!at||arcLen(l)<40)continue;
    const side=li&1?1:-1,lane=walkStreet(at[0],at[1],at[2]+side*Math.PI/2,30+h32(id,li,86)*25,x,y,R,id+311*li),cut=lane&&cutAt(lane,out.buildings);
    if(cut&&lineDist(cut,x,y)>sr+6){out.streets.push(cut);out.fronts.push(cut);out.joins.push([li,arcLen(l)>0?nearestOn(l,cut[0],cut[1])[3]:0]);}}
  if(s.linked&&s.from)out.spur=spurLine(s.from[0],s.from[1],...(nearestOn(out.fronts[0],s.from[0],s.from[1]).slice(0,2) as [number,number]),id);
  // plots along every street, nearest the square first; forges on the way out along the third main street
  const slots:[number,number,number][]=[];
  out.fronts.forEach((p,fi)=>{const L=arcLen(p),m=fi<mains?0:nearestOn(p,x,y)[3];for(let o=fi<mains?sr+5:4;o<Math.min(L,R*1.6);o+=6.4){for(const sg of[1,-1]){const sp=m+sg*o;if(sp<=0||sp>=L)continue;
    const pt=along(p,sp)!;slots.push([Math.hypot(pt[0]-x,pt[1]-y),fi,sp]);}}});
  slots.sort((a,b)=>a[0]-b[0]);
  // the forges go along the longest main street after the first (the way out to the crafts)
  let n=0,k=0,forges=0;const crafts=mains<2?0:[...Array(mains-1).keys()].map(i=>i+1).sort((a,b)=>arcLen(out.fronts[b])-arcLen(out.fronts[a]))[0];
  // (once the houses are all placed, the walk goes on for the forges alone; a town whose crafts street has no room for
  // any puts smaller ones along its other streets)
  const plots=(craft:(fi:number)=>boolean,small=false)=>{for(const[dist,fi,sp]of slots){if(n>=s.houses&&forges>=3)break;const at=along(out.fronts[fi],sp);if(!at)continue;
    for(const side of[1,-1]){k++;const q=h32(k,id,40);if(q<.06)continue;
      const forge=craft(fi)&&forges<3&&dist>sr+8&&dist<sr+110;if(!forge&&n>=s.houses)continue;const a=forge?(small?2.3:2.8):2.1+q*.7,b=forge?(small?1.9:2.2):2.5+h32(k,id,42)*.7;
      const set=PAINT+EAVE+VERGE*.5+.05+h32(k,id,41)*.6,nx=-Math.sin(at[2])*side,ny=Math.cos(at[2])*side;
      const hs:Bld={x:at[0]+nx*(set+b),y:at[1]+ny*(set+b),a,b,rot:at[2]+(side>0?Math.PI:0),roof:ROOFS_V[(h32(k,id,44)*ROOFS_V.length)|0],wall:WALLS[(h32(k,id,45)*WALLS.length)|0],h:0,kind:forge?9:0,door:1};
      if(forge){hs.role='smithy';hs.roof=0x7c5a3e;}else if(dist<R*.55)hs.storeys=2;
      if(!fits(hs))continue;hs.h=Math.max(1,height(hs.x,hs.y));hs.on=fi;hs.at=sp;
      if(place(hs)){if(forge)forges++;else n++;out.yards.push(hs.x+nx*1.2,hs.y+ny*1.2,a+1.6);}}}};
  plots(fi=>fi===crafts);if(!forges)plots(fi=>fi>0&&fi!==crafts,true);
  // farmsteads out among the fields, between the main streets: farmhouse and barn either side of a yard
  const edge=Math.max(sr+30,...out.buildings.map(b=>Math.hypot(b.x-x,b.y-y)));
  for(let k=0;k<6;k++){const ang=a0+Math.PI/4+k*Math.PI/3+(h32(id,k,87)-.5)*.5,d=Math.min(edge+18+h32(id,k,88)*25,R+25),ux=Math.cos(ang),uy=Math.sin(ang),fx=x+ux*d,fy=y+uy*d;
    const fh:Bld={x:fx-ux*4.2,y:fy-uy*4.2,a:2.6+h32(id,k,89)*.8,b:2,rot:ang-Math.PI/2,roof:ROOFS_F[(h32(id,k,90)*4)|0],wall:WALLS[(h32(id,k,91)*5)|0],h:0,kind:0,door:1,yard:[fx,fy]};
    const barn:Bld={x:fx+ux*5.4,y:fy+uy*5.4,a:4.1,b:2.8,rot:ang-Math.PI/2,roof:h32(id,k,92)<.5?0xb08f52:0x7c5a3e,wall:h32(id,k,93)<.6?0x8a4a32:0x9a7a52,h:0,kind:3,yard:[fx,fy]};
    const ok=(b:Bld)=>{const c=Math.cos(b.rot),sn=Math.sin(b.rot);let lo=1e9,hi=-1e9;
      for(const[u,v]of[[0,0],[b.a,b.b],[-b.a,b.b],[-b.a,-b.b],[b.a,-b.b]]){const px=b.x+u*c-v*sn,py=b.y+u*sn+v*c,hh=height(px,py);if(!usable(hh)||!dry(px,py,hh))return false;lo=Math.min(lo,hh);hi=Math.max(hi,hh);}
      return hi-lo<1.8&&clearOf(b,all())&&!out.buildings.some(o=>overlaps(o,b));};
    if(ok(fh)&&ok(barn)){fh.h=Math.max(1,height(fh.x,fh.y));barn.h=height(barn.x,barn.y);out.buildings.push(fh,barn);out.yards.push(fx,fy,6);}}
  addPier(out,x,y,id);addPier(out,x,y,id+7); // a town's harbour: two piers where there's room
  if(s.cold)for(const b of out.buildings)b.snow=1;
  return out;
}

/** a windmill out among a settlement's fields (rf: how far they reach), if a dry spot clear of buildings and roads
 *  (with room for its sails) is found */
export function placeMill(p:Plan,x:number,y:number,rf:number,id:number,gx:number,gy:number,roads:number[][]){
  const lines=[...roads,...p.streets,...(p.spur?[p.spur]:[])];
  for(let tries=0;tries<6;tries++){const an=h32(gx,gy,41+tries)*TAU,rr=rf*(.55+.2*h32(gx,gy,48+tries)),wx=x+Math.cos(an)*rr,wy=y+Math.sin(an)*rr,wh=height(wx,wy);
    const m:Bld={x:wx,y:wy,a:2,b:2,rot:h32(gx,gy,47)*TAU,roof:h32(gx,gy,46)<.5?0xb08f52:0x6e5440,wall:h32(gx,gy,45)<.7?0xe6e0d0:0xa3a096,h:wh,kind:4};
    if(wh>1.2&&gMM<.2&&dry(wx,wy,wh)&&!p.buildings.some(o=>overlaps(o,m))&&clearOf(m,lines,1.5)){p.buildings.push(m);return;}}
  void id;
}
export {lineDist,nearestOn,along,arcLen,reversed};
