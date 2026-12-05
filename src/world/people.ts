// world/people.ts — people as puppets. Each walks a route from their door to somewhere and back on a loop of
// their own: out, a stay (talking on the square, hoeing a field, hammering at a site), back, a while indoors. Where
// they are is a pure function of the route and the clock, so nothing is stored or saved and any number is cheap;
// renderers ask only for those near the camera (render/people.ts). This file makes the puppets of the generated
// settlements from their plans (world/plan.ts: each house knows the street it faces and where along it); the
// player's settlers are made the same way from the economy (game/settlers.ts).
import {h32} from '../core/noise';
import {nearestOn,along,arcLen} from './plan';
import {groundInfo} from './water';
import {KIND} from './chunk';
import {settledAt,fieldAt,hedged,hedgeGap,roadsNearW} from './settlements';
import {ROAD_HALF} from './plan';
import {yardOf} from './yards';
import type {YardProp,YardKind} from './yards';
declare const __SHOWCASE__:boolean;

/** walking speed, units a second; and a step's length (the walk frame flips every step) */
export const SPEED=1.15,STEP=.45;
/** whether a townsperson's look (render/cpu/twice.ts lookOf, sprites.js personSprite: the same draw) is a woman's: in a
 *  dress (game/folk.ts names her from the women's names) */
export const isWoman=(look:number)=>h32(look,5,97)<.4;
/** what someone does at the far end of their route */
export const ACT={STAND:1,HOE:2,HAMMER:3,INSIDE:4} as const;
export interface Puppet {
  /** stable: settlement and number (later: who you talk and trade with) */
  id:number;
  /** appearance seed (render/cpu/sprites.js personSprite) */
  look:number;
  /** door to destination, flat x,y pairs */
  route:number[];
  /** what they do there (ACT), how long, and how long they stay indoors at home, seconds */
  act:number; stay:number; home:number;
  /** where in the loop they are at time 0, seconds */
  phase:number;
  /** cold place: cloaks and hoods */
  cold?:boolean;
}
/** where a puppet is: position, facing, what they're doing (0 walking, else ACT), and the frame (0 or 1) */
export interface Pose { x:number; y:number; dx:number; dy:number; act:number; frame:number }

const lenOf=(r:number[])=>arcLen(r);
const lens=new WeakMap<number[],number>();
const routeLen=(r:number[])=>{let L=lens.get(r);if(L===undefined){L=lenOf(r);lens.set(r,L);}return L;};
/** the point s along a route, with its direction */
function at(r:number[],s:number):[number,number,number,number]{
  for(let i=0;i+3<r.length;i+=2){const ax=r[i],ay=r[i+1],vx=r[i+2]-ax,vy=r[i+3]-ay,L=Math.hypot(vx,vy);
    if(s<=L||i+4>=r.length){const t=L?Math.min(1,Math.max(0,s/L)):0;return[ax+vx*t,ay+vy*t,L?vx/L:1,L?vy/L:0];}s-=L;}
  return[r[0],r[1],1,0];}

/** where a puppet is at time t (seconds), or null while indoors */
export function poseAt(p:Puppet,t:number):Pose|null{
  const L=routeLen(p.route),w=L/SPEED,P=2*w+p.stay+p.home;
  let u=((t+p.phase)%P+P)%P;
  if(u<w){const s=u*SPEED,[x,y,dx,dy]=at(p.route,s);return{x,y,dx,dy,act:0,frame:Math.floor(s/STEP)&1};}
  u-=w;
  if(u<p.stay){if(p.act===ACT.INSIDE)return null;const[x,y,dx,dy]=at(p.route,L);
    return{x,y,dx,dy,act:p.act,frame:Math.floor(u/(p.act===ACT.HAMMER?.35:p.act===ACT.HOE?.6:2.5))&1};}
  u-=p.stay;
  if(u<w){const s=L-u*SPEED,[x,y,dx,dy]=at(p.route,s);return{x,y,dx:-dx,dy:-dy,act:0,frame:Math.floor(s/STEP)&1};}
  return null;
}

