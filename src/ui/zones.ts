// ui/zones.ts — the zone brush in the close view: pick homes, farmland, work or erase, then drag one finger (or
// the mouse) to paint; two fingers still move the map. Unlocked by the Steward's Hall (game/zones.ts). The map
// overlay draws the zones (render/overlays.ts), strongly while this tool is out.
import {paintZone,zonesUnlocked,ZONES} from '../game/zones';
import type {ZoneKind} from '../game/zones';
import {game} from '../game/state';
import {app} from '../app/state';
import {say,setCruise} from './hud';
import {swoopClose,headingClose} from '../input/zoom';
import {setTool,activeTool,bar,addHotkey} from './tool';
import type {Tool} from './tool';

/** what the overlay reads: whether the brush is out, and where it is */
export const zoneBrush={on:false,kind:'homes' as ZoneKind|null,r:1.6,at:null as [number,number]|null};
const SIZES=[1.6,3.2],touch=matchMedia('(pointer:coarse)').matches;
const $=(id:string)=>document.getElementById(id)!;
const zb=$('zonebar'),sizeB=$('zoneSize'),btn=$('b-zones');

let last:[number,number]|null=null,painted=0;
function dab(x:number,y:number){painted+=paintZone(zoneBrush.kind,x,y,zoneBrush.r);}
/** paint along the stroke from the last point, every ~half a brush */
function stroke(hit:[number,number]){if(!last){dab(hit[0],hit[1]);last=hit;return;}
  const L=Math.hypot(hit[0]-last[0],hit[1]-last[1]),n=Math.max(1,Math.ceil(L/(zoneBrush.r*.5)));
  for(let i=1;i<=n;i++)dab(last[0]+(hit[0]-last[0])*i/n,last[1]+(hit[1]-last[1])*i/n);last=hit;}
function prompt(){const k=zoneBrush.kind,what=k?ZONES[k].name.toLowerCase():'erase';
  bar({text:(touch?`Drag to ${k?'paint '+what:'erase'} · two fingers move the map`:`Drag to ${k?'paint '+what:'erase'} · right-drag moves the map`),cancel:'Done'});}

const zoneTool:Tool={
  tap(hit){if(hit){last=null;stroke(hit);last=null;}},
  hover(hit){zoneBrush.at=hit;},
  paint(hit,phase){if(phase==='start'){last=null;painted=0;}if(hit){zoneBrush.at=hit;stroke(hit);}if(phase==='end'){last=null;}return true;},
  stop(){zoneBrush.on=false;zoneBrush.at=null;document.body.classList.remove('zoning');btn.setAttribute('aria-pressed','false');},
  tick(){if(app.mode!=='map'||!headingClose()||!zonesUnlocked())setTool(null);},
};
export function startZones(){
  if(!game.settlement||!zonesUnlocked()){say('Build a Steward’s Hall first');return;}
  swoopClose();setCruise(false);setTool(zoneTool);zoneBrush.on=true;document.body.classList.add('zoning');btn.setAttribute('aria-pressed','true');prompt();
}
function pick(k:ZoneKind|null){zoneBrush.kind=k;for(const b of zb.querySelectorAll<HTMLElement>('[data-zone]'))b.setAttribute('aria-pressed',String((b.dataset.zone||null)===k));if(activeTool()===zoneTool)prompt();}
for(const b of zb.querySelectorAll<HTMLElement>('[data-zone]'))b.addEventListener('click',()=>pick((b.dataset.zone||null) as ZoneKind|null));
sizeB.addEventListener('click',()=>{zoneBrush.r=zoneBrush.r===SIZES[0]?SIZES[1]:SIZES[0];sizeB.textContent=`Brush: ${zoneBrush.r===SIZES[0]?'small':'large'}`;});
btn.addEventListener('click',()=>{if(activeTool()===zoneTool){setTool(null);return;}startZones();});
addHotkey(e=>{if(e.code==='KeyZ'&&!e.repeat&&app.mode==='map'&&game.settlement){if(activeTool()===zoneTool)setTool(null);else startZones();return true;}return false;});
