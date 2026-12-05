// world/stream.ts — keeps the chunks around a focus point in memory, generating missing ones in background
// workers (or on the main thread if workers are unavailable). Views ask for chunks by pushing onto `queue`.
import {genChunk} from './chunkgen';
import {CS,CSH,CM} from './chunk';
import type {Chunk} from './chunk';
import {clamp} from '../core/math';
import {setEdits,edits,changedChunks} from './edits';
import type {Edits} from './edits';
import {installRegion,missingRegions,ensureRegions,dropRegions,regionKey,REACH} from './water';
import {SITE_R,SPREAD} from './settlements';
import {ROUND_REACH,MAX_BRIDGE} from './roads';
import {computeRegion,HY} from './hydro';
import {wrapI,dI,RING_CHUNKS,world} from './shape';
import type {WaterRegion} from './hydro';

/** The worker bundle (src/world/worker.ts), inlined as text by the build so the page stays a single file. */
declare const __WORKER_SRC__: string;

export const chunks=new Map<number,Chunk>();
/** a chunk's key: on a globe, of its one copy (world/shape.ts), so a chunk one lap over is the same chunk */
export const ck=(cx:number,cy:number)=>(wrapI(cx,RING_CHUNKS)+32768)*65536+(cy+32768);
/** chunk coordinates waiting to be generated, and their keys (to avoid duplicates) */
export const queue:[number,number][]=[];
export const qset=new Set<number>();
/** chunks are generated nearest-first around this point; anything farther than r chunks is skipped */
export const focus={x:0,y:0,r:12};

interface GenWorker extends Worker { busy:number }
export const WORKERS:GenWorker[]=[];
export let inflight=0;

// ── water regions (world/hydro.ts): a chunk is generated only once every region it reads is held by the workers.
// One worker works a region out and it is posted to the others, so each is computed once.
/** how far beyond its own area a chunk reads water: river banks (water.ts REACH), the settlements near it, which
 *  are sited by the water around their anchors (settlements.ts nearSettlements), and the water along the roads it
 *  draws, where they may cross water too wide to bridge (roads.ts ROUND_REACH, from the road segments it gathers:
 *  MAX_BRIDGE + 9 out). Only a way round itself reads further: the places near its box, which it keeps clear of
 *  (ROUND_BOX), and a place whose anchor is out on the water, which it leads to (ROUND_ANCHOR). Those are few, so
 *  a region one of them needs is worked out by the worker that needs it, and passed on (onShared), rather than
 *  awaited for every chunk. */
export const GEN_REACH=Math.max(2*(SITE_R+SPREAD+30),MAX_BRIDGE+9+ROUND_REACH)+REACH+10; // (nearSettlements looks SPREAD+SITE_R+30 out)
/** a region in the making counts as this many chunks of work for its worker */
const REGION_COST=3;
const asked=new Set<number>();
function onRegion(from:GenWorker,r:WaterRegion){
  installRegion(r);asked.delete(regionKey(r.rx,r.ry));from.busy-=REGION_COST;
  for(const w of WORKERS)if(w!==from)w.postMessage({install:r});
}
/** a region a worker had to work out itself for a chunk: kept here and passed to the others */
function onShared(from:GenWorker,r:WaterRegion){
  installRegion(r);asked.delete(regionKey(r.rx,r.ry));
  for(const w of WORKERS)if(w!==from)w.postMessage({install:r});
}
/** whether chunk (cx, cy) can be generated now; if not, asks the workers for the regions it is waiting for */
function waterReady(cx:number,cy:number){
  const miss=missingRegions(cx*CS-GEN_REACH,cy*CS-GEN_REACH,(cx+1)*CS+GEN_REACH,(cy+1)*CS+GEN_REACH);
  if(!miss.length)return true;
  if(!WORKERS.length){ensureRegions(cx*CS-GEN_REACH,cy*CS-GEN_REACH,(cx+1)*CS+GEN_REACH,(cy+1)*CS+GEN_REACH);return true;}
  for(const[rx,ry]of miss){const k=regionKey(rx,ry);if(asked.has(k))continue;asked.add(k);
    const w=WORKERS.reduce((a,b)=>a.busy<=b.busy?a:b);w.busy+=REGION_COST;w.postMessage({region:[rx,ry]});}
  return false;
}
let dropT=0;
/** forgets regions far from the focus, here and in the workers */
function dropFar(){if(++dropT%300)return;const r=HY.CORE*1.5;dropRegions(focus.x,focus.y,r);for(const w of WORKERS)w.postMessage({drop:[focus.x,focus.y,r]});}
void computeRegion;