// ── the generated settlements' people
/** the part of a polyline between arc positions a and b, in walking order */
function stretch(poly:number[],a:number,b:number,out:number[]){
  const L=arcLen(poly)-1e-6;a=Math.max(0,Math.min(L,a));b=Math.max(0,Math.min(L,b));
  const pa=along(poly,a),pb=along(poly,b);if(!pa||!pb)return;
  out.push(pa[0],pa[1]);
  // the vertices strictly between a and b
  const vs:[number,number,number][]=[];let s=0;
  for(let i=0;i+3<poly.length;i+=2){s+=Math.hypot(poly[i+2]-poly[i],poly[i+3]-poly[i+1]);if(s>Math.min(a,b)&&s<Math.max(a,b))vs.push([s,poly[i+2],poly[i+3]]);}
  if(b<a)vs.reverse();for(const[,x,y]of vs)out.push(x,y);
  out.push(pb[0],pb[1]);
}
/** a route along a settlement's fronts from (street fa, position sa) to (fb, sb): each street starts on the one it
 *  joins (plan.ts joins), so the way runs back along the streets to one they share, then out again */
function walkFronts(F:number[][],J:[number,number][],fa:number,sa:number,fb:number,sb:number,out:number[]){
  // the chain of streets from a street down to the main street [0]: [street, position on it] pairs
  const chain=(f:number,s:number)=>{const c:[number,number][]=[[f,s]];while(f!==0&&J[f]&&J[f][0]>=0){s=J[f][1];f=J[f][0];c.push([f,s]);}return c;};
  const A=chain(fa,sa),B=chain(fb,sb);
  // the first street both chains reach
  let ia=0,ib=-1;for(;ia<A.length;ia++){ib=B.findIndex(b=>b[0]===A[ia][0]);if(ib>=0)break;}
  if(ib<0){stretch(F[fa],sa,sb,out);return;}
  for(let i=0;i<ia;i++)stretch(F[A[i][0]],A[i][1],0,out);
  stretch(F[A[ia][0]],A[ia][1],B[ib][1],out);
  for(let i=ib-1;i>=0;i--)stretch(F[B[i][0]],0,B[i][1],out);
}
/** a spot just outside a building: on its door side (+V) for a house, else the side facing (tx, ty) */
function door(h:any,tx?:number,ty?:number,o=.8):[number,number]{
  const U=[Math.cos(h.rot),Math.sin(h.rot)],V=[-U[1],U[0]],B=h.kind===4?h.a:h.b;
  const sides:[number,number][]=h.door||tx===undefined?[[h.x+V[0]*(B+o),h.y+V[1]*(B+o)]]:[[1,0],[-1,0],[0,1],[0,-1]].map(([u,v])=>[h.x+U[0]*u*(h.a+o)+V[0]*v*(B+o),h.y+U[1]*u*(h.a+o)+V[1]*v*(B+o)]);
  return sides.reduce((a,b)=>Math.hypot(a[0]-tx!,a[1]-ty!)<=Math.hypot(b[0]-tx!,b[1]-ty!)?a:b);}
const inside=(b:any,x:number,y:number)=>{const c=Math.cos(b.rot),s=Math.sin(b.rot),u=(x-b.x)*c+(y-b.y)*s,v=-(x-b.x)*s+(y-b.y)*c;return Math.abs(u)<b.a+.3&&Math.abs(v)<(b.kind===4?b.a:b.b)+.3;};
/** a settlement's buildings by 8-unit square (a city has a thousand), gatehouses left out: you walk through them */
const BY_SQUARE=new WeakMap<any[],Map<number,any[]>>();
const sqKey=(i:number,j:number)=>(i+50000)*100000+(j+50000);
function bySquare(H:any[]){let g=BY_SQUARE.get(H);if(g)return g;g=new Map();
  for(const b of H){if(b.kind===KIND.GATE)continue;const k=sqKey(Math.floor(b.x/8),Math.floor(b.y/8));let l=g.get(k);if(!l)g.set(k,l=[]);l.push(b);}
  BY_SQUARE.set(H,g);return g;}
/** whether a route keeps out of buildings and water (sampled every half unit), and in the showcase off st's hedges */
function clearRoute(r:number[],H:any[],st?:any){const G=bySquare(H);
  if(__SHOWCASE__&&st)for(let i=0;i+3<r.length;i+=2)if(crossesHedge(st,r[i],r[i+1],r[i+2],r[i+3]))return false;
  const blocked=(x:number,y:number)=>{const i=Math.floor(x/8),j=Math.floor(y/8);for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++)for(const b of G.get(sqKey(i+di,j+dj))??[])if(Math.abs(b.x-x)<6&&Math.abs(b.y-y)<6&&inside(b,x,y))return true;return false;};
  for(let i=0;i+3<r.length;i+=2){const L=Math.hypot(r[i+2]-r[i],r[i+3]-r[i+1]),n=Math.ceil(L/.5);
    for(let k=1;k<n;k++){const x=r[i]+(r[i+2]-r[i])*k/n,y=r[i+1]+(r[i+3]-r[i+1])*k/n;if(blocked(x,y)||groundInfo(x,y).wet)return false;}}
  return true;}
