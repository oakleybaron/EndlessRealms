// input/input.js — Keyboard, mouse, touch and button input for both views.
import {enterFPV,enterMap} from '../app/modes';
import {app} from '../app/state';
import {TAU,clamp} from '../core/math';
import {JUMP,P,fpvCtl} from '../game/player';
import {mapCtl,mapPan,vel} from './mapControls';
import {DPR,S,H,resize,touchy,view,scale} from '../render/cpu/display';
import {MC,pickMap} from '../render/mapcam';
import {pickPersp} from '../render/perspcam';
import {zoom,zoomBy,zoomStep,setZoomNow,settleZoom,cancelGoto,zoomHooks} from './zoom';
import {$,cruiseBtn,flyBtn,hint,say,setCruise,setFly,showHint,showJoy} from '../ui/hud';

// ════════════════════════════════ modes, UI, input
export const keys=new Set(),PTR=new Map();export let mdrag=null,pinch=null,tap=null;
/** Map-view hooks for tools such as banner placement: return true from tap to consume it. */
export const mapHooks={tap:null,hover:null,key:null,paint:null};
/** the pointer painting with a map tool (ui/zones.ts): one finger or the left button drags paint instead of the map */
let painting=null;
export function clearPointers(all){PTR.clear();if(all)mdrag=pinch=tap=null;}
/** the world point under a CSS pixel in the map mode (overview or close view) */
export function pickView(cssX,cssY){const bx=Math.floor(cssX*DPR/S),by=Math.floor(cssY*DPR/S);return app.close?pickPersp(bx,by):pickMap(bx,by,H);}
let lastSpace=0;
addEventListener('keydown',e=>{
  if(app.atlas)return; // the atlas takes its own keys (ui/atlas.ts)
  if(mapHooks.key&&mapHooks.key(e))return;
  if((e.code==='Space'||e.code==='Enter')&&e.target.tagName==='BUTTON')return;
  if(e.code.startsWith('Arrow')||e.code==='Space')e.preventDefault();
  if(e.code==='KeyM'&&!e.repeat){if(app.mode==='fpv')enterMap();else if(P.placed)enterFPV(P.x,P.y,false);}
  if(app.mode==='map'){if(e.code==='Space'&&!e.repeat)setCruise(!mapCtl.cruise);if(e.code==='Equal'||e.code==='NumpadAdd')zoomStep(1);if(e.code==='Minus'||e.code==='NumpadSubtract')zoomStep(-1);}
  else if(e.code==='Space'&&!e.repeat){const now=performance.now();if(now-lastSpace<320){lastSpace=0;setFly(!P.fly);}else{lastSpace=now;if(!P.fly&&P.ground){P.vz=JUMP;P.ground=false;}}}
  keys.add(e.code);hint.classList.add('gone');});
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>{keys.clear();fpvCtl.btnUp=fpvCtl.btnDn=0;mapCtl.btnRot=0;});
let locked=false;
document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===view;});
document.addEventListener('mousemove',e=>{if(locked&&app.mode==='fpv'){P.yaw+=e.movementX*.0025;P.pitch=clamp(P.pitch-e.movementY*.0016,-.55,.55);}});
function mapGesture(){const ps=[...PTR.values()];
  if(ps.length>=2){mdrag=null;tap=null;const[a,b]=ps;pinch={d0:Math.hypot(a.x-b.x,a.y-b.y)||1,a0:Math.atan2(b.y-a.y,b.x-a.x),z0:zoom.u,r0:MC.a,mx:(a.x+b.x)/2,my:(a.y+b.y)/2};}
  else{if(pinch)settleZoom(zoom.u>=pinch.z0?1:-1);pinch=null;mdrag=ps.length===1?ps[0]:null;}view.classList.toggle('drag',!!mdrag);}
view.addEventListener('pointerdown',e=>{
  if(app.mode==='map'){try{view.setPointerCapture(e.pointerId);}catch(_){}const p={x:e.clientX,y:e.clientY,t:performance.now()};PTR.set(e.pointerId,p);
    tap=PTR.size===1&&e.button!==2?{id:e.pointerId,x:e.clientX,y:e.clientY,t:p.t}:null;setCruise(false);vel.x=vel.y=0;cancelGoto();hint.classList.add('gone');
    if(painting!==null){mapHooks.paint(null,'end');painting=null;} // a second finger: move the map instead
    else if(PTR.size===1&&e.button!==2&&mapHooks.paint&&mapHooks.paint(pickView(e.clientX,e.clientY),'start')){painting=e.pointerId;tap=null;mdrag=null;return;}
    mapGesture();return;}
  // first person
  if(e.pointerType==='mouse'){if(!locked){try{const r=view.requestPointerLock&&view.requestPointerLock();if(r&&r.catch)r.catch(()=>{});}catch(_){}}fpvCtl.look={id:e.pointerId,x:e.clientX,y:e.clientY};return;}
  try{view.setPointerCapture(e.pointerId);}catch(_){}
  const p={id:e.pointerId,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY};PTR.set(e.pointerId,p);
  if(e.clientX<innerWidth*.45&&!fpvCtl.joy){fpvCtl.joy=p;showJoy();}else if(!fpvCtl.look)fpvCtl.look=p;hint.classList.add('gone');});
