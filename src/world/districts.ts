// world/districts.ts — a walled city's character (docs/DESIGN.md, cities): its type and the districts it gets.
// Every city has a keep in its bailey and a parish church and stalls on its market square. Its type adds a district:
// military a castle, noble a rich quarter, religious the cathedral, mercantile a market quarter, crafters a guild
// quarter; a capital gets the castle, the rich quarter and the cathedral and one more; a coastal city a port. The type
// comes from the site (high ground leans military, many roads in mercantile, streams crafters, being near the capital
// noble), with chance mixed in. world/city.ts lays the city out and calls in here through its context (CityCtx):
// districts claim their ground before the streets are laid (keep-out zones that streets and houses respect, and
// sectors whose houses and lanes take the district's style), and the city records its type and districts
// (Plan.city) for what hangs off them later (shops, services, who lives there).
import {TAU} from '../core/math';
import {h32} from '../core/noise';
import {height} from './terrain';
import {KIND} from './chunk';
import {usable,dry,lineDist,nearestOn,reversed,PAINT} from './plan';
import type {Bld} from './plan';
import type {CityCtx} from './city';

export type CityType='capital'|'military'|'noble'|'religious'|'mercantile'|'crafters';
export type DistrictKind='castle'|'rich'|'cathedral'|'market'|'craft'|'port';
/** a district as built: where it is, and for a quarter of houses its sector (centre angle t, half its width w, and
 *  radii r0..r1 as shares of the wall's radius there) */
export interface District { kind:DistrictKind; x:number; y:number; t?:number; w?:number; r0?:number; r1?:number }
const STONE=0x9d9a90,SLATE=0x5b5e68;

export const DISTRICTS={
  /** the bailey round a city's keep, and a castle's ward (half their sides; a capital's castle is bigger) */
  BAILEY:15,WARD:24,WARD_CAPITAL:28,
  /** the rich quarter: half its width round the castle's direction (radians), from this share of the wall's radius out */
  RICH_W:.6,RICH_R0:.36,
};
/** the district each type of city gets */
const OF:Record<Exclude<CityType,'capital'>,DistrictKind>={military:'castle',noble:'rich',religious:'cathedral',mercantile:'market',crafters:'craft'};

/** the city's type and the districts it should have (the site's cues weigh in; chance decides the rest) */
export function cityType(c:CityCtx):{type:CityType,kinds:DistrictKind[]}{
  const{id,cues}=c,r=(k:number)=>h32(id,k,140)*.8;
  // (chance weighs most; each cue adds at most .4, so every type turns up)
  const score:Record<Exclude<CityType,'capital'>,number>={
    military:r(1)+Math.min(.4,Math.max(0,cues.high)/20),
    noble:r(2)+(cues.capDist<6000?.4*(1-cues.capDist/6000):0),
    religious:r(3)+.1,
    mercantile:r(4)+Math.min(.4,.12*Math.max(0,cues.roads-2)),
    crafters:r(5)+Math.min(.4,.08*cues.wet)};
  const ranked=(Object.keys(score) as (keyof typeof score)[]).sort((a,b)=>score[b]-score[a]);
  let type:CityType,kinds:DistrictKind[];
  if(c.s.capital){type='capital';kinds=['castle','rich','cathedral',OF[ranked.find(t=>t==='mercantile'||t==='crafters')!]];}
  else{type=ranked[0];kinds=[OF[type]];}
  if(cues.coast>=2)kinds.push('port');
  return{type,kinds};
}

/** the city's forts, church and quarters, before its streets: returns the districts built */
export function claimDistricts(c:CityCtx,kinds:DistrictKind[]):District[]{
  const out:District[]=[];
  // a castle where the type wants one (a keep in its bailey if there's no room), else the keep
  const big=kinds.includes('castle');let fort=big?castle(c,c.s.capital?DISTRICTS.WARD_CAPITAL:DISTRICTS.WARD):null;
  if(fort)out.push({kind:'castle',x:fort.x,y:fort.y});else fort=keep(c);
  // the church on the square: the cathedral where the type wants one, else a parish church
  const grand=kinds.includes('cathedral');if(church(c,grand)&&grand)out.push({kind:'cathedral',x:c.x,y:c.y});
  // the rich quarter: the sector round the castle (or keep), from the first ring out
  if(kinds.includes('rich')){const t=fort?Math.atan2(fort.y-c.y,fort.x-c.x):c.high.t,w=DISTRICTS.RICH_W;
    out.push({kind:'rich',x:c.x+Math.cos(t)*c.wallAt(t)*.6,y:c.y+Math.sin(t)*c.wallAt(t)*.6,t,w,r0:DISTRICTS.RICH_R0,r1:1});}
  return out;
}

