// render/overlays.ts — pixel-art overlays on the map views, shared by both renderers: the explorer marker, the
// settlement banner and its claim border, the banner being placed, and the build tools' footprints. Output:
// [x, y, r, g, b, a] per pixel in low-res screen coordinates (y down), drawn on top of everything.
// The overview projects with the map camera at one pixel per sample; the close view projects through the
// perspective camera, samples lines densely enough to stay unbroken, scales the sprites with distance, fills
// footprints, and leaves out the planted banner (drawn there as a model).
import {projectMap,MV,MC} from './mapcam';
import {nearSettlements} from '../world/settlements';
import {hearthOf,chimneyOf} from './people';
import {projectPersp} from './perspcam';
import {P} from '../game/player';
import {game} from '../game/state';
import {placing} from '../ui/placement';
import {ghost} from '../ui/build';
import {zoneBrush} from '../ui/zones';
import {ZONE_KINDS,ZONES,zoneCells,zoneAt} from '../game/zones';
import {buildingAt} from '../game/build';
import {clock} from '../app/state';
import {topAt,groundAt} from '../world/stream';
import {lairMarks,LAIR_ICON,LAIR_COL} from '../ui/lairs';

type RGB=[number,number,number];
/** low-res screen x, y of a world point, and its scale (pixels per world unit there); null if not on screen */
type Proj=(x:number,y:number,z:number)=>[number,number,number]|null;
type Rect={x0:number,y0:number,x1:number,y1:number};

declare const __SHOWCASE__:boolean;
const rgb=(c:number):RGB=>[((c>>16)&255)/255,((c>>8)&255)/255,(c&255)/255];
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
const OK=0x8fe07a,BAD=0xe0614f,CREAM=0xf6e7b8,PICK=0xe8a33a,SHADOW=0x1f2c38;
/** world height of one sprite pixel in the close view: the banner sprite matches the 4.7-unit pole, the marker a person */
const BANNER_PX=4.7/12,MARKER_PX=1.7/5;

const mapProj:Proj=(x,y,z)=>{const p=projectMap(x,y,z);return[p[0],p[1],1];};
export function mapOverlay(W:number,H:number):number[]{return MV.Rx===undefined?[]:overlay(W,H,mapProj,false);}
export function closeOverlay(W:number,H:number):number[]{return overlay(W,H,projectPersp,true);}