/** what townsfolk keep off (showcase; the game's people still walk as they did): field hedges, and the clutter of
 *  the yards (world/yards.ts) by how wide it is (units; anything not named is small); how many places they try in
 *  the fields before giving up; how many steps round things a route may take */
export const KEEP_OFF={WIDE:{well:1,cart:1.3,trough:.8,bench:.7,hay:.75,woodpile:.75} as Partial<Record<YardKind,number>>,SMALL:.5,TRIES:8,ROUND:24};
const wide=(p:YardProp)=>KEEP_OFF.WIDE[p.kind]??KEEP_OFF.SMALL;
/** the hedge squares worked out for one settlement (the last asked), each square's answer kept: routes share streets */
const memo={st:null as any,m:new Map<number,boolean>(),roads:null as Map<number,number[]>|null};
/** whether the square (ix, iy) holds one of st's hedges as chunkgen.ts paints them: on a field's hedge line, not in a
 *  gap (by a building or a door), not on a road */
function hedgeSquare(st:any,ix:number,iy:number):boolean{
  if(!hedged(st,fieldAt(st,ix,iy)))return false; // (cheapest first: most ground isn't on a field's hedge line)
  if(memo.st!==st){memo.st=st;memo.m.clear();memo.roads=null;}const key=sqKey(ix,iy);let on=memo.m.get(key);if(on!==undefined)return on;
  const sa=settledAt([st],ix+.5,iy+.5);on=!!sa&&sa[0]===1&&!hedgeGap(st,ix,iy);
  if(on){ // the roads round the settlement, once, by 8-unit square: a road through the fields leaves a gap in the hedge
    if(!memo.roads){memo.roads=new Map();const M=st.rf*1.3+20,sg=roadsNearW(st.x-M,st.y-M,st.x+M,st.y+M);
      for(let i=0;i<sg.length;i+=5){const x0=Math.min(sg[i],sg[i+2])-3,x1=Math.max(sg[i],sg[i+2])+3,y0=Math.min(sg[i+1],sg[i+3])-3,y1=Math.max(sg[i+1],sg[i+3])+3;
        for(let j=Math.floor(y0/8);j<=Math.floor(y1/8);j++)for(let k=Math.floor(x0/8);k<=Math.floor(x1/8);k++){const q=sqKey(k,j);let l=memo.roads.get(q);if(!l)memo.roads.set(q,l=[]);l.push(sg[i],sg[i+1],sg[i+2],sg[i+3],sg[i+4]);}}}
    const px=ix+.5,py=iy+.5,sg=memo.roads.get(sqKey(Math.floor(px/8),Math.floor(py/8)))??[];
    for(let i=0;i<sg.length&&on;i+=5){const sx=sg[i],sy=sg[i+1],vx=sg[i+2]-sx,vy=sg[i+3]-sy,L2=vx*vx+vy*vy||1,t=Math.max(0,Math.min(1,((px-sx)*vx+(py-sy)*vy)/L2));if(Math.hypot(px-sx-vx*t,py-sy-vy*t)/sg[i+4]<=ROAD_HALF)on=false;}}
  memo.m.set(key,on);return on;}
/** whether the way from (ax, ay) to (bx, by) crosses one of st's field hedges (sampled every .4 units) */
function crossesHedge(st:any,ax:number,ay:number,bx:number,by:number):boolean{
  const L=Math.hypot(bx-ax,by-ay),n=Math.ceil(L/.4);
  for(let k=1;k<=n;k++)if(hedgeSquare(st,Math.floor(ax+(bx-ax)*k/n),Math.floor(ay+(by-ay)*k/n)))return true;
  return false;}
/** a route stepped round the yards' clutter: a turn (or an end: hay at a barn's door) inside a thing is pushed out of
 *  it, a stretch through one gets a step to its side */
