// world/city.ts — the layout of a walled city (settlements.ts TIERS.city; docs/DESIGN.md, cities), on the same model
// as every settlement (world/plan.ts): streets, a square, plots, and buildings facing their streets with every eave a
// verge clear of every road. A wall rings the core, traced out along rays from the market square: it wobbles round
// its radius, keeps to high ground where there is some, and stops short of water and steep ground (so along a shore
// it runs by the water). Towers stand along it, and a gatehouse wherever a road comes in; the roads become the main
// streets running in to the square (with streets walked out to more gates if fewer than three roads come). Inside:
// the city's forts and church (world/districts.ts: a keep or a castle on the high ground, a parish church or the
// cathedral; what makes one city unlike another), the guildhall and an inn on the square with stalls, three ring
// streets and the street along the wall, lanes between them, and some 300–500 houses packed along every street, two
// storeys high (as their district builds them). Outside: houses along the roads beyond the gates, and farmsteads.
// Planned once per city on each thread; a city has ~500 buildings and ~150 streets, so overlap and clearance tests
// go through grids of nearby buildings and street segments (the plain lists towns use would take seconds).
import {TAU} from '../core/math';
import {h32} from '../core/noise';
import {height} from './terrain';
import {KIND} from './chunk';
import {overlaps,dry,usable,walkStreet,lineDist,nearestOn,along,arcLen,rim,PAINT,EAVE,VERGE,ROOFS_V,ROOFS_F,WALLS} from './plan';
import type {Bld,Plan,Site} from './plan';
import {cityType,claimDistricts,finishDistricts,harbourStreet,sectorAt,houseStyle,laneOk} from './districts';

export const CITY_PLAN={
  /** the wall: its radius (wobbling a little round it), how many rays it's traced along, half its thickness, a
   *  tower every TOWER_EVERY rays (and at sharp corners) */
  WALL:138,RAYS:64,WALL_B:1.2,TOWER_EVERY:3,
  /** how steeply the wall may come in or go out (radius per unit of the way round) */
  SLOPE:1.5,
  /** a gatehouse: half its depth along the road, half its width across it */
  GATE_A:3.4,GATE_B:5.8,
  /** the wall crosses streams up to this wide (they run through the city under it), not wider water */
  STREAM:9,
  /** the market square's radius; ring streets as shares of the wall's radius; lanes about LANE_GAP apart */
  SQUARE:20,RINGS:[.36,.58,.79],LANE_GAP:24,
  /** houses along the roads outside, at most this far beyond the wall; farmsteads among the fields */
  OUT:80,FARMS:8,
};
const STONE=0x9d9a90,SLATE=0x5b5e68;

// ── grids of nearby buildings and street segments
const cellKey=(i:number,j:number)=>(i+50000)*100000+(j+50000);
/** buildings by grid square (12 units), for overlap tests */
class Blds {
  private m=new Map<number,Bld[]>();
  private span(b:Bld,pad:number,f:(k:number)=>boolean|void){const R=Math.hypot(b.a,b.kind===4?b.a:b.b)+pad;
    for(let j=Math.floor((b.y-R)/12);j<=Math.floor((b.y+R)/12);j++)for(let i=Math.floor((b.x-R)/12);i<=Math.floor((b.x+R)/12);i++)if(f(cellKey(i,j)))return true;
    return false;}
  add(b:Bld){this.span(b,0,k=>{let l=this.m.get(k);if(!l)this.m.set(k,l=[]);l.push(b);});}
  /** whether b would overlap a building already here (plan.ts overlaps) */
  hits(b:Bld){return this.span(b,1,k=>(this.m.get(k)??[]).some(o=>overlaps(o,b)));}
  /** whether some building's walls come within d of (x, y) */
  near(x:number,y:number,d:number){const S=12;for(let j=Math.floor((y-d)/S);j<=Math.floor((y+d)/S);j++)for(let i=Math.floor((x-d)/S);i<=Math.floor((x+d)/S);i++)
    for(const o of this.m.get(cellKey(i,j))??[]){const c=Math.cos(o.rot),sn=Math.sin(o.rot),u=(x-o.x)*c+(y-o.y)*sn,v=-(x-o.x)*sn+(y-o.y)*c;
      if(Math.hypot(Math.max(0,Math.abs(u)-o.a),Math.max(0,Math.abs(v)-(o.kind===4?o.a:o.b)))<d)return true;}
    return false;}
}
const segD=(ax:number,ay:number,bx:number,by:number,x:number,y:number)=>{const vx=bx-ax,vy=by-ay,L2=vx*vx+vy*vy||1e-6,t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/L2));return Math.hypot(x-ax-vx*t,y-ay-vy*t);};
/** street and road segments by grid square (16 units), for clearance tests */
class Segs {
  s:number[]=[];private m=new Map<number,number[]>();private seen:number[]=[];private q=0;
  add(p:number[]){for(let i=0;i+3<p.length;i+=2){const id=this.s.length/4,ax=p[i],ay=p[i+1],bx=p[i+2],by=p[i+3];this.s.push(ax,ay,bx,by);
    for(let j=Math.floor(Math.min(ay,by)/16);j<=Math.floor(Math.max(ay,by)/16);j++)for(let k=Math.floor(Math.min(ax,bx)/16);k<=Math.floor(Math.max(ax,bx)/16);k++){const c=cellKey(k,j);let l=this.m.get(c);if(!l)this.m.set(c,l=[]);l.push(id);}}}
  /** calls f with each segment that may come within the rectangle, until f returns true */
  some(x0:number,y0:number,x1:number,y1:number,f:(ax:number,ay:number,bx:number,by:number)=>boolean){this.q++;const S=this.s;
    for(let j=Math.floor(y0/16);j<=Math.floor(y1/16);j++)for(let i=Math.floor(x0/16);i<=Math.floor(x1/16);i++)for(const id of this.m.get(cellKey(i,j))??[]){
      if(this.seen[id]===this.q)continue;this.seen[id]=this.q;const k=id*4;if(f(S[k],S[k+1],S[k+2],S[k+3]))return true;}
    return false;}
  /** plan.ts clearOf over the segments here: b's eaves a verge (plus extra) clear of every drawn edge */
  clear(b:Bld,extra=0){const m=PAINT+EAVE+VERGE+extra,R=Math.hypot(b.a,b.b)+m,P=rim(b);
    return!this.some(b.x-R,b.y-R,b.x+R,b.y+R,(ax,ay,bx,by)=>{if(segD(ax,ay,bx,by,b.x,b.y)>R)return false;
      for(let i=0;i<P.length;i+=2)if(segD(ax,ay,bx,by,P[i],P[i+1])<m)return true;return false;});}
  /** how near (x, y) the nearest segment comes, up to r */
  dist(x:number,y:number,r:number){let d=r;this.some(x-r,y-r,x+r,y+r,(ax,ay,bx,by)=>{d=Math.min(d,segD(ax,ay,bx,by,x,y));return false;});return d;}
}

