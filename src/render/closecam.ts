// render/closecam.ts — the map's close view: a perspective camera hovering over the map's focus point
// (MC.x, MC.y), drawn by the first-person renderers so buildings show as full models. `close.d` is the distance
// from the focus along the line of sight. Further out the camera looks down more steeply (42°), close in it
// levels off (34°) so you see the fronts of buildings. The focus stays on the same screen line as the map's
// centre. Zooming, and the hand-over between the map and this view, live in input/zoom.ts.
import {MC} from './mapcam';
import {cam,focal} from './perspcam';
import {clamp} from '../core/math';
import {gndAt,groundAt} from '../world/stream';

/** distances: closest, where a zoom into the view settles, and the furthest stop before handing back to the map */
export const CLOSE={min:14,home:42,exit:80};
export const close={d:CLOSE.home,gz:0};
/** grass tufts are scattered around the focus out to this radius, while closer than DETAIL_D */
const DETAIL_R=24,DETAIL_D=70,FOCUS_Y=.54;

const elevation=(d:number)=>.593+.14*clamp(Math.log(d/CLOSE.min)/Math.log(CLOSE.exit/CLOSE.min),0,1);
/** horizontal distance from the camera to the focus for a viewing distance d (the on-screen scale goes with 1/back) */
export const backOf=(d:number)=>d*Math.cos(elevation(d));
/** the viewing distance whose horizontal distance is b */
export function distanceForBack(b:number){let d=b/.8;for(let i=0;i<6;i++)d=b/Math.cos(elevation(d));return d;}
/** ground height under the focus (water counts as its surface) */
const focusGround=()=>Math.max(0,gndAt(Math.floor(MC.x),Math.floor(MC.y)));

/** follow the ground under the focus smoothly, so panning over hills doesn't jolt the view */
export function tickClose(dt:number){close.gz+=(focusGround()-close.gz)*Math.min(1,dt*3);}
export function snapClose(){close.gz=focusGround();}

/** horizontal offset back from the focus, and height of the camera above the focus ground */
function offsets(){const el=elevation(close.d),b=close.d*Math.cos(el);
  // keep at least 3 units of air under the camera when the ground behind the focus rises
  const cx=MC.x-Math.sin(MC.a)*b,cy=MC.y+Math.cos(MC.a)*b,g=groundAt(cx,cy);
  return{b,h:Math.max(close.d*Math.sin(el),(g??0)+3-close.gz),cx,cy};}

/** points the perspective camera for a W×H low-res frame */
export function placeClose(W:number,H:number){
  const{b,h,cx,cy}=offsets();
  cam.x=cx;cam.y=cy;cam.z=close.gz+h;cam.yaw=MC.a-Math.PI/2;
  const f=focal(W,H),hz=H*FOCUS_Y-h*f/b;cam.pitch=(hz-H*.4)/H;
  // depth where the focus ground leaves the bottom of the screen: sprites standing nearer than that are cut away
  cam.closeView={x:MC.x,y:MC.y,r:close.d<DETAIL_D?DETAIL_R:0,cut:.85*h*f/(H-hz)};
}

/** world units per low-res pixel at the focus: [across, along the view] (for panning with a drag) */
export function closePanScale(W:number,H:number):[number,number]{const{b,h}=offsets(),f=focal(W,H);return[b/f,b*b/(f*h)];}