function around(r:number[],G:Map<number,YardProp[]>){
  /** the things within reach of the box round (x0, y0)–(x1, y1) (from the 8-unit squares it touches) */
  const near=(x0:number,y0:number,x1:number,y1:number)=>{const o:YardProp[]=[];for(let j=Math.floor((Math.min(y0,y1)-2)/8);j<=Math.floor((Math.max(y0,y1)+2)/8);j++)for(let i=Math.floor((Math.min(x0,x1)-2)/8);i<=Math.floor((Math.max(x0,x1)+2)/8);i++){const l=G.get(sqKey(i,j));if(l)o.push(...l);}return o;};
  const out=()=>{for(let i=0;i<r.length;i+=2)for(const p of near(r[i],r[i+1],r[i],r[i+1])){const R=wide(p)+.4,dx=r[i]-p.x,dy=r[i+1]-p.y,d=Math.hypot(dx,dy);if(d<R){r[i]=p.x+(d>1e-3?dx/d:1)*R;r[i+1]=p.y+(d>1e-3?dy/d:0)*R;}}};
  out();let steps=0;
  for(let i=0;i+3<r.length&&steps<KEEP_OFF.ROUND;i+=2){const ax=r[i],ay=r[i+1],vx=r[i+2]-ax,vy=r[i+3]-ay,L2=vx*vx+vy*vy;if(L2<1e-6)continue;
    let hit:YardProp|null=null,ht=2;
    for(const p of near(ax,ay,r[i+2],r[i+3])){const t=((p.x-ax)*vx+(p.y-ay)*vy)/L2;if(t<=0||t>=1||t>=ht)continue;const R=wide(p)+.35;
      if(Math.hypot(p.x-ax-vx*t,p.y-ay-vy*t)<R&&Math.hypot(ax-p.x,ay-p.y)>R&&Math.hypot(r[i+2]-p.x,r[i+3]-p.y)>R){hit=p;ht=t;}}
    if(!hit)continue;
    const L=Math.sqrt(L2),nx=-vy/L,ny=vx/L,side=(hit.x-ax)*nx+(hit.y-ay)*ny>0?-1:1,R=wide(hit)+.7;
    r.splice(i+2,0,hit.x+nx*side*R,hit.y+ny*side*R);steps++;i-=2;} // (the stretch up to the step is looked at again)
  out(); // (a step round one thing can land in the next: hay bales side by side)
}
/** a dry spot in the fields round (x, y) toward angle a, at d units, or null; in the showcase, one reached without
 *  going through a hedge (closer in, more tries) */
function fieldSpot(x:number,y:number,a:number,d:number,seed:number,st?:any):[number,number]|null{
  const tries=__SHOWCASE__&&st?KEEP_OFF.TRIES:4;
  for(let k=0;k<tries;k++){const an=a+(h32(seed,k,81)-.5)*1.2*(k<4?1:1.6),r=d*(.85+h32(seed,k,82)*.3)*(k<4?1:.55),px=x+Math.cos(an)*r,py=y+Math.sin(an)*r,g=groundInfo(px,py);
    if(!g.wet&&g.h>.6&&!(__SHOWCASE__&&st&&crossesHedge(st,x,y,px,py)))return[px,py];}
  return null;}