// ── polylines
const rev=(p:number[])=>{const o:number[]=[];for(let i=p.length-2;i>=0;i-=2)o.push(p[i],p[i+1]);return o;};
/** the part of a polyline from arc position s0 to s1 (s0 < s1) */
function slice(p:number[],s0:number,s1:number){const o:number[]=[],a=along(p,Math.max(0,s0));if(a)o.push(a[0],a[1]);let s=0;
  for(let i=0;i+3<p.length;i+=2){s+=Math.hypot(p[i+2]-p[i],p[i+3]-p[i+1]);if(s>s0&&s<s1)o.push(p[i+2],p[i+3]);}
  const b=along(p,Math.min(s1,arcLen(p)-1e-6));if(b)o.push(b[0],b[1]);return o;}
/** where segments a–b and c–d cross: [t along a–b, u along c–d], or null */
function hit(ax:number,ay:number,bx:number,by:number,cx:number,cy:number,dx:number,dy:number):[number,number]|null{
  const rx=bx-ax,ry=by-ay,sx=dx-cx,sy=dy-cy,den=rx*sy-ry*sx;if(Math.abs(den)<1e-9)return null;
  const t=((cx-ax)*sy-(cy-ay)*sx)/den,u=((cx-ax)*ry-(cy-ay)*rx)/den;return t>=0&&t<=1&&u>=0&&u<=1?[t,u]:null;}
/** where polyline p crosses polyline q: [x, y, direction of p there, arc position on p, arc position on q] */
function crossings(p:number[],q:number[]){const o:[number,number,number,number,number][]=[];let sp=0;
  for(let i=0;i+3<p.length;i+=2){const ax=p[i],ay=p[i+1],bx=p[i+2],by=p[i+3],L=Math.hypot(bx-ax,by-ay);let sq=0;
    for(let k=0;k+3<q.length;k+=2){const Lq=Math.hypot(q[k+2]-q[k],q[k+3]-q[k+1]),h=hit(ax,ay,bx,by,q[k],q[k+1],q[k+2],q[k+3]);
      if(h)o.push([ax+(bx-ax)*h[0],ay+(by-ay)*h[0],Math.atan2(by-ay,bx-ax),sp+h[0]*L,sq+h[1]*Lq]);sq+=Lq;}
    sp+=L;}
  return o;}
const cornersOf=(b:Bld)=>{const c=Math.cos(b.rot),sn=Math.sin(b.rot);return[[b.a,b.b],[-b.a,b.b],[-b.a,-b.b],[b.a,-b.b]].map(([u,v])=>[b.x+u*c-v*sn,b.y+u*sn+v*c]);};

/** whether (x, y) is inside a city's wall (Plan.wall), by more than m */
export function insideWall(w:{x:number,y:number,a0:number,r:number[]},x:number,y:number,m=0){const N=w.r.length,t=Math.atan2(y-w.y,x-w.x),f=(((t-w.a0)/TAU*N)%N+N)%N,k=Math.floor(f),u=f-k;
  return Math.hypot(x-w.x,y-w.y)<w.r[k]*(1-u)+w.r[(k+1)%N]*u-m;}