let workerUrl='';
/** a generation worker set up for this world (seed and shape); the streamer keeps a few, the atlas borrows more */
export function spawnWorker(seed:number):Worker{
  if(!workerUrl)workerUrl=URL.createObjectURL(new Blob([__WORKER_SRC__],{type:'text/javascript'}));
  const w=new Worker(workerUrl);w.postMessage({seed,shape:world.shape});return w;}
export function startWorkers(seed:number){
  try{
    const n=clamp((navigator.hardwareConcurrency||4)-1,1,3);
    for(let i=0;i<n;i++){const w=spawnWorker(seed) as GenWorker;w.busy=0;
      w.onmessage=e=>{if(e.data.region){onRegion(w,e.data.region);return;}if(e.data.shared){onShared(w,e.data.shared);return;}const c:Chunk=e.data,k=ck(c.cx,c.cy);w.busy--;inflight--;receive(k,c);};
      w.onerror=()=>{for(const x of WORKERS)x.terminate();WORKERS.length=0;inflight=0;qset.clear();queue.length=0;asked.clear();};
      WORKERS.push(w);}
  }catch(_){WORKERS.length=0;}
}

// ── player edits: changing them regenerates the affected chunks in place (the old chunk stays until the new one lands)
/** chunk key → edits version its contents must reflect */
const needV=new Map<number,number>();const regen=new Set<number>();
export function setWorldEdits(e:Edits){
  const prev=edits();setEdits(e);for(const w of WORKERS)w.postMessage({edits:e});
  for(const[cx,cy]of changedChunks(prev,e,CS)){const k=ck(cx,cy);needV.set(k,e.version);if(chunks.has(k))regen.add(k);}
}
function receive(k:number,c:Chunk){
  qset.delete(k);
  if((needV.get(k)??0)>(c.v??0)){if(!chunks.has(k))chunks.set(k,c);regen.add(k);return;} // made before the latest edit: show it, but redo it
  chunks.set(k,c);
}
function pumpRegen(){
  for(const k of regen){
    const cx=Math.floor(k/65536)-32768,cy=(k%65536)-32768;
    if(!waterReady(cx,cy))continue;
    if(WORKERS.length){const w=WORKERS.reduce((a,b)=>a.busy<=b.busy?a:b);if(w.busy>=4)return;w.busy++;inflight++;w.postMessage({cx,cy});}
    else{const c=genChunk(cx,cy);c.v=edits().version;receive(k,c);}
    regen.delete(k);
  }
}
export function pumpGen(){
  if(regen.size)pumpRegen();
  if(!queue.length)return;
  const ccx=focus.x/CS,ccy=focus.y/CS,R=focus.r;
  queue.sort((a,b)=>((b[0]-ccx)**2+(b[1]-ccy)**2)-((a[0]-ccx)**2+(a[1]-ccy)**2));
  // nearest first; chunks out of range are dropped, chunks still waiting for water stay queued
  const next=()=>{for(let i=queue.length-1;i>=0;i--){const q=queue[i];
      if(Math.hypot(q[0]+.5-ccx,q[1]+.5-ccy)>=R){queue.splice(i,1);qset.delete(ck(q[0],q[1]));continue;}
      if(waterReady(q[0],q[1])){queue.splice(i,1);return q;}}
    return null;};
  dropFar();
  if(WORKERS.length){for(const w of WORKERS)while(w.busy<3){const q=next();if(!q)break;w.busy++;inflight++;w.postMessage({cx:q[0],cy:q[1]});}}
  else{const t0=performance.now();while(performance.now()-t0<9){const q=next();if(!q)break;const k=ck(q[0],q[1]);qset.delete(k);if(!chunks.has(k)){const c=genChunk(q[0],q[1]);c.v=edits().version;chunks.set(k,c);}}}
  if(chunks.size>1000)for(const[k,ch]of chunks)if(Math.hypot(dI(ch.cx+.5-ccx,RING_CHUNKS),ch.cy+.5-ccy)>R+8)chunks.delete(k);
}
export const chunkAt=(ix:number,iy:number)=>chunks.get(ck(ix>>CSH,iy>>CSH));
export function gndAt(ix:number,iy:number){const ch=chunkAt(ix,iy);return ch?ch.gnd[((iy&CM)<<CSH)|(ix&CM)]:0;}
export function topAt(x:number,y:number){const ch=chunkAt(Math.floor(x),Math.floor(y));if(!ch)return null;return ch.top[((Math.floor(y)&CM)<<CSH)|(Math.floor(x)&CM)];}
/** the surface you stand on and see up close: smooth ground (continuous across chunks), building tops, and no
 *  deeper than -1.25 in water (null where the chunk isn't loaded) */
