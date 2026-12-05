// render/people.ts — the people near the camera for both renderers: the generated settlements' puppets and the
// player's settlers (world/people.ts, game/settlers.ts), posed at the clock, stood on the ground, and given the
// sprite that shows them from where the camera is (front, back, or side by which way they walk on screen).
import {nearSettlements} from '../world/settlements';
import {networkNear,ROAD} from '../world/roads';
import {h32} from '../core/noise';
import {puppetsOf,poseAt} from '../world/people';
import {settlers} from '../game/settlers';
import {floorAt,groundAt} from '../world/stream';
import {personSprite,wolfSprite,lootSprite,propSprite,smokeSprite,banditSprite,horseSprite,PROP_H} from './cpu/sprites';
import {travel,STABLE} from '../game/horse';
import {creatures,asleep,KINDS} from '../game/combat';
import {containers} from '../game/loot';
import type {Tex} from './gl/models';
import {nearX} from '../world/shape';
import {builtNear} from '../world/lairs';
import {lookoutsBuilt} from '../world/lookouts';
import {cleared} from '../game/lore';
import {fxShown,feel} from './fx';
import {spellShown} from './spells';
import {art} from './artrules';
import {sprayShown} from './spray';
import {isNight,hourNow} from '../world/daytime';
import {keepersOf,atPost,talking,extraFolk} from '../game/folk';
import {ev} from '../game/events';
import {yardOf} from '../world/yards';
import {P as ME} from '../game/player';

declare const __ADVENTURE__:boolean,__SHOWCASE__:boolean;
/** how tall a person stands, units (a house wall is 2.6) */
export const PERSON_H=1.75;
/** a wolf at the shoulder, units */
export const WOLF_H=.95,HORSE_H=2.3;
/** road travellers: one to every EVERY units of road; their walking speed (units a second) */
const TRAVEL={EVERY:220,SPEED:1.25};
const LENS=new WeakMap<object,number>();
const roadLen=(q:{pts:number[]})=>{let L=LENS.get(q);if(L!==undefined)return L;L=0;for(let i=0;i+3<q.pts.length;i+=2)L+=Math.hypot(q.pts[i+2]-q.pts[i],q.pts[i+3]-q.pts[i+1]);LENS.set(q,L);return L;};
/** the point s units along a polyline, and the way it runs there */
function alongRoad(p:number[],s:number):[number,number,number,number]|null{
  for(let i=0;i+3<p.length;i+=2){const vx=p[i+2]-p[i],vy=p[i+3]-p[i+1],l=Math.hypot(vx,vy);if(s<=l&&l>0)return[p[i]+vx*s/l,p[i+1]+vy*s/l,vx/l,vy/l];s-=l;}return null;}
/** the people-shaped creatures' looks (render/cpu/twice.ts lookOf): a bandit's own, goblins', cultists', the dead's */
const LOOKS:Record<string,number>={bandit:0,goblin:2e6,cultist:3e6,dead:4e6};
/** a sprite's height in today's pixels (a sprite drawn twice, render/cpu/sprites.js, has twice as many: .s = 2), for
 *  the things sized by their pixels (a dead bandit, a wolf lying down, a chest a pixel as big as a wolf's) */