/** the district whose sector holds (x, y), if any */
export function sectorAt(c:CityCtx,ds:District[],x:number,y:number):District|null{
  const t=Math.atan2(y-c.y,x-c.x),r=Math.hypot(x-c.x,y-c.y)/c.wallAt(t);
  for(const d of ds){if(d.t===undefined)continue;const e=Math.abs(((t-d.t)%TAU+TAU*1.5)%TAU-Math.PI);if(e<=d.w!&&r>=d.r0!&&r<=d.r1!)return d;}
  return null;}
/** how a house in district d is built: frontage (half lengths to try), depth, the gap to the next, storeys, walls and roofs */
export function houseStyle(d:District|null,id:number,k:number){
  const q=(n:number)=>h32(k,id,n);
  if(d?.kind==='rich')return{a:[2.5+q(40)*.9,2.2],b:3.1+q(42)*.8,gap:2.4+q(43)*2,storeys:2,
    wall:[STONE,0xe9e5da,0xdcd5c2,0xa3a096][(q(45)*4)|0],roof:[SLATE,SLATE,0x7c5a3e,0x9c4430][(q(44)*4)|0]};
  return null;}
/** whether lane m of a band may run through district d (a rich quarter has bigger blocks: every other lane) */
export const laneOk=(d:District|null,m:number)=>d?.kind!=='rich'||m%2===0;

// ── forts
/** a walled ward of half side H at the best spot (high ground inside the wall, clear of the main streets, the
 *  sides level enough), its gate toward the square: the frame to build in, or null */
function wardSite(c:CityCtx,H:number,fs:number[]){
  let best:{x:number,y:number,U:[number,number]}|null=null,bs=-1e9;
  for(let q=0;q<32;q++)for(const f of fs){const t=c.a0+(q+.5)*TAU/32,w=c.wallAt(t),r=f*w,px=c.x+Math.cos(t)*r,py=c.y+Math.sin(t)*r;
    if(r<c.sr+H*1.42+10||w-r<H*1.42+5)continue;
    const hs=[[0,0],[1,1],[1,-1],[-1,1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]].map(([u,v])=>{const qx=px+u*H,qy=py+v*H,h=height(qx,qy);return usable(h)&&dry(qx,qy,h)?h:NaN;});
    if(hs.some(h=>h!==h)||Math.max(...hs)-Math.min(...hs)>4)continue;
    if(c.mains.some(fi=>lineDist(c.out.fronts[fi],px,py)<H*1.42+PAINT+3))continue;
    const sc=hs[0]+2*f;if(sc>bs){bs=sc;const a=Math.atan2(c.y-py,c.x-px);best={x:px,y:py,U:[Math.cos(a),Math.sin(a)]};}}
  return best;}
/** a walled ward: walls round it (a gate in the side toward the square), towers at the corners (and halfway along
 *  the other sides when asked), buildings inside (in the ward's frame: u toward the square, v across), the way up to
 *  the nearest main street; a keep-out zone over it all */
function ward(c:CityCtx,site:{x:number,y:number,U:[number,number]},H:number,o:{tower:number,mid:boolean,gate:[number,number],inner:[number,number,Omit<Bld,'x'|'y'|'h'|'rot'>&{turn?:number}][]}){
  const{x:cx,y:cy,U}=site,V=[-U[1],U[0]],rot=Math.atan2(U[1],U[0]),pt=(u:number,v:number):[number,number]=>[cx+U[0]*u+V[0]*v,cy+U[1]*u+V[1]*v];
  const at=(u:number,v:number,b:Omit<Bld,'x'|'y'|'h'>)=>{const[px,py]=pt(u,v);c.put({...b,x:px,y:py,h:height(px,py)} as Bld);};
  for(const[u,v,b]of o.inner){const{turn,...rest}=b;at(u,v,{...rest,rot:rot+(turn??0)} as Omit<Bld,'x'|'y'|'h'>);}
  const wb=.9,[ga,gb]=o.gate,towerRoof=c.towerRoof;
  for(const[u,v]of[[1,1],[1,-1],[-1,1],[-1,-1]])at(u*H,v*H,{a:o.tower,b:o.tower,rot,roof:towerRoof,wall:STONE,kind:KIND.TOWER});
  // (towers halfway along stand out from the wall, clear of what's built along it inside)
  if(o.mid)for(const[u,v]of[[-1,0],[0,1],[0,-1]])at(u*(H+1.2),v*(H+1.2),{a:o.tower*.85,b:o.tower*.85,rot,roof:towerRoof,wall:STONE,kind:KIND.TOWER});
  at(H,0,{a:ga,b:gb,rot,roof:SLATE,wall:STONE,kind:KIND.GATE});
  for(const sv of[1,-1])at(H,sv*(gb+H)/2,{a:(H-gb)/2,b:wb,rot:rot+Math.PI/2,roof:0,wall:STONE,kind:KIND.WALL});
  at(-H,0,{a:H,b:wb,rot:rot+Math.PI/2,roof:0,wall:STONE,kind:KIND.WALL});
  for(const sv of[1,-1])at(0,sv*H,{a:H,b:wb,rot,roof:0,wall:STONE,kind:KIND.WALL});
  c.keepOut({x:cx,y:cy,U,h:H});
  // the way up: from the gate toward the square until it meets a main street
  const g=pt(H+ga-.8,0),pts=[g[0],g[1]];let to=-1,ts=0;
  for(let d=4;d<200;d+=4){const px=g[0]+U[0]*d,py=g[1]+U[1]*d;pts.push(px,py);
    const m=c.mains.map(fi=>[fi,lineDist(c.out.fronts[fi],px,py)]).sort((a,b)=>a[1]-b[1])[0];if(m[1]<3){to=m[0];ts=nearestOn(c.out.fronts[to],px,py)[3];break;}
    if(Math.hypot(px-c.x,py-c.y)<c.sr){to=c.mains[0];ts=nearestOn(c.out.fronts[to],c.x,c.y)[3];break;}}
  if(to>=0)c.street(reversed(pts),[to,ts]);
  return site;}