function overlay(W:number,H:number,proj:Proj,close:boolean):number[]{
  // pixels: the overview appends in drawing order; the close view keeps one entry per pixel (dense sampling hits
  // pixels more than once), where outlines win over shadows and shadows over fills
  const out:number[]=[],px=new Map<number,number[]>();
  const put=(x:number,y:number,c:RGB,a:number,prio=2)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=W||y>=H)return;
    if(!close){out.push(x,y,c[0],c[1],c[2],a);return;}
    const k=y*W+x,o=px.get(k);if(!o||o[6]<=prio)px.set(k,[x,y,c[0],c[1],c[2],a,prio]);};
  const ground=close?(x:number,y:number)=>{const g=groundAt(x,y);return g===null?null:Math.max(0,g);}
    :(x:number,y:number)=>{const t=topAt(x,y);return t===null?null:Math.max(0,t);};
  const at=(x:number,y:number)=>{const z=ground(x,y);return z===null?null:proj(x,y,z);};
  /** samples per base step so lines stay unbroken up close (1 on the overview) */
  const density=(x:number,y:number,step:number)=>{if(!close)return 1;const p=at(x,y);return p?Math.max(1,Math.ceil(p[2]*step*2)):1;};
  /** one sprite pixel, p screen pixels square */
  const block=(x:number,y:number,p:number,c:RGB,a:number)=>{for(let j=0;j<p;j++)for(let i=0;i<p;i++)put(x+i,y+j,c,a,3);};
  const spriteScale=(p:[number,number,number],unit:number)=>close?Math.max(1,Math.round(p[2]*unit)):1;

  const claim=(cx:number,cy:number,r:number,c:number,a:number)=>{const m=density(cx,cy,.9),n=Math.ceil(Math.PI*2*r/.9)*m,col=rgb(c),sh=rgb(SHADOW);
    for(let k=0;k<n;k++){if(Math.floor(k/m)%5>2)continue;const ang=k/n*Math.PI*2,p=at(cx+Math.cos(ang)*r,cy+Math.sin(ang)*r);if(!p)continue;
      put(p[0],p[1]+1,sh,.45*a,1);put(p[0],p[1],col,a);}};
  const banner=(x:number,y:number,tint:number|null,a:number)=>{const p=at(x,y);if(!p)return;const s=spriteScale(p,BANNER_PX),t=tint===null?null:rgb(tint);
    const sx=Math.round(p[0]),sy=Math.round(p[1]);
    for(let r=0;r<BANNER.length;r++)for(let c=0;c<9;c++){const k=BANNER[r][c];if(k==='.')continue;let col=rgb(BC[k]);
      if(t)col=[col[0]*.35+t[0]*.65,col[1]*.35+t[1]*.65,col[2]*.35+t[2]*.65];block(sx+(c-1)*s,sy-(BANNER.length-1-r)*s-(s-1),s,col,a);}};
  const rect=(r:Rect,c:number,a:number,dash:boolean)=>{const col=rgb(c),sh=rgb(SHADOW),m=density((r.x0+r.x1)/2,(r.y0+r.y1)/2,.7);let k=0;
    const edge=(ax:number,ay:number,bx:number,by:number)=>{const L=Math.hypot(bx-ax,by-ay),n=Math.max(1,Math.ceil(L/.7))*m;
      for(let i=0;i<n;i++,k++){if(dash&&Math.floor(k/m)%4===3)continue;const p=at(ax+(bx-ax)*i/n,ay+(by-ay)*i/n);if(!p)continue;put(p[0],p[1]+1,sh,.45*a,1);put(p[0],p[1],col,a);}};
    edge(r.x0,r.y0,r.x1,r.y0);edge(r.x1,r.y0,r.x1,r.y1);edge(r.x1,r.y1,r.x0,r.y1);edge(r.x0,r.y1,r.x0,r.y0);};
  /** close view only: a light wash over the squares of a footprint */
  const fill=(r:Rect,c:number,a:number)=>{if(!close)return;const p=at((r.x0+r.x1)/2,(r.y0+r.y1)/2);if(!p)return;
    const col=rgb(c),st=Math.max(.03,1/(p[2]*1.6));
    for(let y=r.y0+st/2;y<r.y1;y+=st)for(let x=r.x0+st/2;x<r.x1;x+=st){const q=at(x,y);if(q)put(q[0],q[1],col,a,0);}};

  const s=game.settlement;
  if(s){claim(s.cell[0]+.5,s.cell[1]+.5,s.radius,CREAM,.9);if(!close&&!(placing.active&&placing.moving&&placing.ghost))banner(s.cell[0]+.5,s.cell[1]+.5,null,1);}
  if(placing.active&&placing.ghost){const[gx,gy]=placing.ghost,c=placing.ok?OK:BAD;claim(gx+.5,gy+.5,s?s.radius:20,c,.85);banner(gx+.5,gy+.5,c,.85);}
  // painted zones: a dotted wash with a solid edge in the close view (stronger while the brush is out); on the
  // overview a pixel a square, only while painting
  if(s&&(close||zoneBrush.on)){const a=zoneBrush.on?1:.6;
    for(const z of ZONE_KINDS){const c=zoneCells(z),col=rgb(ZONES[z].color);
      for(let i=0;i<c.length;i+=2){const x=c[i],y=c[i+1];
        if(!close){const p=at(x+.5,y+.5);if(p)put(p[0],p[1],col,.5*a);continue;}
        if(!buildingAt(x,y))for(const[u,v]of[[.25,.25],[.75,.25],[.25,.75],[.75,.75]]){const p=at(x+u,y+v);if(p)put(p[0],p[1],col,.42*a,0);} // no wash over roofs
        for(const[dx,dy,ax,ay,bx,by]of[[0,-1,0,0,1,0],[1,0,1,0,1,1],[0,1,1,1,0,1],[-1,0,0,1,0,0]]){if(zoneAt(x+dx,y+dy)===z)continue;
          const m=density(x+.5,y+.5,.5)*2;for(let k=0;k<=m;k++){const p=at(x+ax+(bx-ax)*k/m,y+ay+(by-ay)*k/m);if(p)put(p[0],p[1],col,.9*a,2);}}}}}
  if(zoneBrush.on&&zoneBrush.at)claim(zoneBrush.at[0],zoneBrush.at[1],zoneBrush.r,zoneBrush.kind?ZONES[zoneBrush.kind].color:CREAM,.95);
  // build tools: the footprint being placed, the square under the road tool, the building picked for demolition
  if(ghost.mode==='building'&&ghost.rect){const c=ghost.ok?OK:BAD;fill(ghost.rect,c,.22);rect(ghost.rect,c,.95,false);}
  if(ghost.mode==='road'&&ghost.cell){const r={x0:ghost.cell[0],y0:ghost.cell[1],x1:ghost.cell[0]+1,y1:ghost.cell[1]+1};fill(r,CREAM,.25);rect(r,CREAM,.95,false);}
  if(ghost.mode==='demolish'&&ghost.sel){fill(ghost.sel,PICK,.18);rect(ghost.sel,PICK,.95,true);}
  // each settlement's hearth smoke rising over it (overview only; showcase): a column of soft grey puffs, drifting
  if(!close&&__SHOWCASE__){const pxu=Math.hypot(MV.Rx,MV.Ry)||1,R=Math.max(W,H*2)/pxu*.75,t=clock.time,col=rgb(0xc8c4bc),sh=rgb(0x6a6660);
    for(const st of nearSettlements(MC.x-R,MC.y-R,MC.x+R,MC.y+R)){const Hh=hearthOf(st);if(!Hh)continue;const[cx,cy,cz]=chimneyOf(Hh);
      for(let i=0;i<10;i++){const ph=(t*.05+i/10)%1,p=proj(cx+ph*ph*14,cy+ph*ph*5,cz+ph*55);if(!p)continue;const r=1.5+ph*4.5,a=.75*(1-ph*.8);
        for(let dy=-Math.ceil(r);dy<=Math.ceil(r);dy++)for(let dx=-Math.ceil(r);dx<=Math.ceil(r);dx++){const d=Math.hypot(dx,dy);if(d>r)continue;put(p[0]+dx,p[1]+dy,d>r-1?sh:col,a*(d>r-1?.6:1));}}}}
  // lairs: rumours, finds, or the whole layer while reviewing (overview only)
  if(!close)for(const m of lairMarks(W,H)){const p=at(m.x,m.y);if(!p)continue;const art=LAIR_ICON[m.kind],[c1,c2]=LAIR_COL[m.kind],a=m.faded?.45:1,sx=Math.round(p[0])-3,sy=Math.round(p[1])-8;
    const on=(r:number,c:number)=>r>=0&&c>=0&&r<7&&c<7&&art[r][c]!=='.';
    for(let r=-1;r<8;r++)for(let c=-1;c<8;c++)if(!on(r,c)&&(on(r-1,c)||on(r+1,c)||on(r,c-1)||on(r,c+1)))put(sx+c,sy+r,rgb(SHADOW),.85*a);
    for(let r=0;r<7;r++)for(let c=0;c<7;c++){const k=art[r][c];if(k!=='.')put(sx+c,sy+r,rgb(k==='y'?c2:c1),a);}
    for(let i=0;i<m.danger;i++){put(sx+1+i,sy+8,rgb(0xe0614f),a);put(sx+1+i,sy+9,rgb(SHADOW),.6*a);}}
  // the explorer marker, where you last stood
  if(P.placed){const p=proj(P.x,P.y,Math.max(0,P.z));
    if(p){const sx=Math.round(p[0]),sy=Math.round(p[1]),k=spriteScale(p,MARKER_PX),bob=Math.round(Math.sin(clock.time*4)*1.2),C:Record<string,RGB>={w:rgb(0xf1d6b0),r:rgb(0xb8402f)};
      for(let r=0;r<5;r++)for(let c=0;c<5;c++){const ch=MK[r][c];if(ch!=='.')block(sx+(c-2)*k,sy+(r-5)*k,k,C[ch],1);}
      const ay=sy+(bob-10)*k;for(let r=0;r<3;r++)for(let c=-2+r;c<=2-r;c++)block(sx+c*k,ay+r*k,k,[1,1,1],1);}}
  if(close)for(const v of px.values())out.push(v[0],v[1],v[2],v[3],v[4],v[5]);
  return out;
}
