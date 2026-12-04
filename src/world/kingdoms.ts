// world/kingdoms.ts — the kingdoms of a round world (world/shape.ts): their cities and capitals, and their borders.
// Everything is read from land heights on one coarse grid (realmGrid). Cities and capitals are chosen locally, so a
// chunk can find the city it belongs to without working out the whole world: the world is cut into city cells
// (KINGDOM.CITY, a whole number round the world, four to a kingdom cell), each holding at most one city on its best
// city ground (low and flat, land round about, the sea near, not too cold), and a city gives way to a stronger one
// closer than CITY_APART. A kingdom cell's strongest city is its capital, unless a stronger capital is closer than
// APART. Borders are worked out once for the whole world: every square of land belongs to the capital nearest by
// travel (climbing and heights cost more, crossing sea far more); land too far from any capital is wild. Names and
// colours from the seed. Pure: the same heights and seed give the same cities and kingdoms on every thread.
import {h32} from '../core/noise';
import {GLOBE,isGlobe,wrapX} from './shape';
import {height,gMM,gPM} from './terrain';

export const KINGDOM={
  /** kingdom cells: 10 round the world, 5 from ice to ice */
  CELL:6144,
  /** the grid cities and borders are worked out on (units a square) */
  GRID:64,
  /** a kingdom cell holds no kingdom this often (wild country) */
  EMPTY:.12,
  /** capitals keep this far apart (the weaker of two closer gives way) */
  APART:3400,
  /** city cells (two to a kingdom cell's side: 20 round the world), and how far apart cities keep */
  CITY:3072,CITY_APART:2600,
  /** travel cost: per unit of slope, per unit of height past 25, a sea crossing (times the distance), and the
   *  farthest a kingdom reaches (cost) */
  CLIMB:6,HIGH:.02,SEA:7,REACH:7000,
};
/** a walled city: its site (the centre of a grid square), how good the ground is, and its city cell */
export interface City { x:number; y:number; s:number; cx:number; cy:number; i:number; j:number }
export interface Kingdom { id:number; name:string; x:number; y:number; color:[number,number,number]; land:number }
export interface Realms {
  /** the grid: W × H squares of GRID units, x from -C/2, y from y0 */
  W:number; H:number; y0:number; grid:number;
  /** owner of each square: an index into kingdoms, -1 for wild land, -2 for sea */
  owner:Int16Array;
  /** travel cost from the owner's capital (Infinity where no capital reaches) */
  cost:Float64Array;
  kingdoms:Kingdom[];
  /** borders as polylines [x,y,…] in world units (x may run past ±C/2 where a border crosses the date line) */
  borders:number[][];
}

const PALETTE:[number,number,number][]=[[176,58,46],[46,94,170],[58,132,72],[132,70,150],[214,170,48],[190,112,44],[40,128,140],[150,60,96],[96,110,60],[70,70,110],[200,120,130],[110,150,190]];
const SYL={a:['Ar','Bel','Cor','Dun','El','Fen','Gal','Hal','Ist','Kar','Lor','Mar','Nor','Os','Ral','Sel','Tor','Ul','Val','Wen','Yr','Ced','Bran','Est'],
  b:['a','e','i','o','u','ae','ia','or','an','en','il','ar'],c:['mark','vale','gard','moor','holm','wick','dor','reach','mere','ford','land','crest','fell','haven']};
/** a kingdom's name from its cell */
function nameOf(k:number){const p=(s:number,l:string[])=>l[Math.floor(h32(k,s,601)*l.length)];
  const two=h32(k,4,601)<.45;return p(1,SYL.a)+(two?p(2,SYL.b):'')+p(3,SYL.c);}

/** the kingdoms' grid over the whole round world: W × H squares of GRID units, x from -C/2, the top edge at y0 (a
 *  little past the ice wall at each pole) */
export function realmGrid(){const YT=Math.ceil(GLOBE.Y*1.12/KINGDOM.GRID)*KINGDOM.GRID;return{W:GLOBE.C/KINGDOM.GRID,H:2*YT/KINGDOM.GRID,y0:-YT};}

type At=(i:number,j:number)=>number;
interface Ground { i:number; j:number; s:number; cx:number; cy:number }
/** cities and capitals from the land heights at(i, j) on the grid (i wraps round the world, j is kept on the grid):
 *  the whole world's heights at once (computeKingdoms) or this thread's, square by square (cityIn) give the same */
