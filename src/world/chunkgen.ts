// world/chunkgen.ts — Builds one chunk: ground, water, roads, hedgerows, buildings and trees, with lighting baked in.
import {BAY,abgr,lightRGB,mix} from '../core/color';
import {clamp,smooth} from '../core/math';
import {h32,vn} from '../core/noise';
import {F,fq,ringCell,gridOf,wrapI,RING_CHUNKS,nearX} from './shape';
import {CM,CS,CSH,PLANT_STRIDE,KIND,FORT,STAND} from './chunk';
import {HY} from './hydro';
import type {Chunk} from './chunk';
import {AUT,BED,CONIF,DECID,FRESH,FRESH_BED,freshBand,P} from './palette';
import {cabinGrid,cabin,nearSettlements,roadDist,roadsNearW,settledAt,bridgesNear} from './settlements';
import {ROAD_HALF} from './plan';
import {L3,SHX,SHY} from './sun';
import {autumnAt,gE0,gINLAND,gMARSH,gMM,gPM,gST,height,moistAt,tempAt} from './terrain';
import {waterAt} from './water';
import {buildingsNear,roadsIn,houseOf,BLD_FLAG,MODEL} from './edits';
import {builtNear} from './lairs';
import {lookoutsBuilt,ruinWall} from './lookouts';

declare const __ADVENTURE__:boolean,__SHOWCASE__:boolean;
let genCount=0;
const CHAMFER=[[[-1,0,1],[0,-1,1],[-1,-1,1.41],[1,-1,1.41]],[[1,0,1],[0,1,1],[1,1,1.41],[-1,1,1.41]]];
/** (the showcase) a marsh's ground: sedge in patches, darker where it's wettest, drier yellow-green between, bare mud
 *  here and there (fq: the east–west frequencies that repeat round a globe) */
function marshAt(x:number,y:number,f13:number,f21:number){
  const n=vn(x*f13+4,y*.13-9),p=vn(x*f21-6,y*.21+2),r=h32(x,y,62);
  let c=n>.6?0x55623c:n<.4?0x7d7c4a:0x66713f;if(p>.74)c=p>.8?0x5a5a48:0x6e6448;
  return mix(c,r>.5?0x8a8a5a:0x4a5634,Math.abs(r-.5)*.25);}
/** a cobblestone square: grey setts of a few shades, a darker one here and there (snow: white with grey showing) */
function cobble(x:number,y:number,snowy:boolean){const q=h32(x,y,58),s=h32(x>>1,y,59);
  if(snowy)return q<.2?0xb8b6ae:0xdcdcd4;
  return q<.12?0x6f6b62:mix(s<.5?0x8e897e:0x9c978b,q<.5?0x837e73:0xa8a397,.5);}
/** (the showcase) a tree's size for its age: woods grow in stands of about the same age (old stands have more old
 *  trees), and within a stand saplings, young trees, mature ones and the odd giant; TREE_AGE: each class's share at
 *  an average stand and its height (a range, times the tree's own height), crowns widening a little less */
export const TREE_AGE={SAPLING:[.1,.45,.62],YOUNG:[.28,.68,.9],MATURE:[.47,.92,1.14],GIANT:[.15,1.3,1.7],STAND:.02};
function treeAge(tx:number,ty:number,hx:number,gy:number){
  const stand=vn(tx*TREE_AGE.STAND+31,ty*TREE_AGE.STAND-17),r=h32(hx,gy,14),q=h32(hx,gy,15),A=TREE_AGE,old=(stand-.5)*.2;
  const c=r<A.SAPLING[0]-old?A.SAPLING:r<A.SAPLING[0]+A.YOUNG[0]-old*1.5?A.YOUNG:r>1-A.GIANT[0]-old?A.GIANT:A.MATURE;
  return c[1]+(c[2]-c[1])*q;}
/** (the showcase) how far the open sea's swell reaches in (render/artrules.ts BREAKERS draws the waves by it): open
 *  water (openness SEED and up) passes its openness on through the water, FADE less for each step of 8 units, at
 *  most REACH steps; land between two steps (at their centres or the point midway) stops it. A beach on the open
 *  coast so takes the waves at full strength, a bay less the farther in, and a pool or lagoon cut off from the sea
 *  by land stays calm, however much water is round it. */
export const EXPOSURE={SEED:6,FADE:.25,REACH:7};
/** the exposure of each square of the chunk at (x0, y0) (EXPOSURE), from the coarse grid of openness: XK cells round
 *  the chunk (two more than the swell's steps, so that every path that reaches the cells a square reads lies inside,
 *  and neighbouring chunks agree), the water flags WG8 and openness openG of the grid ON wide whose corner is OM cells out */