/** every city's keep: a square keep with corner turrets in a small bailey, with its great hall */
function keep(c:CityCtx){const H=DISTRICTS.BAILEY,site=wardSite(c,H,[.45,.55,.65,.75]);if(!site)return null;
  return ward(c,site,H,{tower:2.1,mid:false,gate:[2.4,3.6],inner:[
    [-3,0,{a:4.8,b:4.8,roof:SLATE,wall:STONE,kind:KIND.KEEP}],
    [-1,H-4,{a:4.2,b:2.4,roof:SLATE,wall:STONE,kind:KIND.HOUSE,storeys:2,door:1,role:'hall',turn:Math.PI}]]});} // the hall's door to the yard
/** a military city's (or a capital's) castle: a bigger ward with towers along its walls, the keep at the back, the
 *  great hall and the barracks along the sides, a chapel and stables by the gate */
function castle(c:CityCtx,H0:number){
  for(const H of[H0,H0-4]){const site=wardSite(c,H,[.5,.6,.7,.8]);if(!site)continue;const K=c.s.capital?7:6.2;
    return ward(c,site,H,{tower:3,mid:true,gate:[3.4,5.2],inner:[
      [-H+K+3.5,0,{a:K,b:K,roof:SLATE,wall:STONE,kind:KIND.KEEP}],
      [-2,H-5.2,{a:H*.3,b:3.2,roof:SLATE,wall:STONE,kind:KIND.HOUSE,storeys:2,door:1,role:'hall',turn:Math.PI}],
      [-2,-(H-4.6),{a:H*.32,b:2.4,roof:0x7c5a3e,wall:STONE,kind:KIND.HOUSE,door:1,role:'barracks'}],
      [H-9,H-6.5,{a:3.8,b:2.1,roof:SLATE,wall:STONE,kind:KIND.CHURCH,role:'chapel'}],
      [H-9.5,-(H-6),{a:4.4,b:2.6,roof:0x7c5a3e,wall:0x9a7a52,kind:KIND.BARN,role:'stables'}]]});}
  return null;}

// ── the church on the square
/** the cathedral (its bell tower at the far gable, a forecourt kept clear to the square) or a parish church, across
 *  the square from the first way in */
function church(c:CityCtx,grand:boolean){
  const{x,y,sr}=c,A=grand?8.4:6.2,Bh=grand?4.2:3.3,T=grand?2.6:2,da0=c.dirOf(c.mains[0]);
  for(const extra of[0,6])for(const f of[1,.75,1.25,.5,1.5,.25,1.75,.625,1.375]){const ang=da0+f*Math.PI,d=sr+A+PAINT+extra,cx=x+Math.cos(ang)*d,cy=y+Math.sin(ang)*d;
    const ch:Bld={x:cx,y:cy,a:A,b:Bh,rot:ang+Math.PI,roof:SLATE,wall:STONE,h:0,kind:KIND.CHURCH};
    const tw:Bld={x:cx+Math.cos(ang)*(A+T+.2),y:cy+Math.sin(ang)*(A+T+.2),a:T,b:T,rot:ang,roof:SLATE,wall:STONE,h:0,kind:KIND.BELL_TOWER};
    if(grand)ch.role=tw.role='cathedral';
    if(c.fits(ch)&&c.fits(tw)){ch.h=tw.h=height(cx,cy);c.put(ch);c.put(tw);
      const f0=sr-1,f1=d-A,fm=(f0+f1)/2;if(f1>f0)c.block({x:x+Math.cos(ang)*fm,y:y+Math.sin(ang)*fm,a:(f1-f0)/2,b:Bh+.8,rot:ang,roof:0,wall:0,h:0,kind:-1}); // its forecourt
      return true;}}
  return false;}
