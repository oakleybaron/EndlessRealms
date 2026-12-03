// world/hydro.ts — rivers and lakes simulated from the land (see ARCHITECTURE.md, "Water").
//
// The world is cut into square regions CORE units wide, centred on multiples of CORE. A region is worked out on a
// window reaching MARGIN past its core on every side. Drainage basins in these worlds stay under ~2,700 units
// across (tests/water.py measures it), so every basin that touches a core lies wholly inside its window and comes
// out exactly as an infinite computation would: neighbouring regions agree along their shared edge, with no seams.
// Ties are broken by global cell position, so nothing depends on where a window starts.
//
//  1. Sample the land (terrain height) at the centre of every CELL×CELL cell of the window.
//  2. Priority flood from the sea and the window edge: every cell gets a spill level F (pits fill into lakes) and a
//     downstream neighbour; drained area accumulates downstream.
//  3. Lakes: deep basins (mean depth at least DEEP) keep their lake up to AMAX cells; broad shallow ones, which would
//     drown a valley floor, keep a pond of SHALLOW cells. A lake over its cap is lowered to fit and its outlet cut down
//     to the new level (a gorge through the lip); the flood then runs again on the cut land, so rivers in the drained
//     basin follow its valleys down to the pond.
//  4. Rivers: core cells draining at least T cells. Each becomes a quadratic curve through jittered nodes, from
//     halfway to its main upstream neighbour to halfway to its downstream one, cut into pieces that carry the water
//     level, width, foam, flow direction and extra depth. The level only falls downstream. A run of river cells
//     steeper than FALL drops in one waterfall at its top, into a plunge pool, and the river below is cut down to the
//     run's bottom level, a gorge as a real fall wears back into the rock (runs dropping more than MAXFALL become
//     several falls). Links steeper than RAPID are rapids.
//  5. A distance field to the nearest river or lake cell, for siting settlements near water.
//
// The result is plain typed arrays, so a region worked out in one generation worker is posted to the others.
import {height} from './terrain';
import {h32} from '../core/noise';
import {ringCell} from './shape';

export const HY={
  CELL:8, CORE:4096, MARGIN:3072,
  /** river threshold: drained area in cells (55 × 64 = 3,520 square units, the "in-between" amount of water) */
  T:55,
  /** lakes: cap for deep basins, pond kept in shallow ones (cells), the mean depth that counts as deep, max depth */
  AMAX:3000, SHALLOW:75, DEEP:3, DMAX:16,
  /** slopes (drop per unit) that make a waterfall or a rapid between neighbouring river cells */
  FALL:.4, RAPID:.22, MAXFALL:14,
  /** cells of ring kept around the core (bilinear lookups at its edge) */
  RING:2,
  /** how far from a river channel its banks are reshaped (units) */
  PAD:10,
  /** farthest the distance field looks (units) */
  DMAXD:400,
};
const DX=[1,-1,0,0,1,1,-1,-1],DY=[0,0,1,-1,1,-1,1,-1];
/** river pieces, PS floats each: ax ay bx by | level at a, at b | width at a, at b | foam at a, at b | flow dx dy |
 *  fall (1 = the piece ends at the lip of a waterfall) | extra depth at a (a plunge pool; none at b) */
export const PS=14;

/** one region's water, as plain arrays (core plus RING cells, origin at world x0,y0, n cells a side) */
export interface WaterRegion { rx:number; ry:number; x0:number; y0:number; n:number;
  /** water level (spill level; equals the land outside lakes), land height, distance to water (units), per cell */
  F:Float32Array; H:Float32Array; D:Float32Array;
  /** river pieces in this region's core (PS floats each) */
  P:Float32Array; ms:number }

/** a binary heap of cells ordered by (level, global position): a total order, so results never depend on the
 *  window. Cell k of an NW-wide window whose cell (0,0) is global cell (gi0,gj0). */
function cellHeap(cap:number,NW:number,gi0:number,gj0:number){
  const hk=new Float64Array(cap),hg=new Float64Array(cap),hv=new Int32Array(cap);let hn=0;
  const gid=(k:number)=>(Math.floor(k/NW)+gj0+1048576)*2097152+(k%NW)+gi0+1048576;
  return{get size(){return hn;},
    push(v:number,k:number){const g=gid(k);let i=hn++;
      while(i){const p=(i-1)>>1;if(hk[p]<v||(hk[p]===v&&hg[p]<g))break;hk[i]=hk[p];hg[i]=hg[p];hv[i]=hv[p];i=p;}hk[i]=v;hg[i]=g;hv[i]=k;},
    pop(){const k=hv[0];hn--;const v=hk[hn],g=hg[hn],x=hv[hn];let i=0;
      for(;;){const a=2*i+1;if(a>=hn)break;let b=a;if(a+1<hn&&(hk[a+1]<hk[a]||(hk[a+1]===hk[a]&&hg[a+1]<hg[a])))b=a+1;
        if(hk[b]>v||(hk[b]===v&&hg[b]>g))break;hk[i]=hk[b];hg[i]=hg[b];hv[i]=hv[b];i=b;}
      hk[i]=v;hg[i]=g;hv[i]=x;return k;}};
}

