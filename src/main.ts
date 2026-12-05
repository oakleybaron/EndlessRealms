// main.ts — boot sequence and frame loop.
import {SEED,startWorld,urlSeed} from './app/world';
import {openSession,saveNow,tickCloud,whenConflict,store} from './app/storage';
import {currentView,applyView} from './app/session';
import {game,newGameState,takeDirty,changed} from './game/state';
import {applySave} from './game/save';
import {foundingCheck,foundSettlement} from './game/settlement';
import {updateTown,startPlacing,placing} from './ui/placement';
import {tickTool} from './ui/tool';
import {startBuilding,ghost} from './ui/build';
import './ui/menu';
import {say} from './ui/hud';
import './app/worldsync'; // keeps world edits in step with the game state (side-effect import: must stay bare)
import {placeBuilding,placementCheck,demolish,toggleRoad,tickConstruction,buildings} from './game/build';
import {tickSteward,wants,findPlot,stewardNote,STEWARD} from './game/steward';
import {tickStock} from './ui/stock';
import './ui/zones';
import {paintZone,zoneAt,zonesUnlocked} from './game/zones';
import * as economy from './game/economy';
import {puppetsOf,poseAt} from './world/people';
import {settlers} from './game/settlers';
import {app,clock} from './app/state';
import {height} from './world/terrain';
import {computeRegion,HY} from './world/hydro';
import {waterAt,waterDist,ensureRegions,stats as waterStats} from './world/water';
import {SHOWCASE,showcaseUI,go as goView,pickView as pickShowcaseView} from './app/showcase';
import {nearSettlements,roadsNear} from './world/settlements';
import {drawnNear,networkNear,MAX_BRIDGE} from './world/roads';
import {probe,findSet,genChunk} from './world/generator';
import {chunks,queue,inflight,WORKERS,pumpGen} from './world/stream';
import {buildClouds} from './render/cpu/clouds';
import {resize,scale,S} from './render/cpu/display';
import {renderMap} from './render/cpu/map';
import {pickMap,MC,projectMap} from './render/mapcam';
import {topAt,groundAt,walkAt,wadeAt} from './world/stream';
import {renderFPV,reflStats} from './render/cpu/fpv';
import {updateMap} from './input/mapControls';
import {P,updateFPV} from './game/player';
import {cam,perspFrame,projectPersp} from './render/perspcam';
import {close,placeClose} from './render/closecam';
import {zoom,initZoom,setZoomNow,swoopClose,closeAt} from './input/zoom';
import {pickView} from './input/input';
import {closeOverlay} from './render/overlays';
import {SHIPS} from './game/ships';
import {keepInLap,POLE_LIMIT} from './app/lap';
import {atlas,drawAtlas,openAtlas,closeAtlas,atlasAvailable,atlasDebug,zoomTo as atlasZoom} from './ui/atlas';
import {zoomHooks} from './input/zoom';
import {worldRealms} from './world/kingdoms';
import {world,GLOBE,wrapX} from './world/shape';
import {tickDay,daytime,hoursNow} from './world/daytime';
import {tickWeather,weather} from './world/weather';
import {keys} from './input/input';
import {$,showHint,setCruise,setFly} from './ui/hud';
import {enterFPV,enterMap} from './app/modes';
import {initGL,showGL} from './render/gl/core';
import {initMapGL,renderMapGL} from './render/gl/mapgl';
import {renderFPVGL,bldStats} from './render/gl/fpvgl';
import {W,H} from './render/cpu/display';
import {updateCombat,spawnPack,creatures,fight} from './game/combat';
import {tickLairs} from './game/lairlife';
import {tickLookouts} from './game/lookouts';
import {tickQuests,quests} from './game/quests';
import {journal} from './game/journal';
import {tickSorcery,sorcery,tickBolts,bolts,cast} from './game/sorcery';
import {tickSpells,spellShown} from './render/spells';
import {keepersOf,talkableNear,aboutNear} from './game/folk';
import {yardOf} from './world/yards';
import {book} from './game/talk';
import {tickHorse,travel} from './game/horse';
import {tickPace} from './game/ground';
import {initTravelUI,travelTick} from './ui/travel';
import {initCompass,compassTick} from './ui/compass';
import {tickAmbience} from './audio/ambience';
import {tickEvents,ev,force,eligible,whereNow,eventDo,EVENTS,history as eventHistory} from './game/events';
import {roadRoute} from './game/journey';
import './game/market';
import './game/rest';
import {hero} from './game/hero';
import {containers,rolled,addContainer} from './game/loot';
import {lairsNear,lairLayout} from './world/lairs';
import {lookoutsNear,lookoutLayout} from './world/lookouts';
import {lore} from './game/lore';
import {initHeroUI,heroTick} from './ui/hero';
import {initLairUI} from './ui/lairs';
import {pollPad} from './input/gamepad';
import {tickFx,feel,cameraNudge,clearFx} from './render/fx';
import {art} from './render/artrules';
import {tickSpray,sprayShown} from './render/spray';
import {warmStep} from './render/warm';
import {initSound,soundState} from './audio/sound';