const pxH=(t:Tex)=>t.h/((t as Tex&{s?:number}).s??1);
/** a person or creature to draw: where, its sprite, and how tall it stands (a person PERSON_H) */
export interface Shown { x:number; y:number; z:number; tex:Tex; h?:number; /** it glows: not graded by the hour nor shaded by clouds (sorcery: render/spells.ts) */ emit?:boolean }
/** people within r of (x, y) at time t, as seen along the camera's forward (fx, fy) and right (rx, ry) */
export function peopleNear(x:number,y:number,r:number,t:number,fx:number,fy:number,rx:number,ry:number):Shown[]{
  const out:Shown[]=[];
  // the player's settlers live where the settlement is; on a globe they're shown at their copy nearest (x, y)
  const tk=__ADVENTURE__?talking.folk:null; // (who you're talking to stands still, facing you: game/folk.ts)
  const each=(ps:ReturnType<typeof settlers>)=>{for(const p of ps){const q0=tk&&tk.about&&tk.id===p.id?{x:tk.x,y:tk.y,dx:ME.x-tk.x,dy:ME.y-tk.y,act:1,frame:0}:poseAt(p,t);if(!q0)continue;const q={...q0,x:nearX(q0.x,x)};if(Math.abs(q.x-x)>r||Math.abs(q.y-y)>r)continue;
    const z=groundAt(q.x,q.y);if(z===null)continue;
    const a=q.dx*fx+q.dy*fy,l=q.dx*rx+q.dy*ry,tool=q.act===2||q.act===3;
    const view=!tool&&Math.abs(a)>Math.abs(l)*1.2?(a>0?1:0):l>=0?2:3;
    out.push({x:q.x,y:q.y,z,tex:personSprite(p.look,!!p.cold,view,q.act===4?1:q.act,q.frame)});}};
  const hr=hourNow();
  for(const st of nearSettlements(x-r,y-r,x+r,y+r)){each(puppetsOf(st));
    if(__SHOWCASE__&&art.rules)for(const p of yardOf(st)){const px=nearX(p.x,x);if(Math.abs(px-x)>r||Math.abs(p.y-y)>r)continue;const z=floorAt(px,p.y);if(z===null)continue;out.push({x:px,y:p.y,z,tex:propSprite(p.kind),h:PROP_H[p.kind]});} // (the clutter: world/yards.ts)
    if(!__ADVENTURE__)continue;
    // smoke from the chimneys while the fires are lit for cooking (morning and evening; all day where it's cold), from
    // some houses (render/cpu/models.js puts a house's chimney at a·.45 along, b·.35 back, its top .7 over the ridge)
    const cooking=(hr>=CHIMNEY.MORNING[0]&&hr<CHIMNEY.MORNING[1])||(hr>=CHIMNEY.EVENING[0]&&hr<CHIMNEY.EVENING[1]);
    const hearth=hearthOf(st);
    for(const H of st.houses as House[]){
      if(H.kind!==0)continue;const hh=H===hearth;if(!hh&&(!(cooking||H.snow)||h32(Math.round(H.x),Math.round(H.y),441)>CHIMNEY.SHARE))continue;
      const[c0,cy,cz]=chimneyOf(H),cx=nearX(c0,x);if(Math.abs(cx-x)>CHIMNEY.REACH||Math.abs(cy-y)>CHIMNEY.REACH)continue;
      if(hh)smokeColumn(out,cx,cy,cz,t,CHIMNEY.HEARTH.PUFFS,CHIMNEY.HEARTH.RISE,CHIMNEY.HEARTH.SIZE,H.x);else smokeColumn(out,cx,cy,cz,t,CHIMNEY.PUFFS,CHIMNEY.RISE,CHIMNEY.SIZE,H.x);}
    // the keepers at their posts and the notice board (game/folk.ts): a keeper faces out from their counter or door,
    // or you, while you talk
    const K=keepersOf(st);for(const k of K.keepers){if(!atPost(k,hr))continue;const kx=nearX(k.x,x);if(Math.abs(kx-x)>r||Math.abs(k.y-y)>r)continue;const z=k.z??floorAt(kx,k.y);if(z===null||z===undefined)continue;
      const yaw=tk&&tk.id===k.id?Math.atan2(ME.y-k.y,ME.x-kx):k.yaw,dx=Math.cos(yaw),dy=Math.sin(yaw),a=dx*fx+dy*fy,l=dx*rx+dy*ry,view=Math.abs(a)>Math.abs(l)*1.2?(a>0?1:0):l>=0?2:3;
      out.push({x:kx,y:k.y,z,tex:personSprite(k.look,k.cold,view,1,Math.floor(t*.4+k.id)&1)});}
    if(K.board){const b=K.board,bx=nearX(b.x,x);if(Math.abs(bx-x)<r&&Math.abs(b.y-y)<r){const z=floorAt(bx,b.y);if(z!==null)out.push({x:bx,y:b.y,z,tex:propSprite('board'),h:PROP_H.board});}}}
  // travellers on the roads between places (the adventure): a few to each main road and lane, walking it end to end
  // and back, each on a loop of its own (a pure function of the road and the clock, like the villagers)
  if(__ADVENTURE__)for(const q of networkNear(x-r,y-r,x+r,y+r)){if(q.cls===ROAD.TRACK)continue;const L=roadLen(q),n=Math.max(1,Math.floor(L/TRAVEL.EVERY)),P0=q.pts,seed=(P0[0]*7+P0[1]*13)|0;
    for(let k=0;k<n;k++){const s0=(h32(seed,k,881)*2*L+t*TRAVEL.SPEED*(.8+h32(seed,k,882)*.4))%(2*L),back=s0>L,s=back?2*L-s0:s0;
      const at=alongRoad(P0,s);if(!at)continue;const tx=nearX(at[0],x),ty=at[1];if(Math.abs(tx-x)>r||Math.abs(ty-y)>r)continue;const z=groundAt(tx,ty);if(z===null)continue;
      const dx=(back?-1:1)*at[2],dy=(back?-1:1)*at[3],a=dx*fx+dy*fy,l=dx*rx+dy*ry,view=Math.abs(a)>Math.abs(l)*1.2?(a>0?1:0):l>=0?2:3;
      out.push({x:tx+at[3]*.7*(back?1:-1),y:ty-at[2]*.7*(back?1:-1),z,tex:personSprite(5000+((seed+k*7)&31),false,view,0,Math.floor(s*1.6)&1)});}} // (keeping to their side of the road)
  each(settlers());
  // creatures (game/combat.ts): a wolf's sprite by which way it faces on screen and what it's doing
  for(const c of creatures){const al=feel.alpha,lx=c.px===undefined?c.x:c.px+(c.x-c.px)*al,ly=c.py===undefined?c.y:c.py+(c.y-c.py)*al; // (between fight steps)
    const cx=nearX(lx,x),cy=ly;if(Math.abs(cx-x)>r||Math.abs(cy-y)>r)continue;const z=groundAt(cx,cy);if(z===null)continue;const hurt=c.hurt<.05?2:c.hurt<.15?1:0;
    const dx=Math.cos(c.yaw),dy=Math.sin(c.yaw),a=dx*fx+dy*fy,l=dx*rx+dy*ry,view=Math.abs(a)>Math.abs(l)*1.2?(a>0?1:0):l>=0?2:3;
    if(c.kind!=='wolf'){const pose=c.state==='dead'?3:c.state==='windup'?1:c.state==='lunge'?2:c.state==='rest'?(asleep(c)?3:4):0, // (asleep: lying down)
      tex=banditSprite(LOOKS[c.kind]+(c.look??c.id),view,pose,Math.floor(c.anim*1.4)&1,hurt);
      out.push({x:cx,y:cy,z,tex,h:KINDS[c.kind].TALL*pxH(tex)/24});continue;}
    const pose=c.state==='dead'?3:c.state==='windup'?1:c.state==='lunge'?2:0,tex=wolfSprite(view,pose,Math.floor(c.anim*1.6)&1,hurt);
    out.push({x:cx,y:cy,z,tex,h:WOLF_H*pxH(tex)/12});}
  // your horse, standing where you got down (game/horse.ts; ridden, it's under you: ui/hero.ts draws its neck)
  if(__ADVENTURE__){const T=travel(),H=T.horse;if(H&&!T.riding){const hx=nearX(H.x,x);if(Math.abs(hx-x)<r&&Math.abs(H.y-y)<r){const z=groundAt(hx,H.y);if(z!==null){
    const dx=Math.cos(H.yaw),dy=Math.sin(H.yaw),a=dx*fx+dy*fy,l=dx*rx+dy*ry,view=Math.abs(a)>Math.abs(l)*1.2?(a>0?1:0):l>=0?2:3,tex=horseSprite(view,0,0,STABLE.COATS[H.coat]);
    out.push({x:hx,y:H.y,z,tex,h:HORSE_H*pxH(tex)/22});}}}}
  if(__ADVENTURE__)for(const b of spellShown(t)){const bx=nearX(b.x,x);if(Math.abs(bx-x)<r&&Math.abs(b.y-y)<r)out.push(bx===b.x?b:{...b,x:bx});} // sorcery (render/spells.ts)
  if(__ADVENTURE__)for(const b of fxShown()){const bx=nearX(b.x,x);if(Math.abs(bx-x)<r&&Math.abs(b.y-y)<r)out.push(bx===b.x?b:{...b,x:bx});} // sparks, debris, numbers (render/fx.ts)
  if(__SHOWCASE__&&art.rules)for(const b of sprayShown()){const bx=nearX(b.x,x);if(Math.abs(bx-x)<r&&Math.abs(b.y-y)<r)out.push(bx===b.x?b:{...b,x:bx});} // spray at the foot of falls (render/spray.ts)
  // an event's people (game/events.ts): standing facing you, or running (a thief); a bandit drawn as one; its props
  if(__ADVENTURE__){for(const f of extraFolk){if(f.unseen)continue;const px=nearX(f.x,x);if(Math.abs(px-x)>r||Math.abs(f.y-y)>r)continue;const z=floorAt(px,f.y);if(z===null)continue;
      const yaw=f.moving?f.yaw:Math.atan2(ME.y-f.y,ME.x-px),dx=Math.cos(yaw),dy=Math.sin(yaw),a=dx*fx+dy*fy,l=dx*rx+dy*ry,view=Math.abs(a)>Math.abs(l)*1.2?(a>0?1:0):l>=0?2:3,frame=f.moving?Math.floor(t*8)&3:Math.floor(t*.4)&1;
      out.push({x:px,y:f.y,z,tex:f.bandit?banditSprite(f.look,view,0,frame,0):personSprite(f.look,f.cold,view,f.moving?0:1,frame)});}
    for(const p of ev.active?.props??[]){const px=nearX(p.x,x);if(Math.abs(px-x)>r||Math.abs(p.y-y)>r)continue;const z=floorAt(px,p.y);if(z===null)continue;out.push({x:px,y:p.y,z,tex:propSprite(p.kind),h:PROP_H[p.kind]});}}
  // the litter round dens and camps (world/lairs.ts): bones, a carcass, logs, barrels; and the high points' clutter
  // (world/lookouts.ts): a watchtower's stores, a ruin's old bones and beams
  if(__ADVENTURE__)for(const{L}of [...builtNear(x-r,y-r,x+r,y+r),...lookoutsBuilt(x-r,y-r,x+r,y+r)])for(const p of L.props){const px=nearX(p.x,x);if(Math.abs(px-x)>r||Math.abs(p.y-y)>r)continue;const z=groundAt(px,p.y);if(z===null)continue;
    out.push({x:px,y:p.y,z,tex:propSprite(p.kind),h:PROP_H[p.kind]});}
  // things to search (game/loot.ts) that aren't a body: a pack, a bundle, a chest (a pixel about as big as a wolf's)
  for(const k of containers){if(k.creature!==undefined)continue;const kx=nearX(k.x,x);if(Math.abs(kx-x)>r||Math.abs(k.y-y)>r)continue;const z=groundAt(kx,k.y);if(z===null)continue;
    const tex=lootSprite(k.kind);out.push({x:kx,y:k.y,z,tex,h:k.kind==='remains'?PROP_H.remains:pxH(tex)*WOLF_H/12});}
  return out;
}
/** what shows from afar (both renderers draw it past the people's reach): each live camp's fire, and its smoke rising
 *  in a column above the trees, the plain sign of a camp (a cleared camp's fire is out); a thread of smoke from a
 *  warren's holes (THIN: puffs, how high, how big) */