/** priority flood over an NW×NW window: spill level F and downstream neighbour of every cell. A cell is claimed
 *  by the first of its neighbours taken off the heap, i.e. the one lowest in the heap's order. */
function flood(H:Float32Array,NW:number,gi0:number,gj0:number){
  const NN=NW*NW,F=new Float32Array(NN),down=new Int32Array(NN).fill(-1),done=new Uint8Array(NN),q=cellHeap(NN,NW,gi0,gj0);
  for(let k=0;k<NN;k++){const i=k%NW,j=(k/NW)|0;if(H[k]<0||!i||!j||i===NW-1||j===NW-1){F[k]=Math.max(0,H[k]);done[k]=1;q.push(F[k],k);}}
  while(q.size){const k=q.pop(),i=k%NW,j=(k/NW)|0,v=F[k];
    for(let d=0;d<8;d++){const a=i+DX[d],b=j+DY[d];if(a<0||b<0||a>=NW||b>=NW)continue;const n=b*NW+a;if(done[n])continue;
      done[n]=1;F[n]=Math.max(H[n],v+1e-3);down[n]=k;q.push(F[n],n);}}
  return{F,down};
}

/** floods again inside box [i0,j0,i1,j1] after the land there changed (a lake outlet was cut), in place. The ring
 *  around the box keeps its levels and seeds the flood, which gives the same result as flooding the whole window
 *  as long as the change does not reach the ring (boxes get a margin of PADB cells). */
const PADB=3;
function refloodBox(H:Float32Array,F:Float32Array,down:Int32Array,NW:number,gi0:number,gj0:number,b:number[]){
  const i0=Math.max(1,b[0]-PADB),j0=Math.max(1,b[1]-PADB),i1=Math.min(NW-2,b[2]+PADB),j1=Math.min(NW-2,b[3]+PADB);
  const BW=i1-i0+3,BH=j1-j0+3,done=new Uint8Array(BW*BH),q=cellHeap(BW*BH,NW,gi0,gj0);
  const li=(k:number)=>((Math.floor(k/NW)-j0+1)*BW+(k%NW)-i0+1);
  for(let j=j0-1;j<=j1+1;j++)for(let i=i0-1;i<=i1+1;i++){const k=j*NW+i,ring=i<i0||j<j0||i>i1||j>j1;
    if(ring||H[k]<0){if(!ring){F[k]=Math.max(0,H[k]);down[k]=-1;}done[li(k)]=1;q.push(F[k],k);}}
  while(q.size){const k=q.pop(),i=k%NW,j=(k/NW)|0,v=F[k];
    for(let d=0;d<8;d++){const a=i+DX[d],b=j+DY[d];if(a<i0||b<j0||a>i1||b>j1)continue;const n=b*NW+a,l=li(n);if(done[l])continue;
      done[l]=1;F[n]=Math.max(H[n],v+1e-3);down[n]=k;q.push(F[n],n);}}
}

/** drained area of every cell (in cells), summed down the downstream links in topological order */
function accumulate(down:Int32Array,NN:number){
  const indeg=new Int32Array(NN),acc=new Float32Array(NN).fill(1),st=new Int32Array(NN);let sp=0;
  for(let k=0;k<NN;k++)if(down[k]>=0)indeg[down[k]]++;
  for(let k=0;k<NN;k++)if(!indeg[k])st[sp++]=k;
  while(sp){const k=st[--sp],d=down[k];if(d<0)continue;acc[d]+=acc[k];if(--indeg[d]===0)st[sp++]=d;}
  return acc;
}

const isLake=(F:Float32Array,H:Float32Array,k:number)=>F[k]>.05&&F[k]-H[k]>.25;