/** Debug flags read by the loop (set by tests): __pause freezes updates, __noAuto keeps the resolution fixed. */
const dbg=window as unknown as {__pause?:boolean,__noAuto?:boolean,__realm?:unknown};

// renderer: WebGL2 by default; the software renderer is the fallback when WebGL2 is missing or fails to start.
// #cpu / #gl in the URL force one; G switches at runtime (debugging and comparisons).
let glReady=false;
function setRenderer(r:string){
  if(r==='gl'&&!glReady){try{glReady=initGL();if(glReady)initMapGL();}catch(e){console.error(e);glReady=false;}}
  app.renderer=r==='gl'&&glReady?'gl':'cpu';
}
/** build-time defaults (see build.mjs --gl-test) */
declare const __DEFAULT_RENDERER__:string, __DEBUG_HUD__:boolean, __SHOWCASE__:boolean, __ADVENTURE__:boolean;
const wantRenderer=/(^|[#&])gl\b/.test(location.hash)?'gl':/(^|[#&])cpu\b/.test(location.hash)?'cpu':__DEFAULT_RENDERER__;

// frame-time overlay (F3, #debug, or always on in the GL test build)
let hud:HTMLElement|null=null,fpsN=0,fpsT=0,fps=0;
function toggleHud(on:boolean){if(on&&!hud){hud=document.createElement('div');hud.id='dbg';
    hud.style.cssText='position:fixed;left:12px;bottom:12px;z-index:9;font:12px/1.35 ui-monospace,monospace;color:#fff;background:rgba(30,40,52,.78);padding:6px 8px;border-radius:4px;pointer-events:none;white-space:pre';
    document.body.appendChild(hud);}else if(!on&&hud){hud.remove();hud=null;}}
toggleHud(__DEBUG_HUD__||/(^|[#&])debug\b/.test(location.hash));
addEventListener('keydown',e=>{if(e.code==='F3'){e.preventDefault();toggleHud(!hud);}});
function hudTick(now:number){fpsN++;if(now-fpsT>=500){fps=fpsN*1000/(now-fpsT);fpsN=0;fpsT=now;
  if(hud)hud.textContent=`${app.renderer==='gl'?'WebGL2':'CPU'} · ${app.mode==='fpv'?'first person':app.close?'close view':'map'}\n${fps.toFixed(0)} fps · ${rt.toFixed(1)} ms JS · ${W}×${H} px\nG switches renderer · F3 hides this`;}}
addEventListener('keydown',e=>{if(e.code==='KeyG'&&!e.repeat&&!(e.target as HTMLElement).closest('input,textarea'))setRenderer(app.renderer==='gl'?'cpu':'gl');});
/** draws the current view with the active renderer */
function draw(full=false){
  const useGL=app.renderer==='gl';
  if(glReady)showGL(useGL);
  if(app.mode==='map'&&!app.close){if(useGL)renderMapGL(W,H,S);else renderMap();return;}
  // perspective: first person, or the map's close view (placed over the map focus, with the map overlays)
  let overlay:number[]|null=null;
  if(app.mode==='map'){placeClose(W,H);perspFrame(W,H);overlay=closeOverlay(W,H);}
  if(useGL)renderFPVGL(W,H,S,full,overlay);else renderFPV(overlay);
}

/** a stretch of coast to start over: low land with sea to the north and higher ground inland */
/** where a new game starts: a low coast with the sea to the north and land behind it (the opening view looks out to
 *  sea), searched outward from the world's origin. On a round world only in the temperate band (never in the polar
 *  ice), round the world if need be; failing a coast, the first low dry land. */
function findStart():[number,number]{
  const yMax=world.shape==='globe'?GLOBE.Y*.55:Infinity;let land:[number,number]|null=null;
  for(let i=0;i<16000;i++){const a=i*2.39996,r=40+i*4,x=Math.cos(a)*r,y=Math.sin(a)*r;if(Math.abs(y)>yMax)continue;const h=height(x,y);
    if(h>.5&&h<3&&height(x,y-90)<-4&&height(x+60,y+40)>2)return[wrapX(x),y];
    if(!land&&h>2&&h<12)land=[wrapX(x),y];}
  return land??[0,0];}

/** the game rules' clock: the economy, building sites, the steward */
function tickRules(dt:number){economy.tickEconomy(dt);tickConstruction(dt);tickSteward(dt);}
let last=0,rt=0,frames=0,checked=false,dtAvg=1/60;
function frame(now:number){
  if(dbg.__pause){last=now;requestAnimationFrame(frame);return;}
  const dt=Math.min(.05,(now-(last||now))/1000);last=now;clock.time+=dt;tickDay(dt);tickWeather(P.x,P.y,hoursNow(),dt);hudTick(now);dtAvg=dtAvg*.95+dt*.05;
  if(__ADVENTURE__)pollPad(dt);
  keepInLap();if(__ADVENTURE__)adventureFrame(dt,false);else if(app.mode==='map')updateMap(dt);else updateFPV(dt);
  if(__SHOWCASE__&&art.rules&&app.mode==='fpv')tickSpray(dt);
  if(__ADVENTURE__){heroTick(dt);warmStep();}
  game.playTime+=dt;tickRules(dt);tickTool(dt);tickStock(dt);autosave(dt);
  pumpGen();const a=performance.now();
  // the fight's camera shake and a finisher's push forward (render/fx.ts), only for the drawing
  const nudge=__ADVENTURE__&&app.mode==='fpv'?cameraNudge(clock.time):null,nx=nudge?Math.cos(P.yaw)*nudge.fwd:0,ny=nudge?Math.sin(P.yaw)*nudge.fwd:0;
  if(nudge){P.yaw+=nudge.yaw;P.pitch+=nudge.pitch;P.x+=nx;P.y+=ny;}
  if(atlas.open)drawAtlas();else draw();rt=rt*.9+(performance.now()-a)*.1;
  if(nudge){P.yaw-=nudge.yaw;P.pitch-=nudge.pitch;P.x-=nx;P.y-=ny;}
  if(__ADVENTURE__){if(!dbg.__noAuto)qualityTiers(dt,app.renderer==='gl'?dt*1000:rt);requestAnimationFrame(frame);return;}
  // after ~2 s, drop the internal resolution on slow devices: by script time for the software renderer,
  // by frame interval for WebGL2 (where the work happens on the graphics card)
  if(!checked&&!dbg.__noAuto&&++frames>120){checked=true;
    const slow=app.renderer==='gl'?dtAvg*1000:rt,limit=app.renderer==='gl'?24:18;
    if(slow>limit){scale.perf=Math.max(.35,(limit-5)/slow);resize();}}
  requestAnimationFrame(frame);
}

/** the adventure's part of a frame (showcase): the controller, then in first person you and the fight. The fight steps
 *  at a fixed rate (FIGHT_STEP; the creatures are drawn between steps, render/fx.ts feel.alpha), so it plays the
 *  same at 30, 60 or 120 frames a second; hit-stop holds you and the fight a few frames. fixed: tests step it by hand */
const FIGHT_STEP=1/60;let fightAcc=0;
let ambWarned=false;
function adventureFrame(dt:number,fixed:boolean){
  pollPad(dt);travelTick(dt);if(app.mode==='map'){updateMap(dt);return;}
  const held=feel.stop>0;tickFx(dt);tickPace(clock.time);if(!held)updateFPV(dt);tickHorse();
  if(fixed||!held){tickBolts(dt,clock.time);tickSpells(dt);} // (witchfire in flight: game/sorcery.ts, render/spells.ts)
  if(fixed){updateCombat(dt,clock.time);feel.alpha=1;}
  else if(!held){fightAcc=Math.min(fightAcc+dt,.1);while(fightAcc>=FIGHT_STEP){fightAcc-=FIGHT_STEP;updateCombat(FIGHT_STEP,clock.time);}feel.alpha=fightAcc/FIGHT_STEP;}
  tickLairs(clock.time);tickLookouts();tickQuests(clock.time);tickSorcery();compassTick(clock.time);try{tickAmbience(dt);}catch(e){if(!ambWarned){ambWarned=true;console.warn('ambience',e);}}tickEvents(dt); // (sound must never stop the game)
}
/** three quality tiers, chosen as you play (adventure build): high, medium, low: the internal resolution and how many
 *  sparks a hit throws. Down a tier after 3 s over the frame budget, up after 12 s well under it */
const TIERS=[{perf:1,density:1},{perf:.75,density:.6},{perf:.55,density:.3}];let tier=0,overT=0,underT=0;
function qualityTiers(dt:number,ms:number){
  const limit=app.renderer==='gl'?24:18;
  if(ms>limit){overT+=dt;underT=0;}else if(ms<limit*.55){underT+=dt;overT=0;}else{overT=Math.max(0,overT-dt);underT=0;}
  const set=(t:number)=>{tier=t;overT=underT=0;scale.perf=TIERS[t].perf;feel.density=TIERS[t].density;resize();};
  if(overT>3&&tier<2)set(tier+1);else if(underT>12&&tier>0)set(tier-1);
}

// autosave: every 5 s when anything changed (game state, or where you are), and when the page is hidden
let saveT=0,lastView='';
function autosave(dt:number){
  tickCloud();if((saveT+=dt)<5)return;saveT=0;
  const v=currentView(),key=JSON.stringify(v);if(!takeDirty()&&key===lastView)return;lastView=key;saveNow(v);
}
addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveNow(currentView(),true);});
addEventListener('pagehide',()=>saveNow(currentView(),true));
whenConflict(()=>say('Saved on another device — reload to continue there'));

async function boot(){
  // 1. which realm: the newest save (this browser or your account), a #seed=N visit, or a new world
  $('pct').textContent='';
  // the showcase build opens its own world as a visit (app/showcase.ts): nothing is saved, no realm menu
  const session=__SHOWCASE__?{seed:SHOWCASE.seed,save:null,shape:'globe' as const}:await openSession(urlSeed());
  if(__SHOWCASE__){store.where='none';$('menuBtn').style.display='none';}
  startWorld(session.seed,session.shape);
  Object.assign(game,newGameState(session.seed));
  if(session.save)applySave(session.save);
  if(__ADVENTURE__){initHeroUI();initLairUI();initTravelUI();initCompass();initSound();}
  changed('loaded'); // UI picks up the loaded state; also syncs the world edits // the player's buildings and roads, before any chunk is generated
  buildClouds();setRenderer(wantRenderer);atlasAvailable();zoomHooks.farther=openAtlas;
  // 2. where to start: the saved view, else above a stretch of coast
  const fresh=!session.save||(!session.save.state.settlement&&!session.save.view.player.placed&&session.save.view.camera.x===0&&session.save.view.camera.y===0);
  if(!fresh)applyView(session.save!.view);
  else if(__SHOWCASE__){MC.x=SHOWCASE.views[0].x;MC.y=SHOWCASE.views[0].y;P.x=MC.x;P.y=MC.y;}
  else{const st=findStart();MC.x=st[0];MC.y=st[1]+40;P.x=MC.x;P.y=MC.y;}
  document.body.classList.remove('fpv');document.body.classList.add('map');resize();
  initZoom(fresh?0:session.save!.view.camera.close||0);
  lastView=JSON.stringify(currentView());updateTown();showHint();
  draw();const total=Math.max(1,queue.length),pct=$('pct');
  const step=()=>{pumpGen();draw();const left=queue.length+inflight;pct.textContent=Math.round(100*(1-left/total))+'%';
    if(left)setTimeout(step,WORKERS.length?30:0);else{$('load').classList.add('gone');requestAnimationFrame(frame);if(__SHOWCASE__)showcaseUI($('hint'));}};
  step();
  // test/debug handle (used by tests/golden.py and the screenshot scripts)
  dbg.__realm={get SEED(){return SEED},daytime,weather,get shape(){return world.shape},GLOBE,SHIPS,MC,P,cam,keys,chunks,enterFPV,enterMap,setCruise,setFly,pickMap,groundAt,walkAt,wadeAt,probe,findSet,
    get mode(){return app.mode},get rt(){return rt},get S(){return S},get queue(){return queue.length+inflight},
    zoom(v:number){setZoomNow(Math.min(v,scale.max));},setTime(t:number){clock.time=t;},
    /** the close view: distance from the focus (0 = overview), or put the zoom there now (d) */
    get close(){return app.close?close.d:0},closeAt,zoomState:zoom,swoopClose,pickView,
    render(){draw(true);},setRenderer,get renderer(){return app.renderer},
    step(dt:number){clock.time+=dt;keepInLap();if(__ADVENTURE__)adventureFrame(dt,true);else if(app.mode==='map')updateMap(dt);else updateFPV(dt);if(__SHOWCASE__&&art.rules&&app.mode==='fpv')tickSpray(dt);},
    get quality(){return{tier,...TIERS[tier]};},get sound(){return soundState();},feel,
    /** the adventurer (game/hero.ts, game/combat.ts; showcase only for now) */
    adventure:{get hero(){return hero()},creatures,fight,spawnPack,containers,rolled,addContainer,lairsNear,lairLayout,lookoutsNear,lookoutLayout,get lore(){return lore();},get travel(){return travel();},get quests(){return quests();},get journal(){return journal();},get sorcery(){return sorcery();},bolts,cast:(p:'bolt'|'ward'|'sight')=>cast(p,clock.time),spells:()=>spellShown(clock.time).length,keepersOf,talkableNear,aboutNear,yardOf,roadRoute,events:{force,active:()=>ev.active&&{id:ev.active.tpl.id,folk:ev.active.folk.map(f=>({name:f.name,x:f.x,y:f.y,act:f.act})),creatures:ev.active.creatures.length,lights:ev.active.lights.length,props:ev.active.props.length},eligible:()=>eligible(whereNow()).map(t=>t.id),where:()=>whereNow().setting,history:eventHistory,do:(n:string)=>eventDo(n),EVENTS},talkProblems:()=>book().problems},gen:genChunk,height,
    /** the water simulation (tests/water.py) */
    water:{computeRegion,HY,waterAt,waterDist,ensureRegions,stats:waterStats,landHeight:height},
    /** showcase views (app/showcase.ts) */
    showcase:{views:SHOWCASE.views,go:goView,pick:(n:string)=>pickShowcaseView(n),art,get spray(){return sprayShown().length;}},
    /** settlements and their plans (tests/towns.py) */
    settlements:{near:nearSettlements,roads:roadsNear},
    /** the roads as drawn, with their ways round water (world/roads.ts; tests/roads.py) */
    roads:{drawn:drawnNear,network:networkNear,MAX_BRIDGE},
    /** the software view's last reflections (render/cpu/fpv.js) */
    reflStats,bldStats,
    /** round worlds (world/shape.ts, app/lap.ts; tests/globe.py) */
    keepInLap,POLE_LIMIT,
    /** the atlas (ui/atlas.ts; tests/globe.py) */
    atlas:{state:atlas,open:openAtlas,close:closeAtlas,zoom:atlasZoom,draw:drawAtlas,debug:atlasDebug},kingdoms:worldRealms,
    game,store,foundingCheck,foundSettlement,startPlacing,placing,currentView,changed,
    placeBuilding,placementCheck,demolish,toggleRoad,buildings,tickConstruction,startBuilding,ghost,
    /** the economy, zones and steward (tests/economy.py); run(s) plays the rules forward s seconds in 1 s steps */
    economy,zones:{paint:paintZone,at:zoneAt,unlocked:zonesUnlocked},steward:{wants,findPlot,note:stewardNote,STEWARD},
    run(s:number){for(let i=0;i<s;i++)tickRules(1);},
    /** people as puppets (world/people.ts, game/settlers.ts; tests/towns.py, tests/economy.py) */
    people:{puppetsOf,poseAt,settlers},
    /** CSS pixel position of a world point in the map view, overview or close (tests) */
    screenOf(x:number,y:number){const k=S/(devicePixelRatio||1);
      if(app.close){const p=projectPersp(x,y,Math.max(0,groundAt(x,y)??0));return p?[p[0]*k,p[1]*k]:null;}
      const[sx,sy]=projectMap(x,y,Math.max(0,topAt(x,y)??0));return[(sx+.5)*k,(sy+.5)*k];}};
}
setTimeout(boot,30);
