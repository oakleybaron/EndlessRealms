// ui/build.ts — the build bar in the map view: place buildings (with rotation), lay roads by hand (manual road
// mode), and demolish. Building happens in the close view: picking a tool glides there (over the settlement if
// you're away from it), and zooming back out to the map overview puts the tool away. Uses the shared map tool
// system (ui/tool.ts); the overlay draws `ghost`.
import {BUILDING_TYPES,BUILD_ORDER} from '../game/buildingTypes';
import type {BuildingKey} from '../game/buildingTypes';
import {placementCheck,placeBuilding,footprint,demolish,buildingAt,toggleRoad,typeOf} from '../game/build';
import {landQuality,qualityWord,JOBS} from '../game/economy';
import type {Building} from '../game/build';
import {game,onChange,changed} from '../game/state';
import {app} from '../app/state';
import {say,setCruise} from './hud';
import {swoopClose,headingClose} from '../input/zoom';
import {setTool,activeTool,bar,addHotkey} from './tool';
import type {Tool} from './tool';

type Rect={x0:number,y0:number,x1:number,y1:number};
/** what the map overlay shows for the active build tool */
export const ghost={rect:null as Rect|null,ok:false,cell:null as [number,number]|null,sel:null as Rect|null,mode:'' as ''|'building'|'road'|'demolish'};
const touch=matchMedia('(pointer:coarse)').matches;
const $=(id:string)=>document.getElementById(id)!;

// ── placing a building
let key:BuildingKey='house',rot=0,center:[number,number]|null=null,locked=false,verdict:{ok:boolean,reason?:string}={ok:false};
const corner=():[number,number]=>{const t=BUILDING_TYPES[key],W=rot&1?t.d:t.w,D=rot&1?t.w:t.d;return[center![0]-Math.floor(W/2),center![1]-Math.floor(D/2)];};
function check(){if(!center){ghost.rect=null;render();return;}const c=corner();verdict=placementCheck(key,c,rot);ghost.rect=footprint(BUILDING_TYPES[key],c,rot);ghost.ok=verdict.ok;render();}
/** what the land promises a field, lumber camp or quarry here, e.g. " · good soil" */
const LAND:Partial<Record<BuildingKey,string>>={field:'soil',lumber:'timber',quarry:'stone'};
function landNote(){if(!center||!verdict.ok||!LAND[key])return'';const f=footprint(BUILDING_TYPES[key],corner(),rot);return` · ${qualityWord(landQuality(key,f.x0,f.y0,f.x1,f.y1))} ${LAND[key]}`;}
const costNote=(t:typeof BUILDING_TYPES[BuildingKey])=>` (${Object.entries(t.cost).map(([r,n])=>`${n} ${r}`).join(', ')}${JOBS[t.key]?`; ${JOBS[t.key]!.workers} worker${JOBS[t.key]!.workers>1?'s':''}`:''})`;
function render(){const t=BUILDING_TYPES[key],a=/^[aeiou]/i.test(t.name)?'an':'a';
  const text=!center?(touch?`Tap where the ${t.name.toLowerCase()} goes${costNote(t)}.`:`Point at where the ${t.name.toLowerCase()} goes${costNote(t)}.`)
    :!verdict.ok?verdict.reason!:locked?`Build ${a} ${t.name.toLowerCase()} here?${landNote()}`:`Click to choose this spot · R rotates${landNote()}`;
  bar({text,ok:'Build',okEnabled:!!(center&&verdict.ok&&locked),rotate:true},build,rotate);}
function rotate(){rot=(rot+1)&3;check();}
function build(){if(!center||!verdict.ok)return;const r=placeBuilding(key,corner(),rot);
  if(!r.ok){say(r.reason||'Can’t build here');return;}say(`${BUILDING_TYPES[key].name} going up`);locked=false;center=null;check();}