/** how far out from (x, y) toward angle t the city may reach, up to max: to the last usable dry ground before
 *  steep or unusable ground, the sea, or water wider than a stream (step: how finely it looks) */
function reachAlong(x:number,y:number,t:number,from:number,max:number,step:number){const c=Math.cos(t),sn=Math.sin(t);let lim=from,wet=0;
  for(let r=from+step;r<=max;r+=step){const px=x+c*r,py=y+sn*r,h=height(px,py);if(h<0||!usable(h))break;
    if(!dry(px,py,h)){wet+=step;if(wet>CITY_PLAN.STREAM)break;continue;}wet=0;lim=r;}
  return lim;}
/** how much room a city centred at (x, y) would have inside its wall (settlements.ts sites a city where it's most) */
export function cityRoom(x:number,y:number){let s=0;for(let k=0;k<24;k++)s+=Math.min(CITY_PLAN.WALL,reachAlong(x,y,k*TAU/24,CITY_PLAN.SQUARE,CITY_PLAN.WALL*1.1,6));return s/24;}

/** a ground streets and houses keep out of (a castle's or bailey's ward, a market square, a cathedral close):
 *  centre, its frame's U, half its side; cobbled unless it's a lawn */
export interface Zone { x:number; y:number; U:[number,number]; h:number; lawn?:boolean }
/** a gatehouse: where it is, along its road (rot), where on the wall, how much wall it takes, its main street */
export interface Gate { x:number; y:number; rot:number; s:number; half:number; fi:number }
/** what world/districts.ts sees of a city being laid out */
export interface CityCtx {
  s:Site; x:number; y:number; id:number; sr:number; R:number; a0:number; out:Plan; mains:number[]; gates:Gate[]; reachOut:number; towerRoof:number;
  /** a port's street down to the water (a main street), once laid */
  harbour?:number;
  /** the site's cues for the city's type: how high its high ground stands over the square, roads in, rays meeting
   *  the sea outside the wall and crossing streams inside it, distance to the kingdom's capital */
  cues:{high:number,roads:number,coast:number,wet:number,capDist:number,coastT:number[],wetT:number[]};
  /** the direction of the highest ground inside */
  high:{t:number};
  wallAt(t:number):number; inWall(x:number,y:number,m:number):boolean; dirOf(fi:number):number;
  put(b:Bld):void; fits(b:Bld,inner?:boolean):boolean; street(p:number[],join:[number,number],paved?:boolean):number;
  /** placed if it fits (inside the wall and out of keep-out zones; placeFree: anywhere a building may stand, for what
   *  stands in a district's own square or outside) */
  place(b:Bld,inner?:boolean):boolean; placeFree(b:Bld):boolean;
  /** whether some building's walls come within d of (x, y) */
  near(x:number,y:number,d:number):boolean;
  /** an invisible blocker: nothing is built on it, streets keep off it */
  block(b:Bld):void;
  keepOut(z:Zone):void;
}

