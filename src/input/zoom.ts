// input/zoom.ts — one zoom control for the map mode. It runs from the map's farthest pixel zoom to its closest,
// then hands over to the close view (render/closecam.ts) and carries on as camera distance. The zoom value is
// device pixels per world unit at the focus, so things keep their width at the hand-over. There is no resting
// place between the map's closest zoom and the close view's furthest stop: zooming into that gap glides down to
// the close view's home distance, and zooming out of it glides back up to the map.
import {nearX} from '../world/shape';
import {app} from '../app/state';
import {clamp} from '../core/math';
import {game} from '../game/state';
import {scale,applyZoom,resize,view} from '../render/cpu/display';
import {MC} from '../render/mapcam';
import {close,CLOSE,backOf,distanceForBack,snapClose} from '../render/closecam';

/** zooming out past the map's farthest: a round world's atlas takes over (ui/atlas.ts sets this) */
export const zoomHooks={farther:null as null|(()=>boolean)};
const atFarthest=()=>!app.close&&zoom.t<=scale.min+1e-9;
/** current and target zoom, in device pixels per world unit at the focus */
export const zoom={u:0,t:0};
/** where the focus is gliding to (picking a build tool far from the settlement), until the player pans */
let goto:[number,number]|null=null;

/** the perspective renderers' focal length in device pixels */
const fdev=()=>{const v=view as HTMLCanvasElement;return Math.max(v.width*.72,v.height*.5);};
const uOf=(d:number)=>fdev()/backOf(d);
const top=()=>scale.max;
const limit=(u:number)=>clamp(u,scale.min,uOf(CLOSE.min));
/** is the zoom on its way into (or already in) the close view? */
export const headingClose=()=>zoom.t>top();

/** keeps the target out of the gap between the map and the close view, gliding on in the direction of travel.
 *  Steps that stay on the map overview happen at once (its pixel scale only takes whole steps anyway). */
function settle(dir:number){if(zoom.t>top()&&zoom.t<uOf(CLOSE.exit))zoom.t=dir>0?uOf(CLOSE.home):top();zoom.t=limit(zoom.t);
  if(zoom.t<=top()&&zoom.u<=top()){zoom.u=zoom.t;apply();}}
/** the zoom range moves when the window or the internal resolution changes: stay inside it */
function sync(){if(!zoom.u)zoom.u=zoom.t=scale.zoom||scale.min;zoom.u=limit(zoom.u);zoom.t=limit(zoom.t);}
/** wheel: multiply the target */
export function zoomBy(k:number){sync();if(k<1&&atFarthest()&&zoomHooks.farther?.())return;zoom.t*=k;settle(k>1?1:-1);}
/** buttons and +/- keys: on the map at least one whole pixel step, in the close view a fixed ratio */
export function zoomStep(dir:number){
  sync();if(dir<0&&atFarthest()&&zoomHooks.farther?.())return;
  if(zoom.t<=top())zoom.t=dir>0?Math.max(zoom.t*1.25,Math.round(zoom.t)+1):Math.min(zoom.t/1.25,Math.round(zoom.t)-1);
  else zoom.t*=dir>0?1.25:.8;
  settle(dir);
}
/** jump straight to a zoom (pinch, tests); call settleZoom when a pinch ends */
export function setZoomNow(u:number){zoom.u=zoom.t=limit(u);apply();}
export const settleZoom=(dir:number)=>settle(dir);
/** start in the close view at distance d (a saved view), or on the map at its current zoom */
export function initZoom(d:number){setZoomNow(d>0?uOf(d):scale.zoom||scale.min);}
/** jump to the close view at distance d, settled on the ground under the focus (tests) */
export function closeAt(d:number){setZoomNow(uOf(d));snapClose();}

/** picking a build tool: glide into the close view, over the settlement if the focus is away from it */
export function swoopClose(){
  const s=game.settlement;
  if(s){const x=nearX(s.cell[0]+.5,MC.x),y=s.cell[1]+.5,dist=Math.hypot(MC.x-x,MC.y-y);
    if(dist>s.radius+8){if(dist>300){MC.x=x;MC.y=y;goto=null;snapClose();}else goto=[x,y];}}
  if(!headingClose())zoom.t=uOf(CLOSE.home);
}
export const cancelGoto=()=>{goto=null;};

/** eases the zoom toward its target (exponentially, with a minimum speed so glides finish crisply) */
export function tickZoom(dt:number){
  sync();
  const L=Math.log(zoom.t/zoom.u);
  if(L){const step=Math.max(Math.abs(L)*Math.min(1,dt*6),dt*2.5);zoom.u=Math.abs(L)<=step?zoom.t:zoom.u*Math.exp(Math.sign(L)*step);apply();}
  if(goto){const k=Math.min(1,dt*4),gx=nearX(goto[0],MC.x);MC.x+=(gx-MC.x)*k;MC.y+=(goto[1]-MC.y)*k;if(Math.hypot(gx-MC.x,goto[1]-MC.y)<.2)goto=null;}
}
/** shows the current zoom: the map's pixel scale, or the close view's distance */
function apply(){
  const c=zoom.u>top()*1.0001;
  if(!c)scale.zoom=clamp(zoom.u,scale.min,scale.max);
  if(c!==app.close){app.close=c;document.body.classList.toggle('close',c);if(c)snapClose();resize();}
  if(c)close.d=distanceForBack(fdev()/zoom.u);else applyZoom();
}
// a new window size changes the pixels per unit at a given distance: keep the close view's distance
addEventListener('resize',()=>{if(!app.close||!zoom.u)return;resize();const k=uOf(close.d)/zoom.u;zoom.u*=k;zoom.t*=k;});