function exposure(x0:number,y0:number,XK:number,OR:number,OM:number,ON:number,OG:number,WG8:Uint8Array,openG:(gi:number,gj:number)=>number){
  const X=EXPOSURE,EN=CS/OG+XK*2,wet=(u:number,v:number)=>WG8[(v+OR)*ON+u+OR]===1,H=OG/2;
  let e=new Float32Array(EN*EN).fill(-99),e2=new Float32Array(EN*EN);
  // the steps open from each wet cell: right, down, down-right, down-left (the other four are their neighbours'),
  // checked where they cross from cell to cell (midway, or the corner for a diagonal)
  const D=[[1,0,H,0,1],[0,1,0,H,1],[1,1,H,H,1.414],[-1,1,-H,H,1.414]],pass=D.map(()=>new Uint8Array(EN*EN));
  const cx=(u:number)=>x0+(u-XK)*OG+H,cy=(v:number)=>y0+(v-XK)*OG+H;
  for(let v=0;v<EN;v++)for(let u=0;u<EN;u++){if(!wet(u,v))continue;const k=v*EN+u,op=openG(u+OR,v+OR);if(op>=X.SEED)e[k]=op;
    D.forEach(([du,dv,mx,my],n)=>{const a=u+du,b=v+dv;if(a>=0&&a<EN&&b<EN&&wet(a,b)&&height(cx(u)+mx,cy(v)+my)<-.2)pass[n][k]=1;});}
  // REACH steps, each from the last (so a square's exposure is the best path of at most REACH steps, the same in
  // every chunk that holds it); a diagonal step fades more, so the swell spreads round rather than in a diamond
  for(let s=0;s<X.REACH;s++){e2.set(e);
    for(let v=0;v<EN;v++)for(let u=0;u<EN;u++){const k=v*EN+u;if(!wet(u,v))continue;let m=e[k];
      for(let n=0;n<4;n++){const [du,dv,,,l]=D[n],f=X.FADE*l,o=dv*EN+du;
        if(pass[n][k])m=Math.max(m,e[k+o]-f);
        const a=u-du,b=v-dv;if(a>=0&&a<EN&&b>=0&&pass[n][k-o])m=Math.max(m,e[k-o]-f);}
      e2[k]=m;}
    const t=e;e=e2;e2=t;}
  // each square: the wet cells round it, weighted by nearness (the dry ones left out, so the shore keeps the sea's);
  // where none of the four is wet (a square of sea in a dry cell), the wet ones a ring further out
  return (i:number,j:number)=>{const s=(i+.5-H)/OG+XK,t=(j+.5-H)/OG+XK,u0=Math.floor(s),v0=Math.floor(t);
    for(let r=0;r<2;r++){let sw=0,se=0;
      for(let v=v0-r;v<=v0+1+r;v++)for(let u=u0-r;u<=u0+1+r;u++){if(!wet(u,v))continue;const du=u-s,dv=v-t,w=r?1/(du*du+dv*dv+.5):Math.max(0,1-Math.abs(du))*Math.max(0,1-Math.abs(dv))+1e-4;
        sw+=w;se+=w*Math.max(0,e[v*EN+u]);}
      if(sw>0)return Math.min(7,Math.max(0,Math.round(se/sw)));}
    return 0;};
}
export function genChunk(cx,cy):Chunk{
  cx=wrapI(cx,RING_CHUNKS); // a globe's chunk is made for its one copy (world/shape.ts)
  // east–west frequencies of detail noise: on a globe, ones that repeat round the world (no seam)
  const f05=fq(.05),f07=fq(.07),f09=fq(.09),f13=fq(.13),f21=fq(.21);
  const x0=cx*CS,y0=cy*CS,W1=CS+2,N=CS*CS;
  const Hm=new Float32Array(W1*W1),PM=new Float32Array(W1*W1),E0=new Float32Array(W1*W1),ST=new Float32Array(W1*W1),MM=new Float32Array(W1*W1);
  const MR=new Float32Array(W1*W1),IN=new Float32Array(W1*W1); // (the showcase: how marshy, how far inland: world/terrain.ts MARSH)
  for(let j=0;j<W1;j++)for(let i=0;i<W1;i++){const k=j*W1+i;Hm[k]=height(x0+i-1,y0+j-1);PM[k]=gPM;E0[k]=gE0;ST[k]=gST;MM[k]=gMM;MR[k]=gMARSH;IN[k]=gINLAND;}
  // ── rivers and lakes (world/water.ts), on a grid reaching WB squares past the chunk so shore bands see water just
  // over its edge: the land reshaped (beds, cut banks), the level of wet squares, foam, flow and the bed's material
  const WB=4,WW=CS+2*WB,NW=WW*WW,WL=new Float32Array(NW).fill(-99),WFO=new Float32Array(NW),WDI=new Uint8Array(NW).fill(255),WSP=new Float32Array(NW);
  const SD=new Float32Array(NW).fill(99),SL=new Float32Array(NW),SB=new Uint8Array(NW),SW=new Float32Array(NW),WG=new Float32Array(NW),WWD=new Float32Array(NW);
  for(let j=0;j<WW;j++)for(let i=0;i<WW;i++){const x=x0+i-WB,y=y0+j-WB,inH=i>=WB-1&&j>=WB-1&&i<=WB+CS&&j<=WB+CS,k1=(j-WB+1)*W1+i-WB+1;
    const h=inH?Hm[k1]:height(x,y),mm=inH?MM[k1]:gMM,q=j*WW+i;WG[q]=h;if(h<-.5)continue;const w=waterAt(x,y,h);if(!w)continue;
    if(inH)Hm[k1]=w.ground;WG[q]=w.ground;WWD[q]=w.width;
    // bed: cobbles in fast or mountain water, gravel in quicker reaches, sand in slow rivers and lakes, mud in lowland marsh lakes
    const bed=w.speed>.65||mm>.25||w.wl>34?2:w.speed>.42?1:!w.speed&&w.wl<8&&moistAt(x,y)>.5?3:0;
    if(w.wet&&w.wl>w.ground){WL[q]=w.wl;WFO[q]=w.foam;WSP[q]=w.speed;SD[q]=0;SL[q]=w.wl;SB[q]=bed;
      if(w.dx||w.dy)WDI[q]=Math.round((Math.atan2(w.dy,w.dx)/(Math.PI*2)+1)*254)%254;}
    else if(w.bank<HY.PAD){SD[q]=w.bank;SL[q]=w.wl;SB[q]=bed;SW[q]=w.width;}}
  // distance to the nearest water square (two chamfer passes; lake shores have no bank distance of their own)
  for(let pass=0;pass<2;pass++)for(let a=0;a<NW;a++){const q=pass?NW-1-a:a,i=q%WW,j=(q/WW)|0;
    for(const[di,dj,dd]of CHAMFER[pass]){const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=WW||jj>=WW)continue;
      const o=jj*WW+ii;if(SD[o]+dd<SD[q]){SD[q]=SD[o]+dd;SL[q]=SL[o];SB[q]=SB[o];SW[q]=SW[o];}}}
  // and, in the water, how far the nearest dry square is (reeds keep to the edge)
  // (the showcase: the sea counts as water too, so a river running out into it isn't an edge for reeds)
  const LD=new Float32Array(NW);for(let q=0;q<NW;q++)LD[q]=WL[q]>-99||(__SHOWCASE__&&WG[q]<0)?99:0;
  for(let pass=0;pass<2;pass++)for(let a=0;a<NW;a++){const q=pass?NW-1-a:a,i=q%WW,j=(q/WW)|0;if(!LD[q])continue;
    for(const[di,dj,dd]of CHAMFER[pass]){const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=WW||jj>=WW)continue;LD[q]=Math.min(LD[q],LD[jj*WW+ii]+dd);}}
  const top=new Float32Array(N),col=new Uint32Array(N),side=new Uint8Array(N),wn=new Float32Array(N),wf=new Uint8Array(N),wh=new Uint8Array(N);
  const base=new Int32Array(N),lit=new Float32Array(N),shd=new Float32Array(N).fill(1),gnd=new Float32Array(N),occ=new Uint8Array(N);
  const sets=nearSettlements(x0,y0,x0+CS,y0+CS),roadSegs=roadsNearW(x0,y0,x0+CS,y0+CS),rd=new Float32Array(N).fill(99),rw=new Float32Array(N).fill(1),pd=new Float32Array(N).fill(99);
  // paved streets (a town's main streets, world/plan.ts Plan.paved): distance to the nearest
  for(const st of sets)for(const l of st.paved||[])for(let i=0;i+3<l.length;i+=2){const ax=l[i],ay=l[i+1],vx=l[i+2]-ax,vy=l[i+3]-ay,L2=vx*vx+vy*vy||1;
    for(let y=Math.max(y0,Math.floor(Math.min(ay,ay+vy)-3));y<=Math.min(y0+CS-1,Math.ceil(Math.max(ay,ay+vy)+3));y++)for(let x=Math.max(x0,Math.floor(Math.min(ax,ax+vx)-3));x<=Math.min(x0+CS-1,Math.ceil(Math.max(ax,ax+vx)+3));x++){
      const t=clamp(((x+.5-ax)*vx+(y+.5-ay)*vy)/L2,0,1),d=Math.hypot(x+.5-ax-vx*t,y+.5-ay-vy*t),c=(y-y0)*CS+(x-x0);if(d<pd[c])pd[c]=d;}}
  // roads: rd is the distance to the nearest road as a share of its half-width, in main-road units (a lane or a
  // track is painted narrower), rw that road's width share (world/roads.ts ROAD_WIDTH)
  for(let i=0;i<roadSegs.length;i+=5){const ax=roadSegs[i],ay=roadSegs[i+1],bx=roadSegs[i+2],by=roadSegs[i+3],w=roadSegs[i+4],vx=bx-ax,vy=by-ay,L2=vx*vx+vy*vy||1;
    for(let y=Math.max(y0,Math.floor(Math.min(ay,by)-2));y<=Math.min(y0+CS-1,Math.ceil(Math.max(ay,by)+2));y++)for(let x=Math.max(x0,Math.floor(Math.min(ax,bx)-2));x<=Math.min(x0+CS-1,Math.ceil(Math.max(ax,bx)+2));x++){
      const t=clamp(((x+.5-ax)*vx+(y+.5-ay)*vy)/L2,0,1),d=Math.hypot(x+.5-ax-vx*t,y+.5-ay-vy*t)/w,c=(y-y0)*CS+(x-x0);if(d<rd[c]){rd[c]=d;rw[c]=w;}}}
  // the player's roads and buildings (world/edits.ts)
  const pRoads=roadsIn(x0-9,y0-9,x0+CS+9,y0+CS+9),pBld=buildingsNear(x0,y0,x0+CS,y0+CS,10);
  for(let i=0;i<pRoads.length;i+=2){const rx=pRoads[i],ry=pRoads[i+1];
    for(let y=Math.max(y0,ry-2);y<=Math.min(y0+CS-1,ry+2);y++)for(let x=Math.max(x0,rx-2);x<=Math.min(x0+CS-1,rx+2);x++){const d=Math.hypot(x-rx,y-ry)*1.15,c=(y-y0)*CS+(x-x0);if(d<rd[c]){rd[c]=d;rw[c]=1;}}}
  // ── rocks in and by the water: boulders (raised rock squares) in rapids, with foam trailing behind them, and on
  // gravel and cobble banks; rows of stepping stones across shallow streams. They are ground, so you walk round them
  // (or up the stones) and every view shows them alike
  const ROCK=new Float32Array(N).fill(-99),RLIT=new Float32Array(N).fill(1),RCOL=new Int32Array(N);
  const gq=(x:number,y:number)=>{const i=Math.floor(x)-x0+WB,j=Math.floor(y)-y0+WB;return i>=0&&j>=0&&i<WW&&j<WW?j*WW+i:-1;};
  {const G=6;for(let gy=Math.floor((y0-2)/G);gy<=Math.floor((y0+CS+2)/G);gy++)for(let gx=Math.floor((x0-2)/G);gx<=Math.floor((x0+CS+2)/G);gx++){
    const hx=ringCell(gx,G),roll=h32(hx,gy,401);if(roll>.45)continue;
    const bx=(gx+.15+.7*h32(hx,gy,402))*G,by=(gy+.15+.7*h32(hx,gy,403))*G,q=gq(bx,by);if(q<0)continue;
    const wet=WL[q]>-99,p=wet?(WSP[q]>.5&&WL[q]-WG[q]>.35?.45:0):(SD[q]<2.5&&SB[q]>=1?.2:0);if(roll>=p)continue;
    const s=h32(hx,gy,404),r=.8+s*.8,hb=.6+s*.9+h32(hx,gy,405)*.4,base=wet?WL[q]-.3:WG[q],rc=h32(hx,gy,406)<.5?P.rock:P.drock;
    for(let iy=Math.floor(by-r);iy<=Math.floor(by+r);iy++)for(let ix=Math.floor(bx-r);ix<=Math.floor(bx+r);ix++){const li=ix-x0,lj=iy-y0;if(li<0||lj<0||li>=CS||lj>=CS)continue;
      const ox=ix+.5-bx,oy=iy+.5-by,d=Math.hypot(ox,oy)/r;if(d>=1)continue;const c=lj*CS+li,qc=gq(ix,iy),z=base+hb*Math.sqrt(1-d*d);
      if(rd[c]<2||z<(WL[qc]>-99?WL[qc]:WG[qc])+.05||z<=ROCK[c])continue;
      ROCK[c]=z;RCOL[c]=mix(rc,h32(ix,iy,407)<.5?0x6a6e70:0xa4a49c,.25);RLIT[c]=clamp(1-.55*(ox*L3.x+oy*L3.y)/r+(d<.4?.08:0),.6,1.3);}
    // the wake: foam on the water behind a boulder in a rapid
    if(wet&&WDI[q]<255){const a=WDI[q]/254*Math.PI*2,fx=Math.cos(a),fy=Math.sin(a);
      for(let sw=1;sw<=5;sw++)for(let lat=-1;lat<=1;lat++){const qq=gq(bx+fx*(r+sw)-fy*lat*r*.6,by+fy*(r+sw)+fx*lat*r*.6);if(qq>=0&&WL[qq]>-99)WFO[qq]=Math.max(WFO[qq],.5*(1-sw/6));}}}
  // stepping stones: now and then a row across a shallow, gentle stream
  const G2=gridOf(34);for(let gy=Math.floor((y0-6)/G2);gy<=Math.floor((y0+CS+6)/G2);gy++)for(let gx=Math.floor((x0-6)/G2);gx<=Math.floor((x0+CS+6)/G2);gx++){
    const hx=ringCell(gx,G2);if(h32(hx,gy,410)>.55)continue;const px=(gx+.2+.6*h32(hx,gy,411))*G2,py=(gy+.2+.6*h32(hx,gy,412))*G2,q=gq(px,py);
    if(q<0||WL[q]<=-99||WWD[q]>4||WSP[q]>.7||WL[q]-WG[q]>.8||WDI[q]===255)continue;
    const a=WDI[q]/254*Math.PI*2,nx=-Math.sin(a),ny=Math.cos(a);
    for(let k=-4;k<=4;k++){const sx=px+nx*k*1.15,sy=py+ny*k*1.15,li=Math.floor(sx)-x0,lj=Math.floor(sy)-y0,qc=gq(sx,sy);if(li<0||lj<0||li>=CS||lj>=CS||qc<0||WL[qc]<=-99)continue;
      const c=lj*CS+li,z=WL[qc]+.12+h32(li,lj+hx,413)*.06;if(z>ROCK[c]){ROCK[c]=z;RCOL[c]=h32(hx,k,414)<.5?0x8e8b82:0x9d9a90;RLIT[c]=1;}}}}
  // openness: share of open water within ~52 units, from a coarse grid with a summed-area table (in the showcase,
  // reaching EXPOSURE.REACH cells further, for the exposure below)
  let hasW=false;for(let k=0;k<W1*W1;k++)if(Hm[k]<0){hasW=true;break;}
  const OG=8,OR=6,XK=__SHOWCASE__?EXPOSURE.REACH+2:0,OM=OR+XK,ON=CS/OG+OM*2+1,SAT=new Int32Array((ON+1)*(ON+1)),WG8=new Uint8Array(ON*ON);
  if(hasW){for(let j=0;j<ON;j++)for(let i=0;i<ON;i++){const w=height(x0+(i-OM)*OG+4,y0+(j-OM)*OG+4)<-.2?1:0;WG8[j*ON+i]=w;SAT[(j+1)*(ON+1)+i+1]=w+SAT[j*(ON+1)+i+1]+SAT[(j+1)*(ON+1)+i]-SAT[j*(ON+1)+i];}}
  /** the openness (0–7) of the coarse cell at (gi, gj), counted from the grid's corner */
  const openG=(gi:number,gj:number)=>{const a=gi-OR,b=gj-OR,c2=gi+OR+1,d=gj+OR+1;const n=SAT[d*(ON+1)+c2]-SAT[b*(ON+1)+c2]-SAT[d*(ON+1)+a]+SAT[b*(ON+1)+a];return Math.min(7,Math.floor(n/((OR*2+1)**2)*8));};
  let openAt=(i:number,j:number)=>openG((i>>3)+OM,(j>>3)+OM);
  if(__SHOWCASE__&&hasW)openAt=exposure(x0,y0,XK,OR,OM,ON,OG,WG8,openG);
  for(let j=0;j<CS;j++)for(let i=0;i<CS;i++){
    const c=j*CS+i,k=(j+1)*W1+i+1,x=x0+i,y=y0+j,h=Hm[k],q=(j+WB)*WW+i+WB;gnd[c]=h;top[c]=h;
    if(ROCK[c]>-99){gnd[c]=top[c]=ROCK[c];base[c]=RCOL[c];side[c]=1;lit[c]=RLIT[c];occ[c]=5;continue;}
    if(WL[q]>-99){ // fresh water: side 11; wn = depth to the bed; wf = 64 | foam 0–3 | speed 0–3 << 2 | bed << 4; wh = flow
      const wl=WL[q],depth=wl-h;
      if(rd[c]<1.1){gnd[c]=top[c]=wl+.75;base[c]=(x+y)%3?0x7a5a3c:0x5e4430;side[c]=2;lit[c]=1;occ[c]=5;continue;} // wooden bridge
      const dp=depth+(BAY[((y&3)<<2)|(x&3)]-.5)*.3,fb=freshBand(dp);let wc=FRESH_BED[fb]?mix(FRESH[fb],BED[SB[q]][0],FRESH_BED[fb]):FRESH[fb];
      if(WFO[q]>0)wc=mix(wc,0xe4efea,WFO[q]*(.55+h32(x,y,303)*.45));
      top[c]=gnd[c]=wl;base[c]=wc;side[c]=11;lit[c]=1;occ[c]=5;wn[c]=depth;wh[c]=WDI[q];
      wf[c]=64|Math.min(3,Math.round(WFO[q]*3))|(Math.min(3,Math.floor(WSP[q]*4))<<2)|(SB[q]<<4);continue;}
    if(h<0){const dd=-h+(BAY[((y&3)<<2)|(x&3)]-.5)*1.4,band=dd<.7?0:dd<1.8?1:dd<3.8?2:dd<8?3:dd<16?4:5;wh[c]=(h32(x,y,97)*255)|0;
      if(rd[c]<1.1){gnd[c]=top[c]=.75;base[c]=(x+y)%3?0x7a5a3c:0x5e4430;side[c]=2;lit[c]=1;occ[c]=5;continue;} // wooden bridge
      wn[c]=-E0[k]*26+(vn(x*f05,y*.05)-.5)*.5;wf[c]=band|(vn(x*f13+7,y*.13-3)>.38?8:0)|(openAt(i,j)<<5);continue;}
    const gx=(Hm[k+1]-Hm[k-1])*.5,gy=(Hm[k+W1]-Hm[k-W1])*.5,sl=Math.hypot(gx,gy),pm=PM[k];
    const nl=1/Math.hypot(gx,gy,1),ndl=(-gx*L3.x-gy*L3.y+L3.z)*nl;
    const t=tempAt(x,y),eff=t-h/230,snowy=eff<.3,m=moistAt(x,y),r=h32(x,y,1),n2=vn(x*f09,y*.09);
    let cc,sd;
    if(h<.95&&sl<1.4&&!(__SHOWCASE__&&IN[k]>.5&&MR[k]<=.3)){cc=snowy?P.ssand:(h<.35+(__SHOWCASE__?(vn(x*f13-2,y*.13+5)-.5)*.3:0)?P.wet:P.sand);sd=3; // (low ground inland is no beach; wet sand in patches, not squares, where flat ground sits at the line)
      if(__SHOWCASE__&&MR[k]>.3&&!snowy){const mc=marshAt(x,y,f13,f21);cc=MR[k]>.6?mc:mix(cc,mc,(MR[k]-.3)/.3);sd=7;}} // (a marsh, not a beach)
    else if(h>30&&!(pm>.3)){const snl=50+(t-.5)*70+(F(x,y,.018,2)-.5)*16;
      if(h>snl&&sl<.75+n2*.7+(h-snl)*.008){cc=P.snow;sd=4;}else if(sl>.78){cc=h>snl-8?(n2>.55?P.rock:P.drock):P.rock;sd=1;}else if(snowy){cc=P.snow;sd=4;}else{cc=mix(P.alp,P.meadow,smooth(44,32,h));sd=1;}}
    else if(sl>1.5){if(pm>.3){cc=P.lime;sd=0;}else if(snowy&&sl<1.9){cc=P.snow;sd=4;}else{cc=P.rock;sd=1;}}
    else if(snowy){cc=P.snow;sd=4;}
    else if(ST[k]>.45){const q=F(x,y,.03,2,9,0);cc=q>.58?0x8f9672:q<.4?0xb3b475:0xa9b06c;sd=pm>.3?0:7;}
    else{
      cc=m<.44?mix(P.dry,P.meadow,smooth(.38,.44,m)):m>.5?mix(P.meadow,P.floor,smooth(.5,.56,m)):P.meadow;
      if(m>.36&&m<.52&&F(x,y,.0016,2,-70,33)>.56){const hn=F(x,y,.035,2,60,0)+(r-.5)*.12;if(hn>.66)cc=r<.3?0x4f4262:P.heath;else if(hn>.62&&r<.35)cc=P.heath;}
      sd=pm>.3?0:(h>20?1:7);
    }
    if(pm>.3&&sl>1.1&&!snowy){cc=P.lime;sd=0;}
    if(sets.length&&h>.95&&sl<1.2){const sa=settledAt(sets,x,y);if(sa){const[kind,st]=sa;occ[c]=kind;
      if(kind===2&&sa[2]){cc=snowy?0xdcdcd4:mix(mix(P.meadow,0x8e8456,.22+r*.25),0x6f7a3c,h32(x>>1,y>>1,57)<.3?.35:0); // gardens: grass worn to earth, beds of greens
        if(!snowy&&r>.97)cc=r>.985?0xe8d8a0:0xd08aa0;}
      else if(kind===2&&(st.tier==='town'||st.tier==='city')){cc=cobble(x,y,snowy);} // a town's or city's market square: cobbled
      else if(kind===2){cc=snowy?0xd8d6cc:mix(0xa8946c,0x9a865f,r);if(r<.08)cc=0x8c7856;} // the square: packed earth
      else{const ca=Math.cos(st.a),sn=Math.sin(st.a),dx=x+.5-st.x,dy=y+.5-st.y,lu=dx*ca+dy*sn,lv=-dx*sn+dy*ca,rh=15+h32(st.id,3,46)*8,row=Math.floor(lv/rh),fw=18+h32(row,st.id,46)*24,uo=lu+h32(row,st.id,47)*60,col=Math.floor(uo/fw);
        const q=h32(col,row*31+st.id,48),eu=uo-col*fw,ev=lv-row*rh;
        if((eu<1&&h32(col,row+st.id,60)<.45)||(ev<1&&h32(row,col+st.id,61)<.4)){cc=snowy?0x9aa0a0:0x5f6a3a;if(!snowy&&rd[c]>ROAD_HALF){occ[c]=3;}}
        else if(snowy){cc=q<.45?0xd8d4b0:0xe2e4de;}
        else{cc=q<.3?0xcbc76c:q<.55?0xb8c665:q<.7?0xa9b46a:q<.85?((Math.floor(eu)&1)?0x8f7d55:0x9a8860):0xc4bb80;cc=mix(cc,r>.5?0xffffff:0,Math.abs(r-.5)*.06);}}
      sd=7;}}
    // shores: the bed's material in a wet strip at the water, dry bed behind it, then a ragged fade into the ground
    // (wider along wider rivers); steep banks stay rock
    if(SD[q]<99&&sl<1.3&&h>.4){const d=SD[q],above=h-SL[q],ww=SW[q]*.22,cs=BED[SB[q]],pb=h32(x,y,305);
      const wet=d<1.2+ww*.5&&above<.6,dry=d<2.2+ww&&above<1.5,fade=smooth(2.2+ww,4+ww*1.2,d)+smooth(1.5,2.4,above);
      let bc=wet?cs[0]:cs[1];if(SB[q]>=1)bc=mix(bc,pb<.5?0x5c5a52:0xd2cdbe,Math.abs(pb-.5)*(SB[q]===2?.7:.4)); // pebbles and cobbles
      if(snowy)bc=mix(bc,0xd8dad4,.35);
      if(wet||dry)cc=bc;else if(fade<1&&(__SHOWCASE__?vn(x*f21+9,y*.21-4)*.7+r*.3:BAY[((y&3)<<2)|(x&3)])>fade)cc=mix(cc,bc,.6); // (showcase: in ragged patches; the ordered pattern showed as a checkerboard of whole squares across flat ground)
      if(wet||dry)sd=2;}
    if(pd[c]<ROAD_HALF&&h>.4&&sl<1.6){cc=cobble(x,y,snowy);sd=2;occ[c]=Math.max(occ[c],5);} // a town's main streets: cobbled
    else if(rd[c]<ROAD_HALF&&h>.4&&sl<1.6){const d=rd[c];
      if(rw[c]<.65&&!snowy){cc=d<.55?mix(cc,0x8f7d52,.3):d<1.15?0x846b47:mix(cc,0x947a52,.45);} // a farm track: two ruts, grass between
      else cc=snowy?(d<1?0xc9c6b8:0xd7d6cc):d<.45?0x9c8256:d<1?0x7e6744:mix(cc,0x947a52,.6);sd=2;occ[c]=Math.max(occ[c],5);}
    cc=mix(cc,n2>.5?0xffffff:0x000000,Math.abs(n2-.5)*.08+(r-.5)*.04);
    base[c]=cc;side[c]=sd;
    let l=1+(h>30||snowy?1.15:.8)*(ndl-L3.z);
    l=Math.max(l,pm>.3?.78:.5);if(cc===P.lime)l=Math.max(l,.9);
    lit[c]=l;
  }
  // ── plants by the water: reeds and cattails in shallow, slow, temperate water and on its wet edge; lily pads on
  // still, deeper water (flag 128 on the square: the water shader draws the pads, the map gets their colour baked
  // in); stones on gravel and cobble shores. Reeds stand on the bed: the water hides their foot
  const PL:number[]=[];
  for(let c=0;c<N;c++){const i=c&CM,j=c>>CSH,x=x0+i,y=y0+j,q=(j+WB)*WW+i+WB;if(ROCK[c]>-99||rd[c]<ROAD_HALF||occ[c]===4)continue;
    if(__SHOWCASE__&&side[c]!==11&&gnd[c]<0)continue; // (never on the sea's floor: a river's bank stops at the sea)
    // (the showcase) a marsh: reeds and cattails in drifts across it, thickest in its wettest hollows
    const mk=__SHOWCASE__?MR[(j+1)*W1+i+1]:0;
    if(mk>.6&&side[c]!==11&&occ[c]===0&&gnd[c]<.6&&tempAt(x,y)-gnd[c]/230>.38){const rn=vn(x*f07-3,y*.07+11)*.6+vn(x*f21+5,y*.21)*.4,hq=h32(x,y,420);
      if(rn>.56-(mk-.6)*.3&&hq<.5){const cat=h32(x,y,423)<.3;PL.push(x+.2+.6*h32(x,y,421),y+.2+.6*h32(x,y,422),gnd[c],(cat?1.2:1)+h32(x,y,424)*.4,(cat?1:0)*4+((h32(x,y,425)*3)|0));continue;}}
    if(SD[q]>=99)continue;
    const fresh=side[c]===11,lev=fresh?WL[q]:WG[q],eff=tempAt(x,y)-lev/230,mild=eff>.38&&lev<30,rn=vn(x*f07-3,y*.07+11)*.6+vn(x*f21+5,y*.21)*.4,hq=h32(x,y,420);
    const px=x+.2+.6*h32(x,y,421),py=y+.2+.6*h32(x,y,422),depth=fresh?WL[q]-WG[q]:0;
    if(fresh){
      if(depth<.45&&LD[q]<2.6&&WSP[q]<.4&&SB[q]!==2&&mild&&rn>.5&&hq<.75){const cat=h32(x,y,423)<.35;PL.push(px,py,WG[q],(cat?1.2:1)+h32(x,y,424)*.4+depth,(cat?1:0)*4+((h32(x,y,425)*3)|0));
        base[c]=mix(base[c],cat?0x6b6a3a:0x75803e,.45);}
      else if(depth>=.45&&depth<1.6&&WSP[q]<.3&&WFO[q]===0&&eff>.42&&vn(x*f05+20,y*.05-7)>.58){wf[c]|=128;
        if(hq<.55)base[c]=hq<.04?0xe8e2d6:mix(0x557f3a,0x6f9a48,h32(x,y,426));}
      else if(depth<.3&&SB[q]>=1&&WSP[q]>.3&&hq<.15)PL.push(px,py,WG[q],.22+h32(x,y,424)*.12+depth,2*4+((h32(x,y,425)*3)|0));
      continue;}
    const d=SD[q],above=WG[q]-SL[q],ww=SW[q];
    if(d<1.2+ww*.11&&above<.6&&mild&&rn>.5&&SB[q]!==2&&hq<.6){const cat=h32(x,y,423)<.35;PL.push(px,py,gnd[c],(cat?1.2:1)+h32(x,y,424)*.4,(cat?1:0)*4+((h32(x,y,425)*3)|0));}
    else if(d<2.2+ww*.22&&above<1.5&&SB[q]>=1&&hq<.3)PL.push(px,py,gnd[c],.25+h32(x,y,424)*.15,2*4+((h32(x,y,425)*3)|0));}
  // hedgerows between fields
  const HG=[],hedgeTrees=[];
  for(let c=0;c<N;c++)if(occ[c]===3){const x=x0+(c&CM),y=y0+(c>>CSH),q=h32(x,y,50);top[c]=gnd[c]+1.5+q*.8;base[c]=q<.2?0x3e4e2a:q>.8?0x5a6a3a:0x4a5a32;side[c]=10;lit[c]=.92+h32(x,y,51)*.2;
    HG.push(x+.5,y+.5,gnd[c],(q*4)|0);
    if(h32(x,y,52)<.03&&(c&CM)>3&&(c&CM)<CS-4&&(c>>CSH)>3&&(c>>CSH)<CS-4)hedgeTrees.push(x+.5,y+.5,gnd[c],q);}
  // ── lairs (world/lairs.ts) and high points (world/lookouts.ts): the ground trodden bare round them (their buildings
  // go in with the rest)
  const LB:{l:{x:number,y:number,id:number},L:any}[]=__ADVENTURE__?[...builtNear(x0,y0,x0+CS,y0+CS),...lookoutsBuilt(x0,y0,x0+CS,y0+CS)]:[],LF=__ADVENTURE__?builtNear(x0,y0,x0+CS,y0+CS,390):[]; // (far: for a camp's cart by the road; showcase only for now)
  for(const{l,L}of LB){const r=L.ground,lx=l.x;if(!r)continue;
    for(let iy=Math.floor(l.y-r);iy<=l.y+r;iy++)for(let ix=Math.floor(lx-r);ix<=lx+r;ix++){const li=ix-x0,lj=iy-y0;if(li<0||lj<0||li>=CS||lj>=CS)continue;const c=lj*CS+li;if(occ[c]||top[c]<.3)continue;
      const d=Math.hypot(ix+.5-lx,iy+.5-l.y)/r;if(d>1||h32(ix,iy,430)<d*d*.8)continue;base[c]=mix(base[c],h32(ix,iy,431)<.3?0x6a5a40:0x86704e,.55+.3*(1-d));}}
  // ── buildings
  const houses=[];for(const st of sets)for(const hs of st.houses)houses.push(hs);
  for(const{L,l}of[...LB,...LF.filter(f=>!LB.some(b=>b.l.id===f.l.id))])for(const hs of L.houses){const x=nearX(hs.x,l.x);if(x>x0-8&&x<x0+CS+8&&hs.y>y0-8&&hs.y<y0+CS+8)houses.push({...hs,x});}
  for(const b of pBld)houses.push(houseOf(b));
  {const CG=cabinGrid();for(let gy=Math.floor((y0-8)/CG);gy<=Math.floor((y0+CS+8)/CG);gy++)for(let gx=Math.floor((x0-8)/CG);gx<=Math.floor((x0+CS+8)/CG);gx++){const cb=cabin(gx,gy);if(cb)houses.push(cb);}}
  const HS=[];
  /** a pier's deck painted over the water for far views (the model draws it close up) */
  const stampDeck=(hs:any)=>{const ca=Math.cos(hs.rot),sn=Math.sin(hs.rot),R2=Math.ceil(hs.a)+1;
    for(let iy=Math.floor(hs.y)-R2;iy<=Math.floor(hs.y)+R2;iy++)for(let ix=Math.floor(hs.x)-R2;ix<=Math.floor(hs.x)+R2;ix++){const li=ix-x0,lj=iy-y0;if(li<0||lj<0||li>=CS||lj>=CS)continue;
      const dx=ix+.5-hs.x,dy=iy+.5-hs.y,lu=dx*ca+dy*sn,lv=-dx*sn+dy*ca,c=lj*CS+li;if(Math.abs(lu)>hs.a||Math.abs(lv)>hs.b||top[c]>=hs.h)continue;
      top[c]=gnd[c]=hs.h;base[c]=(ix+iy)%3?0x7a5a3c:0x5e4430;side[c]=2;lit[c]=1;occ[c]=5;}};
  /** a city's stonework from above (world/chunk.ts FORT): a wall's walkway between its parapets, on the ground under
   *  each square; a round tower's conical roof; a gatehouse's two towers with the road open between them (you walk
   *  through); the keep with its turrets. Parapets show their merlons */
  const stampFort=(hs:any,ca:number,sn:number,R2:number)=>{const K=hs.kind,stone=0x9d9a90,coping=0xb4b1a8,walk=0x8e8b83;
    for(let iy=Math.floor(hs.y)-R2;iy<=Math.floor(hs.y)+R2;iy++)for(let ix=Math.floor(hs.x)-R2;ix<=Math.floor(hs.x)+R2;ix++){
      const li=ix-x0,lj=iy-y0;if(li<0||lj<0||li>=CS||lj>=CS)continue;
      const dx=ix+.5-hs.x,dy=iy+.5-hs.y,lu=dx*ca+dy*sn,lv=-dx*sn+dy*ca,c=lj*CS+li,au=Math.abs(lu),av=Math.abs(lv);
      const merlon=(s:number)=>(Math.floor(s/.75)&1)===0;let z:number,cc:number,l=1,g=hs.h;
      if(K===KIND.TOWER){const d=Math.hypot(lu,lv),ro=hs.a+.35;if(d>ro)continue;z=hs.h+FORT.TOWER-.25+(1-d/ro)*(hs.a*1.7+.25);cc=hs.roof;l=1+.55*(-(dx*L3.x+dy*L3.y)/Math.max(.5,d));}
      else if(K===KIND.WATCH||K===KIND.RUIN){if(au>hs.a||av>hs.b)continue; // (a square's width of wall all round: you can't walk off a watchtower)
        const edge=au>hs.a-1||av>hs.b-1;
        if(K===KIND.WATCH){z=hs.h+STAND.WATCH+(edge?FORT.PARAPET:0);cc=edge?coping:walk;}
        else{const k=au>=av?(lu>0?0:2):(lv>0?1:3),t=k===0?(lv+hs.b)/(2*hs.b):k===1?(hs.a-lu)/(2*hs.a):k===2?(hs.b-lv)/(2*hs.b):(lu+hs.a)/(2*hs.a);
          z=hs.h+(edge?ruinWall(hs.x,hs.y,k,t):STAND.RUIN);cc=edge?stone:mix(0x6e6a62,0x8a8478,h32(ix,iy,433));}}
      else{if(au>hs.a||av>hs.b)continue;
        if(K===KIND.WALL){g=gnd[c];const edge=av>hs.b-.45;z=g+FORT.WALK+(edge?(merlon(lu+hs.a)?FORT.PARAPET:.25):0);cc=edge?coping:walk;}
        else if(K===KIND.GATE){const pv=hs.b-Math.min(2.6,hs.b*.45);if(av<pv)continue;const edge=au>hs.a-.45||av>hs.b-.45||av<pv+.45;
          z=hs.h+FORT.GATE+(edge?(merlon(lu+lv)?FORT.PARAPET:.25):0);cc=edge?coping:walk;}
        else{const T=1.7,corner=au>hs.a-T&&av>hs.b-T,edge=au>hs.a-.45||av>hs.b-.45;
          z=hs.h+FORT.KEEP+(corner?FORT.TURRET:0)+(edge?(merlon(lu+lv)?FORT.PARAPET:.25):0);cc=corner?stone:edge?coping:walk;}}
      if(top[c]>=z&&occ[c]===4)continue;top[c]=z;gnd[c]=g;base[c]=cc;side[c]=9;lit[c]=clamp(l,.55,1.35);occ[c]=4;}};
  // bridges: drawn as models; their decks are already painted with the roads over the water
  for(const b of bridgesNear(x0,y0,x0+CS,y0+CS))HS.push(b.x,b.y,b.a,b.b,b.rot,0,0,b.h,10,0,(h32(b.x*7|0,b.y*13|0,78)*1e6)|0);
  for(const hs of houses){
    if(hs.player){if(!hs.site&&hs.x>=x0&&hs.x<x0+CS&&hs.y>=y0&&hs.y<y0+CS)HS.push(hs.x,hs.y,hs.a,hs.b,hs.rot,hs.roof,hs.wall,hs.h,hs.kind,(hs.snow?BLD_FLAG.SNOW:0)|BLD_FLAG.DOOR|BLD_FLAG.PLAYER,hs.pid);
      if(hs.site||hs.kind>=MODEL.LUMBER){stampPlayer(hs);continue;}}
    else if(hs.x>=x0&&hs.x<x0+CS&&hs.y>=y0&&hs.y<y0+CS)HS.push(hs.x,hs.y,hs.a,hs.b,hs.rot,hs.roof,hs.wall,hs.h,hs.kind,(hs.snow?BLD_FLAG.SNOW:0)|(hs.door?BLD_FLAG.DOOR:0)|(hs.storeys===2?BLD_FLAG.TALL:0)|(hs.role==='inn'?BLD_FLAG.SIGN:0)|(hs.role==='cathedral'?BLD_FLAG.GRAND:0),(h32(hs.x*7|0,hs.y*13|0,77)*1e6)|0);
    const ca=Math.cos(hs.rot),sn=Math.sin(hs.rot),R2=Math.ceil(Math.hypot(hs.a,hs.b))+1;
    if(hs.kind===11){stampDeck(hs);continue;}
    const grand=hs.role==='cathedral',fort=hs.kind>=KIND.WALL&&hs.kind<=KIND.KEEP||hs.kind===KIND.WATCH||hs.kind===KIND.RUIN;
    const tall=hs.kind===2?(grand?19:11):hs.kind===1?(grand?7.5:4.2):hs.kind===3?3.1:hs.kind===4?8.6:hs.kind===8?1.9:hs.kind===9?3:
      hs.kind===KIND.TENT?1.6:hs.kind===KIND.DEN?1.8:hs.kind===KIND.CART?.8:hs.kind===KIND.FIREPIT?.1:hs.kind===KIND.WATCH?STAND.WATCH+FORT.PARAPET:hs.kind===KIND.RUIN?STAND.RUIN_WALL-1:
      hs.kind===KIND.CAIRN?STAND.CAIRN:hs.kind===KIND.STONE?hs.wall:hs.kind===KIND.ALTAR?.9:hs.kind===KIND.BARROW?STAND.BARROW:hs.kind===KIND.HOLE?.6:hs.kind===KIND.WALL?FORT.WALK:hs.kind===KIND.TOWER?FORT.TOWER+hs.a*1.7:hs.kind===KIND.GATE?FORT.GATE:hs.kind===KIND.KEEP?FORT.KEEP+FORT.TURRET:hs.storeys===2?4.9:2.6;
    if(fort){stampFort(hs,ca,sn,R2);}else
    for(let iy=Math.floor(hs.y)-R2;iy<=Math.floor(hs.y)+R2;iy++)for(let ix=Math.floor(hs.x)-R2;ix<=Math.floor(hs.x)+R2;ix++){
      const li=ix-x0,lj=iy-y0;if(li<0||lj<0||li>=CS||lj>=CS)continue;
      const dx=ix+.5-hs.x,dy=iy+.5-hs.y,lu=dx*ca+dy*sn,lv=-dx*sn+dy*ca;if(Math.abs(lu)>hs.a||Math.abs(lv)>hs.b)continue;
      const c=lj*CS+li;let z,cc,l;
      if(hs.kind>=KIND.TENT){ // lairs: a tent's two slopes, the den's heap of rock with its dark mouth, a cart, a fire pit; a
        // cairn, standing stones, an altar, a barrow's mound, a warren's holes. The small ones only where the model
        // covers the square (close up, a building's square is drawn paved under it)
        const K=hs.kind,dd=Math.hypot(lu/hs.a,lv/hs.b);
        if(K===KIND.TENT){const sv=Math.sign(lv)||1;z=hs.h+Math.max(0,hs.b-Math.abs(lv))*1.3+.05;cc=Math.abs(lv)<.3?mix(hs.roof,0xffffff,.1):hs.roof;l=1+.65*sv*(-sn*L3.x+ca*L3.y);}
        else if(K===KIND.DEN){if(dd>1)continue;z=hs.h+1.7*(1-dd*dd)+.1;cc=lv>hs.b*.55&&Math.abs(lu)<.6?0x1a1612:mix(hs.roof,0x5e5a52,h32(ix,iy,432));l=1+.5*(-(dx*L3.x+dy*L3.y)/Math.max(.5,Math.hypot(dx,dy)));}
        else if(K===KIND.CART){z=hs.h+.6;cc=(ix+iy)%3?0x7a5636:0x5a3e24;l=1;}
        else if(K===KIND.CAIRN){if(dd>.75)continue;z=hs.h+STAND.CAIRN*(1-dd)+.05;cc=mix(hs.roof,0x6e6b64,h32(ix,iy,434)*.6);l=1+.5*(-(dx*L3.x+dy*L3.y)/Math.max(.5,Math.hypot(dx,dy)));}
        else if(K===KIND.STONE){z=hs.h+hs.wall;cc=hs.roof;l=1;}
        else if(K===KIND.ALTAR){z=hs.h+.85;cc=hs.roof;l=1;}
        else if(K===KIND.BARROW){const d2=(lu/hs.a)**2+(lv/hs.b)**2;if(d2>.8)continue; // (its low edge is left to the model)
          if(lu>hs.a*.8){if(Math.abs(lv)>hs.b*.62)continue;z=gnd[c]+1.6;cc=0x8e8b82;l=1;} // the great stones across its end
          else{const q=Math.pow(1-d2,.6),gu=-1.2*STAND.BARROW*lu/(hs.a*hs.a)/Math.max(.2,Math.pow(1-d2,.4)),gv=-1.2*STAND.BARROW*lv/(hs.b*hs.b)/Math.max(.2,Math.pow(1-d2,.4));
            z=gnd[c]+STAND.BARROW*q;cc=mix(0x5e7a3a,0x6e8a44,h32(ix,iy,435));l=1-.45*((gu*ca-gv*sn)*L3.x+(gu*sn+gv*ca)*L3.y);}
          top[c]=z;base[c]=cc;side[c]=9;lit[c]=clamp(l,.55,1.35);occ[c]=4;continue;} // (on the ground as it lies)
        else if(K===KIND.HOLE){if(dd>.6||lu>.45)continue;const mouth=lu>.15&&Math.abs(lv)<.4;z=hs.h+.75;cc=mouth?0x14100c:mix(0x5e7a3a,0x4a6a30,h32(ix,iy,436));l=1;}
        else{if(dd>1)continue;z=hs.h+.12;cc=dd>.72?0xb9b3a4:0x3a3430;l=1;}}
      else if(hs.kind===4){const d=Math.hypot(lu,lv);if(d>hs.a)continue;z=hs.h+tall+(d<1.5?1.6-d*.5:0);cc=d<1.5?hs.roof:hs.wall;l=1+.55*(-(dx*L3.x+dy*L3.y)/Math.max(.5,d));}
      else if(hs.kind===2){const m=Math.max(Math.abs(lu),Math.abs(lv));z=hs.h+tall+(hs.a-m)*2.6;cc=m>hs.a-.6?hs.wall:hs.roof;const nx=Math.abs(lu)>Math.abs(lv)?Math.sign(lu):0,ny=nx?0:Math.sign(lv);l=1+.55*(nx*(ca*L3.x+sn*L3.y)+ny*(-sn*L3.x+ca*L3.y));}
      else{const sv=Math.sign(lv)||1;z=hs.h+tall+(hs.b-Math.abs(lv))*.95+.5;cc=Math.abs(lv)<.55?mix(hs.roof,0xffffff,.12):hs.roof;
        if(hs.snow&&Math.abs(lv)<hs.b-.4)cc=0xe6e8e4;l=1+.65*sv*(-sn*L3.x+ca*L3.y);}
      top[c]=z;gnd[c]=hs.h;base[c]=cc;side[c]=hs.kind?9:8;lit[c]=clamp(l,.55,1.35);occ[c]=4;
    }
    const sx=hs.x+SHX*tall*1.1,sy=hs.y+SHY*tall*1.1,sr=Math.hypot(hs.a,hs.b)*.9;
    for(let iy=Math.floor(sy-sr);iy<=sy+sr;iy++)for(let ix=Math.floor(sx-sr);ix<=sx+sr;ix++){const li=ix-x0,lj=iy-y0;if(li<0||lj<0||li>=CS||lj>=CS)continue;const c=lj*CS+li;if(occ[c]===4||top[c]<0)continue;
      const dx=ix+.5-sx,dy=iy+.5-sy,lu=dx*ca+dy*sn,lv=-dx*sn+dy*ca;if(Math.abs(lu)<hs.a+.6&&Math.abs(lv)<hs.b+.6)shd[c]=Math.min(shd[c],.7);}
  }
  /** player sites and the building kinds that are mostly ground: footprint is an axis-aligned rectangle */
  function stampPlayer(hs){
    const ca=Math.cos(hs.rot),sn=Math.sin(hs.rot);
    for(let iy=Math.max(hs.y0,y0);iy<Math.min(hs.y1,y0+CS);iy++)for(let ix=Math.max(hs.x0,x0);ix<Math.min(hs.x1,x0+CS);ix++){
      const c=(iy-y0)*CS+(ix-x0),dx=ix+.5-hs.x,dy=iy+.5-hs.y,lu=dx*ca+dy*sn,lv=-dx*sn+dy*ca,q=h32(ix,iy,87);
      if(hs.kind===MODEL.FIELD&&!hs.site){ // ploughed rows that follow the ground; a strip of grass around the edge
        if(top[c]<0)continue;const edge=Math.abs(lu)>hs.a-1||Math.abs(lv)>hs.b-1,row=Math.floor(lv+hs.b)&1;
        base[c]=edge?mix(base[c],0x8f9a5a,.5):row?mix(0x7d5f3c,0x6e5234,q*.6):mix(0x9a7a4e,0xa88a5a,q*.6);top[c]=gnd[c];side[c]=2;occ[c]=2;continue;}
      gnd[c]=top[c]=hs.h;lit[c]=1;occ[c]=4;side[c]=2;
      if(hs.site){base[c]=q<.3?0x8c7752:q<.7?0x9a8460:0xa68f69;continue;}
      if(hs.kind===MODEL.QUARRY){ // cut into the hill: a rock floor with stacks of cut stone
        base[c]=q<.25?P.drock:mix(P.rock,0xb5b0a6,q*.5);side[c]=1;
        if(Math.abs(lu)<hs.a-1.5&&Math.abs(lv)<hs.b-1.5&&h32(Math.floor(ix/2),Math.floor(iy/2),88)<.28){top[c]=hs.h+.6+q*.5;base[c]=0xcfc8b6;side[c]=8;}continue;}
      // lumber camp: an open shed at the back, a log pile at the front, trampled earth between
      base[c]=q<.4?0x8f7e58:0x9a8a62;
      if(lu<-hs.a*.15){const sv=Math.sign(lv)||1;top[c]=hs.h+2.4+(hs.b-Math.abs(lv))*.8+.3;base[c]=Math.abs(lv)<.55?mix(hs.roof,0xffffff,.12):hs.roof;side[c]=9;
        lit[c]=clamp(1+.65*sv*(-sn*L3.x+ca*L3.y),.55,1.35);}
      else if(lu>hs.a*.3&&Math.abs(lv)<hs.b*.75){top[c]=hs.h+.95-q*.2;base[c]=(ix+iy)&1?0x8a6440:0x6b4a2c;side[c]=2;}
    }
  }
  const gbase=base.slice(),glit=lit.slice(),TR=[];
  // ── trees (jittered grid, stamped across chunk borders deterministically)
  // tree size: heights and crowns are scaled up from the original look so that at eye level you walk under the
  // crowns; leafy trees stand on a taller trunk (TRUNK)
  // M: crowns reach this far across a chunk border; shadows reach SHR further on the side away from the sun
  const G=3,M=6,SHR=13,TREE_H=1.4,TREE_W=1.3,TRUNK=2;
  const mx0=M+(SHX>0?SHR:0),mx1=M+(SHX<0?SHR:0),my0=M+(SHY>0?SHR:0),my1=M+(SHY<0?SHR:0);
  for(let gy=Math.floor((y0-my0)/G);gy<=Math.floor((y0+CS+my1)/G);gy++)for(let gx=Math.floor((x0-mx0)/G);gx<=Math.floor((x0+CS+mx1)/G);gx++){
    const hx=ringCell(gx,G),hp=h32(hx,gy,7);if(hp>.93)continue;
    const tx=(gx+.12+.76*h32(hx,gy,8))*G,ty=(gy+.12+.76*h32(hx,gy,9))*G;
    const m=moistAt(tx,ty),forest=smooth(.47,.53,m);
    if(hp>Math.max(.045,forest*.93))continue;
    const h=height(tx,ty),pmT=gPM,stT=gST;if(h<1.4)continue;
    {const ti=Math.floor(tx)-x0+WB,tj=Math.floor(ty)-y0+WB; // not in water, nor on its bank or a cut slope
      if(ti>=0&&tj>=0&&ti<WW&&tj<WW&&SD[tj*WW+ti]<2.6+SW[tj*WW+ti]*.3)continue;const wt=waterAt(tx,ty,h);if(wt&&(wt.wet||wt.ground<h-.3))continue;}
    if(stT>.45&&hp>.045)continue;
    if(roadSegs.length&&roadDist(roadSegs,tx,ty,5)<2.6)continue;
    if(pBld.length&&pBld.some(b=>tx>b.x0-2.6&&tx<b.x1+2.6&&ty>b.y0-2.6&&ty<b.y1+2.6))continue;
    if(pRoads.length&&nearRoad(tx,ty))continue;
    if(sets.length){const sa=settledAt(sets,tx,ty);if(sa&&(h32(hx,gy,55)>.06||(sa[0]===2&&!sa[2])))continue;} // the odd tree in fields and gardens, none on a square
    if((sets.length||LF.length)&&houses.some(b=>Math.hypot(b.x-tx,b.y-ty)<Math.max(b.a,b.b)+2.5))continue; // nor growing through a roof
    if(LB.length&&LB.some(({l,L})=>Math.hypot(l.x-tx,l.y-ty)<L.clear))continue; // nor in a lair's clearing
    if(pmT>.3&&Math.abs(height(tx+2,ty)-h)+Math.abs(height(tx,ty+2)-h)>3)continue;
    const t=tempAt(tx,ty),eff=t-h/230;if(h>46||(h>34&&hp>.2)||(eff<.3&&h>26))continue;
    const hs=h32(hx,gy,10),snowyT=eff<.3,conif=snowyT||h32(hx,gy,11)<clamp(.3+(.56-eff)*2.2+h/90,0,1);
    const small=stT>.45;let rr=(small?1.1+hs*.4:conif?1.6+hs*.9:2.1+hs*1.0)*TREE_W,th=(small?3.4+hs*1.6:conif?6+hs*4.5:4.2+hs*2.6)*TREE_H;
    if(__SHOWCASE__){const m=treeAge(tx,ty,hx,gy);th*=m;rr*=Math.pow(m,.8);} // (the showcase: trees of every age, TREE_AGE)
    let tc;
    if(conif)tc=CONIF[(hs*3)|0];
    else{const a=autumnAt(tx,ty),q=h32(hx,gy,12);tc=q<a*.55?AUT[(q*7)%4|0]:DECID[(hs*3)|0];}
    const lift=conif?0:TRUNK,R2=Math.ceil(rr);
    if(tx>=x0&&tx<x0+CS&&ty>=y0&&ty<y0+CS)TR.push(tx,ty,h,(conif?0:1)+(snowyT?2:0),th+lift,rr,tc);
    for(let dy=-R2;dy<=R2;dy++)for(let dx=-R2;dx<=R2;dx++){
      const ix=Math.floor(tx)+dx,iy=Math.floor(ty)+dy,li=ix-x0,lj=iy-y0;if(li<0||lj<0||li>=CS||lj>=CS)continue;
      const ox=ix+.5-tx,oy=iy+.5-ty,d=Math.hypot(ox,oy)/rr;if(d>1)continue;
      const prof=conif?(1-d)*.86+.14:Math.sqrt(1-d*d)*.55+.45,z=h+lift+th*prof,c=lj*CS+li;
      if(z<=top[c]||occ[c]>=2)continue;
      top[c]=z;side[c]=snowyT?6:5;
      const facing=-(ox*L3.x+oy*L3.y)/rr;let l=.84+.5*facing+(d<.35?.1:0)+(h32(ix,iy,13)-.5)*.16;
      if(snowyT){base[c]=l>.9?0xe4e8e4:l>.66?0x9aa79c:0x4c5c4a;l=Math.min(1.06,.9+l*.12);}else base[c]=tc;
      lit[c]=clamp(l,.42,1.25);
    }
    // cast shadow
    const sx=tx+SHX*th*.75,sy=ty+SHY*th*.75,sr=rr*1.15,tz=h+th*.55;
    for(let dy=-R2-1;dy<=R2+1;dy++)for(let dx=-R2-1;dx<=R2+1;dx++){
      const ix=Math.floor(sx)+dx,iy=Math.floor(sy)+dy,li=ix-x0,lj=iy-y0;if(li<0||lj<0||li>=CS||lj>=CS)continue;
      const d=Math.hypot(ix+.5-sx,iy+.5-sy)/sr;if(d>1)continue;const c=lj*CS+li;
      if(top[c]<tz&&top[c]>=0)shd[c]=Math.min(shd[c],d>.8?.84:.72);
    }
  }
  for(let i=0;i<hedgeTrees.length;i+=4){const tx=hedgeTrees[i],ty=hedgeTrees[i+1],h=hedgeTrees[i+2],q=hedgeTrees[i+3],hm=__SHOWCASE__?.8+h32(tx|0,ty|0,16)*.5:1,rr=(2.2+q*.8)*TREE_W*Math.pow(hm,.8),th=(4.6+q*2)*TREE_H*hm,tc=DECID[(q*3)|0],R2=Math.ceil(rr);
    TR.push(tx,ty,h,1,th+TRUNK,rr,tc);
    for(let dy=-R2;dy<=R2;dy++)for(let dx=-R2;dx<=R2;dx++){const ix=Math.floor(tx)+dx,iy=Math.floor(ty)+dy,li=ix-x0,lj=iy-y0;if(li<0||lj<0||li>=CS||lj>=CS)continue;
      const ox=ix+.5-tx,oy=iy+.5-ty,d=Math.hypot(ox,oy)/rr;if(d>1)continue;const z=h+TRUNK+th*(Math.sqrt(1-d*d)*.55+.45),c=lj*CS+li;if(z<=top[c]||occ[c]===4)continue;
      top[c]=z;side[c]=5;base[c]=tc;lit[c]=clamp(.84-.5*(ox*L3.x+oy*L3.y)/rr+(d<.35?.1:0),.42,1.25);}}
  function nearRoad(tx,ty){for(let i=0;i<pRoads.length;i+=2)if(Math.abs(pRoads[i]+.5-tx)<2.6&&Math.abs(pRoads[i+1]+.5-ty)<2.6)return true;return false;}
  const gcol=new Uint32Array(N);
  for(let c=0;c<N;c++)if(top[c]>=0){let l=lit[c]*(base[c]===P.snow?1-(1-shd[c])*.55:shd[c]);l=Math.round(l*14+(BAY[((c>>CSH)&3)*4+(c&3)]-.5)*.55)/14;col[c]=abgr(lightRGB(base[c],l));
    if(gnd[c]>=0){let g=glit[c]*(gbase[c]===P.snow?1-(1-shd[c])*.55:shd[c]);g=Math.round(g*14+(BAY[((c>>CSH)&3)*4+(c&3)]-.5)*.55)/14;gcol[c]=abgr(lightRGB(gbase[c],g));}}
  let mx=0;for(let c=0;c<N;c++)if(top[c]>mx)mx=top[c];
  genCount++;
  // plants under a building or hedgerow stamped after them go
  const PK:number[]=[];for(let i=0;i<PL.length;i+=PLANT_STRIDE){const c=((Math.floor(PL[i+1])-y0)<<CSH)|(Math.floor(PL[i])-x0);if(occ[c]!==4&&occ[c]!==3)for(let k=0;k<PLANT_STRIDE;k++)PK.push(PL[i+k]);}
  return{cx,cy,top,col,side,wn,wf,wh,gnd,mx,gcol,trees:new Float32Array(TR),bld:new Float64Array(HS),hedge:new Float32Array(HG),plants:new Float32Array(PK)};
}
