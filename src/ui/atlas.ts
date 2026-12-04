// ui/atlas.ts — the atlas of a round world (world/shape.ts): past the map view's farthest zoom, the whole world as
// one painted map with its kingdoms (world/kingdoms.ts), wrapping east–west; zoom out further and it becomes a globe.
// Zoom back in (or press Esc) to return to the map, at the place you were looking at.
// The picture and the kingdoms are worked out once, in borrowed generation workers, the first time it opens.
// A prototype: it shows the whole world (no fog of war yet), and plane worlds have no atlas.
import {GLOBE,isGlobe,wrapX} from '../world/shape';
import {atlasSize,atlasRows,ATLAS} from '../world/atlasmap';
import {realmGrid,worldRealms} from '../world/kingdoms';
import type {Realms} from '../world/kingdoms';
import {spawnWorker} from '../world/stream';
import {SEED} from '../app/world';
import {app} from '../app/state';
import {MC} from '../render/mapcam';
import {P} from '../game/player';
import {game,onChange} from '../game/state';
import {clamp} from '../core/math';
import {setCruise} from './hud';
import {atlasMarks,atlasTap,LAIR_ICON,LAIR_COL} from './lairs';

const C=GLOBE.C;
const $=(id:string)=>document.getElementById(id)!;
/** view: centre (cx, cy) in world units, k CSS pixels per unit; flat while the world is at least as wide as the
 *  screen, a globe below that (its circumference the world's width at that zoom) */
export const atlas={open:false,ready:false,cx:0,cy:0,k:0,progress:0};
let land:HTMLCanvasElement|null=null,tint:HTMLCanvasElement|null=null,baked:ImageData|null=null,realms:Omit<Realms,'cost'>|null=null;
let borders:Path2D|null=null,dirty=true,startedAt=0;
const box=$('atlas'),cv=$('atlasView') as HTMLCanvasElement,ctx=cv.getContext('2d')!,chip=$('atlasChip'),note=$('atlasNote');

// ── zoom range: kMax shows about 5 km across (zooming in past it returns to the map); flat down to the world
// filling the width; then a globe, from filling the height down to a small one
const vw=()=>cv.clientWidth||innerWidth,vh=()=>cv.clientHeight||innerHeight;
const kMax=()=>vw()/5000,kFlat=()=>vw()/C,kMin=()=>kFlat()/3;
const isGlobeView=()=>atlas.k<kFlat();
/** the globe's radius (CSS px) at the current zoom */
const globeR=()=>{const t=Math.log(atlas.k/kMin())/Math.log(kFlat()/kMin());return Math.min(vw(),vh())*(.2+.26*clamp(t,0,1));};

/** opens the atlas over the map, centred where the map is looking */
export function openAtlas(){
  if(!isGlobe()||atlas.open)return false;
  setCruise(false);atlas.open=true;app.atlas=true;atlas.cx=MC.x;atlas.cy=MC.y;atlas.k=vw()/9000;box.hidden=false;document.body.classList.add('atlas');
  if(!atlas.ready&&!startedAt)build();else say(MC.x,MC.y);
  resize();dirty=true;return true;}
/** back to the map; with `here`, the map looks where the atlas did */
export function closeAtlas(here=false){
  if(!atlas.open)return;atlas.open=false;app.atlas=false;box.hidden=true;chip.hidden=true;document.body.classList.remove('atlas');
  if(here){MC.x=wrapX(atlas.cx);MC.y=clamp(atlas.cy,-GLOBE.Y*1.08,GLOBE.Y*1.08);}}

