// main.ts — boot sequence and frame loop.
import {SEED} from './app/world'; // must stay first: seeds the world generator and starts the workers
import {app,clock} from './app/state';
import {height} from './world/terrain';
import {probe,findSet,genChunk} from './world/generator';
import {chunks,queue,inflight,WORKERS,pumpGen} from './world/stream';
import {buildClouds} from './render/cpu/clouds';
import {resize,scale,applyZoom,S} from './render/cpu/display';
import {renderMap} from './render/cpu/map';
import {pickMap,MC} from './render/mapcam';
import {renderFPV} from './render/cpu/fpv';
import {updateMap} from './input/mapControls';
import {P,cam,updateFPV,groundAt} from './game/player';
import {SHIPS} from './game/ships';
import {keys} from './input/input';
import {$,showHint,setCruise,setFly} from './ui/hud';
import {enterFPV,enterMap} from './app/modes';
import {initGL,showGL} from './render/gl/core';
import {initMapGL,renderMapGL} from './render/gl/mapgl';
import {renderFPVGL} from './render/gl/fpvgl';
import {W,H} from './render/cpu/display';

/** Debug flags read by the loop (set by tests): __pause freezes updates, __noAuto keeps the resolution fixed. */
const dbg=window as unknown as {__pause?:boolean,__noAuto?:boolean,__realm?:unknown};

buildClouds();

// renderer: WebGL2 by default; the software renderer is the fallback when WebGL2 is missing or fails to start.
// #cpu / #gl in the URL force one; G switches at runtime (debugging and comparisons).
let glReady=false;
function setRenderer(r:string){
  if(r==='gl'&&!glReady){try{glReady=initGL();if(glReady)initMapGL();}catch(e){console.error(e);glReady=false;}}
  app.renderer=r==='gl'&&glReady?'gl':'cpu';
}
/** build-time defaults (see build.mjs --gl-test) */
declare const __DEFAULT_RENDERER__:string, __DEBUG_HUD__:boolean;
setRenderer(/(^|[#&])gl\b/.test(location.hash)?'gl':/(^|[#&])cpu\b/.test(location.hash)?'cpu':__DEFAULT_RENDERER__);

// frame-time overlay (F3, #debug, or always on in the GL test build)
let hud:HTMLElement|null=null,fpsN=0,fpsT=0,fps=0;
function toggleHud(on:boolean){if(on&&!hud){hud=document.createElement('div');hud.id='dbg';
    hud.style.cssText='position:fixed;left:12px;bottom:12px;z-index:9;font:12px/1.35 ui-monospace,monospace;color:#fff;background:rgba(30,40,52,.78);padding:6px 8px;border-radius:4px;pointer-events:none;white-space:pre';
    document.body.appendChild(hud);}else if(!on&&hud){hud.remove();hud=null;}}
toggleHud(__DEBUG_HUD__||/(^|[#&])debug\b/.test(location.hash));
addEventListener('keydown',e=>{if(e.code==='F3'){e.preventDefault();toggleHud(!hud);}});
function hudTick(now:number){fpsN++;if(now-fpsT>=500){fps=fpsN*1000/(now-fpsT);fpsN=0;fpsT=now;
  if(hud)hud.textContent=`${app.renderer==='gl'?'WebGL2':'CPU'} · ${app.mode==='map'?'map':'first person'}\n${fps.toFixed(0)} fps · ${rt.toFixed(1)} ms JS · ${W}×${H} px\nG switches renderer · F3 hides this`;}}
addEventListener('keydown',e=>{if(e.code==='KeyG'&&!e.repeat&&!(e.target as HTMLElement).closest('input,textarea'))setRenderer(app.renderer==='gl'?'cpu':'gl');});
/** draws the current view with the active renderer */
function draw(full=false){
  const useGL=app.renderer==='gl';
  if(glReady)showGL(useGL);
  if(app.mode==='map'){if(useGL)renderMapGL(W,H,S);else renderMap();}
  else{if(useGL)renderFPVGL(W,H,S,full);else renderFPV();}
}

/** a stretch of coast to start over: low land with sea to the north and higher ground inland */
function findStart(){for(let i=0;i<4000;i++){const a=i*2.39996,r=40+i*9,x=Math.cos(a)*r,y=Math.sin(a)*r;const h=height(x,y);if(h>.5&&h<3&&height(x,y-90)<-4&&height(x+60,y+40)>2)return[x,y];}return[0,0];}

let last=0,rt=0,frames=0,checked=false,dtAvg=1/60;
function frame(now:number){
  if(dbg.__pause){last=now;requestAnimationFrame(frame);return;}
  const dt=Math.min(.05,(now-(last||now))/1000);last=now;clock.time+=dt;hudTick(now);dtAvg=dtAvg*.95+dt*.05;
  if(app.mode==='map')updateMap(dt);else updateFPV(dt);
  pumpGen();const a=performance.now();draw();rt=rt*.9+(performance.now()-a)*.1;
  // after ~2 s, drop the internal resolution on slow devices: by script time for the software renderer,
  // by frame interval for WebGL2 (where the work happens on the graphics card)
  if(!checked&&!dbg.__noAuto&&++frames>120){checked=true;
    const slow=app.renderer==='gl'?dtAvg*1000:rt,limit=app.renderer==='gl'?24:18;
    if(slow>limit){scale.perf=Math.max(.35,(limit-5)/slow);resize();}}
  requestAnimationFrame(frame);
}

setTimeout(()=>{
  const st=findStart();MC.x=st[0];MC.y=st[1]+40;P.x=MC.x;P.y=MC.y;
  document.body.className='map';resize();showHint();
  draw();const total=Math.max(1,queue.length),pct=$('pct');
  const step=()=>{pumpGen();draw();const left=queue.length+inflight;pct.textContent=Math.round(100*(1-left/total))+'%';
    if(left)setTimeout(step,WORKERS.length?30:0);else{$('load').classList.add('gone');requestAnimationFrame(frame);}};
  step();
  // test/debug handle (used by tests/golden.py and the screenshot scripts)
  dbg.__realm={SEED,SHIPS,MC,P,cam,keys,chunks,enterFPV,enterMap,setCruise,setFly,pickMap,groundAt,probe,findSet,
    get mode(){return app.mode},get rt(){return rt},get S(){return S},get queue(){return queue.length+inflight},
    zoom(v:number){scale.zoom=v;applyZoom();},setTime(t:number){clock.time=t;},
    render(){draw(true);},setRenderer,get renderer(){return app.renderer},
    step(dt:number){clock.time+=dt;if(app.mode==='map')updateMap(dt);else updateFPV(dt);},gen:genChunk,height};
},30);