/** where you stand: the ground, but in fresh water (side 11) on the bed, at most WADE under the surface */
export const WADE=1.25;
export function walkAt(x:number,y:number){
  const ix=Math.floor(x),iy=Math.floor(y),ch=chunkAt(ix,iy);if(!ch)return null;
  const ci=((iy&CM)<<CSH)|(ix&CM);if(ch.side[ci]>=8&&ch.side[ci]<11&&ch.top[ci]>=0)return ch.top[ci];
  const w=(a:number,b:number)=>{const c=chunkAt(a,b);if(!c)return ch.gnd[ci];const k=((b&CM)<<CSH)|(a&CM);return c.side[k]===11?c.gnd[k]-Math.min(c.wn[k],WADE):c.gnd[k];};
  const A=w(ix,iy),B=w(ix+1,iy),C=w(ix,iy+1),D=w(ix+1,iy+1),u=x-ix,v=y-iy;
  return Math.max(A+(B-A)*u+(C-A)*v+(A-B-C+D)*u*v,-WADE);
}
/** how deep the water is where you stand (fresh or sea), 0 on land */
export function wadeAt(x:number,y:number){const ix=Math.floor(x),iy=Math.floor(y),ch=chunkAt(ix,iy);if(!ch)return 0;
  const k=((iy&CM)<<CSH)|(ix&CM);return ch.side[k]===11?ch.wn[k]:Math.max(0,-ch.gnd[k]);}
/** the ground's own height at (x, y), under any building there (its paved floor): what stands by a wall, or a little
 *  under its eaves, stands on this, not on the roof (groundAt gives a building's walkable top) */
export function floorAt(x:number,y:number){
  const ix=Math.floor(x),iy=Math.floor(y),ch=chunkAt(ix,iy);if(!ch)return null;
  const lx=ix&CM,ly=iy&CM,ci=(ly<<CSH)|lx,g=ch.gnd,a=g[ci],b=lx<CM?g[ci+1]:gndAt(ix+1,iy),c=ly<CM?g[ci+CS]:gndAt(ix,iy+1),d=(lx<CM&&ly<CM)?g[ci+CS+1]:gndAt(ix+1,iy+1),u=x-ix,v=y-iy;
  return Math.max(a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v,-1.25);
}
export function groundAt(x:number,y:number){
  const ix=Math.floor(x),iy=Math.floor(y),ch=chunkAt(ix,iy);if(!ch)return null;
  const lx=ix&CM,ly=iy&CM,ci=(ly<<CSH)|lx;if(ch.side[ci]>=8&&ch.side[ci]<11&&ch.top[ci]>=0)return ch.top[ci];
  const g=ch.gnd,a=g[ci],b=lx<CM?g[ci+1]:gndAt(ix+1,iy),c=ly<CM?g[ci+CS]:gndAt(ix,iy+1),d=(lx<CM&&ly<CM)?g[ci+CS+1]:gndAt(ix+1,iy+1),u=x-ix,v=y-iy;
  return Math.max(a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v,-1.25);
}