function siting(at:At){
  const{GRID,CELL,CITY,EMPTY}=KINGDOM,{W,H,y0}=realmGrid(),C=GLOBE.C,NC=Math.round(C/CITY),NK=Math.round(C/CELL),NY=Math.round(GLOBE.Y/CITY),per=CITY/GRID;
  const Y=(j:number)=>y0+(j+.5)*GRID,lat=(j:number)=>Math.abs(Y(j))/GLOBE.Y,wrap=(c:number,n:number)=>((c%n)+n)%n;
  const apart=(a:{i:number,j:number},b:{i:number,j:number})=>{const dx=Math.abs(a.i-b.i)%W;return Math.hypot(Math.min(dx,W-dx),a.j-b.j)*GRID;};
  /** whether a outranks b: better ground, then the cell (a strict order) */
  const over=(a:Ground|City,b:Ground|City)=>a.s!==b.s?a.s>b.s:a.cy*NC+a.cx<b.cy*NC+b.cx;
  /** lowland a city can be built on (world/plan.ts usable: dry land, no mountain or mesa) at the square and in two
   *  rings round it, 64 and 128 units out (a city's wall reaches about 140) */
  const RING=[[0,0],...[64,128].flatMap(r=>Array.from({length:8},(_,k)=>[Math.cos(k*Math.PI/4)*r,Math.sin(k*Math.PI/4)*r]))];
  const buildable=(i:number,j:number)=>{const x=-C/2+(i+.5)*GRID,y=Y(j);
    return RING.every(([dx,dy])=>{const h=height(x+dx,y+dy);return h>1.2&&h<24&&gMM<.12&&gPM<.3;});};
  const GROUNDS=new Map<number,Ground|null>(),CITIES=new Map<number,City|null>(),SEATS=new Map<number,City|null>();
  /** the best city ground in city cell (cx, cy), every other square: low and flat, land round about (a kingdom needs
   *  some), the sea near (ports), not too cold */
  const ground=(cx:number,cy:number):Ground|null=>{cx=wrap(cx,NC);const key=cy*NC+cx;let best=GROUNDS.get(key);if(best!==undefined)return best;best=null;
    const i0=cx*per,j0=Math.floor((cy*CITY-y0)/GRID);
    if(cy>=-NY&&cy<NY)for(let j=j0+2;j<j0+per-2;j+=2)for(let i=i0+2;i<i0+per-2;i+=2){if(j<1||j>=H-1)continue;const v=at(i,j);if(v<1.5||v>18||lat(j)>.85)continue;
      const sl=Math.abs(at(i+1,j)-v)+Math.abs(at(i,j+1)-v)+Math.abs(at(i-1,j)-v)+Math.abs(at(i,j-1)-v);if(sl>3)continue;
      let land=0,sea=0;for(let dj=-12;dj<=12;dj+=3)for(let di=-12;di<=12;di+=3){const q=at(i+di,j+dj);if(q>0)land++;else if(Math.abs(di)<=6&&Math.abs(dj)<=6)sea++;}
      if(land<30)continue;
      const s=land/81+(sea?.35:0)-sl*.05-Math.max(0,lat(j)-.6)*1.5+h32(i,j,612)*.25;
      if((!best||s>best.s)&&buildable(i,j))best={i,j,s,cx,cy};}
    GROUNDS.set(key,best);return best;};
  /** the city of city cell (cx, cy): its best ground, unless a neighbouring cell's better ground is too close */
  const city=(cx:number,cy:number):City|null=>{cx=wrap(cx,NC);const key=cy*NC+cx;let c=CITIES.get(key);if(c!==undefined)return c;c=null;
    const g=ground(cx,cy);
    if(g&&![-1,0,1].some(dy=>[-1,0,1].some(dx=>{if(!dx&&!dy)return false;const o=ground(cx+dx,cy+dy);return!!o&&over(o,g)&&apart(o,g)<KINGDOM.CITY_APART;})))
      c={x:-C/2+(g.i+.5)*GRID,y:Y(g.j),s:g.s,cx,cy,i:g.i,j:g.j};
    CITIES.set(key,c);return c;};
  /** a kingdom cell's strongest city (none in an empty cell) */
  const seat=(kx:number,ky:number):City|null=>{kx=wrap(kx,NK);const key=ky*NK+kx;let b=SEATS.get(key);if(b!==undefined)return b;b=null;
    if(h32(kx,ky,611)>=EMPTY)for(const[a,d]of[[0,0],[1,0],[0,1],[1,1]]){const c=city(2*kx+a,2*ky+d);if(c&&(!b||over(c,b)))b=c;}
    SEATS.set(key,b);return b;};
  /** the capital of kingdom cell (kx, ky): its seat, unless a neighbouring cell's stronger seat is too close */
  const capital=(kx:number,ky:number):City|null=>{const s=seat(kx,ky);if(!s)return null;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const o=seat(kx+dx,ky+dy);if(o&&over(o,s)&&apart(o,s)<KINGDOM.APART)return null;}
    return s;};
  return{city,capital,NC,NK,KR:Math.round(GLOBE.Y/CELL)};
}

