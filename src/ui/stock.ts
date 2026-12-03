// ui/stock.ts — the settlement's people and stores at the top of the map view, and the panel it opens: homes,
// jobs, what comes in and goes out a minute, and what the steward is doing. Reads game/economy.ts; changes nothing.
import {game,onChange} from '../game/state';
import {RES,stock,capacity,rates,staffing,people,homes,workers,JOBS,ECON,nudge,wanted,places} from '../game/economy';
import type {Res,Trade} from '../game/economy';
import {buildings,isDone,typeOf} from '../game/build';
import {BUILDING_TYPES} from '../game/buildingTypes';
import {stewardNote} from '../game/steward';
import {zonesUnlocked} from '../game/zones';
import {activeTool} from './tool';

const $=(id:string)=>document.getElementById(id)!;
const strip=$('stock'),info=$('stockInfo');
const svg=(rects:string)=>`<svg viewBox="0 0 12 12" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true">${rects}</svg>`;
const r=(x:number,y:number,w:number,h:number,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}"${extra}/>`;
const ICON:Record<Res|'people',string>={
  people:svg(r(2,1,3,3)+r(7,1,3,3)+r(1,5,5,7)+r(6,5,5,7)),
  food:svg(r(5,3,2,9)+r(5,0,2,2)+r(3,1,2,3)+r(7,1,2,3)+r(3,5,2,3)+r(7,5,2,3)),
  wood:svg(r(0,4,10,6)+r(10,4,2,6,' opacity=".6"')+r(2,6,5,1,' fill="#1f2c38" opacity=".5"')),
  stone:svg(r(4,2,4,1)+r(2,3,8,2)+r(1,5,10,5)+r(3,6,3,2,' fill="#1f2c38" opacity=".35"')),
  gold:svg(r(3,1,6,10)+r(1,3,10,6)+r(5,4,2,4,' fill="#1f2c38" opacity=".45"')),
};
const fmt=(v:number)=>v>=1000?(v/1000).toFixed(1)+'k':String(Math.floor(v));
const rate=(v:number)=>(v>=0?'+':'−')+Math.abs(v).toFixed(Math.abs(v)<10?1:0);

function stripHTML(){
  const R=rates(),food=R.net.food;
  const cells=[`<span title="People (households of ${ECON.household})">${ICON.people}${people()}</span>`];
  for(const k of RES){const neg=k==='food'&&food<0;cells.push(`<span class="${neg?'neg':''}" title="${k}">${ICON[k]}${fmt(stock(k))}${k==='food'?` <small>${rate(food)}</small>`:''}</span>`);}
  return cells.join('');
}
function infoHTML(){
  const s=staffing(),R=rates(s),cap=capacity(),bs=buildings();
  // a trade's row: workers there of its places, and − / + to move workers in or out (game/economy.ts nudge)
  const pm=(t:Trade,name:string)=>`<button data-trade="${t}" data-d="-1" aria-label="Fewer workers: ${name}">−</button><button data-trade="${t}" data-d="1" aria-label="More workers: ${name}">+</button>`;
  const jobRow=(k:keyof typeof JOBS)=>{const list=bs.filter(b=>b.type===k&&isDone(b));if(!list.length)return'';
    const need=places(k),have=list.reduce((n,b)=>n+(s.at.get(b.id)||0),0),w=wanted(k),name=BUILDING_TYPES[k].name;
    return`<div class="row job"><span>${name}${list.length>1?` ×${list.length}`:''}</span><span><span class="${have<(w??need)?'neg':''}">${have}/${need}</span>${w!==undefined?` <small>(${w} set)</small>`:''} ${pm(k,name)}</span></div>`;};
  const bw=wanted('builders'),buildRow=sites=>`<div class="row job"><span>Builders</span><span><span class="${sites&&!s.builders?'neg':''}">${s.builders}</span>${bw!==undefined?` <small>(${bw} kept)</small>`:''} ${pm('builders','builders')}</span></div>`;
  const sites=bs.filter(b=>!isDone(b));
  const arrive=game.households<homes()?(R.net.food<0&&stock('food')<=people()*ECON.eat*3?'Settlers won’t come while food is short.':`A household arrives in ${Math.max(1,Math.ceil(ECON.arriveEvery-game.timers.arrive))} s.`)
    :'Every home is full: build a house to bring more settlers.';
  const leave=stock('food')<=0&&R.net.food<0?`<div class="note neg">The stores are out of food: a household will leave in ${Math.max(1,Math.ceil(ECON.leaveEvery-game.timers.leave))} s.</div>`:'';
  const zone=zonesUnlocked()?`<div class="note">${stewardNote.text||'The steward is looking round.'}</div>`
    :bs.some(b=>b.type==='hall')?'<div class="note">When the Steward’s Hall is finished you can paint zones, and his builders will fill them.</div>'
    :`<div class="note">Build a Steward’s Hall (needs ${BUILDING_TYPES.hall.people} people) to paint zones and let his builders fill them.</div>`;
  return`<div class="row"><span><b>${people()}</b> people in ${game.households} household${game.households>1?'s':''}</span><span>homes for ${homes()}</span></div>
    <div class="note">${arrive}</div>${leave}
    <div class="row" style="margin-top:6px"><span><b>${workers()}</b> workers</span><span>${s.idle} idle</span></div>
    ${(['field','lumber','quarry','storehouse','hall'] as const).map(jobRow).join('')}${buildRow(sites.length)}
    ${sites.length&&!s.builders?'<div class="note neg">Nobody is building: give the builders a worker.</div>':''}
    ${sites.length?`<div class="row"><span>Going up</span><span>${sites.map(b=>typeOf(b).name.toLowerCase()).join(', ')}</span></div>`:''}
    <div class="row" style="margin-top:6px"><span><b>A minute</b></span><span>stores hold ${cap}</span></div>
    ${RES.map(k=>`<div class="row"><span>${k}</span><span class="${R.net[k]<0?'neg':''}">${rate(R.net[k])}${k==='food'?` (grown ${R.made.food.toFixed(1)}, eaten ${R.eaten.toFixed(1)})`:''}</span></div>`).join('')}
    ${zone}`;
}

let t=0,open=false;
// rewritten only when something changed, so a button isn't swapped out from under a finger
const put=(el:HTMLElement,h:string)=>{if((el as any)._h!==h){(el as any)._h=h;el.innerHTML=h;}};
function update(){if(!game.settlement)return;put(strip,stripHTML());if(open)put(info,infoHTML());}
export function tickStock(dt:number){if(open&&activeTool())toggle(false); // a map tool needs the room
  if((t+=dt)<.5)return;t=0;update();document.body.classList.toggle('zones-open',!!game.settlement&&zonesUnlocked());}
function toggle(o=!open){open=o&&!!game.settlement;info.hidden=!open;strip.setAttribute('aria-expanded',String(open));update();}
strip.addEventListener('click',()=>{if(!open&&activeTool())return;toggle();});
info.addEventListener('click',e=>{const b=(e.target as HTMLElement).closest<HTMLElement>('button[data-trade]');if(!b)return;nudge(b.dataset.trade as Trade,+b.dataset.d!);update();});
onChange(w=>{if(w==='loaded'||w==='settlement-founded'){update();if(!game.settlement)toggle(false);}});
