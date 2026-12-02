// app/modes.js — Switching between the map and first-person views. The map mode comes back in whichever of its
// cameras (overview or close view) was showing.
import {app} from './state';
import {P,fpvCtl,updateFPV} from '../game/player';
import {groundAt} from '../world/stream';
import {snapClose} from '../render/closecam';
import {clearPointers} from '../input/input';
import {resize} from '../render/cpu/display';
import {MC} from '../render/mapcam';
import {flyBtn,setCruise,showHint,showJoy} from '../ui/hud';

export function enterFPV(x,y,drop){
  app.mode='fpv';document.body.classList.replace('map','fpv');clearPointers(true);fpvCtl.joy=fpvCtl.look=null;showJoy();
  P.x=x;P.y=y;const g=groundAt(x,y);P.z=(g===null?0:g)+(drop?42:0);P.vz=0;P.fly=false;P.ground=!drop;P.yaw=MC.a-Math.PI/2;P.pitch=drop?-.22:0;P.placed=true;P.bob=0;P.bobA=0;
  flyBtn.setAttribute('aria-pressed','false');resize();updateFPV(0);showHint();
}
export function enterMap(){
  app.mode='map';document.body.classList.replace('fpv','map');clearPointers(false);fpvCtl.joy=fpvCtl.look=null;showJoy();
  try{if(document.pointerLockElement)document.exitPointerLock();}catch(_){}
  MC.x=P.x;MC.y=P.y;MC.a=P.yaw+Math.PI/2;if(app.close)snapClose();setCruise(false);resize();showHint();
}