// ── the picture and the kingdoms, from workers (or here, a slice at a time, without them)
function build(){
  startedAt=performance.now();const{W,H}=atlasSize(),pix=new Uint32Array(W*H),STRIP=64;let left=Math.ceil(H/STRIP)+1;
  const done=()=>{if(--left>0){atlas.progress=1-left/(Math.ceil(H/STRIP)+1);note.textContent=`Drawing the atlas… ${Math.round(atlas.progress*100)}%`;return;}finish(pix);};
  const strips:number[][]=[];for(let j=0;j<H;j+=STRIP)strips.push([j,Math.min(H,j+STRIP)]);
  let workers:Worker[]=[];
  try{const n=clamp((navigator.hardwareConcurrency||4)-1,1,3);for(let i=0;i<n;i++)workers.push(spawnWorker(SEED));}catch{workers=[];}
  note.textContent='Drawing the atlas…';
  if(!workers.length){ // no workers: a strip at a time here
    const next=()=>{const s=strips.shift();if(s){pix.set(atlasRows(s[0],s[1]),s[0]*W);done();setTimeout(next,0);}else{const{cost:_c,...r}=worldRealms();realms=r;done();}};
    next();return;}
  let busy=workers.length;
  const feed=(w:Worker)=>{const s=strips.shift();if(s)w.postMessage({atlas:s});else{w.terminate();if(--busy===0)workers=[];}};
  workers.forEach((w,i)=>{w.onmessage=e=>{const d=e.data;
      if(d.atlas){pix.set(d.pix,d.atlas[0]*W);done();feed(w);}
      else if(d.realms){realms=d.realms;done();feed(w);}};
    if(i===0)w.postMessage({realms:true});else feed(w);});
}
function finish(pix:Uint32Array){
  const{W,H}=atlasSize();land=document.createElement('canvas');land.width=W;land.height=H;
  land.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pix.buffer as ArrayBuffer),W,H),0,0);
  const r=realms!,g=realmGrid();tint=document.createElement('canvas');tint.width=g.W;tint.height=g.H;
  const td=new ImageData(g.W,g.H);for(let q=0;q<r.owner.length;q++){const o=r.owner[q];if(o<0)continue;const c=r.kingdoms[o].color;td.data.set([c[0],c[1],c[2],84],q*4);}
  tint.getContext('2d')!.putImageData(td,0,0);
  borders=new Path2D();for(const l of r.borders){borders.moveTo(l[0],l[1]);for(let i=2;i<l.length;i+=2)borders.lineTo(l[i],l[i+1]);}
  // the globe's texture: the picture with the kingdoms painted in
  const b=document.createElement('canvas');b.width=W;b.height=H;const bx=b.getContext('2d')!;bx.drawImage(land,0,0);bx.imageSmoothingEnabled=true;bx.drawImage(tint,0,0,W,H);
  bx.setTransform(1/ATLAS.PX,0,0,1/ATLAS.PX,C/2/ATLAS.PX,-g.y0/ATLAS.PX);bx.lineWidth=1.6*ATLAS.PX;bx.strokeStyle='rgba(40,26,16,.85)';
  for(const o of[-C,0,C]){bx.save();bx.translate(o,0);bx.stroke(borders);bx.restore();}
  baked=bx.getImageData(0,0,W,H);atlas.ready=true;note.textContent='';dirty=true;if(atlas.open)say(atlas.cx,atlas.cy);}

// ── drawing
let dpr=1;
function resize(){dpr=Math.min(2,devicePixelRatio||1);cv.width=Math.round(vw()*dpr);cv.height=Math.round(vh()*dpr);dirty=true;}
addEventListener('resize',()=>{if(atlas.open)resize();});
/** run each frame while the atlas is open (main.ts); draws only when something changed */
export function drawAtlas(){
  if(!atlas.open||!dirty)return;dirty=false;
  const w=vw(),h=vh();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#0b1418';ctx.fillRect(0,0,w,h);
  if(!atlas.ready){ctx.fillStyle='#e8efe9';ctx.font='600 16px system-ui,sans-serif';ctx.textAlign='center';ctx.fillText(note.textContent||'Drawing the atlas…',w/2,h/2);return;}
  if(isGlobeView())drawGlobe(w,h);else drawFlat(w,h);
}
const{y0:Y0,H:AH}=atlasSize(),YT=-Y0,WH=AH*ATLAS.PX; // the picture's top edge, half-height and height in units
function drawFlat(w:number,h:number){
  const k=atlas.k,cx=atlas.cx,cy=clampY(atlas.cy,k,h);atlas.cy=cy;
  const left=cx-w/2/k,right=cx+w/2/k,L0=Math.floor((left+C/2)/C),L1=Math.floor((right+C/2)/C);
  ctx.setTransform(dpr*k,0,0,dpr*k,dpr*(w/2-cx*k),dpr*(h/2-cy*k));
  for(let L=L0;L<=L1;L++){const ox=-C/2+L*C;
    ctx.imageSmoothingEnabled=k*ATLAS.PX<2.5;ctx.drawImage(land!,ox,Y0,C,WH);
    ctx.imageSmoothingEnabled=true;ctx.drawImage(tint!,ox,Y0,C,WH);
    ctx.save();ctx.translate(L*C,0);ctx.lineJoin='round';
    ctx.strokeStyle='rgba(246,239,216,.55)';ctx.lineWidth=4.2/k;ctx.stroke(borders!);
    ctx.strokeStyle='rgba(44,28,16,.9)';ctx.lineWidth=1.8/k;ctx.stroke(borders!);ctx.restore();}
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const S=(x:number,y:number):[number,number]=>[w/2+(x-cx+C*Math.round((cx-x)/C))*k,h/2+(y-cy)*k];
  labels(S,w,h,k);lairs(S,left,right,cy-h/2/k,cy+h/2/k,w/k);}