const CACHE=new Map<number,Puppet[]>();
/** the people of a generated settlement (cached): one to a house, going about the day */
export function puppetsOf(st:any):Puppet[]{
  let out=CACHE.get(st.id);if(out)return out;out=[];
  const H=st.houses as any[],F=st.fronts as number[][]|undefined,cold=!!H[0]?.snow;
  const J:[number,number][]=st.joins||(F?F.map((l,i)=>i?[0,nearestOn(F[0],l[0],l[1])[3]]:[-1,0]):[]);
  let props:Map<number,YardProp[]>|null=null; // (the yards' clutter by 8-unit square, to walk round)
  if(__SHOWCASE__){props=new Map();for(const p of yardOf(st)){const k=sqKey(Math.floor(p.x/8),Math.floor(p.y/8));let l=props.get(k);if(!l)props.set(k,l=[]);l.push(p);}}
  const sq=st.square,stalls=H.filter(h=>h.kind===8),visits=[H.find(h=>h.kind===1),...H.filter(h=>h.role==='smithy'||h.role==='inn')].filter(Boolean);
  H.forEach((h,i)=>{if(h.kind!==0)return;const id=st.id*1024+i,q=(k:number)=>h32(id,k,90);
    const[dx0,dy0]=door(h),r:number[]=[dx0,dy0];let act:number=ACT.STAND,stay=20+q(1)*50;
    if(F&&h.on!==undefined){ // a street settlement: out to the street, then somewhere along it
      const pick=q(2);
      if(pick<.3&&sq){const m=nearestOn(F[0],sq.x,sq.y)[3];walkFronts(F,J,h.on,h.at,0,m,r);
        if(stalls.length){const t=stalls[(q(3)*stalls.length)|0],d=door(t,undefined,undefined,1.1);r.push(sq.x,sq.y,d[0],d[1]);stay=15+q(4)*35;} // to the market: a stall's counter
        else{const a=q(3)*6.283,rr=sq.r*(.2+q(4)*.5);r.push(sq.x+Math.cos(a)*rr,sq.y+Math.sin(a)*rr);}}
      else if(pick<.62){ // to the fields: out along their main street past its last house on their side, then on
        let mi=h.on,m=h.at;while(mi!==0&&J[mi]&&J[mi][0]>0){m=J[mi][1];mi=J[mi][0];} // up from a lane to the street it leaves
        if(mi!==0&&J[mi]&&J[mi][0]===0&&!st.square)m=J[mi][1],mi=0;
        const Fm=F[mi],Lmi=arcLen(Fm),c=nearestOn(Fm,st.x,st.y)[3],onM=H.filter(o=>o.on===mi).map(o=>o.at as number);
        const end=m<c?Math.max(0,Math.min(c,...onM)-8):Math.min(Lmi,Math.max(c,...onM)+8);
        walkFronts(F,J,h.on,h.at,mi,end,r);const e=along(Fm,Math.min(end,Lmi-.01))!,a=Math.atan2(e[1]-st.y,e[0]-st.x),f=fieldSpot(e[0],e[1],a,8+q(5)*Math.max(8,st.rf*.35),id,st);
        if(f){r.push(f[0],f[1]);act=ACT.HOE;stay=60+q(6)*90;}}
      else if(pick<.8&&visits.length){const b=visits[(q(7)*visits.length)|0],fb=b.on??0,[bx,by,,bs]=b.on!==undefined?[...along(F[fb],b.at)!.slice(0,2),0,b.at]:nearestOn(F[0],b.x,b.y);
        walkFronts(F,J,h.on,h.at,fb,bs,r);const d=door(b,bx,by,.9);r.push(d[0],d[1]);act=ACT.INSIDE;stay=30+q(8)*60;}
      else{ // a neighbour along the same street
        const ns=H.filter(o=>o!==h&&o.kind===0&&o.on===h.on);const n=ns[(q(9)*ns.length)|0];
        if(n){walkFronts(F,J,h.on,h.at,n.on,n.at,r);const d=door(n);r.push(d[0],d[1]);act=ACT.INSIDE;stay=25+q(10)*40;}
        else{const s=Math.max(0,Math.min(arcLen(F[h.on]),h.at+(q(11)-.5)*20));walkFronts(F,J,h.on,h.at,h.on,s,r);}}
    }else{ // a farmstead (or one out among a town's fields): across the yard, then out to the fields or to the barn
      const[yx,yy]=h.yard??[st.x,st.y];r.push(yx+(q(12)-.5)*3,yy+(q(13)-.5)*3);
      const barn=h.yard?H.find(o=>o.kind===3&&o.yard&&o.yard[0]===yx&&o.yard[1]===yy):H.find(o=>o.kind===3);
      if(q(14)<.6){const a=h.yard?Math.atan2(yy-st.y,yx-st.x)+(q(15)-.5)*2:q(15)*6.283,f=fieldSpot(yx,yy,a,14+q(16)*Math.max(8,st.rf*.5),id,st);if(f){r.push(f[0],f[1]);act=ACT.HOE;stay=80+q(17)*100;}}
      else if(barn){const d=door(barn,yx,yy,.9);r.push(d[0],d[1]);act=ACT.INSIDE;stay=40+q(18)*40;}
    }
    // round the yards' clutter (showcase); a destination the way there doesn't clear is dropped: they step out of the
    // door and stand a while
    if(props)around(r,props);
    if(r.length<4||!clearRoute(r,H,st)){const f=F&&h.on!==undefined?along(F[h.on],h.at):null;r.length=0;r.push(dx0,dy0);
      if(f)r.push(f[0],f[1]);else{const[yx,yy]=h.yard??[st.x,st.y];r.push(yx+(q(12)-.5)*3,yy+(q(13)-.5)*3);}act=ACT.STAND;stay=15+q(21)*30;if(props)around(r,props);if(!clearRoute(r,H,st))return;}
    out!.push({id,look:h32(id,0,91)*1e6|0,route:r,act,stay,home:15+q(19)*45,phase:q(20)*600,cold});
  });
  CACHE.set(st.id,out);return out;
}
export function forgetPuppets(){CACHE.clear();}