/** lowers lakes over their cap: the land with their outlets cut and the boxes [i0,j0,i1,j1] that changed, or null */
function capLakes(H:Float32Array,F:Float32Array,down:Int32Array,NW:number):{H2:Float32Array,boxes:number[][]}|null{
  const NN=NW*NW,comp=new Int32Array(NN).fill(-1),boxes:number[][]=[];let H2:Float32Array|null=null,id=0;
  // a depression is every raised cell (level above the land) connected to it, shallow necks included: lowering
  // one lake also drains whatever was held up by it, and all of that must be flooded again together
  const raised=(k:number)=>F[k]>.05&&F[k]>H[k];
  for(let s=0;s<NN;s++){if(comp[s]>=0||!isLake(F,H,s))continue;
    const list=[s];comp[s]=id;let L=0,kmin=s,vol=0,area=0;
    for(let q=0;q<list.length;q++){const k=list[q],i=k%NW,j=(k/NW)|0;L=Math.max(L,F[k]);if(isLake(F,H,k)){vol+=F[k]-H[k];area++;}if(H[k]<H[kmin])kmin=k;
      for(let d=0;d<8;d++){const a=i+DX[d],b=j+DY[d];if(a<0||b<0||a>=NW||b>=NW)continue;const n=b*NW+a;if(comp[n]<0&&raised(n)){comp[n]=id;list.push(n);}}}
    const hmin=H[kmin],cap=vol/area>=HY.DEEP?HY.AMAX:HY.SHALLOW;
    if(area>cap||L-hmin>HY.DMAX){
      let lv=Math.min(L,hmin+HY.DMAX);
      if(area>cap){const hs=Float32Array.from(list,k=>H[k]).sort();lv=Math.min(lv,hs[cap-1]);}
      // cut from the deepest point along the downstream links until the land outside the lake is below the cut
      if(!H2)H2=H.slice();let k=kmin,cut=lv-.2,n=0;const bx=[NW,NW,0,0];
      const grow=(k:number)=>{const i=k%NW,j=(k/NW)|0;bx[0]=Math.min(bx[0],i);bx[1]=Math.min(bx[1],j);bx[2]=Math.max(bx[2],i);bx[3]=Math.max(bx[3],j);};
      for(const c of list)grow(c);
      while(k>=0&&n++<4000){if(comp[k]!==id&&H[k]<cut)break;H2[k]=Math.min(H2[k],cut);grow(k);cut-=.004;k=down[k];}
      boxes.push(bx);
    }
    id++;}
  return H2?{H2,boxes}:null;
}

/** merges overlapping boxes (padding included), so each change is flooded again in one piece */
function mergeBoxes(boxes:number[][]){
  const o=(a:number[],b:number[])=>a[0]-2*PADB<=b[2]+2*PADB&&b[0]-2*PADB<=a[2]+2*PADB&&a[1]-2*PADB<=b[3]+2*PADB&&b[1]-2*PADB<=a[3]+2*PADB;
  const out:number[][]=[];
  for(const b of boxes){let c=b.slice();for(let again=true;again;){again=false;
      for(let i=0;i<out.length;i++)if(o(out[i],c)){const m=out.splice(i,1)[0];c=[Math.min(c[0],m[0]),Math.min(c[1],m[1]),Math.max(c[2],m[2]),Math.max(c[3],m[3])];again=true;break;}}
    out.push(c);}
  return out;
}

/** river width (units) for a drained area in cells */
export const riverWidth=(acc:number)=>Math.min(9,1.3+1.5*Math.log2(acc/HY.T));

