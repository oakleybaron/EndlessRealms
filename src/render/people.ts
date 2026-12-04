// render/people.ts — the people near the camera for both renderers: the generated settlements' puppets and the
// player's settlers (world/people.ts, game/settlers.ts), posed at the clock, stood on the ground, and given the
// sprite that shows them from where the camera is (front, back, or side by which way they walk on screen).
import {nearSettlements} from '../world/settlements';
import {puppetsOf,poseAt} from '../world/people';
import {settlers} from '../game/settlers';
import {groundAt} from '../world/stream';
import {personSprite,wolfSprite,lootSprite} from './cpu/sprites';
import {creatures} from '../game/combat';
import {containers} from '../game/loot';
import type {Tex} from './gl/models';
import {nearX} from '../world/shape';

/** how tall a person stands, units (a house wall is 2.6) */
export const PERSON_H=1.75;
/** a wolf at the shoulder, units */
export const WOLF_H=.95;
/** a person or creature to draw: where, its sprite, and how tall it stands (a person PERSON_H) */
export interface Shown { x:number; y:number; z:number; tex:Tex; h?:number }
/** people within r of (x, y) at time t, as seen along the camera's forward (fx, fy) and right (rx, ry) */
export function peopleNear(x:number,y:number,r:number,t:number,fx:number,fy:number,rx:number,ry:number):Shown[]{
  const out:Shown[]=[];
  // the player's settlers live where the settlement is; on a globe they're shown at their copy nearest (x, y)
  const each=(ps:ReturnType<typeof settlers>)=>{for(const p of ps){const q0=poseAt(p,t);if(!q0)continue;const q={...q0,x:nearX(q0.x,x)};if(Math.abs(q.x-x)>r||Math.abs(q.y-y)>r)continue;
    const z=groundAt(q.x,q.y);if(z===null)continue;
    const a=q.dx*fx+q.dy*fy,l=q.dx*rx+q.dy*ry,tool=q.act===2||q.act===3;
    const view=!tool&&Math.abs(a)>Math.abs(l)*1.2?(a>0?1:0):l>=0?2:3;
    out.push({x:q.x,y:q.y,z,tex:personSprite(p.look,!!p.cold,view,q.act===4?1:q.act,q.frame)});}};
  for(const st of nearSettlements(x-r,y-r,x+r,y+r))each(puppetsOf(st));
  each(settlers());
  // creatures (game/combat.ts): a wolf's sprite by which way it faces on screen and what it's doing
  for(const c of creatures){const cx=nearX(c.x,x);if(Math.abs(cx-x)>r||Math.abs(c.y-y)>r)continue;const z=groundAt(cx,c.y);if(z===null)continue;
    const dx=Math.cos(c.yaw),dy=Math.sin(c.yaw),a=dx*fx+dy*fy,l=dx*rx+dy*ry,view=Math.abs(a)>Math.abs(l)*1.2?(a>0?1:0):l>=0?2:3;
    const pose=c.state==='dead'?3:c.state==='windup'?1:c.state==='lunge'?2:0,tex=wolfSprite(view,pose,Math.floor(c.anim*1.6)&1,c.hurt<.15);
    out.push({x:cx,y:c.y,z,tex,h:WOLF_H*tex.h/12});}
  // things to search (game/loot.ts) that aren't a body: a pack, a bundle, a chest (a pixel about as big as a wolf's)
  for(const k of containers){if(k.creature!==undefined)continue;const kx=nearX(k.x,x);if(Math.abs(kx-x)>r||Math.abs(k.y-y)>r)continue;const z=groundAt(kx,k.y);if(z===null)continue;
    const tex=lootSprite(k.kind);out.push({x:kx,y:k.y,z,tex,h:tex.h*WOLF_H/12});}
  return out;
}
