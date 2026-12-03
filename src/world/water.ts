// world/water.ts — the water regions this thread holds (world/hydro.ts works them out), and what the water is
// like at a point: river channels and their banks, lakes, and how far the nearest water is.
// Regions arrive from a generation worker (installRegion) or are worked out here when missing (ensureRegions).
import {HY,PS,computeRegion} from './hydro';
import {height} from './terrain';
import type {WaterRegion} from './hydro';
import {wrapX,wrapI,dX,GLOBE} from './shape';

interface Held extends WaterRegion { bins:Map<number,number[]> }
const held=new Map<number,Held>();
/** how many regions this thread had to work out itself (generation workers rarely have to: stream.ts GEN_REACH) */
export const stats={computed:0};
/** the regions this thread worked out itself and hasn't passed on yet (a generation worker shares them: worker.ts) */
export const selfMade:WaterRegion[]=[];

/** regions round a globe (its circumference is a whole number of cores) */
const RING=GLOBE.C/HY.CORE;
/** a region's key: on a globe, of its one copy (world/shape.ts), so a region one lap over is the same region */
export const regionKey=(rx:number,ry:number)=>(wrapI(rx,RING)+32768)*65536+(ry+32768);
/** the region whose core holds world coordinate v (x or y): regions are centred on multiples of CORE */
export const regionOf=(v:number)=>Math.floor((v+HY.CORE/2)/HY.CORE);
/** how far past a point waterAt looks: a river piece owned by a neighbouring region can shape the ground here */
export const REACH=HY.PAD+5+HY.CELL*1.5;

const BIN=16,binKey=(bx:number,by:number)=>(bx+40000)*80000+by+40000;
export function installRegion(r:WaterRegion){
  const k=regionKey(r.rx,r.ry);if(held.has(k))return;
  const bins=new Map<number,number[]>(),P=r.P,np=P.length/PS;
  for(let n=0;n<np;n++){const o=n*PS,pad=Math.max(P[o+6],P[o+7])/2+HY.PAD;
    for(let by=Math.floor((Math.min(P[o+1],P[o+3])-pad)/BIN);by<=Math.floor((Math.max(P[o+1],P[o+3])+pad)/BIN);by++)
      for(let bx=Math.floor((Math.min(P[o],P[o+2])-pad)/BIN);bx<=Math.floor((Math.max(P[o],P[o+2])+pad)/BIN);bx++){
        const key=binKey(bx,by);let l=bins.get(key);if(!l)bins.set(key,l=[]);l.push(n);}}
  held.set(k,{...r,bins});
}
export const hasRegion=(rx:number,ry:number)=>held.has(regionKey(rx,ry));
/** the regions overlapping a rectangle of the world that this thread does not hold yet */
export function missingRegions(x0:number,y0:number,x1:number,y1:number):[number,number][]{
  const out:[number,number][]=[],seen=new Set<number>();
  for(let ry=regionOf(y0);ry<=regionOf(y1);ry++)for(let rx=regionOf(x0);rx<=regionOf(x1);rx++){const k=regionKey(rx,ry);
    if(!held.has(k)&&!seen.has(k)){seen.add(k);out.push([wrapI(rx,RING),ry]);}}
  return out;
}
/** makes sure the regions overlapping a rectangle are held, working out any that are missing here */
export function ensureRegions(x0:number,y0:number,x1:number,y1:number){
  for(const[rx,ry]of missingRegions(x0,y0,x1,y1)){const r=computeRegion(rx,ry);installRegion(r);stats.computed++;selfMade.push(r);}
}
/** forgets regions whose core is farther than r from (x, y) */
export function dropRegions(x:number,y:number,r:number){
  for(const[k,h]of held){const c=HY.CORE,cx=h.rx*c,cy=h.ry*c;if(Math.max(Math.abs(dX(x-cx)),Math.abs(y-cy))>r+c/2)held.delete(k);}
}
function regionAt(x:number,y:number):Held{
  let h=held.get(regionKey(regionOf(x),regionOf(y)));
  if(!h){ensureRegions(x,y,x,y);h=held.get(regionKey(regionOf(x),regionOf(y)))!;}
  return h;
}

/** fresh water at a point: level wl, the ground reshaped around it (the bed under water, banks cut beside a
 *  river), whether the point is under water, foam 0–1, flow direction (dx,dy; 0,0 = still) and speed 0–1; for
 *  river banks, bank = distance from the channel's edge (0 in the water) and width = the river's width */
export interface Water { wl:number; ground:number; wet:boolean; foam:number; fall:boolean; dx:number; dy:number; speed:number; bank:number; width:number }

const lakeCell=(R:Held,k:number)=>R.F[k]>.05&&R.F[k]-R.H[k]>.25;

