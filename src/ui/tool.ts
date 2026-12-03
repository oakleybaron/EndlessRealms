// ui/tool.ts — one map tool at a time (banner placement, building placement, roads, demolish). The active tool
// gets the map's taps, pointer hovers and keys; the shared bar at the bottom shows its prompt and buttons.
import {mapHooks} from '../input/input';

export interface Tool { tap(hit:[number,number]|null):void; hover?(hit:[number,number]|null):void; key?(e:KeyboardEvent):boolean; stop():void; tick?(dt:number):void;
  /** a tool that paints takes one-finger (left-button) drags: start, move, end; true to take the drag */
  paint?(hit:[number,number]|null,phase:'start'|'move'|'end'):boolean }
let active:Tool|null=null;
export const activeTool=()=>active;
export function setTool(t:Tool|null){const prev=active;active=t;if(prev&&prev!==t)prev.stop();if(!t)bar(null);}
const hotkeys:((e:KeyboardEvent)=>boolean)[]=[];
/** global map shortcuts (B for the banner, 1–5 for buildings…), tried when the active tool doesn't take the key */
export function addHotkey(f:(e:KeyboardEvent)=>boolean){hotkeys.push(f);}

mapHooks.tap=(hit:[number,number]|null)=>{if(!active)return false;active.tap(hit);return true;};
mapHooks.hover=(hit:[number,number]|null)=>{active?.hover?.(hit);};
mapHooks.paint=(hit:[number,number]|null,phase:'start'|'move'|'end')=>!!active?.paint?.(hit,phase);
mapHooks.key=(e:KeyboardEvent)=>{
  if((e.target as HTMLElement).closest?.('input'))return true;
  if(active?.key?.(e))return true;
  if(active&&e.code==='Escape'){setTool(null);return true;}
  for(const h of hotkeys)if(h(e))return true;
  return false;
};

// ── the shared prompt bar
const $=(id:string)=>document.getElementById(id)!;
const barEl=$('placebar'),txt=$('placeTxt'),okB=$('placeOk') as HTMLButtonElement,rotB=$('placeRot') as HTMLButtonElement,noB=$('placeNo') as HTMLButtonElement;
let onOk:(()=>void)|null=null,onRot:(()=>void)|null=null;
export interface BarSpec { text:string; ok?:string; okEnabled?:boolean; danger?:boolean; rotate?:boolean; cancel?:string }
/** show (or hide with null) the prompt bar */
export function bar(spec:BarSpec|null,ok?:()=>void,rot?:()=>void){
  if(!spec){barEl.hidden=true;return;}
  barEl.hidden=false;txt.textContent=spec.text;
  okB.hidden=!spec.ok;okB.textContent=spec.ok||'';okB.disabled=!spec.okEnabled;okB.classList.toggle('danger',!!spec.danger);
  rotB.hidden=!spec.rotate;noB.textContent=spec.cancel||'Cancel';onOk=ok||null;onRot=rot||null;
}
okB.addEventListener('click',()=>{if(!okB.disabled)onOk?.();});
rotB.addEventListener('click',()=>onRot?.());
noB.addEventListener('click',()=>setTool(null));
export function tickTool(dt:number){active?.tick?.(dt);}
