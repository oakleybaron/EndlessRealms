// ui/hud.js — Hint, toast and button state.
import {app} from '../app/state';
import {P,fpvCtl} from '../game/player';
import {mapCtl} from '../input/mapControls';
import {touchy} from '../render/cpu/display';

export const $=id=>document.getElementById(id);
export const hint=$('hint'),toast=$('toast'),cruiseBtn=$('cruise'),flyBtn=$('fly'),joyEl=$('joy'),knob=joyEl.firstElementChild;
const HINTS={map:touchy?'<b>Tap the land</b> to drop in · <b>drag</b> to fly · <b>pinch</b> to zoom · <b>twist</b> to rotate · <b>⚑</b> plant your banner':'<b>Click the land</b> to drop in · <b>drag</b> or <b>WASD</b> to fly · <b>scroll</b> zoom · <b>Q / E</b> rotate · <b>B</b> plant your banner',
  fpv:touchy?'<b>Left thumb</b> walks · <b>right thumb</b> looks · <b>✈</b> fly · <b>map</b> to go back up':'<b>Click</b> to look · <b>WASD</b> walk · <b>Shift</b> run · <b>Space</b> jump · <b>double-tap Space</b> fly · <b>M</b> map'};
let hintT=0;export function showHint(){hint.innerHTML=HINTS[app.mode];hint.classList.remove('gone');clearTimeout(hintT);hintT=setTimeout(()=>hint.classList.add('gone'),7000);}
let toastT=0;export function say(t){toast.textContent=t;toast.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>toast.classList.remove('on'),1200);}
export function setCruise(on){mapCtl.cruise=on;cruiseBtn.setAttribute('aria-pressed',on?'true':'false');}
export function setFly(on){P.fly=on;P.vz=on?2.5:0;flyBtn.setAttribute('aria-pressed',on?'true':'false');say(on?'Flying':'Walking');}
export function showJoy(){if(fpvCtl.joy){joyEl.style.display='block';joyEl.style.left=fpvCtl.joy.x0+'px';joyEl.style.top=fpvCtl.joy.y0+'px';let dx=fpvCtl.joy.x-fpvCtl.joy.x0,dy=fpvCtl.joy.y-fpvCtl.joy.y0;const l=Math.hypot(dx,dy);if(l>40){dx*=40/l;dy*=40/l;}knob.style.transform=`translate(${dx}px,${dy}px)`;}else joyEl.style.display='none';}
