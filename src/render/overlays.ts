// render/overlays.ts — pixel-art overlays on the map view, shared by both renderers: the explorer marker,
// the settlement banner and its claim border, and the banner being placed. Output: [x, y, r, g, b, a] per pixel
// in low-res screen coordinates (y down), drawn on top of the terrain.
import {projectMap,MV} from './mapcam';
import {P} from '../game/player';
import {game} from '../game/state';
import {placing} from '../ui/placement';
import {ghost} from '../ui/build';
import {clock} from '../app/state';
import {topAt} from '../world/stream';

const rgb=(c:number):[number,number,number]=>[((c>>16)&255)/255,((c>>8)&255)/255,(c&255)/255];
const MK=['..w..','.wrw.','..r..','.rrr.','.r.r.'];
const BANNER=[
  '.o.......',
  '.pffffff.',
  '.pfggfff.',
  '.pfggfff.',
  '.pffffff.',
  '.pfffff..',
  '.pff.ff..',
  '.p.......',
  '.p.......',
  '.p.......',
  '.p.......',
  'ddd......'];
const BC:Record<string,number>={o:0xe0b84a,p:0x6b4a2c,f:0x2f4f9a,g:0xe0b84a,d:0x2a2118};

export function mapOverlay(W:number,H:number):number[]{
  const out:number[]=[];if(MV.Rx===undefined)return out;
  const put=(x:number,y:number,c:[number,number,number],a:number)=>{if(x>=0&&y>=0&&x<W&&y<H)out.push(x,y,c[0],c[1],c[2],a);};
  const ground=(x:number,y:number)=>{const t=topAt(x,y);return t===null?null:Math.max(0,t);};
  const claim=(cx:number,cy:number,r:number,c:number,a:number)=>{const n=Math.ceil(Math.PI*2*r/.9),col=rgb(c),sh=rgb(0x1f2c38);
    for(let k=0;k<n;k++){if(k%5>2)continue;const ang=k/n*Math.PI*2,x=cx+Math.cos(ang)*r,y=cy+Math.sin(ang)*r,z=ground(x,y);if(z===null)continue;
      const[sx,sy]=projectMap(x,y,z);put(sx,sy+1,sh,.45*a);put(sx,sy,col,a);}};
  const banner=(x:number,y:number,tint:number|null,a:number)=>{const z=ground(x,y);if(z===null)return;const[sx,sy]=projectMap(x,y,z),t=tint===null?null:rgb(tint);
    for(let r=0;r<BANNER.length;r++)for(let c=0;c<9;c++){const k=BANNER[r][c];if(k==='.')continue;let col=rgb(BC[k]);
      if(t)col=[col[0]*.35+t[0]*.65,col[1]*.35+t[1]*.65,col[2]*.35+t[2]*.65];put(sx-1+c,sy-BANNER.length+1+r,col,a);}};
  const s=game.settlement;
  if(s){claim(s.cell[0]+.5,s.cell[1]+.5,s.radius,0xf6e7b8,.9);if(!(placing.active&&placing.moving&&placing.ghost))banner(s.cell[0]+.5,s.cell[1]+.5,null,1);}
  if(placing.active&&placing.ghost){const[gx,gy]=placing.ghost,c=placing.ok?0x8fe07a:0xe0614f;claim(gx+.5,gy+.5,s?s.radius:20,c,.85);banner(gx+.5,gy+.5,c,.85);}
  // build tools: the footprint being placed, the square under the road tool, the building picked for demolition
  const rect=(r:{x0:number,y0:number,x1:number,y1:number},c:number,a:number,dash:boolean)=>{const col=rgb(c),sh=rgb(0x1f2c38);let k=0;
    const edge=(ax:number,ay:number,bx:number,by:number)=>{const L=Math.hypot(bx-ax,by-ay),n=Math.max(1,Math.ceil(L/.7));
      for(let i=0;i<n;i++,k++){if(dash&&k%4===3)continue;const x=ax+(bx-ax)*i/n,y=ay+(by-ay)*i/n,z=ground(x,y);if(z===null)continue;const[sx,sy]=projectMap(x,y,z);put(sx,sy+1,sh,.45*a);put(sx,sy,col,a);}};
    edge(r.x0,r.y0,r.x1,r.y0);edge(r.x1,r.y0,r.x1,r.y1);edge(r.x1,r.y1,r.x0,r.y1);edge(r.x0,r.y1,r.x0,r.y0);};
  if(ghost.mode==='building'&&ghost.rect)rect(ghost.rect,ghost.ok?0x8fe07a:0xe0614f,.95,false);
  if(ghost.mode==='road'&&ghost.cell)rect({x0:ghost.cell[0],y0:ghost.cell[1],x1:ghost.cell[0]+1,y1:ghost.cell[1]+1},0xf6e7b8,.95,false);
  if(ghost.mode==='demolish'&&ghost.sel)rect(ghost.sel,0xe8a33a,.95,true);
  // the explorer marker, where you last stood
  if(P.placed){const[sx,sy]=projectMap(P.x,P.y,Math.max(0,P.z)),bob=Math.round(Math.sin(clock.time*4)*1.2),C:Record<string,[number,number,number]>={w:rgb(0xf1d6b0),r:rgb(0xb8402f)};
    for(let r=0;r<5;r++)for(let c=0;c<5;c++){const k=MK[r][c];if(k!=='.')put(sx-2+c,sy-5+r,C[k],1);}
    const ay=sy-10+bob;for(let r=0;r<3;r++)for(let c=-2+r;c<=2-r;c++)put(sx+c,ay+r,[1,1,1],1);}
  return out;
}