// ── this thread's cities, square by square
let HG:Float32Array|null=null,RG:{W:number,H:number,y0:number}|null=null;
/** the grid's height at square (i, j), worked out once on this thread */
function hLocal(i:number,j:number){const{W,H,y0}=RG??=realmGrid();if(!HG)HG=new Float32Array(W*H).fill(NaN);
  i=((i%W)+W)%W;j=Math.max(0,Math.min(H-1,j));const k=j*W+i;let v=HG[k];if(v!==v)v=HG[k]=height(-GLOBE.C/2+(i+.5)*KINGDOM.GRID,y0+(j+.5)*KINGDOM.GRID);return v;}
let LOCAL:ReturnType<typeof siting>|null=null;
const local=()=>LOCAL??=siting(hLocal);
/** the city of the city cell holding (x, y), or null (always on a flat world, which has no kingdoms) */
export function cityIn(x:number,y:number):City|null{if(!isGlobe())return null;const S=local();
  return S.city(Math.floor((wrapX(x)+GLOBE.C/2)/KINGDOM.CITY),Math.floor(y/KINGDOM.CITY));}
/** the capital of the kingdom cell a city stands in (null in an empty cell, or where a stronger capital nearby won) */
export function capitalOf(c:City):City|null{return local().capital(Math.floor(c.cx/2),Math.floor(c.cy/2));}
/** whether a city is its kingdom's capital */
export function isCapital(c:City){const cap=capitalOf(c);return!!cap&&cap.cx===c.cx&&cap.cy===c.cy;}

/** the kingdoms of this thread's round world, from the land heights at the grid's square centres */
export function worldRealms():Realms{const{W,H,y0}=realmGrid();return computeKingdoms(hLocal,W,H,y0);}
/** works out the kingdoms from land heights on the grid: hAt(i, j) is the height at square (i, j), whose centre is
 *  x = -C/2 + (i + .5)·GRID, y = y0 + (j + .5)·GRID */
export function computeKingdoms(hAt:(i:number,j:number)=>number,W:number,H:number,y0:number):Realms{
  const{GRID,CELL}=KINGDOM,C=GLOBE.C,NK=Math.round(C/CELL);
  const h=new Float32Array(W*H);for(let j=0;j<H;j++)for(let i=0;i<W;i++)h[j*W+i]=hAt(i,j);
  const X=(i:number)=>-C/2+(i+.5)*GRID,Y=(j:number)=>y0+(j+.5)*GRID,lat=(j:number)=>Math.abs(Y(j))/GLOBE.Y;
  const at=(i:number,j:number)=>h[Math.max(0,Math.min(H-1,j))*W+((i%W)+W)%W];
  // ── capitals: each kingdom cell's strongest city, the weaker of two close ones giving way
  const S=siting(at),seats:{k:number,i:number,j:number}[]=[];
  for(let cy=-S.KR;cy<S.KR;cy++)for(let cx=0;cx<NK;cx++){const c=S.capital(cx,cy);if(c)seats.push({k:cy*NK+cx+1000,i:c.i,j:c.j});}
  // ── borders: each square of land to the capital nearest by travel (a heap over the whole grid; x wraps)
  const N=W*H,cost=new Float64Array(N).fill(Infinity),owner=new Int16Array(N).fill(-1),hk:number[]=[],hf:number[]=[];
  const push=(i:number,f:number)=>{hk.push(i);hf.push(f);let c=hk.length-1;while(c){const p=(c-1)>>1;if(hf[p]<hf[c]||hf[p]===hf[c]&&hk[p]<=hk[c])break;[hk[p],hk[c]]=[hk[c],hk[p]];[hf[p],hf[c]]=[hf[c],hf[p]];c=p;}};
  const pop=()=>{const t=hk[0],l=hk.pop()!,lf=hf.pop()!;if(hk.length){hk[0]=l;hf[0]=lf;let c=0;for(;;){const a=2*c+1,b=a+1;let q=c;
    if(a<hk.length&&(hf[a]<hf[q]||hf[a]===hf[q]&&hk[a]<hk[q]))q=a;if(b<hk.length&&(hf[b]<hf[q]||hf[b]===hf[q]&&hk[b]<hk[q]))q=b;if(q===c)break;[hk[q],hk[c]]=[hk[c],hk[q]];[hf[q],hf[c]]=[hf[c],hf[q]];c=q;}}return t;};
  seats.forEach((s,n)=>{const q=s.j*W+s.i;cost[q]=0;owner[q]=n;push(q,0);});
  const{CLIMB,HIGH,SEA,REACH}=KINGDOM;
  while(hk.length){const q=hk[0],c=hf[0];pop();if(c>cost[q])continue;const qi=q%W,qj=(q/W)|0,hq=h[q];
    for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){if(!di&&!dj)continue;const nj=qj+dj;if(nj<0||nj>=H)continue;const ni=(qi+di+W)%W,n=nj*W+ni,hn=h[n];
      const d=(di&&dj?1.4142:1)*GRID,wet=hn<0||hq<0,sl=Math.abs(Math.max(0,hn)-Math.max(0,hq))/d;
      const nc=c+d*(wet?SEA:1+CLIMB*sl+HIGH*Math.max(0,hn-25))*(lat(nj)>.97?3:1);
      if(nc<cost[n]&&nc<REACH){cost[n]=nc;owner[n]=owner[q];push(n,nc);}}}
  for(let q=0;q<N;q++)if(h[q]<0)owner[q]=-2; // the sea belongs to no one
  // ── colours: from the palette, unlike every neighbour's
  const K=seats.length,adj:Set<number>[]=Array.from({length:K},()=>new Set()),land=new Int32Array(K);
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){const o=owner[j*W+i];if(o<0)continue;land[o]++;
    for(const[n1,n2]of[[i+1,j],[i,j+1]]){if(n2>=H)continue;const p=owner[n2*W+((n1%W)+W)%W];if(p>=0&&p!==o){adj[o].add(p);adj[p].add(o);}}}
  const col:number[]=[];for(let n=0;n<K;n++){const used=new Set([...adj[n]].filter(m=>m<n).map(m=>col[m]));let c=Math.floor(h32(seats[n].k,7,613)*PALETTE.length);
    for(let t=0;t<PALETTE.length&&used.has(c);t++)c=(c+1)%PALETTE.length;col.push(c);}
  const kingdoms=seats.map((s,n)=>({id:n,name:nameOf(s.k),x:X(s.i),y:Y(s.j),color:PALETTE[col[n]],land:land[n]*GRID*GRID/1e6}));
  return{W,H,y0,grid:GRID,owner,cost,kingdoms,borders:traceBorders(owner,W,H,y0)};
}

