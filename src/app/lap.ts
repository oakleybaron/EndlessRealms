// app/lap.ts — on a round world (world/shape.ts) keeps the explorer, the map's focus and the ships on the world's
// one copy, x in [-C/2, C/2): whatever crosses the date line moves one lap round, which no view can see (they draw
// every chunk, building and person at its copy nearest the camera, and the world one lap over is the same world).
// Also keeps them out of the polar ice wall at the world's north and south ends.
import {P} from '../game/player';
import {MC} from '../render/mapcam';
import {SHIPS} from '../game/ships';
import {clamp} from '../core/math';
import {isGlobe,wrapX,GLOBE} from '../world/shape';

/** how far north and south anything goes: the foot of the ice wall at the world's end (world/terrain.ts globeLand) */
export const POLE_LIMIT=GLOBE.Y*1.085;

/** run at the start of each frame, before the views and the explorer move */
export function keepInLap(){
  if(!isGlobe())return;
  P.x=wrapX(P.x);MC.x=wrapX(MC.x);
  for(const sh of SHIPS){const d=wrapX(sh.x)-sh.x;if(d){sh.x+=d;for(const t of sh.trail)t.x+=d;}}
  P.y=clamp(P.y,-POLE_LIMIT,POLE_LIMIT);MC.y=clamp(MC.y,-POLE_LIMIT,POLE_LIMIT);
}