const buildTool:Tool={
  tap(hit){if(!hit)return;center=[Math.floor(hit[0]),Math.floor(hit[1])];locked=true;check();},
  hover(hit){if(locked||!hit)return;const c:[number,number]=[Math.floor(hit[0]),Math.floor(hit[1])];if(!center||c[0]!==center[0]||c[1]!==center[1]){center=c;check();}},
  key(e){if(e.code==='KeyR'&&!e.repeat){rotate();return true;}if(e.code==='Enter'){build();return true;}return false;},
  stop(){ghost.rect=null;ghost.mode='';pressed(null);},
  tick:closeOnly,
};
/** the build tools only work in the close view */
function closeOnly(){if(app.mode!=='map'||!headingClose())setTool(null);}
/** a build tool is starting: into the close view, cruise off */
function begin(){swoopClose();setCruise(false);}
export function startBuilding(k:BuildingKey){
  if(!game.settlement){say('Plant your banner first');return;}
  begin();key=k;center=null;locked=false;ghost.mode='building';setTool(buildTool);pressed(k);check();
}

// ── roads by hand
const roadTool:Tool={
  tap(hit){if(!hit)return;const r=toggleRoad(Math.floor(hit[0]),Math.floor(hit[1]));if(!r.ok)say(r.reason||'Can’t lay a road here');},
  hover(hit){ghost.cell=hit?[Math.floor(hit[0]),Math.floor(hit[1])]:null;},
  stop(){ghost.cell=null;ghost.mode='';pressed(null);},
  tick:closeOnly,
};
// ── demolish
let target:Building|null=null;
const demolishTool:Tool={
  tap(hit){if(!hit)return;target=buildingAt(Math.floor(hit[0]),Math.floor(hit[1]));ghost.sel=target?footprint(typeOf(target),target.cell,target.rot):null;showDemolish();},
  stop(){target=null;ghost.sel=null;ghost.mode='';pressed(null);},
  tick:closeOnly,
};
function showDemolish(){bar(target?{text:`Demolish this ${BUILDING_TYPES[target.type].name.toLowerCase()}?`,ok:'Demolish',okEnabled:true,danger:true}
  :{text:touch?'Tap one of your buildings.':'Click one of your buildings.'},()=>{if(target){demolish(target.id);say('Demolished');target=null;ghost.sel=null;showDemolish();}});}

// ── the bar
const buttons=new Map<string,HTMLElement>();
function pressed(k:string|null){for(const[n,b]of buttons)b.setAttribute('aria-pressed',String(n===k));}
for(const k of BUILD_ORDER){const b=$('b-'+k);buttons.set(k,b);b.addEventListener('click',()=>{if(activeTool()===buildTool&&key===k){setTool(null);return;}startBuilding(k);});}
buttons.set('road',$('b-road'));$('b-road').addEventListener('click',()=>{if(activeTool()===roadTool){setTool(null);return;}begin();ghost.mode='road';setTool(roadTool);pressed('road');
  bar({text:touch?'Tap squares to lay or lift road.':'Click squares to lay or lift road.',cancel:'Done'});});
buttons.set('demolish',$('b-demolish'));$('b-demolish').addEventListener('click',()=>{if(activeTool()===demolishTool){setTool(null);return;}begin();ghost.mode='demolish';setTool(demolishTool);pressed('demolish');showDemolish();});
addHotkey(e=>{if(app.mode!=='map'||!game.settlement||e.repeat)return false;const i=['Digit1','Digit2','Digit3','Digit4','Digit5','Digit6'].indexOf(e.code);
  if(i>=0){startBuilding(BUILD_ORDER[i]);return true;}return false;});
function roadMode(){document.body.classList.toggle('roads-manual',game.settings.roadMode==='manual');}
onChange(w=>{if(w==='settings'||w==='loaded')roadMode();});
export function setRoadMode(m:'auto'|'manual'){game.settings.roadMode=m;changed('settings');}
roadMode();