/** the water at world point (x, y) whose land height is h, or null where there is none nearby */
export function waterAt(x:number,y:number,h:number):Water|null{
  x=wrapX(x);const R=regionAt(x,y),C=HY.CELL,n=R.n;
  // lakes: the level of the lake cells among the four around the point; water wherever the land is below it
  const fi=(x-R.x0)/C-.5,fj=(y-R.y0)/C-.5,i=Math.floor(fi),j=Math.floor(fj),u=fi-i,v=fj-j,k=j*n+i;
  let L=-1,wt=0;
  const corner=(c:number,w:number)=>{if(lakeCell(R,c)){L=Math.max(L,R.F[c]);wt+=w;}};
  corner(k,(1-u)*(1-v));corner(k+1,u*(1-v));corner(k+n,(1-u)*v);corner(k+n+1,u*v);
  let best:Water|null=null;
  if(L>0&&wt>.3&&L-h>.1)best={wl:L,ground:h,wet:true,foam:0,fall:false,dx:0,dy:0,speed:0,bank:0,width:0};
  // rivers: the nearest piece, in this region or a neighbour that owns a river running close by
  let bd=1e9,bP:Float32Array|null=null,bo=0,bt=0;const X=x;
  const look=(H:Held|undefined,ox=0)=>{if(!H)return;const x=X-ox,l=H.bins.get(binKey(Math.floor(x/BIN),Math.floor(y/BIN)));if(!l)return;const P=H.P;
    for(const m of l){const o=m*PS,ax=P[o],ay=P[o+1],vx=P[o+2]-ax,vy=P[o+3]-ay,L2=vx*vx+vy*vy||1e-6,t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/L2));
      const d=Math.hypot(x-ax-vx*t,y-ay-vy*t)-(P[o+6]+(P[o+7]-P[o+6])*t)/2;if(d<bd){bd=d;bP=P;bo=o;bt=t;}}};
  look(R);
  const c=HY.CORE,ex=x-(R.rx*c-c/2),ey=y-(R.ry*c-c/2);
  if(ex<REACH||ey<REACH||ex>c-REACH||ey>c-REACH)
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(dx||dy){const nx=x+dx*REACH,ny=y+dy*REACH;
      if(regionOf(nx)!==R.rx||regionOf(ny)!==R.ry){ensureRegions(nx,ny,nx,ny);const rx=regionOf(nx);look(held.get(regionKey(rx,regionOf(ny))),(rx-wrapI(rx,RING))*HY.CORE);}}
  if(!bP||bd>HY.PAD)return best;
  const P:Float32Array=bP,o=bo,t=bt,wl=P[o+4]+(P[o+5]-P[o+4])*t,w=P[o+6]+(P[o+7]-P[o+6])*t,foam=P[o+8]+(P[o+9]-P[o+8])*t;
  if(wl<=.05||h<0){ // a river mouth (or the river's last stretch over the seabed): the sea draws the water; the bed
    // is cut below sea level and the banks slope down to it
    if(bd<0){const cc=Math.min(1,-bd/(w/2));return{wl:0,ground:Math.min(h,-.25-(.45+w*.11)*Math.sqrt(cc)),wet:false,foam:0,fall:false,dx:0,dy:0,speed:0,bank:0,width:w};}
    return best||{wl:0,ground:Math.min(h,.3+bd*.6),wet:false,foam:0,fall:false,dx:0,dy:0,speed:0,bank:bd,width:w};}
  const len=Math.hypot(P[o+2]-P[o],P[o+3]-P[o+1])||1,speed=Math.min(1,.25+Math.abs(P[o+4]-P[o+5])/len*1.6+foam*.4);
  if(bd<0){const cc=Math.min(1,-bd/(w/2)),depth=.45+w*.11+P[o+13];
    return{wl,ground:Math.min(h,wl-.08-depth*Math.sqrt(cc)),wet:true,foam,fall:P[o+12]>0,dx:P[o+10],dy:P[o+11],speed,bank:0,width:w};}
  if(best&&best.wl>=wl-.05)return best;
  // banks: a gentle slope to the water, then a gorge wall where the river cuts deep; never below the water right
  // beside the channel (no walls of water)
  let g=Math.min(h,wl+.3+bd*.8+Math.max(0,bd-2.2)*2.2);if(bd<2.2&&wl>.3)g=Math.max(g,wl+.12);
  return{wl,ground:g,wet:false,foam:0,fall:false,dx:0,dy:0,speed,bank:bd,width:w};
}

/** the land at a point as the chunks show it (after rivers reshape it), and whether it is under water, sea or fresh */
export function groundInfo(x:number,y:number){const h=height(x,y);if(h<0)return{h,wet:true};const w=waterAt(x,y,h);return w?{h:w.ground,wet:w.wet}:{h,wet:false};}

/** roughly how far (units) the nearest river or lake is from (x, y), up to HY.DMAXD */
export function waterDist(x:number,y:number){
  x=wrapX(x);const R=regionAt(x,y),C=HY.CELL,n=R.n,fi=(x-R.x0)/C-.5,fj=(y-R.y0)/C-.5,i=Math.floor(fi),j=Math.floor(fj),u=fi-i,v=fj-j,k=j*n+i,D=R.D;
  return(D[k]*(1-u)+D[k+1]*u)*(1-v)+(D[k+n]*(1-u)+D[k+n+1]*u)*v;
}
