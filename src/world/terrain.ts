// world/terrain.ts — Terrain height field: continents, mountain ranges, steppe terraces; plus climate fields.
// Rivers and lakes are simulated on this land (world/hydro.ts) and cut into it during chunk generation.
import {smooth} from '../core/math';
import {vn,pvn} from '../core/noise';
import {F,R,GLOBE,world,latOf,wrapX} from './shape';

// ════════════════════════════════════ world shape
/** fields of the last height() call, read by probe() and chunk generation; gSEA: the point is sea floor */
export let gPM=0,gMM=0,gE0=0,gST=0,gSEA=0,gMARSH=0,gINLAND=0;
declare const __SHOWCASE__:boolean;
/** (the showcase) marshes: where the land's broad lie (gE0) says land, from B0, fully by B1, but the fine relief dips
 *  to the sea or below, the dip is low wet ground, not a sheet of shallow sea: the relief is floored softly at FLOOR
 *  (SOFT wide), so a dip keeps its shape, lowest in the middle, a little above the sea; rivers run into it and wind
 *  across it (world/water.ts). gMARSH says how marshy the ground is (chunkgen.ts colours it and grows reeds),
 *  low ground up to LOW in such land; gINLAND how far the land's broad lie is from the coast (low ground there is no
 *  beach). Before, the dips were inland seas a few hand-spans deep, which harbours,
 *  rivers and reeds all took for the coast */
export const MARSH={B0:.01,B1:.045,FLOOR:.003,SOFT:.02,LOW:.035};
/** the land height at a world point, before rivers cut it (chunk generation reshapes it with world/water.ts) */
export function height(x:number,y:number){
  gSEA=0;gMARSH=0;gINLAND=0;if(world.shape==='globe')x=wrapX(x); // a globe's one copy: the same answer one lap over, bit for bit
  const qx=F(x,y,.0019,3,3.1,-1.7)-.5,qy=F(x,y,.0019,3,-5.2,8.3)-.5;
  const wx=x+qx*260,wy=y+qy*260;
  let e=(F(wx,wy,.0011,5)-.5)*2.8;const eL=e;
  if(world.shape==='globe')e=globeLand(x,y,e);gE0=e;
  e+=(F(wx,wy,.0065,4)-.5)*.34;
  // ranges follow the local lie of the land (on a globe, not the continents: only their shores)
  const mm=smooth(.1,.55,(world.shape==='globe'?eL*.9:e)+(F(x,y,.0017,3,20,-9)-.5)*.8)*(world.shape==='globe'?smooth(0,.25,e):1);gMM=mm;
  if(mm>0){ // ranges: warped ridged noise gives long, sharp crests and branching valleys
    const ux=wx+(F(wx,wy,.006,3,9,0)-.5)*70,uy=wy+(F(wx,wy,.006,3,0,-4)-.5)*70;
    const r=R(ux,uy,.0031,5),pk=F(wx,wy,.0012,2,77,0);
    e+=(Math.pow(r,2.4)*(1.05+pk*.9)+r*.12)*mm*1.35;}
  const stp=smooth(.52,.6,F(x,y,.0012,3,140,-60))*(1-smooth(.08,.35,mm));gST=stp;
  // terraces fade out toward the sea, so land ramps up from the beach and the steps begin inland (coast)
  const coast=smooth(.03,.13,e);
  if(stp>0&&e>0)e+=stp*.3*smooth(0,.1,e);
  if(__SHOWCASE__&&e<.1){const M=MARSH,k=smooth(M.B0,M.B1,gE0);gINLAND=k;
    if(k>0){gMARSH=k*(1-smooth(M.FLOOR,M.LOW,e));e+=(M.FLOOR+M.SOFT*Math.log1p(Math.exp((e-M.FLOOR)/M.SOFT))-e)*k;}}
  if(e<0){
    const d=-e;let depth=d<.1?d*16:1.6+(d-.1)*60;
    // sandbars: ridges in the shallows. They fade to nothing at the waterline (so the seabed meets the beach at 0)
    // and may only just break the surface as low spits; before, they peaked at the waterline, up to 3.4 above the
    // sea, and stood as a ridge in front of the beach
    if(d<.32){const sb=1-Math.abs(F(wx,wy,.011,2,31,-17)*2-1);depth=Math.max(-.35,depth-Math.pow(sb,6)*3.4*(1-d/.32)*smooth(0,.05,d));}
    gSEA=1;gPM=0;return -depth;
  }
  let h=e<.22?e*30:e<.55?6.6+(e-.22)*60:26.4+(e-.55)*70;
  // terraces: mesas in the hills, and stepped escarpments across the steppe. Steppe terraces belong to the dry
  // grassland: where the steppe is snowy they fade out (their risers read as stripes on snow) and the land rolls
  let stpT=stp*smooth(2.5,7,h)*(1-smooth(50,64,h));if(stpT>0)stpT*=smooth(.28,.36,tempAt(x,y)-h/230);
  const mesa=smooth(.55,.63,F(x,y,.0028,3,40,-12))*smooth(4,10,h)*(1-smooth(44,60,h))*(1-smooth(.05,.3,mm)),pm=Math.max(mesa,stpT)*coast;gPM=pm;
  // each step rises over a share of its height range: mesas keep sheer edges (5%), steppe steps are steep slopes a
  // few squares wide (36%), so they read as banks at eye level instead of one-square walls
  if(pm>0){const s=stp>.5?12:15,n=(F(x,y,.016,2,3,0)-.5)*(stp>.5?11:6),t=(h+n)/s,i=Math.floor(t),soft=stpT/(stpT+mesa+1e-9);
    // a step never pulls land below the shore (that would carve a moat of water along its foot)
    const ht=Math.max((i+smooth(.93-.31*soft,.985-.005*soft,t-i))*s-n,Math.min(h,.6));h+=(ht-h)*pm;}
  return h;
}
// climate
export const moistAt=(x,y)=>(x=wrapX(x),F(x,y,.0042,3,100,-50)+(F(x,y,.03,2)-.5)*.16);
/** warmth, about 0..1 (snow lies below .3 once height is taken off, chunkgen.ts): on a globe it falls with latitude
 *  from the equator to the poles, with the same wander as a plane world's */
export const tempAt=(x,y)=>{x=wrapX(x);const n=world.shape==='plane'?vn(x*.06,y*.06):pvn(x*Math.round(GLOBE.C*.06)/GLOBE.C,y*.06,Math.round(GLOBE.C*.06));
  const w=F(x,y,.00045,3,-300,200);
  if(world.shape==='plane')return w+(n-.5)*.05;
  const lat=latOf(y);return .8-.66*lat*lat+(w-.5)*.32+(n-.5)*.05;};
export const autumnAt=(x,y)=>smooth(.42,.66,F(wrapX(x),y,.0018,2,9,-4));
/** a globe's land: continents a few thousand units across (about seven round the world) shape where the land
 *  rises; toward the poles it climbs into an ice cap, and at the world's end (latitude 1.08–1.1) a sheer ice wall */
function globeLand(x:number,y:number,e:number){
  const lat=Math.abs(latOf(y)),cont=(F(x,y,7/GLOBE.C,4,0,40)-.5)*2;
  e=e*.42+cont*1.5-.24;
  return e+smooth(.97,1.06,lat)*3+smooth(1.08,1.1,lat)*4;}