/** lairs (ui/lairs.ts) once zoomed in to a country's width: worked out a few milliseconds a frame, so they fill in */
function lairs(S:(x:number,y:number)=>[number,number],x0:number,x1:number,y0:number,y1:number,across:number){
  if(across>24000)return;const{marks,done}=atlasMarks(x0,y0,x1,y1);if(!done)dirty=true;
  const hex=(c:number)=>'#'+c.toString(16).padStart(6,'0'),q=2;
  for(const m of marks){const[px,py]=S(m.x,m.y),art=LAIR_ICON[m.kind],[c1,c2]=LAIR_COL[m.kind],sx=Math.round(px)-7,sy=Math.round(py)-16;ctx.globalAlpha=m.faded?.45:1;
    const on=(r:number,c:number)=>r>=0&&c>=0&&r<7&&c<7&&art[r][c]!=='.';ctx.fillStyle='#1f2c38';
    for(let r=-1;r<8;r++)for(let c=-1;c<8;c++)if(!on(r,c)&&(on(r-1,c)||on(r+1,c)||on(r,c-1)||on(r,c+1)))ctx.fillRect(sx+c*q,sy+r*q,q,q);
    for(let r=0;r<7;r++)for(let c=0;c<7;c++){const ch=art[r][c];if(ch==='.')continue;ctx.fillStyle=hex(ch==='y'?c2:c1);ctx.fillRect(sx+c*q,sy+r*q,q,q);}
    ctx.fillStyle='#e0614f';for(let i=0;i<m.danger;i++)ctx.fillRect(sx+(1+i)*q,sy+8*q,q,q);}
  ctx.globalAlpha=1;}
/** the flat map never shows past the top or bottom of the picture */
function clampY(cy:number,k:number,h:number){const half=h/2/k;return half*2>=WH?Y0+WH/2:clamp(cy,Y0+half,Y0+WH-half);}
/** capitals and names, you and your banner (screen positions from S) */
function labels(S:(x:number,y:number)=>[number,number]|null,w:number,h:number,k:number){
  const r=realms!;ctx.textAlign='center';ctx.textBaseline='bottom';
  const big=k>vw()/9000;
  for(const kd of r.kingdoms){const p=S(kd.x,kd.y);if(!p||p[0]<-80||p[0]>w+80||p[1]<-40||p[1]>h+40)continue;
    ctx.fillStyle='#2b1c12';ctx.strokeStyle='#f6efd8';ctx.lineWidth=2;
    ctx.beginPath();ctx.rect(p[0]-3.5,p[1]-3.5,7,7);ctx.fill();ctx.stroke();
    if(kd.land<3&&!big)continue;
    ctx.font=`600 ${big?15:12}px Georgia,serif`;ctx.lineWidth=3.5;ctx.strokeStyle='rgba(246,239,216,.9)';ctx.strokeText(kd.name,p[0],p[1]-7);ctx.fillStyle='#2b1c12';ctx.fillText(kd.name,p[0],p[1]-7);}
  const s=game.settlement;if(s){const p=S(s.cell[0]+.5,s.cell[1]+.5);if(p)flag(p[0],p[1]);}
  if(P.placed){const p=S(P.x,P.y);if(p){ctx.fillStyle='#e8473a';ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(p[0],p[1]-7);ctx.lineTo(p[0]+6,p[1]);ctx.lineTo(p[0],p[1]+7);ctx.lineTo(p[0]-6,p[1]);ctx.closePath();ctx.fill();ctx.stroke();}}
  ctx.textBaseline='alphabetic';}
function flag(x:number,y:number){ctx.fillStyle='#2b1c12';ctx.fillRect(x-1,y-14,2,14);ctx.fillStyle='#d9472b';ctx.fillRect(x+1,y-14,9,6);ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.strokeRect(x+1,y-14,9,6);}

