// game/settlers.ts — the player's people as puppets (world/people.ts), made from the economy so that what you see
// is what the panel says: every worker walks from home to the building they work at (game/economy.ts staffing) and
// works there, builders hammer at the sites, and one of each household runs errands to the banner. Routes follow
// the squares between buildings, roads preferred. Rebuilt when the settlement changes; nothing is saved.
import {game} from './state';
import {buildings,footprint,doorCell,typeOf,isDone,roads} from './build';
import type {Building} from './build';
import {staffing,ECON} from './economy';
import {ACT} from '../world/people';
import type {Puppet} from '../world/people';
import {h32} from '../core/noise';
import {wadeAt} from '../world/stream';
import {height,tempAt} from '../world/terrain';

const key=(x:number,y:number)=>(x+1048576)*2097152+(y+1048576);

/** a path over squares from a to b (8 ways, roads cheaper), as square centres; straight if none is found */
function path(a:[number,number],b:[number,number],blocked:Set<number>,road:Set<number>,open:Set<number>):number[]{
  const M=30,x0=Math.min(a[0],b[0])-M,y0=Math.min(a[1],b[1])-M,W=Math.abs(a[0]-b[0])+2*M+1,Hh=Math.abs(a[1]-b[1])+2*M+1,N=W*Hh;
  if(N>250000)return[a[0]+.5,a[1]+.5,b[0]+.5,b[1]+.5];
  const g=new Float32Array(N).fill(1e9),from=new Int32Array(N).fill(-1),heap:number[]=[],fs:number[]=[];
  const idx=(x:number,y:number)=>(y-y0)*W+(x-x0),goal=idx(b[0],b[1]);
  const push=(i:number,f:number)=>{heap.push(i);fs.push(f);let c=heap.length-1;while(c){const p=(c-1)>>1;if(fs[p]<=fs[c])break;[heap[p],heap[c]]=[heap[c],heap[p]];[fs[p],fs[c]]=[fs[c],fs[p]];c=p;}};
  const pop=()=>{const top=heap[0],last=heap.pop()!,lf=fs.pop()!;if(heap.length){heap[0]=last;fs[0]=lf;let c=0;for(;;){const l=2*c+1,r=l+1;let m=c;if(l<heap.length&&fs[l]<fs[m])m=l;if(r<heap.length&&fs[r]<fs[m])m=r;if(m===c)break;[heap[m],heap[c]]=[heap[c],heap[m]];[fs[m],fs[c]]=[fs[c],fs[m]];c=m;}}return top;};
  const hcost=(x:number,y:number)=>Math.hypot(x-b[0],y-b[1])*.7;
  const s0=idx(a[0],a[1]);g[s0]=0;push(s0,hcost(a[0],a[1]));
  let found=false,iters=0;
  while(heap.length&&iters++<60000){const i=pop();if(i===goal){found=true;break;}const x=x0+i%W,y=y0+((i/W)|0);
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx<x0||ny<y0||nx>=x0+W||ny>=y0+Hh)continue;
      const k=key(nx,ny);if(blocked.has(k)&&!open.has(k))continue;
      if(dx&&dy&&((blocked.has(key(x+dx,y))&&!open.has(key(x+dx,y)))||(blocked.has(key(x,y+dy))&&!open.has(key(x,y+dy)))))continue; // no corner cutting
      if(wadeAt(nx+.5,ny+.5)>.3)continue;
      const j=idx(nx,ny),c=g[i]+(dx&&dy?1.414:1)*(road.has(k)?.7:1);if(c<g[j]){g[j]=c;from[j]=i;push(j,c+hcost(nx,ny));}}}
  if(!found)return[a[0]+.5,a[1]+.5,b[0]+.5,b[1]+.5];
  const cells:number[]=[];for(let i=goal;i>=0;i=from[i])cells.push(i);cells.reverse();
  // drop squares along straight runs
  const out:number[]=[];let pdx=9,pdy=9;
  cells.forEach((i,n)=>{const x=x0+i%W,y=y0+((i/W)|0);if(n&&n<cells.length-1){const j=cells[n+1],ddx=(x0+j%W)-x,ddy=(y0+((j/W)|0))-y;if(ddx===pdx&&ddy===pdy){out[out.length-2]=x+.5;out[out.length-1]=y+.5;return;}pdx=ddx;pdy=ddy;}
    out.push(x+.5,y+.5);});
  return out;
}