/** lays out a walled city on a site (reach: how far its buildings may go) */
export function planCity(s:Site,reach:number):Plan{
  const{x,y,id}=s,R=reach-6,P=CITY_PLAN,N=P.RAYS,sr=P.SQUARE;
  const out:Plan={streets:[],square:{x,y,r:sr},yards:[],buildings:[],a:0,spur:null,fronts:[],joins:[],paved:[]};
  const B=new Blds(),L=new Segs();for(const r of s.roads)L.add(r);
  const ok=(px:number,py:number)=>{const h=height(px,py);return usable(h)&&dry(px,py,h);};
  const put=(b:Bld)=>{out.buildings.push(b);B.add(b);};
  const street=(p:number[],join:[number,number],paved=true)=>{out.streets.push(p);L.add(p);if(paved)out.paved!.push(p);out.fronts.push(p);out.joins.push(join);return out.fronts.length-1;};
  // facing: toward the anchor's roads, or along the slope
  const far=s.from&&Math.hypot(x-s.from[0],y-s.from[1])>20,sgx=height(x+4,y)-height(x-4,y),sgy=height(x,y+4)-height(x,y-4);
  const a0=far?Math.atan2(s.from![1]-y,s.from![0]-x):Math.hypot(sgx,sgy)>.4?Math.atan2(sgx,-sgy):h32(id,1,70)*TAU;out.a=a0;

  // ── the wall line: along each ray, short of steep ground and of water wider than a stream; on the highest ground
  // near its radius
  const ph=[0,1,2].map(k=>h32(id,k,120)*TAU),rmax:number[]=[],rw:number[]=[];
  for(let k=0;k<N;k++){const t=a0+k*TAU/N,c=Math.cos(t),sn=Math.sin(t);
    rmax.push(Math.max(sr,reachAlong(x,y,t,sr,P.WALL*1.3,3)-6));
    const want=P.WALL*(1+.06*Math.sin(2*t+ph[0])+.04*Math.sin(3*t+ph[1])+.03*Math.sin(5*t+ph[2]));
    let best=want,bs=-1e9;for(let r=want*.88;r<=want*1.12;r+=3){const sc=height(x+c*r,y+sn*r)-.05*Math.abs(r-want);if(sc>bs){bs=sc;best=r;}}
    rw.push(Math.min(best,rmax[k]));}
  // where water pulls it in, the wall dents gently instead of spiking: from ray to ray its radius changes by at most
  // SLOPE of the way round (the largest such line inside every ray's reach), then smoothed (still inside)
  const lim=rmax.map((_,k)=>Math.min(...rmax.map((r,j)=>{const d=Math.abs(j-k);return r+Math.min(d,N-d)*P.SLOPE*TAU*P.WALL/N;})));
  for(let k=0;k<N;k++)rw[k]=Math.min(rw[k],lim[k]);
  for(let it=0;it<4;it++){const o=rw.slice();for(let k=0;k<N;k++)rw[k]=Math.min(lim[k],(o[(k+N-1)%N]+2*o[k]+o[(k+1)%N])/4);}
  out.wall={x,y,a0,r:rw};
  const wallAt=(t:number)=>{const f=(((t-a0)/TAU*N)%N+N)%N,k=Math.floor(f),u=f-k;return rw[k]*(1-u)+rw[(k+1)%N]*u;};
  const inWall=(px:number,py:number,m:number)=>Math.hypot(px-x,py-y)<wallAt(Math.atan2(py-y,px-x))-m;
  const WP:number[]=[];for(let k=0;k<=N;k++){const t=a0+(k%N)*TAU/N;WP.push(x+Math.cos(t)*rw[k%N],y+Math.sin(t)*rw[k%N]);}
  const wMax=Math.max(...rw);

  // ── main streets: each road in, as two halves running out from the square (or whole, if it passes off-centre);
  // the parts that matter reach a little past the farthest houses outside
  const mains:number[]=[],reachOut=wMax+P.OUT+20;
  const main=(p:number[],road:boolean)=>{const join:[number,number]=out.fronts.length?[mains[0],nearestOn(out.fronts[mains[0]],p[0],p[1])[3]]:[-1,0];
    if(road){out.fronts.push(p);out.joins.push(join);let run:number[]=[];
      for(let i=0;i<=p.length;i+=2){if(i<p.length&&inWall(p[i],p[i+1],-8)){run.push(p[i],p[i+1]);continue;}if(run.length>=4)out.paved!.push(run);run=[];}} // cobbled inside the wall
    else street(p,join);mains.push(out.fronts.length-1);};
  for(const r of s.roads){if(lineDist(r,x,y)>wMax)continue;const[nx,ny,,m]=nearestOn(r,x,y),Lr=arcLen(r);
    if(Math.hypot(nx-x,ny-y)<sr+10){for(const h of[rev(slice(r,Math.max(0,m-reachOut),m)),slice(r,m,Math.min(Lr,m+reachOut))])if(arcLen(h)>sr)main(h,true);}
    else main(slice(r,Math.max(0,m-reachOut),Math.min(Lr,m+reachOut)),true);}
  // fewer than three ways in: streets walked out to more gates, where they're farthest from the others
  const dirOf=(fi:number)=>{const p=out.fronts[fi],q=along(p,Math.min(40,arcLen(p)-.01))!;return Math.atan2(q[1]-y,q[0]-x);};
  const tried=new Set<number>();
  for(let tries=0;tries<6&&mains.length<3;tries++){let best=-1,bd=0;
    for(let k=0;k<12;k++){if(tried.has(k))continue;const t=a0+k*TAU/12,d=Math.min(TAU,...mains.map(fi=>{const e=Math.abs(((dirOf(fi)-t)%TAU+TAU)%TAU);return Math.min(e,TAU-e);}));if(d>bd){bd=d;best=k;}}
    if(best<0||bd<.9)break;tried.add(best);const p=walkStreet(x,y,a0+best*TAU/12,reachOut,x,y,R,id+13*best+tries);
    if(!p||!crossings(p,WP).length)continue;main(p,false);}
  if(!mains.length)return out;

  // ── the city's type and districts: forts, the church on the square, quarters (world/districts.ts)
  const zones:Zone[]=[],inZone=(px:number,py:number,m:number)=>zones.some(z=>{const dx=px-z.x,dy=py-z.y,u=dx*z.U[0]+dy*z.U[1],v=-dx*z.U[1]+dy*z.U[0];return Math.abs(u)<z.h+m&&Math.abs(v)<z.h+m;});
  const inside=(b:Bld,m=P.WALL_B+.6)=>cornersOf(b).every(([px,py])=>inWall(px,py,m)&&!inZone(px,py,1));
  const footOk=(b:Bld,step=2.2)=>{let lo=1e9,hi=-1e9;for(const[px,py]of[[b.x,b.y],...cornersOf(b)]){const h=height(px,py);if(!usable(h)||!dry(px,py,h)||Math.hypot(px-x,py-y)>R)return false;lo=Math.min(lo,h);hi=Math.max(hi,h);}return hi-lo<step;};
  const TV=-VERGE*.5,fits=(b:Bld,inner=true)=>footOk(b)&&(inner?inside(b):true)&&L.clear(b,TV)&&!B.hits(b);
  const place=(b:Bld,inner=true)=>{if(!fits(b,inner))return false;b.h=Math.max(1,height(b.x,b.y));put(b);return true;};
  // the site's cues: the high ground, rays meeting the sea just outside the wall, rays crossing streams inside it
  const h0=height(x,y),high={t:a0,h:-1e9},coastT:number[]=[],wetT:number[]=[];
  for(let k=0;k<N;k++){const t=a0+k*TAU/N,c=Math.cos(t),sn=Math.sin(t);
    for(const f of[.5,.65,.8]){const hh=height(x+c*rw[k]*f,y+sn*rw[k]*f);if(hh>high.h){high.h=hh;high.t=t;}}
    for(let r=rw[k]+4;r<rw[k]+50;r+=4)if(height(x+c*r,y+sn*r)<0){coastT.push(t);break;}
    for(let r=sr+4;r<rw[k];r+=3){const px=x+c*r,py=y+sn*r,hh=height(px,py);if(hh>0&&!dry(px,py,hh)){wetT.push(t);break;}}}
  const towerRoof=h32(id,4,122)<.5?SLATE:0xa84a32,gates:Gate[]=[];
  const placeFree=(b:Bld)=>{if(!(footOk(b)&&L.clear(b,TV)&&!B.hits(b)))return false;b.h=Math.max(1,height(b.x,b.y));put(b);return true;};
  const ctx:CityCtx={s,x,y,id,sr,R,a0,out,mains,gates,reachOut,towerRoof,high,wallAt,inWall,dirOf,put,fits,place,placeFree,street,block:b=>B.add(b),keepOut:z=>zones.push(z),near:(px,py,d)=>B.near(px,py,d),
    cues:{high:high.h-h0,roads:s.roads.filter(r=>lineDist(r,x,y)<sr+10).length,coast:Math.round(coastT.length*64/N),wet:Math.round(wetT.length*64/N),capDist:s.capDist??Infinity,coastT,wetT}};
  const{type,kinds}=cityType(ctx);
  // a port's way down to the water is a main street too, so the wall gets a gate over it
  const harbour=kinds.includes('port')?harbourStreet(ctx):null;if(harbour){main(harbour,false);ctx.harbour=mains[mains.length-1];}

  // ── gatehouses where the main streets cross the wall, and the wall in pieces between them, with towers
  // (a road crossing the wall aslant needs a longer gap: the gatehouse spans the road square to it)
  const wallLen=arcLen(WP),gaps:{s:number,half:number}[]=[];
  for(const fi of mains)for(const[gx,gy,dir,,sw]of crossings(out.fronts[fi],WP)){
    const wd=along(WP,Math.min(sw,wallLen-.01))![2],half=(P.GATE_B+.6)/Math.max(.4,Math.abs(Math.sin(dir-wd)));
    if(gaps.some(g=>{const d=Math.abs(g.s-sw);return Math.min(d,wallLen-d)<4;}))continue;
    // a second road too close to a gatehouse goes through a gap of its own
    if(!gates.some(g=>{const d=Math.abs(g.s-sw);return Math.min(d,wallLen-d)<g.half+half;}))gates.push({x:gx,y:gy,rot:dir,s:sw,half,fi});gaps.push({s:sw,half});}
  for(const g of gates)put({x:g.x,y:g.y,a:P.GATE_A,b:P.GATE_B,rot:g.rot,roof:SLATE,wall:STONE,h:height(g.x,g.y),kind:KIND.GATE});
  const gap=(sw:number)=>gaps.some(g=>{const d=Math.abs(g.s-sw);return Math.min(d,wallLen-d)<g.half;});
  let sw=0;
  for(let k=0;k<N;k++){const ax=WP[2*k],ay=WP[2*k+1],bx=WP[2*k+2],by=WP[2*k+3],Lk=Math.hypot(bx-ax,by-ay),n=Math.max(1,Math.ceil(Lk/2));
    // the piece in runs of steps clear of the gates (each run one wall)
    let run0=-1;
    for(let i=0;i<=n;i++){const ex=ax+(bx-ax)*(i+.5)/n,ey=ay+(by-ay)*(i+.5)/n,eh=height(ex,ey),free=i<n&&!gap(sw+(i+.5)*Lk/n)&&eh>0&&dry(ex,ey,eh);
      if(free&&run0<0)run0=i;
      if(!free&&run0>=0||i===n&&run0>=0){const t0=run0/n,t1=i/n,mx=ax+(bx-ax)*(t0+t1)/2,my=ay+(by-ay)*(t0+t1)/2,hm=height(mx,my);
        if(hm>0&&dry(mx,my,hm))put({x:mx,y:my,a:(t1-t0)*Lk/2+.05,b:P.WALL_B,rot:Math.atan2(by-ay,bx-ax),roof:0,wall:STONE,h:hm,kind:KIND.WALL});run0=-1;}}
    // a tower at the piece's start: every few rays, and wherever the wall turns sharply
    const pk=(k+N-1)%N,turn=Math.abs(((Math.atan2(by-ay,bx-ax)-Math.atan2(ay-WP[2*pk+1],ax-WP[2*pk])+3*Math.PI)%TAU)-Math.PI);
    if((k%P.TOWER_EVERY===0||turn>.45)&&!gaps.some(g=>{const d=Math.abs(g.s-sw);return Math.min(d,wallLen-d)<g.half+4;})){const h0=height(ax,ay);if(h0>0&&dry(ax,ay,h0))put({x:ax,y:ay,a:2.5,b:2.5,rot:0,roof:towerRoof,wall:STONE,h:h0,kind:KIND.TOWER});}
    sw+=Lk;}

  // ── the districts claim their ground: forts, the church on the square, squares and quarters (world/districts.ts)
  const districts=claimDistricts(ctx,kinds);
  out.city={type,kinds,districts};out.wards=zones;
  const da0=dirOf(mains[0]);
  // ── also on the square: the guildhall and an inn; stalls in rows
  const onSquare=(ang:number,a:number,b:number,extra:number):Bld=>{const d=sr+b+PAINT+EAVE+VERGE+extra;return{x:x+Math.cos(ang)*d,y:y+Math.sin(ang)*d,a,b,rot:ang+Math.PI/2,roof:0,wall:0,h:0,kind:KIND.HOUSE,door:1};};
  for(const[role,ha,hb,roof,wall]of[['hall',5.2,3.4,SLATE,STONE],['inn',4.6,3.2,0x7c5a3e,0xdcd5c2]] as [string,number,number,number,number][])
    spot:for(const extra of[0,6])for(const f of[-.25,.25,-.5,.5,-.75,.75,0,-.125,.125,-.375,.375,-.625,.625])
      {const b=onSquare(da0+f*Math.PI,ha,hb,extra);b.roof=roof;b.wall=wall;b.storeys=2;b.role=role;if(place(b))break spot;}
  const ca=Math.cos(da0+Math.PI/2),sa=Math.sin(da0+Math.PI/2),ua=Math.cos(da0),va=Math.sin(da0);
  for(const lat of[-.62,-.25,.25,.62])for(let k=-5;k<=5;k++){const off=k*3.4,st:Bld={x:x+ua*off+ca*lat*sr,y:y+va*off+sa*lat*sr,a:1.3,b:.9,rot:da0+(lat>0?Math.PI:0),
      roof:[0xb03a2e,0x3a6a9a,0x8a9a3a,0xc08a2a][(h32(id,k+20,Math.round(lat*8)+130)*4)|0],wall:0x8a6a48,h:0,kind:8,role:'stall'};
    if(Math.hypot(st.x-x,st.y-y)<sr-1.5)place(st);}

  // ── ring streets: the rings and the street along the wall, each in pieces on usable ground, split where the
  // main streets cross it (a piece starts on the main street it leaves)
  const ring=(rf:(t:number)=>number,inward:boolean)=>{const M=180,pts:[number,number,boolean][]=[];
    for(let k=0;k<M;k++){const t=a0+k*TAU/M,r=rf(t),px=x+Math.cos(t)*r,py=y+Math.sin(t)*r;pts.push([px,py,r>sr+10&&ok(px,py)&&!inZone(px,py,5.5)&&!B.near(px,py,PAINT+EAVE+VERGE)]);}
    // the loop as a sequence of points, with the crossings of main streets put in between: [x, y, usable, main, position on it]
    const seq:[number,number,boolean,number,number][]=[];
    for(let k=0;k<M;k++){const[ax,ay,aok]=pts[k],[bx,by]=pts[(k+1)%M];seq.push([ax,ay,aok,-1,0]);
      const cs:[number,number,number,number][]=[];for(const fi of mains){const F=out.fronts[fi];for(const[cx,cy,,,sq]of crossings([ax,ay,bx,by],F))cs.push([Math.hypot(cx-ax,cy-ay),cx,cy,fi*1e6+sq]);}
      cs.sort((p,q)=>p[0]-q[0]);for(const[,cx,cy,c]of cs)seq.push([cx,cy,aok&&pts[(k+1)%M][2],Math.floor(c/1e6),c%1e6]);}
    // start after a break, or at a crossing
    let st=seq.findIndex(p=>!p[2]);if(st<0)st=seq.findIndex(p=>p[3]>=0);const closed=st<0;if(st<0)st=0;
    const pieces:{p:number[],join:[number,number]|null}[]=[];let cur:number[]=[],join:[number,number]|null=null;
    const flush=()=>{if(cur.length>=6&&arcLen(cur)>=14)pieces.push({p:cur,join});cur=[];join=null;};
    for(let n=0;n<=seq.length;n++){const p=seq[(st+n)%seq.length];if(n===seq.length&&!closed&&p[3]<0&&p[2]){cur.push(p[0],p[1]);break;}
      if(!p[2]){flush();continue;}
      cur.push(p[0],p[1]);if(p[3]>=0){if(cur.length>2)flush();cur=[p[0],p[1]];join=[p[3],p[4]];}}
    flush();
    return pieces.map(({p,join})=>{const j=join??(()=>{const m=mains.map(fi=>[fi,lineDist(out.fronts[fi],p[0],p[1])]).sort((a,b)=>a[1]-b[1])[0];return[m[0],nearestOn(out.fronts[m[0]],p[0],p[1])[3]] as [number,number];})();
      const fi=street(p,j);if(inward)inwardOnly.add(fi);return fi;});};
  const inwardOnly=new Set<number>();
  // the street along the wall keeps a tower's width and a verge from it, measured square to the wall (so further in
  // along a ray where the wall runs aslant)
  const WS=2.5+EAVE+PAINT+.5,rWall=(t:number)=>{const e=TAU/N/2,w=wallAt(t),dr=(wallAt(t+e)-wallAt(t-e))/(2*e);return w-WS*Math.min(2.5,Math.hypot(1,dr/w));};
  // the rings follow the wall's general shape (its radius averaged over a few rays either side), kept a block in
  // from the wall street where the wall dents
  const rs=rw.map((_,k)=>{let a=0;for(let j=-5;j<=5;j++)a+=rw[(k+j+N)%N];return a/11;}),smoothAt=(t:number)=>{const f=(((t-a0)/TAU*N)%N+N)%N,k=Math.floor(f),u=f-k;return rs[k]*(1-u)+rs[(k+1)%N]*u;};
  const rings=P.RINGS.map(f=>(t:number)=>Math.min(f*smoothAt(t),rWall(t)-18));
  const ringFronts=rings.map(rf=>ring(rf,false));ring(rWall,true);

  // ── lanes across the bands between the square, the rings and the wall street, staggered from band to band
  const lanes=(inner:number[],rIn:(t:number)=>number,rOut:(t:number)=>number,band:number)=>{
    let mid=0;for(let k=0;k<16;k++){const t=k*TAU/16;mid+=(rIn(t)+rOut(t))/32;}
    const count=Math.max(4,Math.round(TAU*mid/P.LANE_GAP)),mids:[number,number][]=[];
    lane:for(let m=0;m<count;m++){const t=a0+(m+.5+(h32(id,band*97+m,121)-.5)*.5)*TAU/count+band*.37,r0=rIn(t),r1=rOut(t);if(r1-r0<16)continue;
      const n=Math.ceil((r1-r0)/5),wob=(h32(id,band*97+m,123)-.5)*.06,pts:number[]=[];
      for(let i=0;i<=n;i++){const r=r0+(r1-r0)*i/n,tt=t+Math.sin(i/n*Math.PI)*wob,px=x+Math.cos(tt)*r,py=y+Math.sin(tt)*r;
        if(B.near(px,py,PAINT+EAVE+VERGE)||i>0&&i<n&&(!ok(px,py)||inZone(px,py,5.5)))continue lane;pts.push(px,py);}
      const mx=pts[n&~1],my=pts[(n&~1)+1];if(!laneOk(sectorAt(ctx,districts,mx,my),m))continue; // (a rich quarter has bigger blocks)
      if(mains.some(fi=>lineDist(out.fronts[fi],mx,my)<14)||mids.some(([qx,qy])=>Math.hypot(qx-mx,qy-my)<12))continue;
      mids.push([mx,my]);
      let j:[number,number]=[mains[0],nearestOn(out.fronts[mains[0]],pts[0],pts[1])[3]],jd=Infinity;
      for(const fi of inner){const d=lineDist(out.fronts[fi],pts[0],pts[1]);if(d<jd){jd=d;j=[fi,nearestOn(out.fronts[fi],pts[0],pts[1])[3]];}}
      street(pts,j);}};
  const bands=[()=>sr+1.5,...rings,rWall];for(let b=0;b+1<bands.length;b++)lanes(b?ringFronts[b-1]:[],bands[b],bands[b+1],b);

  // ── houses: packed along both sides of every street inside (the wall street's inner side only), the streets nearest
  // the square first; three forges and an inn by the first gate
  const mid=(fi:number)=>{const p=out.fronts[fi],q=along(p,arcLen(p)/2)!;return Math.hypot(q[0]-x,q[1]-y);};
  const order=out.fronts.map((_,i)=>i).sort((a,b)=>mid(a)-mid(b));
  let n=0,k=0;
  const pack=(fi:number,inner:boolean,max:number,storeys:number)=>{const p=out.fronts[fi],Lf=arcLen(p);let got=0;
    for(const side of[1,-1]){
      if(inwardOnly.has(fi)){const q=along(p,Lf/2)!,nx=-Math.sin(q[2])*side,ny=Math.cos(q[2])*side;if(nx*(x-q[0])+ny*(y-q[1])<0)continue;}
      for(let sp=inner?2:4;sp<Lf-2&&got<max;){const p0=along(p,sp)!;
        if(inner&&!inWall(p0[0],p0[1],0)){sp+=2;continue;}
        // a district's houses are built its way (world/districts.ts houseStyle)
        k++;const q=h32(k,id,40),ds=inner?houseStyle(sectorAt(ctx,districts,p0[0],p0[1]),id,k):null,b=ds?ds.b:inner?2.6+h32(k,id,42):2.5+h32(k,id,42)*.7,set=PAINT+EAVE+VERGE*.5+.05+h32(k,id,41)*.4;let done=false;
        // the house's front follows the street from here to its far corner; a narrower one is tried if it doesn't fit
        for(const a of ds?ds.a:inner?[1.7+q*.7,1.55]:[1.9+q*.8]){const p1=along(p,Math.min(Lf-.01,sp+2*a));if(!p1)break;const dir=Math.atan2(p1[1]-p0[1],p1[0]-p0[0]),nx=-Math.sin(dir)*side,ny=Math.cos(dir)*side;
          const hs:Bld={x:(p0[0]+p1[0])/2+nx*(set+b),y:(p0[1]+p1[1])/2+ny*(set+b),a,b,rot:dir+(side>0?Math.PI:0),roof:ds?ds.roof:ROOFS_V[(h32(k,id,44)*ROOFS_V.length)|0],wall:ds?ds.wall:WALLS[(h32(k,id,45)*WALLS.length)|0],h:0,kind:KIND.HOUSE,door:1};
          if(storeys===2)hs.storeys=2;
          const q0=nearestOn(p,hs.x,hs.y);if((q0[0]-hs.x)*-Math.sin(hs.rot)+(q0[1]-hs.y)*Math.cos(hs.rot)<=0)continue; // (across a sharp bend the door could face away)
          const okHere=inner?true:cornersOf(hs).every(([px,py])=>!inWall(px,py,-(P.WALL_B+1.5))&&Math.hypot(px-x,py-y)<wallAt(Math.atan2(py-y,px-x))+P.OUT);
          if(okHere&&place(hs,inner)){hs.on=fi;hs.at=sp+a;got++;sp+=2*a+(ds?ds.gap:.85);if(!inner)out.yards.push(hs.x+nx*1.2,hs.y+ny*1.2,a+1.6);done=true;break;}}
        if(!done)sp+=.9;}}
    return got;};
  for(const fi of order){if(n>=s.houses)break;n+=pack(fi,true,s.houses-n,2);}
  if(gates.length){const g=gates[0],near=out.buildings.filter(b=>b.kind===KIND.HOUSE&&!b.role&&b.on!==undefined&&Math.hypot(b.x-g.x,b.y-g.y)<70).sort((a,b)=>Math.hypot(a.x-g.x,a.y-g.y)-Math.hypot(b.x-g.x,b.y-g.y));
    near.slice(0,3).forEach(b=>{b.kind=9;b.role='smithy';b.roof=0x7c5a3e;delete b.storeys;});
    const inn=near[3];if(inn){inn.role='inn';inn.roof=0x7c5a3e;inn.wall=0xdcd5c2;}}

  finishDistricts(ctx,districts); // (workshops and the guildhall, the port's quay, piers and warehouses)
  // ── outside: houses along the roads beyond the gates, one storey; farmsteads among the fields between the roads
  for(const fi of mains)pack(fi,false,14,1);
  for(let f=0;f<P.FARMS;f++){const ang=a0+(f+.5)*TAU/P.FARMS+(h32(id,f,87)-.5)*.5,d=wallAt(ang)+40+h32(id,f,88)*45,ux=Math.cos(ang),uy=Math.sin(ang),fx=x+ux*d,fy=y+uy*d;
    if(d>R+25)continue;
    const fh:Bld={x:fx-ux*4.2,y:fy-uy*4.2,a:2.6+h32(id,f,89)*.8,b:2,rot:ang-Math.PI/2,roof:ROOFS_F[(h32(id,f,90)*4)|0],wall:WALLS[(h32(id,f,91)*5)|0],h:0,kind:KIND.HOUSE,door:1,yard:[fx,fy]};
    const barn:Bld={x:fx+ux*5.4,y:fy+uy*5.4,a:4.1,b:2.8,rot:ang-Math.PI/2,roof:h32(id,f,92)<.5?0xb08f52:0x7c5a3e,wall:h32(id,f,93)<.6?0x8a4a32:0x9a7a52,h:0,kind:KIND.BARN,yard:[fx,fy]};
    const fit=(b:Bld)=>{let lo=1e9,hi=-1e9;for(const[px,py]of[[b.x,b.y],...cornersOf(b)]){const h=height(px,py);if(!usable(h)||!dry(px,py,h))return false;lo=Math.min(lo,h);hi=Math.max(hi,h);}return hi-lo<1.8&&L.clear(b)&&!B.hits(b);};
    if(fit(fh)&&fit(barn)){fh.h=Math.max(1,height(fh.x,fh.y));barn.h=height(barn.x,barn.y);put(fh);put(barn);out.yards.push(fx,fy,6);}}
  if(s.cold)for(const b of out.buildings)b.snow=1;
  return out;
}