/** the fractional part, 0–1 even for negative numbers (% keeps the sign: smoke west or south of the middle of the
 *  world sank into its chimney) */
const frac=(v:number)=>v-Math.floor(v);
/** chimney smoke (in settlements, showcase): the hours fires are lit, what share of houses, how near it's drawn, puffs
 *  a column, how fast they rise, how high, how big they grow */
export const CHIMNEY={MORNING:[5.5,9.5],EVENING:[16.5,22],SHARE:.6,REACH:55,PUFFS:9,SPEED:.09,RISE:16,SIZE:4.5,
  /** the hearth (an inn's, a smithy's, else the first house's): always going, tall, seen from afar and on the map */
  HEARTH:{PUFFS:22,RISE:34,SIZE:11}};
type House={x:number;y:number;a:number;b:number;rot:number;h:number;kind:number;snow?:number;role?:string};
const HEARTH=new Map<number,House|null>();
/** a settlement's hearth: the house whose chimney always smokes (the director: one always going, easy to see) */
export function hearthOf(st:{id:number;houses:House[]}):House|null{let h=HEARTH.get(st.id);if(h!==undefined)return h;
  h=st.houses.find(b=>b.role==='inn')??st.houses.find(b=>b.role==='smithy'&&b.kind===0)??st.houses.find(b=>b.kind===0&&!b.role)??null;HEARTH.set(st.id,h);return h;}
