// world/stream.ts — keeps the chunks around a focus point in memory, generating missing ones in background
// workers (or on the main thread if workers are unavailable). Views ask for chunks by pushing onto `queue`.
import {genChunk} from './chunkgen';
import {CS,CSH,CM} from './chunk';
import type {Chunk} from './chunk';
import {clamp} from '../core/math';
import {setEdits,edits,changedChunks} from './edits';
import type {Edits} from './edits';

/** The worker bundle (src/world/worker.ts), inlined as text by the build so the page stays a single file. */
declare const __WORKER_SRC__: string;

export const chunks=new Map<number,Chunk>();
export const ck=(cx:number,cy:number)=>(cx+32768)*65536+(cy+32768);
/** chunk coordinates waiting to be generated, and their keys (to avoid duplicates) */
export const queue:[number,number][]=[];
export const qset=new Set<number>();
/** chunks are generated nearest-first around this point; anything farther than r chunks is skipped */
export const focus={x:0,y:0,r:12};

interface GenWorker extends Worker { busy:number }
export const WORKERS:GenWorker[]=[];
export let inflight=0;

export function startWorkers(seed:number){
  try{
    const url=URL.createObjectURL(new Blob([__WORKER_SRC__],{type:'text/javascript'}));
    const n=clamp((navigator.hardwareConcurrency||4)-1,1,3);
    for(let i=0;i<n;i++){const w=new Worker(url) as GenWorker;w.busy=0;w.postMessage({seed});
      w.onmessage=e=>{const c:Chunk=e.data,k=ck(c.cx,c.cy);w.busy--;inflight--;receive(k,c);};
      w.onerror=()=>{for(const x of WORKERS)x.terminate();WORKERS.length=0;inflight=0;qset.clear();queue.length=0;};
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
  const next=()=>{while(queue.length){const q=queue.pop()!;if(Math.hypot(q[0]+.5-ccx,q[1]+.5-ccy)<R)return q;qset.delete(ck(q[0],q[1]));}return null;};
  if(WORKERS.length){for(const w of WORKERS)while(w.busy<3){const q=next();if(!q)break;w.busy++;inflight++;w.postMessage({cx:q[0],cy:q[1]});}}
  else{const t0=performance.now();while(performance.now()-t0<9){const q=next();if(!q)break;const k=ck(q[0],q[1]);qset.delete(k);if(!chunks.has(k)){const c=genChunk(q[0],q[1]);c.v=edits().version;chunks.set(k,c);}}}
  if(chunks.size>1000)for(const[k,ch]of chunks)if(Math.hypot(ch.cx+.5-ccx,ch.cy+.5-ccy)>R+8)chunks.delete(k);
}
export const chunkAt=(ix:number,iy:number)=>chunks.get(ck(ix>>CSH,iy>>CSH));
export function gndAt(ix:number,iy:number){const ch=chunkAt(ix,iy);return ch?ch.gnd[((iy&CM)<<CSH)|(ix&CM)]:0;}
export function topAt(x:number,y:number){const ch=chunkAt(Math.floor(x),Math.floor(y));if(!ch)return null;return ch.top[((Math.floor(y)&CM)<<CSH)|(Math.floor(x)&CM)];}
/** the surface you stand on and see up close: smooth ground (continuous across chunks), building tops, and no
 *  deeper than -1.25 in water (null where the chunk isn't loaded) */
export function groundAt(x:number,y:number){
  const ix=Math.floor(x),iy=Math.floor(y),ch=chunkAt(ix,iy);if(!ch)return null;
  const lx=ix&CM,ly=iy&CM,ci=(ly<<CSH)|lx;if(ch.side[ci]>=8&&ch.top[ci]>=0)return ch.top[ci];
  const g=ch.gnd,a=g[ci],b=lx<CM?g[ci+1]:gndAt(ix+1,iy),c=ly<CM?g[ci+CS]:gndAt(ix,iy+1),d=(lx<CM&&ly<CM)?g[ci+CS+1]:gndAt(ix+1,iy+1),u=x-ix,v=y-iy;
  return Math.max(a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v,-1.25);
}
