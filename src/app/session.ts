// app/session.ts — the player's current view as stored in saves, and applying a save's view on start.
import {app} from './state';
import {P} from '../game/player';
import {MC} from '../render/mapcam';
import {scale} from '../render/cpu/display';
import type {SaveFile} from '../game/save';

export function currentView():SaveFile['view']{
  const r=(v:number)=>Math.round(v*100)/100;
  return{mode:app.mode==='fpv'?'fpv':'map',player:{x:r(P.x),y:r(P.y),z:r(P.z),yaw:r(P.yaw),placed:P.placed},camera:{x:r(MC.x),y:r(MC.y),a:r(MC.a),zoom:r(scale.zoom)}};
}
export function applyView(v:SaveFile['view']){
  Object.assign(P,{x:v.player.x,y:v.player.y,z:v.player.z,yaw:v.player.yaw,placed:v.player.placed});
  Object.assign(MC,{x:v.camera.x,y:v.camera.y,a:v.camera.a});if(v.camera.zoom)scale.zoom=v.camera.zoom;
}