/** where a house's chimney tops out (render/cpu/models.js: a·.45 along, b·.35 back, .7 over the ridge) */
export function chimneyOf(H:House):[number,number,number]{const U=[Math.cos(H.rot),Math.sin(H.rot)];return[H.x+U[0]*H.a*.45+U[1]*H.b*.35,H.y+U[1]*H.a*.45-U[0]*H.b*.35,H.h+2.6+H.b*.95+1.2];}
/** a column of smoke from (cx, cy, cz): puffs rising, drifting, growing */
function smokeColumn(out:Shown[],cx:number,cy:number,cz:number,t:number,n:number,rise:number,size:number,seed:number){
  for(let i=0;i<n;i++){const ph=frac(t*CHIMNEY.SPEED+i/n+seed*.013);out.push({x:cx+ph*ph*rise*.2+Math.sin(t*.8+i*2.1)*.2*ph,y:cy+ph*ph*rise*.07,z:cz+ph*rise,tex:smokeSprite(i%3),h:.5+ph*size});}}
export const SIGHTS={REACH:460,PUFFS:14,RISE:32,SPEED:.12,THIN:{PUFFS:6,RISE:11,SIZE:2.4}};
export function lairSights(x:number,y:number,t:number):{fires:[number,number,number][],puffs:Shown[]}{
  const fires:[number,number,number][]=[],puffs:Shown[]=[],R=SIGHTS.REACH;if(!__ADVENTURE__)return{fires,puffs};
  const B=builtNear(x-R,y-R,x+R,y+R);
  for(const{l,L}of B){if(!L.fire||cleared(l))continue;const fx=nearX(L.fire[0],x),fy=L.fire[1],fz=groundAt(fx,fy)??L.fire[2];fires.push([fx,fy,fz]);
    const n=Math.max(5,Math.round(SIGHTS.PUFFS*feel.density)); // (fewer on a slower device)
    for(let i=0;i<n;i++){const ph=(t*SIGHTS.SPEED+i/n)%1,drift=ph*ph*7;
      puffs.push({x:fx+drift*.8+Math.sin(t*.7+i*1.9)*.5*ph,y:fy+drift*.3,z:fz+1+ph*SIGHTS.RISE,tex:smokeSprite(i%3),h:1.2+ph*7});}}
  for(const{l,L}of B)if(L.smoke&&!cleared(l))for(const[sx0,sy,sz]of L.smoke){const sx=nearX(sx0,x),T=SIGHTS.THIN,n=Math.max(3,Math.round(T.PUFFS*feel.density));
    for(let i=0;i<n;i++){const ph=frac(t*SIGHTS.SPEED*1.3+i/n+sy*.01);puffs.push({x:sx+ph*ph*2.5+Math.sin(t*.9+i*2.3)*.3*ph,y:sy+ph*ph,z:sz+ph*T.RISE,tex:smokeSprite(i%3),h:.5+ph*T.SIZE});}}
  // a settlement's hearth smoke, seen from afar (near, the people's own drawing has it)
  for(const st of nearSettlements(x-R,y-R,x+R,y+R)){const H=hearthOf(st);if(!H)continue;const[c0,cy,cz]=chimneyOf(H),cx=nearX(c0,x),d=Math.hypot(cx-x,cy-y);if(d<CHIMNEY.REACH||d>R)continue;
    smokeColumn(puffs,cx,cy,cz,t,Math.max(6,Math.round(CHIMNEY.HEARTH.PUFFS*feel.density)),CHIMNEY.HEARTH.RISE,CHIMNEY.HEARTH.SIZE,H.x);}
  return{fires,puffs};
}
