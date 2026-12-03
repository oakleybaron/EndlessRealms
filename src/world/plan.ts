// world/plan.ts — the layout of a settlement: its streets, square, plots and buildings. One model for every size
// (farms and villages now; towns, walled cities and the player's own settlement later), so buildings never
// overlap: each one stands on a plot along a street, facing it, on dry land clear of every street and road.
// Pure and deterministic: settlements.ts gives the site (centre, size, the roads passing nearby) and caches the plan.
import {TAU} from '../core/math';
import {h32,vn} from '../core/noise';
import {gMM,gPM,height} from './terrain';
import {waterAt} from './water';

/** a building record, as chunks and renderers read it (world/chunkgen.ts houses): centre, half length a along rot,
 *  half width b, roof and wall colours, ground height, kind (0 house, 1 church, 2 bell tower, 3 barn, 4 windmill) */
export interface Bld { x:number; y:number; a:number; b:number; rot:number; roof:number; wall:number; h:number; kind:number; snow?:number }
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
}
export interface Site { x:number; y:number; h:number; id:number; village:boolean; houses:number; cold:boolean;
  /** where the spur road from the anchor comes in from (null: the settlement is on its anchor) */
  from:[number,number]|null;
  /** roads between settlements passing nearby, polylines: the plan lines its houses along one that runs through it */
  roads:number[][] }

/** keeps clear of each other by this much (units) */
const FREE=.8;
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
const usable=(h:number)=>h>1.2&&h<24&&gMM<.2&&gPM<.3;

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
function walkStreet(x:number,y:number,a:number,len:number,cx:number,cy:number,r:number,seed:number){
  const pts=[x,y];let h=height(x,y);
  for(let s=0;s<len;s+=5){let best:[number,number,number,number]|null=null;
    for(const da of[-.28,0,.28]){const b=a+da+(vn(seed*.13+s*.05,seed*.07)-.5)*.3,nx=x+Math.cos(b)*5,ny=y+Math.sin(b)*5,nh=height(nx,ny);
      if(!usable(nh)||!dry(nx,ny,nh)||Math.hypot(nx-cx,ny-cy)>r)continue;const cost=Math.abs(nh-h)+Math.abs(da)*.6;if(!best||cost<best[0])best=[cost,nx,ny,b];}
    if(!best||best[0]>2.2)break;x=best[1];y=best[2];a=best[3];h=height(x,y);pts.push(x,y);}
  return pts.length>=4?pts:null;}

const ROOFS_V=[0xa84a32,0xb65a38,0x9c4430,0xa85a3c,0x7c5a3e,0x5b5e68],ROOFS_F=[0xb08f52,0xb08f52,0x9a4e36,0x7c5a3e],WALLS=[0xdcd5c2,0xdcd5c2,0xe9e5da,0xb7a07c,0xa3a096];