/** works out region (rx, ry); keepWindow also returns the whole window's arrays (tests) */
export function computeRegion(rx:number,ry:number,keepWindow=false):WaterRegion&{window?:{NW:number,gi0:number,gj0:number,F:Float32Array,H:Float32Array,acc:Float32Array,down:Int32Array}}{
  const t0=performance.now(),{CELL,CORE,MARGIN,T,RING}=HY;
  const NW=(CORE+2*MARGIN)/CELL,NC=CORE/CELL,MC=MARGIN/CELL,cx0=rx*CORE-CORE/2,cy0=ry*CORE-CORE/2;
  const gi0=Math.round((cx0-MARGIN)/CELL),gj0=Math.round((cy0-MARGIN)/CELL);
  let H=new Float32Array(NW*NW) as Float32Array;
  for(let j=0;j<NW;j++)for(let i=0;i<NW;i++)H[j*NW+i]=height((gi0+i+.5)*CELL,(gj0+j+.5)*CELL);
  const{F,down}=flood(H,NW,gi0,gj0);
  for(let it=0;it<3;it++){const c=capLakes(H,F,down,NW);if(!c)break;H=c.H2;for(const b of mergeBoxes(c.boxes))refloodBox(H,F,down,NW,gi0,gj0,b);}
  const NN=NW*NW,acc=accumulate(down,NN);
  const lake=(k:number)=>isLake(F,H,k);
  const river=(k:number)=>acc[k]>=T&&H[k]>=0&&!lake(k)&&down[k]>=0;
  const node=(k:number):[number,number]=>{const gi=gi0+k%NW,gj=gj0+((k/NW)|0);
    const hi=ringCell(gi,CELL);return[(gi+.5+(h32(hi,gj,301)-.5)*.55)*CELL,(gj+.5+(h32(hi,gj,302)-.5)*.55)*CELL];};
  // the main inflow of each cell: its upstream neighbour (river or lake) draining the most, ties to the lower id
  const up=new Int32Array(NN).fill(-1);
  for(let k=0;k<NN;k++){if(acc[k]<T||down[k]<0)continue;const d=down[k];if(up[d]<0||acc[k]>acc[up[d]])up[d]=k;}
  const dist=(a:number,b:number)=>(a%NW!==b%NW&&((a/NW)|0)!==((b/NW)|0)?1.414:1)*CELL;
  // river levels RL: steep runs gathered into falls (see 4. above). River cells are taken highest first, so the top
  // of a run comes before the cells inside it; a run ends where the river levels out, reaches a lake or the sea, or
  // has dropped MAXFALL
  const RL=F.slice(),inner=new Uint8Array(NN),steep=(a:number,b:number)=>F[a]-F[b]>HY.FALL*dist(a,b);
  const rc:number[]=[];for(let k=0;k<NN;k++)if(river(k))rc.push(k);rc.sort((a,b)=>F[b]-F[a]);
  for(const k of rc){if(inner[k])continue;const run:number[]=[];
    for(let c=k;;){const n=down[c];if(n<0||!river(n)||!steep(c,n)||(run.length&&F[k]-F[n]>HY.MAXFALL))break;run.push(n);c=n;}
    if(run.length<2)continue;const bot=F[run[run.length-1]];
    for(let r=0;r<run.length;r++){RL[run[r]]=Math.min(RL[run[r]],bot);if(r<run.length-1)inner[run[r]]=1;}}
  const fallAt=(a:number,b:number)=>RL[a]-RL[b]>HY.FALL*dist(a,b);
  const P:number[]=[];
  const piece=(ax:number,ay:number,bx:number,by:number,wa:number,wb:number,w0:number,w1:number,fa:number,fb:number,fall:number,deep:number)=>{
    const l=Math.hypot(bx-ax,by-ay)||1;P.push(ax,ay,bx,by,wa,wb,w0,w1,fa,fb,(bx-ax)/l,(by-ay)/l,fall,deep);};
  for(let j=MC;j<MC+NC;j++)for(let i=MC;i<MC+NC;i++){const k=j*NW+i;if(!river(k))continue;
    const d=down[k],u=up[k],[nx,ny]=node(k),[dx,dy]=node(d),wk=riverWidth(acc[k]),Wk=RL[k];
    let p0x=nx,p0y=ny,L0=Wk,w0=wk*.7,f0=0,pool=0;
    if(u>=0){const[ux,uy]=node(u),fu=fallAt(u,k);p0x=(ux+nx)/2;p0y=(uy+ny)/2;L0=fu?Wk:(RL[u]+Wk)/2;w0=(riverWidth(acc[u])+wk)/2;f0=fu?1:0;
      // the foot of a fall: a plunge pool, deeper and wider the higher the fall
      if(fu){pool=Math.min(2.5,.6+(RL[u]-Wk)*.12);w0*=1.35;}}
    let p2x=(nx+dx)/2,p2y=(ny+dy)/2,fd=fallAt(k,d),L2=fd?Wk:(Wk+RL[d])/2,w2=(wk+riverWidth(acc[d]))/2;
    // a mouth: the river runs on into the sea, its channel cut on through the pale shallows until the sea is properly
    // deep (up to three cells out), or into the lake at its level, so no strip of land or sandbar is left between
    if(!fd&&H[d]<0){const ux=dx-nx,uy=dy-ny,ul=Math.hypot(ux,uy)||1;let ext=.5*CELL;
      for(;ext<3*CELL;ext+=CELL*.5){const sx=(dx+ux/ul*ext)/CELL-gi0-.5,sy=(dy+uy/ul*ext)/CELL-gj0-.5,si=Math.round(sx),sj=Math.round(sy);
        if(si<0||sj<0||si>=NW||sj>=NW||H[sj*NW+si]<-.8)break;}
      p2x=dx+ux/ul*ext;p2y=dy+uy/ul*ext;L2=-.3;w2=wk*1.2;}
    else if(!fd&&lake(d)){p2x=dx;p2y=dy;L2=F[d];}
    const rap=!fd&&RL[k]-RL[d]>HY.RAPID*dist(k,d)?Math.min(.6,.15+(RL[k]-RL[d])/dist(k,d)):0;
    const B=(t:number)=>[(1-t)*(1-t)*p0x+2*(1-t)*t*nx+t*t*p2x,(1-t)*(1-t)*p0y+2*(1-t)*t*ny+t*t*p2y];
    const lev=(t:number)=>t<.5?L0+(Wk-L0)*t*2:Wk+(L2-Wk)*(t-.5)*2,wid=(t:number)=>t<.5?w0+(wk-w0)*t*2:wk+(w2-wk)*(t-.5)*2;
    const foam=(t:number)=>Math.max(rap,f0*Math.max(0,1-t*1.6),fd?Math.max(0,(t-.75)*1.6):0);
    for(let s=0;s<4;s++){const ta=s/4,tb=(s+1)/4,[ax,ay]=B(ta),[bx,by]=B(tb);piece(ax,ay,bx,by,lev(ta),lev(tb),wid(ta),wid(tb),foam(ta),foam(tb),fd&&s===3?1:0,pool*Math.max(0,1-ta*2.5));}
    // tributaries join this curve at its middle
    const[mx,my]=B(.5);
    for(let e=0;e<8;e++){const a=i+DX[e],b=j+DY[e];const t=b*NW+a;if(t===u||down[t]!==k||!river(t))continue;
      const[tx,ty]=node(t),ft=fallAt(t,k),wt=riverWidth(acc[t]);
      piece((tx+nx)/2,(ty+ny)/2,mx,my,ft?Wk:(RL[t]+Wk)/2,Wk,wt,wt,ft?1:rap,rap,0,0);}
  }
  // distance to the nearest river or lake cell (two chamfer passes), within the core plus a band around it
  const B0=Math.max(0,MC-Math.ceil(HY.DMAXD/CELL)),B1=Math.min(NW,MC+NC+Math.ceil(HY.DMAXD/CELL)),BW=B1-B0,Dw=new Float32Array(BW*BW);
  for(let j=0;j<BW;j++)for(let i=0;i<BW;i++){const k=(j+B0)*NW+i+B0;Dw[j*BW+i]=lake(k)||river(k)?0:1e9;}
  const D1=CELL,D2=CELL*1.414;
  for(let j=0;j<BW;j++)for(let i=0;i<BW;i++){const k=j*BW+i;let v=Dw[k];
    if(i>0)v=Math.min(v,Dw[k-1]+D1);if(j>0){v=Math.min(v,Dw[k-BW]+D1);if(i>0)v=Math.min(v,Dw[k-BW-1]+D2);if(i<BW-1)v=Math.min(v,Dw[k-BW+1]+D2);}Dw[k]=v;}
  for(let j=BW-1;j>=0;j--)for(let i=BW-1;i>=0;i--){const k=j*BW+i;let v=Dw[k];
    if(i<BW-1)v=Math.min(v,Dw[k+1]+D1);if(j<BW-1){v=Math.min(v,Dw[k+BW]+D1);if(i<BW-1)v=Math.min(v,Dw[k+BW+1]+D2);if(i>0)v=Math.min(v,Dw[k+BW-1]+D2);}Dw[k]=v;}
  // keep the core plus a ring
  const n=NC+2*RING,Fo=new Float32Array(n*n),Ho=new Float32Array(n*n),Do=new Float32Array(n*n);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const wi=MC-RING+i,wj=MC-RING+j,k=wj*NW+wi;Fo[j*n+i]=F[k];Ho[j*n+i]=H[k];Do[j*n+i]=Math.min(HY.DMAXD,Dw[(wj-B0)*BW+wi-B0]);}
  const out:WaterRegion&{window?:{NW:number,gi0:number,gj0:number,F:Float32Array,H:Float32Array,acc:Float32Array,down:Int32Array}}=
    {rx,ry,x0:cx0-RING*CELL,y0:cy0-RING*CELL,n,F:Fo,H:Ho,D:Do,P:new Float32Array(P),ms:Math.round(performance.now()-t0)};
  if(keepWindow)out.window={NW,gi0,gj0,F,H,acc,down};
  return out;
}
