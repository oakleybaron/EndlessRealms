// ui/placement.ts — founding (or moving) the settlement from the map view: a banner preview follows the
// pointer (or the last tap), the bar says whether the spot works, and "Plant banner" confirms.
import {foundingCheck,foundSettlement,canMove} from '../game/settlement';
import {game,onChange} from '../game/state';
import {MC} from '../render/mapcam';
import {app} from '../app/state';
import {say,setCruise} from './hud';
import {setTool,activeTool,bar,addHotkey} from './tool';
import type {Tool} from './tool';

export const placing={active:false,moving:false,ghost:null as [number,number]|null,ok:false,reason:'',locked:false};
const town=document.getElementById('town')!;
const touch=matchMedia('(pointer:coarse)').matches;

const bannerTool:Tool={
  tap(hit){if(hit){placing.ghost=[Math.floor(hit[0]),Math.floor(hit[1])];placing.locked=true;check();}},
  hover(hit){if(placing.locked||!hit)return;const g:[number,number]=[Math.floor(hit[0]),Math.floor(hit[1])];if(!placing.ghost||g[0]!==placing.ghost[0]||g[1]!==placing.ghost[1]){placing.ghost=g;check();}},
  key(e){if(e.code==='Enter'&&placing.ok&&placing.locked){plant();return true;}return false;},
  stop(){placing.active=false;placing.ghost=null;},
  tick(dt){if(app.mode!=='map'){setTool(null);return;}if((recheck+=dt)>.5){recheck=0;check();}},
};
let recheck=0;
export function startPlacing(moving:boolean){
  setTool(bannerTool);Object.assign(placing,{active:true,moving,ghost:null,ok:false,reason:'',locked:false});
  setCruise(false);document.getElementById('hint')!.classList.add('gone');render();
}
export function stopPlacing(){if(activeTool()===bannerTool)setTool(null);}
function check(){if(!placing.ghost)return;const v=foundingCheck(placing.ghost[0],placing.ghost[1]);placing.ok=v.ok;placing.reason=v.reason||'';render();}
function render(){
  const text=!placing.ghost?(touch?'Tap where your banner should stand.':'Point at where your banner should stand.')
    :!placing.ok?placing.reason:placing.locked?(placing.moving?'Move your banner here?':'Plant your banner here?'):'Click to choose this spot.';
  bar({text,ok:'Plant banner',okEnabled:!!(placing.ghost&&placing.ok&&placing.locked)},plant);
}
function plant(){
  if(!placing.ghost||!placing.ok)return;const moving=placing.moving,r=foundSettlement(placing.ghost[0],placing.ghost[1]);
  if(!r.ok){say(r.reason||'Can’t plant here');return;}
  setTool(null);say(moving?'Banner moved':'Settlement founded');
}
export function goToSettlement(){const s=game.settlement;if(!s)return;MC.x=s.cell[0]+.5;MC.y=s.cell[1]+.5;setCruise(false);}
function updateTown(){const s=game.settlement;town.setAttribute('aria-label',s?'Go to your settlement':'Found a settlement');town.title=s?'Go to your settlement (B)':'Found a settlement (B)';
  document.body.classList.toggle('settled',!!s);}
function townButton(){if(activeTool()===bannerTool){setTool(null);return;}if(!game.settlement)startPlacing(false);else{setTool(null);goToSettlement();say('Your settlement');}}
town.addEventListener('click',townButton);
addHotkey(e=>{if(e.code==='KeyB'&&!e.repeat&&app.mode==='map'){townButton();return true;}return false;});
onChange(updateTown);
export {canMove,updateTown};