view.addEventListener('pointermove',e=>{
  if(app.mode==='map'){const p=PTR.get(e.pointerId);if(!p){if(e.pointerType==='mouse'&&mapHooks.hover)mapHooks.hover(pickView(e.clientX,e.clientY));return;}const dx=e.clientX-p.x,dy=e.clientY-p.y,now=performance.now(),dt=Math.max(1,now-p.t);p.x=e.clientX;p.y=e.clientY;p.t=now;
    if(painting===e.pointerId){mapHooks.paint(pickView(e.clientX,e.clientY),'move');return;}
    if(tap&&tap.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>8)tap=null;
    if(pinch&&PTR.size>=2){const[a,b]=[...PTR.values()];const d=Math.hypot(a.x-b.x,a.y-b.y),an=Math.atan2(b.y-a.y,b.x-a.x);
      // pinching well past the map's farthest opens a round world's atlas
      if(!app.close&&pinch.z0*d/pinch.d0<scale.far*.7&&zoomHooks.farther?.()){clearPointers(true);return;}
      setZoomNow(pinch.z0*d/pinch.d0);let da=an-pinch.a0;if(da>Math.PI)da-=TAU;if(da<-Math.PI)da+=TAU;MC.a=pinch.r0-da;
      const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;mapPan(mx-pinch.mx,my-pinch.my);pinch.mx=mx;pinch.my=my;}
    else if(mdrag===p&&!tap){mapPan(dx,dy);vel.x=vel.x*.5+dx/dt*500;vel.y=vel.y*.5+dy/dt*500;}
    return;}
  if(fpvCtl.look&&fpvCtl.look.id===e.pointerId&&!locked){const dx=e.clientX-fpvCtl.look.x,dy=e.clientY-fpvCtl.look.y;fpvCtl.look.x=e.clientX;fpvCtl.look.y=e.clientY;P.yaw+=dx*(touchy?.0065:.004);P.pitch=clamp(P.pitch-dy*(touchy?.004:.0025),-.55,.55);}
  const p=PTR.get(e.pointerId);if(p){p.x=e.clientX;p.y=e.clientY;if(p===fpvCtl.joy)showJoy();}});
const lift=e=>{
  if(app.mode==='map'){PTR.delete(e.pointerId);
    if(painting===e.pointerId){mapHooks.paint(null,'end');painting=null;mapGesture();return;}
    if(tap&&tap.id===e.pointerId&&performance.now()-tap.t<450){const hit=pickView(e.clientX,e.clientY);tap=null;if(mapHooks.tap&&mapHooks.tap(hit)){mapGesture();return;}if(hit){say('Dropping in');enterFPV(hit[0],hit[1],true);return;}}
    tap=null;mapGesture();return;}
  PTR.delete(e.pointerId);if(fpvCtl.joy&&fpvCtl.joy.id===e.pointerId){fpvCtl.joy=null;showJoy();}if(fpvCtl.look&&fpvCtl.look.id===e.pointerId)fpvCtl.look=null;};
view.addEventListener('pointerup',lift);view.addEventListener('pointercancel',e=>{tap=null;lift(e);});
view.addEventListener('wheel',e=>{e.preventDefault();if(app.mode==='map')zoomBy(Math.exp(e.deltaY*.0016));else fpvCtl.flySpeed=clamp(fpvCtl.flySpeed*Math.exp(-e.deltaY*.0015),4,80);hint.classList.add('gone');},{passive:false});
view.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('gesturestart',e=>e.preventDefault());
$('zin').addEventListener('click',()=>zoomStep(1));$('zout').addEventListener('click',()=>zoomStep(-1));
cruiseBtn.addEventListener('click',()=>setCruise(!mapCtl.cruise));
$('walk').addEventListener('click',()=>{if(P.placed)enterFPV(P.x,P.y,false);else{say('Tap the land to drop in');showHint();}});
$('map').addEventListener('click',()=>enterMap());
flyBtn.addEventListener('click',()=>setFly(!P.fly));
const holdBtn=(id,fn)=>{const el=$(id);el.addEventListener('pointerdown',e=>{e.preventDefault();try{el.setPointerCapture(e.pointerId);}catch(_){}fn(1);});
  const off=()=>fn(0);el.addEventListener('pointerup',off);el.addEventListener('pointercancel',off);el.addEventListener('lostpointercapture',off);return el;};
holdBtn('rl',v=>mapCtl.btnRot=v).addEventListener('click',e=>{if(e.detail===0)MC.a+=.3;});
holdBtn('rr',v=>mapCtl.btnRot=-v).addEventListener('click',e=>{if(e.detail===0)MC.a-=.3;});
holdBtn('up',v=>{fpvCtl.btnUp=v;if(v&&!P.fly&&P.ground){P.vz=JUMP;P.ground=false;}}).addEventListener('click',e=>{if(e.detail===0&&!P.fly&&P.ground){P.vz=JUMP;P.ground=false;}});
holdBtn('dn',v=>fpvCtl.btnDn=v);
addEventListener('resize',resize);