// the globe: each screen pixel in the disc looks up the baked picture (orthographic, lit from the upper left)
let gImg:ImageData|null=null;
function drawGlobe(w:number,h:number){
  const R=globeR(),bw=Math.min(cv.width,1100),scale=bw/cv.width,bh=Math.round(cv.height*scale);
  if(!gImg||gImg.width!==bw||gImg.height!==bh)gImg=new ImageData(bw,bh);
  const o=gImg.data,T=baked!.data,TW=baked!.width,TH=baked!.height,Rb=R*dpr*scale,cxp=bw/2,cyp=bh/2;o.fill(0);
  const tilt=latOf(atlas.cy),ct=Math.cos(tilt),st=Math.sin(tilt),lon0=(atlas.cx+C/2)/C;
  const Lx=-.5,Ly=.45,Lz=.74;
  for(let y=Math.max(0,Math.floor(cyp-Rb));y<Math.min(bh,Math.ceil(cyp+Rb));y++)for(let x=Math.max(0,Math.floor(cxp-Rb));x<Math.min(bw,Math.ceil(cxp+Rb));x++){
    const nx=(x+.5-cxp)/Rb,ny=-(y+.5-cyp)/Rb,d2=nx*nx+ny*ny;if(d2>1)continue;
    const nz=Math.sqrt(1-d2),y2=ny*ct+nz*st,z2=-ny*st+nz*ct,lat=Math.asin(clamp(y2,-1,1));
    let u=Math.atan2(nx,z2)/(2*Math.PI)+lon0;u-=Math.floor(u);
    const v=clamp((.5-lat/Math.PI),0,.9999),q=(Math.floor(v*TH)*TW+Math.floor(u*TW))*4,p=(y*bw+x)*4;
    const sh=.3+.85*Math.max(0,nx*Lx+ny*Ly+nz*Lz),rim=Math.pow(1-nz,2.2)*.6;
    o[p]=(T[q]*sh)*(1-rim)+120*rim;o[p+1]=(T[q+1]*sh)*(1-rim)+180*rim;o[p+2]=(T[q+2]*sh)*(1-rim)+230*rim;o[p+3]=255;}
  ctx.setTransform(1,0,0,1,0,0);
  const off=globeCanvas(bw,bh);off.getContext('2d')!.putImageData(gImg,0,0);
  ctx.fillStyle='#0b1418';ctx.fillRect(0,0,cv.width,cv.height);
  const glow=ctx.createRadialGradient(cv.width/2,cv.height/2,R*dpr*.95,cv.width/2,cv.height/2,R*dpr*1.18);glow.addColorStop(0,'rgba(110,180,225,.35)');glow.addColorStop(1,'rgba(110,180,225,0)');
  ctx.fillStyle=glow;ctx.fillRect(0,0,cv.width,cv.height);
  ctx.imageSmoothingEnabled=true;ctx.drawImage(off,0,0,cv.width,cv.height);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  // labels where they face us
  labels((x,y)=>{const lam=((x-atlas.cx)/C)*2*Math.PI,phi=latOf(y),X=Math.cos(phi)*Math.sin(lam),Y=Math.sin(phi),Z=Math.cos(phi)*Math.cos(lam);
    const yy=Y*ct-Z*st,zz=Y*st+Z*ct;if(zz<.15)return null;return[w/2+X*R,h/2-yy*R];},w,h,atlas.k);}
let gCanvas:HTMLCanvasElement|null=null;
function globeCanvas(bw:number,bh:number){if(!gCanvas)gCanvas=document.createElement('canvas');if(gCanvas.width!==bw||gCanvas.height!==bh){gCanvas.width=bw;gCanvas.height=bh;}return gCanvas;}
/** a world y as a latitude angle on the globe picture (the picture's top edge is the north pole) */
const latOf=(y:number)=>-(y/YT)*Math.PI/2;

// ── input: drag to pan (or turn the globe), wheel and pinch to zoom, tap for the kingdom there
const ptr=new Map<number,{x:number,y:number}>();let pinch:{d:number,k:number}|null=null,moved=0;
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=0;
  if(ptr.size===2){const[a,b]=[...ptr.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y)||1,k:atlas.k};}});
cv.addEventListener('pointermove',e=>{const p=ptr.get(e.pointerId);if(!p)return;const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;moved+=Math.abs(dx)+Math.abs(dy);
  if(pinch&&ptr.size>=2){const[a,b]=[...ptr.values()];zoomTo(pinch.k*Math.hypot(a.x-b.x,a.y-b.y)/pinch.d);return;}
  if(ptr.size!==1)return;
  if(isGlobeView()){const R=globeR();atlas.cx=wrapX(atlas.cx-dx/R*C/(2*Math.PI));atlas.cy=clamp(atlas.cy-dy/R*YT/(Math.PI/2),-YT*.95,YT*.95);}
  else{atlas.cx=wrapX(atlas.cx-dx/atlas.k);atlas.cy-=dy/atlas.k;}
  dirty=true;});
