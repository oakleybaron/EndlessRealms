// ui/placement.ts — founding (or moving) the settlement from the map view: a banner preview follows the
// pointer (or the last tap), the bar at the bottom says whether the spot works, and "Plant banner" confirms.
import {foundingCheck,foundSettlement,canMove} from '../game/settlement';
import {game,onChange} from '../game/state';
import {mapHooks} from '../input/input';
import {MC} from '../render/mapcam';
import {app} from '../app/state';
import {say,setCruise} from './hud';

export const placing={active:false,moving:false,ghost:null as [number,number]|null,ok:false,reason:'',locked:false};
const $=(id:string)=>document.getElementById(id)!;
const bar=$('placebar'),txt=$('placeTxt'),okBtn=$('placeOk') as HTMLButtonElement,town=$('town');
const touch=matchMedia('(pointer:coarse)').matches;

export function startPlacing(moving:boolean){
  Object.assign(placing,{active:true,moving,ghost:null,ok:false,reason:'',locked:false});
  setCruise(false);bar.hidden=false;document.getElementById('hint')!.classList.add('gone');render();
}
export function stopPlacing(){placing.active=false;placing.ghost=null;bar.hidden=true;}
function check(){if(!placing.ghost)return;const v=foundingCheck(placing.ghost[0],placing.ghost[1]);placing.ok=v.ok;placing.reason=v.reason||'';render();}
function render(){
  okBtn.disabled=!(placing.ghost&&placing.ok&&placing.locked);
  txt.textContent=!placing.ghost?(touch?'Tap where your banner should stand.':'Point at where your banner should stand.')
    :!placing.ok?placing.reason:placing.locked?(placing.moving?'Move your banner here?':'Plant your banner here?'):'Click to choose this spot.';
}
function plant(){
  if(!placing.ghost||!placing.ok)return;const moving=placing.moving,r=foundSettlement(placing.ghost[0],placing.ghost[1]);
  if(!r.ok){say(r.reason||'Can’t plant here');return;}
  stopPlacing();say(moving?'Banner moved':'Settlement founded');
}
export function goToSettlement(){const s=game.settlement;if(!s)return;MC.x=s.cell[0]+.5;MC.y=s.cell[1]+.5;setCruise(false);}
function updateTown(){const s=game.settlement;town.setAttribute('aria-label',s?'Go to your settlement':'Found a settlement');town.title=s?'Go to your settlement (B)':'Found a settlement (B)';}

mapHooks.tap=(hit:[number,number]|null)=>{if(!placing.active)return false;if(hit){placing.ghost=[Math.floor(hit[0]),Math.floor(hit[1])];placing.locked=true;check();}return true;};
mapHooks.hover=(hit:[number,number]|null)=>{if(!placing.active||placing.locked||!hit)return;const g:[number,number]=[Math.floor(hit[0]),Math.floor(hit[1])];
  if(!placing.ghost||g[0]!==placing.ghost[0]||g[1]!==placing.ghost[1]){placing.ghost=g;check();}};
mapHooks.key=(e:KeyboardEvent)=>{
  if((e.target as HTMLElement).closest?.('input'))return true;
  if(placing.active&&e.code==='Escape'){stopPlacing();return true;}
  if(placing.active&&e.code==='Enter'&&!okBtn.disabled){plant();return true;}
  if(e.code==='KeyB'&&!e.repeat&&app.mode==='map'){townButton();return true;}
  return false;};
function townButton(){if(placing.active){stopPlacing();return;}if(!game.settlement)startPlacing(false);else{goToSettlement();say('Your settlement');}}
town.addEventListener('click',townButton);
okBtn.addEventListener('click',plant);
$('placeNo').addEventListener('click',stopPlacing);
onChange(updateTown);
/** called every frame: re-check the chosen spot while chunks around it are still loading */
let recheck=0;
export function tickPlacement(dt:number){if(!placing.active)return;if(app.mode!=='map'){stopPlacing();return;}if((recheck+=dt)>.5){recheck=0;check();}}
export {canMove,updateTown};
