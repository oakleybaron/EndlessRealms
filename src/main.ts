// main.ts — boot sequence and frame loop.
import {SEED} from './app/world'; // must stay first: seeds the world generator and starts the workers
import {app,clock} from './app/state';
import {height} from './world/terrain';
import {probe,findSet,genChunk} from './world/generator';
import {chunks,queue,inflight,WORKERS,pumpGen} from './world/stream';
import {buildClouds} from './render/cpu/clouds';
import {resize,scale,applyZoom,S} from './render/cpu/display';
import {renderMap,pickMap,MC} from './render/cpu/map';
import {renderFPV} from './render/cpu/fpv';
import {updateMap} from './input/mapControls';
import {P,cam,updateFPV,groundAt} from './game/player';
import {SHIPS} from './game/ships';
import {keys} from './input/input';
import {$,showHint,setCruise,setFly} from './ui/hud';
import {enterFPV,enterMap} from './app/modes';

/** Debug flags read by the loop (set by tests): __pause freezes updates, __noAuto keeps the resolution fixed. */
const dbg=window as unknown as {__pause?:boolean,__noAuto?:boolean,__realm?:unknown};

buildClouds();

/** a stretch of coast to start over: low land with sea to the north and higher ground inland */
function findStart(){for(let i=0;i<4000;i++){const a=i*2.39996,r=40+i*9,x=Math.cos(a)*r,y=Math.sin(a)*r;const h=height(x,y);if(h>.5&&h<3&&height(x,y-90)<-4&&height(x+60,y+40)>2)return[x,y];}return[0,0];}

let last=0,rt=0,frames=0,checked=false;
function frame(now:number){
  if(dbg.__pause){last=now;requestAnimationFrame(frame);return;}
  const dt=Math.min(.05,(now-(last||now))/1000);last=now;clock.time+=dt;
  if(app.mode==='map'){updateMap(dt);pumpGen();const a=performance.now();renderMap();rt=rt*.9+(performance.now()-a)*.1;}
  else{updateFPV(dt);pumpGen();const a=performance.now();renderFPV();rt=rt*.9+(performance.now()-a)*.1;}
  // after ~2 s, drop the internal resolution on slow devices
  if(!checked&&!dbg.__noAuto&&++frames>120){checked=true;if(rt>18){scale.perf=Math.max(.35,13/rt);resize();}}
  requestAnimationFrame(frame);
}

setTimeout(()=>{
  const st=findStart();MC.x=st[0];MC.y=st[1]+40;P.x=MC.x;P.y=MC.y;
  document.body.className='map';resize();showHint();
  renderMap();const total=Math.max(1,queue.length),pct=$('pct');
  const step=()=>{pumpGen();renderMap();const left=queue.length+inflight;pct.textContent=Math.round(100*(1-left/total))+'%';
    if(left)setTimeout(step,WORKERS.length?30:0);else{$('load').classList.add('gone');requestAnimationFrame(frame);}};
  step();
  // test/debug handle (used by tests/golden.py and the screenshot scripts)
  dbg.__realm={SEED,SHIPS,MC,P,cam,keys,chunks,enterFPV,enterMap,setCruise,setFly,pickMap,groundAt,probe,findSet,
    get mode(){return app.mode},get rt(){return rt},get S(){return S},get queue(){return queue.length+inflight},
    zoom(v:number){scale.zoom=v;applyZoom();},setTime(t:number){clock.time=t;},
    render(){if(app.mode==='map')renderMap();else renderFPV();},
    step(dt:number){clock.time+=dt;if(app.mode==='map')updateMap(dt);else updateFPV(dt);},gen:genChunk,height};
},30);
