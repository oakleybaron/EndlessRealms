// ui/menu.ts — the realm menu: seed, where the realm is saved, move settlement, export/import, new world.
import {game} from '../game/state';
import {canMove} from '../game/settlement';
import {makeSave,readSave,freshSave} from '../game/save';
import {store,exportSave,replaceSave,saveNow} from '../app/storage';
import {currentView} from '../app/session';
import {startPlacing} from './placement';
import {setRoadMode} from './build';
import {say} from './hud';
import {world} from '../world/shape';

const $=(id:string)=>document.getElementById(id)!;
const btn=$('menuBtn'),menu=$('menu'),box=$('newWorldBox'),file=$('importFile') as HTMLInputElement,seedIn=$('newSeed') as HTMLInputElement;
const ago=(t:number)=>{const s=(Date.now()-t)/1000;return s<10?'just now':s<60?`${Math.round(s)} s ago`:`${Math.round(s/60)} min ago`;};
function refresh(){
  $('seedTxt').textContent=String(game.seed);$('shapeTxt').textContent=world.shape==='globe'?'· round world':'· endless world';
  $('saveTxt').textContent=store.conflict?'This realm was saved on another device after you opened it. Reload to continue from there.'
    :store.where==='none'?`You’re visiting seed ${game.seed}. Nothing is saved — choose “New world” and enter this seed to keep it.`
    :(store.where==='cloud'?'Saved to your Claude account and this browser':'Saved in this browser')+(store.lastSaved?` · ${ago(store.lastSaved)}`:'');
  ($('moveTown') as HTMLButtonElement).disabled=!canMove();
  $('roadAuto').setAttribute('aria-pressed',String(game.settings.roadMode==='auto'));$('roadManual').setAttribute('aria-pressed',String(game.settings.roadMode==='manual'));($('exportSave') as HTMLButtonElement).disabled=store.where==='none';
}
function open(on:boolean){menu.hidden=!on;btn.setAttribute('aria-expanded',String(on));if(on){box.hidden=true;refresh();}}
btn.addEventListener('click',()=>open(!!menu.hidden));
setInterval(()=>{if(!menu.hidden)refresh();},1000);
$('seedCopy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(String(game.seed));say('Seed copied');}catch{say(`Seed ${game.seed}`);}});
$('moveTown').addEventListener('click',()=>{if(!canMove())return;open(false);startPlacing(true);});
$('roadAuto').addEventListener('click',()=>{setRoadMode('auto');refresh();say('Roads: automatic');});
$('roadManual').addEventListener('click',()=>{setRoadMode('manual');refresh();say('Roads: manual');});
$('exportSave').addEventListener('click',async()=>{await saveNow(currentView());if(!(await exportSave(currentView())))say('Export didn’t go through');});
$('importSave').addEventListener('click',()=>file.click());
file.addEventListener('change',async()=>{const f=file.files&&file.files[0];file.value='';if(!f)return;
  const{save,error}=readSave(await f.text());if(!save){say(error||'Couldn’t read that save');return;}
  await replaceSave(save);restart();});
$('newWorld').addEventListener('click',()=>{box.hidden=!box.hidden;if(!box.hidden){seedIn.value=store.where==='none'?String(game.seed):'';seedIn.focus();}});
$('newWorldNo').addEventListener('click',()=>{box.hidden=true;});
$('newWorldGo').addEventListener('click',async()=>{const n=parseInt(seedIn.value.replace(/\D/g,''),10);
  const seed=n>0?n%1e9:1+Math.floor(Math.random()*9999998);
  // keeping a world you're visiting keeps its shape; any other new world is round
  await replaceSave(freshSave(seed,store.where==='none'&&seed===game.seed?world.shape:'globe'));restart();});
function restart(){history.replaceState(null,'',location.pathname+location.search);location.reload();}
export {makeSave};
