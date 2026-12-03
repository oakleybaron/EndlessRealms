// world/terrain.ts — Terrain height field: continents, mountain ranges, steppe terraces, rivers; plus climate fields.
import {smooth} from '../core/math';
import {fbm,ridged,vn} from '../core/noise';

// ════════════════════════════════════ world shape
/** fields of the last height() call, read by probe() and chunk generation; gSEA: the point is sea floor */
export let gPM=0,gMM=0,gE0=0,gRV=0,gST=0,gSEA=0;
/** the terrain height at a world point */
export const height=(x:number,y:number)=>shape(x,y,true);
/** the land before rivers cut it: what the water simulation (world/hydro.ts) runs on. Once the simulated rivers
 *  replace the noise rivers below, this and height() become the same thing. */
export const landHeight=(x:number,y:number)=>shape(x,y,false);
function shape(x,y,rivers:boolean){
  gSEA=0;
  const qx=fbm(x*.0019+3.1,y*.0019-1.7,3)-.5,qy=fbm(x*.0019-5.2,y*.0019+8.3,3)-.5;
  const wx=x+qx*260,wy=y+qy*260;
  let e=(fbm(wx*.0011,wy*.0011,5)-.5)*2.8;gE0=e;
  e+=(fbm(wx*.0065,wy*.0065,4)-.5)*.34;
  /** the smooth continental height, before mountain crests and the steppe uplift are added: rivers fade by this, so
   *  a river reaching steep added ground still dies out gradually instead of ending in a step */
  const eb=e;
  const mm=smooth(.1,.55,e+(fbm(x*.0017+20,y*.0017-9,3)-.5)*.8);gMM=mm;
  if(mm>0){ // ranges: warped ridged noise gives long, sharp crests and branching valleys
    const ux=wx+(fbm(wx*.006+9,wy*.006,3)-.5)*70,uy=wy+(fbm(wx*.006,wy*.006-4,3)-.5)*70;
    const r=ridged(ux*.0031,uy*.0031,5),pk=fbm(wx*.0012+77,wy*.0012,2);
    e+=(Math.pow(r,2.4)*(1.05+pk*.9)+r*.12)*mm*1.35;}
  const stp=smooth(.52,.6,fbm(x*.0012+140,y*.0012-60,3))*(1-smooth(.08,.35,mm));gST=stp;
  // terraces fade out toward the sea, so land ramps up from the beach and the steps begin inland (coast)
  const coast=smooth(.03,.13,e);
  if(stp>0&&e>0)e+=stp*.3*smooth(0,.1,e);
  if(e<0){
    const d=-e;let depth=d<.1?d*16:1.6+(d-.1)*60;
    // sandbars: ridges in the shallows. They fade to nothing at the waterline (so the seabed meets the beach at 0)
    // and may only just break the surface as low spits; before, they peaked at the waterline, up to 3.4 above the
    // sea, and stood as a ridge in front of the beach
    if(d<.32){const sb=1-Math.abs(fbm(wx*.011+31,wy*.011-17,2)*2-1);depth=Math.max(-.35,depth-Math.pow(sb,6)*3.4*(1-d/.32)*smooth(0,.05,d));}
    gSEA=1;gPM=0;gRV=0;return -depth;
  }
  let h=e<.22?e*30:e<.55?6.6+(e-.22)*60:26.4+(e-.55)*70;
  // terraces: mesas in the hills, and stepped escarpments across the steppe. Steppe terraces belong to the dry
  // grassland: where the steppe is snowy they fade out (their risers read as stripes on snow) and the land rolls
  let stpT=stp*smooth(2.5,7,h)*(1-smooth(50,64,h));if(stpT>0)stpT*=smooth(.28,.36,tempAt(x,y)-h/230);
  const mesa=smooth(.55,.63,fbm(x*.0028+40,y*.0028-12,3))*smooth(4,10,h)*(1-smooth(44,60,h))*(1-smooth(.05,.3,mm)),pm=Math.max(mesa,stpT)*coast;gPM=pm;
  // each step rises over a share of its height range: mesas keep sheer edges (5%), steppe steps are steep slopes a
  // few squares wide (36%), so they read as banks at eye level instead of one-square walls
  if(pm>0){const s=stp>.5?12:15,n=(fbm(x*.016+3,y*.016,2)-.5)*(stp>.5?11:6),t=(h+n)/s,i=Math.floor(t),soft=stpT/(stpT+mesa+1e-9);
    // a step never pulls land below the shore (that would carve a moat of water along its foot)
    const ht=Math.max((i+smooth(.93-.31*soft,.985-.005*soft,t-i))*s-n,Math.min(h,.6));h+=(ht-h)*pm;}
  // rivers: winding channels carved down to sea level through the lowlands
  gRV=0;const rs=(1-smooth(.16,.4,eb))*(1-mm);
  // the channel narrows upstream (cw shrinks with rs); the banks keep a width that grows with the height they cut
  // through, so a river running into higher ground carves a valley rather than a slot canyon. Toward its source
  // (rs falling to .05) the whole river fades out (w), so neither the channel nor its valley ends in a step.
  if(rivers&&rs>.05){const rv=fbm(wx*.0017+50,wy*.0017-80,3),q=Math.abs(rv-.5),cw=.012*rs,bw=Math.max(.058*rs,h*.004),w=smooth(.05,.2,rs);
    if(q<cw+bw){
      if(q<cw){const hc=h+(-1.5*(1-q/cw*.65)-h)*w;if(hc<0){gRV=1;gPM=0;return hc;}h=hc;} // upstream: a dry gully
      else{const k=smooth(cw,cw+bw,q);h+=(Math.max(.45+k*.8,h*k)-h)*w;}
      if(q<cw+bw*.31)gPM=0;}}
  return h;
}
// climate
export const moistAt=(x,y)=>fbm(x*.0042+100,y*.0042-50,3)+(fbm(x*.03,y*.03,2)-.5)*.16;
export const tempAt=(x,y)=>fbm(x*.00045-300,y*.00045+200,3)+(vn(x*.06,y*.06)-.5)*.05;
export const autumnAt=(x,y)=>smooth(.42,.66,fbm(x*.0018+9,y*.0018-4,2));