/** lays out a village or farm on a site */
export function planSettlement(s:Site,reach:number):Plan{
  const{x,y,id,village}=s,R=reach-6;
  const out:Plan={streets:[],square:null,yards:[],buildings:[],a:0};
  const fronts:number[][]=[]; // polylines houses may face: the village's own streets and a road through it
  const all=():number[][]=>[...s.roads,...out.streets];
  // the main street: a road between settlements running through the village if there is one; else a street of
  // its own, along the spur road's direction or across the slope
  let cx=x,cy=y,a0:number;
  const road=s.roads.map(p=>({p,d:lineDist(p,x,y)})).filter(r=>r.d<26).sort((a,b)=>a.d-b.d)[0];
  if(village&&road){const[px,py,ta]=nearestOn(road.p,x,y),ph=height(px,py);
    if(usable(ph)&&dry(px,py,ph)){cx=px;cy=py;}a0=ta;fronts.push(road.p);}
  else{
    if(s.from&&Math.hypot(x-s.from[0],y-s.from[1])>20)a0=Math.atan2(y-s.from[1],x-s.from[0]);
    else{const gx=height(x+4,y)-height(x-4,y),gy=height(x,y+4)-height(x,y-4);a0=Math.hypot(gx,gy)>.4?Math.atan2(gx,-gy):h32(id,1,70)*TAU;}
    if(village){const L=24+s.houses*2.5,A=walkStreet(x,y,a0,L,x,y,R,id),B=walkStreet(x,y,a0+Math.PI,L,x,y,R,id+17);
      // one street from B's far end through the centre to A's far end (B was walked outward, so its points reverse)
      let main=[...(B?reversed(B.slice(2)):[]),x,y,...(A?A.slice(2):[])];
      if(main.length<4)main=[x-Math.cos(a0)*10,y-Math.sin(a0)*10,x+Math.cos(a0)*10,y+Math.sin(a0)*10]; // a stub
      out.streets.push(main);fronts.push(main);}}
  out.a=a0;
  const h0=height(cx,cy),place=(b:Bld)=>{if(out.buildings.some(o=>overlaps(o,b)))return false;out.buildings.push(b);return true;};
  // clear of every street and road: no corner or centre within half a street (plus a margin) of one
  const clearOfStreets=(b:Bld,m:number)=>{const c=Math.cos(b.rot),sn=Math.sin(b.rot);
    for(const[u,v]of[[0,0],[b.a,b.b],[-b.a,b.b],[-b.a,-b.b],[b.a,-b.b]]){const px=b.x+u*c-v*sn,py=b.y+u*sn+v*c;for(const p of all())if(lineDist(p,px,py)<m)return false;}
    return true;};
  const footOk=(b:Bld)=>{const c=Math.cos(b.rot),sn=Math.sin(b.rot);let lo=1e9,hi=-1e9;
    for(const[u,v]of[[0,0],[b.a,b.b],[-b.a,b.b],[-b.a,-b.b],[b.a,-b.b]]){const px=b.x+u*c-v*sn,py=b.y+u*sn+v*c,hh=height(px,py);
      if(!usable(hh)||!dry(px,py,hh)||Math.hypot(px-x,py-y)>R)return false;lo=Math.min(lo,hh);hi=Math.max(hi,hh);}
    return hi-lo<1.8;};
  if(village){
    // the square on the main street, the church on one side of it with its bell tower at the far end
    const sr=6+s.houses*.25;out.square={x:cx,y:cy,r:sr};
    for(const side of h32(id,2,71)<.5?[1,-1]:[-1,1]){const nx=-Math.sin(a0)*side,ny=Math.cos(a0)*side,ch:Bld={x:cx+nx*(sr+5.1),y:cy+ny*(sr+5.1),a:4.6,b:2.4,rot:a0+Math.PI/2,roof:0x5b5e68,wall:0x9d9a90,h:h0,kind:1};
      if(footOk(ch)&&clearOfStreets(ch,2.2)){ch.h=height(ch.x,ch.y);place(ch);place({x:ch.x+nx*4.8,y:ch.y+ny*4.8,a:1.6,b:1.6,rot:a0,roof:0x5b5e68,wall:0x9d9a90,h:ch.h,kind:2});break;}}
    // side lanes off the main street in bigger villages
    if(s.houses>=10&&out.streets.length){const main=out.streets[0],L=arcLen(main),mid=nearestOn(main,cx,cy)[3];
      for(let k=0;k<(s.houses>=13?2:1);k++){const at=along(main,mid+(k?-1:1)*(sr+8+h32(id,k,72)*10));if(!at)continue;
        const side=h32(id,k,73)<.5?1:-1,lane=walkStreet(at[0],at[1],at[2]+side*(Math.PI/2+(h32(id,k,74)-.5)*.5),22+h32(id,k,75)*14,x,y,R,id+31*k+5);
        if(lane){out.streets.push(lane);fronts.push(lane);}void L;}}
    // plots along the streets, nearest the square first, both sides; each house faces its street
    const slots:[number,number,number][]=[];// [distance from square, street index, arc position]
    fronts.forEach((p,fi)=>{const L=arcLen(p),m=nearestOn(p,cx,cy)[3];for(let o=sr+4;o<Math.min(L,R*2);o+=8.5){for(const sg of[1,-1]){const sp=m+sg*o;if(sp>0&&sp<L)slots.push([o+fi*3,fi,sp]);}}});
    slots.sort((a,b)=>a[0]-b[0]);
    const roofs=ROOFS_V;let n=0,k=0;
    for(const[,fi,sp]of slots){if(n>=s.houses)break;const at=along(fronts[fi],sp);if(!at)continue;
      for(const side of[1,-1]){if(n>=s.houses)break;k++;const q=h32(k,id,40);if(q<.12)continue; // the odd empty plot
        const a=2.4+q*1.6,b=1.7+h32(k,id,42)*.8,set=2.4+h32(k,id,41)*2,nx=-Math.sin(at[2])*side,ny=Math.cos(at[2])*side;
        const hs:Bld={x:at[0]+nx*(set+b),y:at[1]+ny*(set+b),a,b,rot:at[2],roof:roofs[(h32(k,id,44)*roofs.length)|0],wall:WALLS[(h32(k,id,45)*WALLS.length)|0],h:0,kind:0};
        if(!footOk(hs)||!clearOfStreets(hs,1.9))continue;hs.h=Math.max(1,height(hs.x,hs.y));if(place(hs)){n++;out.yards.push(hs.x+nx*1.5,hs.y+ny*1.5,a+2.5);}}}
  }else{
    // a farmstead: the farmhouse facing the spur road, a barn across the yard, a cottage or two beside the house
    const ca=Math.cos(a0),sa=Math.sin(a0),side=h32(id,3,37)<.5?1:-1;
    const fh:Bld={x:cx,y:cy,a:2.6+h32(id,0,40)*1.2,b:2,rot:a0,roof:ROOFS_F[(h32(id,0,44)*4)|0],wall:WALLS[(h32(id,0,45)*5)|0],h:h0,kind:0};
    if(footOk(fh))place(fh);
    const bx=cx+ca*4-sa*12*side,by=cy+sa*4+ca*12*side,barn:Bld={x:bx,y:by,a:4.3,b:2.9,rot:a0,roof:h32(id,3,38)<.5?0xb08f52:0x7c5a3e,wall:h32(id,3,39)<.6?0x8a4a32:0x9a7a52,h:0,kind:3};
    if(footOk(barn)){barn.h=height(bx,by);place(barn);}
    for(let k=1;k<s.houses;k++){const o=(k%2?1:-1)*(7+k*3),hx=cx+ca*o,hy=cy+sa*o,q=h32(k,id,40);
      const hs:Bld={x:hx,y:hy,a:2.2+q*1,b:1.6+q*.5,rot:a0,roof:ROOFS_F[(h32(k,id,44)*4)|0],wall:WALLS[(h32(k,id,45)*5)|0],h:0,kind:0};if(footOk(hs)){hs.h=Math.max(1,height(hx,hy));place(hs);}}
    out.yards.push(cx-sa*6*side,cy+ca*6*side,10);
  }
  if(!out.buildings.length)return out;
  if(s.cold)for(const b of out.buildings)b.snow=1;
  return out;
}

/** a windmill out among a settlement's fields (rf: how far they reach), if a dry clear spot is found */
export function placeMill(p:Plan,x:number,y:number,rf:number,id:number,gx:number,gy:number){
  for(let tries=0;tries<6;tries++){const an=h32(gx,gy,41+tries)*TAU,rr=rf*(.55+.2*h32(gx,gy,48+tries)),wx=x+Math.cos(an)*rr,wy=y+Math.sin(an)*rr,wh=height(wx,wy);
    const m:Bld={x:wx,y:wy,a:2,b:2,rot:h32(gx,gy,47)*TAU,roof:h32(gx,gy,46)<.5?0xb08f52:0x6e5440,wall:h32(gx,gy,45)<.7?0xe6e0d0:0xa3a096,h:wh,kind:4};
    if(wh>1.2&&gMM<.2&&dry(wx,wy,wh)&&!p.buildings.some(o=>overlaps(o,m))&&p.streets.every(s=>lineDist(s,wx,wy)>4)){p.buildings.push(m);return;}}
  void id;
}
export {lineDist};