/** the edges between squares of different owners (a kingdom and wild land too, but not the coast), chained into
 *  polylines between corners where three meet, then smoothed */
function traceBorders(owner:Int16Array,W:number,H:number,y0:number):number[][]{
  const{GRID}=KINGDOM,C=GLOBE.C,own=(i:number,j:number)=>j<0||j>=H?-3:owner[j*W+((i%W)+W)%W];
  const border=(a:number,b:number)=>a!==b&&a>-2&&b>-2&&(a>=0||b>=0);
  // corners (i, j), i wrapping round the world; each border edge joins two corners
  const ck=(i:number,j:number)=>j*W+((i%W)+W)%W,adj=new Map<number,number[]>();
  const add=(a:number,b:number)=>{for(const[p,q]of[[a,b],[b,a]]){let l=adj.get(p);if(!l)adj.set(p,l=[]);l.push(q);}};
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){const o=own(i,j);
    if(border(o,own(i+1,j)))add(ck(i+1,j),ck(i+1,j+1));
    if(border(o,own(i,j+1)))add(ck(i,j+1),ck(i+1,j+1));}
  const seen=new Set<string>(),lines:number[][]=[],ek=(a:number,b:number)=>a<b?a+'_'+b:b+'_'+a;
  // a corner's position, on the lap nearest the last point (so a border over the date line stays in one piece)
  const pt=(c:number,ref:number|null):[number,number]=>{let x=-C/2+(c%W)*GRID;const y=y0+Math.floor(c/W)*GRID;if(ref!==null)x+=C*Math.round((ref-x)/C);return[x,y];};
  const walk=(a:number,b:number)=>{const out:number[]=[];let[x,y]=pt(a,null);out.push(x,y);let prev=a,cur=b;seen.add(ek(a,b));
    for(;;){[x,y]=pt(cur,x);out.push(x,y);const l=adj.get(cur)!;if(l.length!==2)break;const nx=l[0]===prev?l[1]:l[0];if(seen.has(ek(cur,nx)))break;seen.add(ek(cur,nx));prev=cur;cur=nx;}
    return out;};
  for(const[a,l]of adj)if(l.length!==2)for(const b of l)if(!seen.has(ek(a,b)))lines.push(walk(a,b));
  for(const[a,l]of adj)for(const b of l)if(!seen.has(ek(a,b)))lines.push(walk(a,b)); // closed loops
  return lines.map(p=>{for(let it=0;it<3;it++){const o=[p[0],p[1]];for(let i=0;i+3<p.length;i+=2){const ax=p[i],ay=p[i+1],bx=p[i+2],by=p[i+3];o.push(ax*.75+bx*.25,ay*.75+by*.25,ax*.25+bx*.75,ay*.25+by*.75);}o.push(p[p.length-2],p[p.length-1]);p=o;}return p;});
}