const up=(e:PointerEvent)=>{const was=ptr.size;ptr.delete(e.pointerId);if(ptr.size<2)pinch=null;if(was===1&&moved<6)tapAt(e.clientX,e.clientY);};
cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',e=>{ptr.delete(e.pointerId);if(ptr.size<2)pinch=null;});
// the same way round as the map's wheel (input/input.js): rolling on toward you keeps zooming out
cv.addEventListener('wheel',e=>{e.preventDefault();const f=Math.exp(e.deltaY*.0016);
  if(!isGlobeView()&&atlas.k*f>=kFlat()){const r=cv.getBoundingClientRect(),mx=e.clientX-r.left-vw()/2,my=e.clientY-r.top-vh()/2;
    atlas.cx=wrapX(atlas.cx+mx/atlas.k-mx/(atlas.k*f));atlas.cy+=my/atlas.k-my/(atlas.k*f);}
  zoomTo(atlas.k*f);},{passive:false});
/** zoom to k: in past the closest, back to the map at the place in view */
export function zoomTo(k:number){if(k>kMax()){closeAtlas(true);return;}atlas.k=Math.max(kMin(),k);dirty=true;}
function tapAt(x:number,y:number){if(!realms)return;const r=cv.getBoundingClientRect(),sx=x-r.left,sy=y-r.top;let wx:number,wy:number;
  if(isGlobeView()){const R=globeR(),nx=(sx-vw()/2)/R,ny=-(sy-vh()/2)/R,d2=nx*nx+ny*ny;if(d2>1){chip.hidden=true;return;}
    const nz=Math.sqrt(1-d2),t=latOf(atlas.cy),y2=ny*Math.cos(t)+nz*Math.sin(t),z2=-ny*Math.sin(t)+nz*Math.cos(t);
    wx=atlas.cx+Math.atan2(nx,z2)/(2*Math.PI)*C;wy=-Math.asin(clamp(y2,-1,1))/(Math.PI/2)*YT;}
  else{wx=atlas.cx+(sx-vw()/2)/atlas.k;wy=atlas.cy+(sy-vh()/2)/atlas.k;if(atlasTap(wx,wy+9/atlas.k,12/atlas.k)){chip.hidden=true;return;}}
  say(wx,wy);}
/** whose land a world point is, in the chip at the bottom */
function say(wx:number,wy:number){if(!realms)return;const g=realmGrid(),i=Math.floor((wrapX(wx)+C/2)/realms.grid),j=Math.floor((wy-g.y0)/realms.grid),o=j>=0&&j<g.H?realms.owner[j*g.W+((i%g.W)+g.W)%g.W]:-2;
  chip.textContent=o>=0?`Kingdom of ${realms.kingdoms[o].name}`:o===-1?'Wild land: no kingdom claims it':'Open sea';chip.hidden=false;}
onChange(w=>{if(w==='lairs'||w==='hero')dirty=true;}); // (the lair layer switched, or something found)
$('atlasClose').addEventListener('click',()=>closeAtlas(false));
$('atlasIn').addEventListener('click',()=>zoomTo(atlas.k*1.5));
$('atlasOut').addEventListener('click',()=>zoomTo(atlas.k/1.5));
addEventListener('keydown',e=>{if(!atlas.open)return;
  if(e.code==='Escape'){closeAtlas(false);e.preventDefault();}
  else if(e.code==='Equal'||e.code==='NumpadAdd')zoomTo(atlas.k*1.5);else if(e.code==='Minus'||e.code==='NumpadSubtract')zoomTo(atlas.k/1.5);
  else if(e.code.startsWith('Arrow')){const s=isGlobeView()?C/24:120/atlas.k;if(e.code==='ArrowLeft')atlas.cx=wrapX(atlas.cx-s);if(e.code==='ArrowRight')atlas.cx=wrapX(atlas.cx+s);
    if(e.code==='ArrowUp')atlas.cy-=s*.6;if(e.code==='ArrowDown')atlas.cy+=s*.6;dirty=true;e.preventDefault();}});
/** the atlas button shows on round worlds only */
export function atlasAvailable(){$('atlasBtn').hidden=!isGlobe();}
$('atlasBtn').addEventListener('click',()=>openAtlas());
/** test handle */
export const atlasDebug={get realms(){return realms;},get dirty(){return dirty;}};