let sig='',cached:Puppet[]=[];
/** the settlers as puppets, rebuilt when the settlement changes */
export function settlers():Puppet[]{
  const s=game.settlement;if(!s||game.households<=0)return[];
  const bs=buildings(),st=staffing();
  const now=`${s.cell}|${game.households}|${bs.map(b=>b.id+(isDone(b)?'d':'')+':'+(st.at.get(b.id)||0)).join(',')}|${st.builders}|${roads().length}`;
  if(now===sig)return cached;sig=now;
  const blocked=new Set<number>(),road=new Set<number>(),fp=new Map<number,{x0:number,y0:number,x1:number,y1:number}>();
  for(const b of bs){const f=footprint(typeOf(b),b.cell,b.rot);fp.set(b.id,f);for(let y=f.y0;y<f.y1;y++)for(let x=f.x0;x<f.x1;x++)blocked.add(key(x,y));}
  const R=roads();for(let i=0;i<R.length;i+=2)road.add(key(R[i],R[i+1]));
  const camp:[number,number]=[s.cell[0]+1,s.cell[1]+1];
  const homes:[number,number][]=[camp,...bs.filter(b=>b.type==='house'&&isDone(b)).sort((a,b)=>a.id-b.id).map(b=>doorCell(b))];
  const out:Puppet[]=[],cold=tempAt(s.cell[0],s.cell[1])-height(s.cell[0],s.cell[1])/230<.3; // as world/plan.ts decides snow
  const go=(id:number,from:[number,number],to:[number,number],act:number,stay:number,open:Set<number>=new Set())=>{
    const q=(k:number)=>h32(id,k,95),route=path(from,to,blocked,road,open);
    if(route.length<4)route.push(route[0]+.01,route[1]);
    out.push({id,look:h32(id,0,96)*1e6|0,route,act,stay,home:act===ACT.STAND?20+q(1)*40:10+q(1)*20,phase:q(2)*900,cold});};
  // workers in household order, to the jobs in building order, then to the sites
  const homeOf=(w:number)=>homes[Math.min(homes.length-1,Math.floor(w/ECON.workers))];
  let w=0;
  for(const b of [...bs].sort((a,b)=>a.id-b.id)){const n=st.at.get(b.id)||0,f=fp.get(b.id)!;
    for(let k=0;k<n;k++,w++){const id=1e9+w,inside=b.type==='field'||b.type==='quarry',fw=f.x1-f.x0,fd=f.y1-f.y0;
      const spot:[number,number]=inside?[f.x0+1+((k*3+1)%Math.max(1,fw-2)),f.y0+1+((k*2)%Math.max(1,fd-2))]:doorCell(b);
      const open=new Set<number>();if(inside)for(let y=f.y0;y<f.y1;y++)for(let x=f.x0;x<f.x1;x++)open.add(key(x,y));
      go(id,homeOf(w),spot,b.type==='field'?ACT.HOE:b.type==='lumber'||b.type==='quarry'?ACT.HAMMER:ACT.INSIDE,150+h32(id,3,95)*90,open);}}
  let left=st.builders;
  for(const b of bs){if(left<=0)break;if(isDone(b))continue;const n=Math.min(left,ECON.crew),f=fp.get(b.id)!,d=doorCell(b);left-=n;
    for(let k=0;k<n;k++,w++){const id=1e9+w,spots:[number,number][]=[d,[f.x0-1,f.y0+((f.y1-f.y0)>>1)],[f.x1,f.y0+((f.y1-f.y0)>>1)]];go(id,homeOf(w),spots[k%3],ACT.HAMMER,120);}}
  // one of each household on errands to the banner
  for(let hh=0;hh<game.households;hh++){const id=1e9+5e5+hh;const at:[number,number]=[s.cell[0]+((h32(id,4,95)*5)|0)-2,s.cell[1]+((h32(id,5,95)*5)|0)-2];
    if(!blocked.has(key(at[0],at[1])))go(id,homes[Math.min(homes.length-1,hh)],at,ACT.STAND,30+h32(id,6,95)*40);}
  cached=out;return out;
}
