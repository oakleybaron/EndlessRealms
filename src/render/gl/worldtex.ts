// render/gl/worldtex.ts — the loaded world as GPU textures, for passes that read terrain per pixel.
// A toroidal window of 32×32 chunk slots (2048×2048 cells): chunk (cx,cy) lives in slot (cx&31, cy&31).
// A slot table records which chunk each slot currently holds, so stale slots read as "not loaded".
// Also keeps a coarse map of maximum heights per 16×16-cell block, dilated by one block, which lets rays
// skip empty space safely for up to 16 cells.
import {gl} from './core';
import {CS} from '../../world/chunk';
import {WORLD_SLOTS} from '../mapcam';
import type {Chunk} from '../../world/chunk';
import {isGlobe,RING_CHUNKS} from '../../world/shape';

export const SLOTS=WORLD_SLOTS,N=SLOTS*CS,BLK=16,NB=N/BLK,VOID_H=-10;
export const W={top:null as WebGLTexture|null,col:null as WebGLTexture|null,inf:null as WebGLTexture|null,
  hmax:null as WebGLTexture|null,slot:null as WebGLTexture|null};
const held:(Chunk|null)[]=new Array(SLOTS*SLOTS).fill(null),heldX=new Int32Array(SLOTS*SLOTS);
const raw=new Float32Array(NB*NB).fill(VOID_H),dil=new Float32Array(NB*NB).fill(VOID_H);

function tex(internal:number,w:number,h:number){const t=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,internal,w,h);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);return t;}
function init(){
  W.top=tex(gl.R16F,N,N);W.col=tex(gl.RGBA8,N,N);W.inf=tex(gl.RGBA8UI,N,N);W.hmax=tex(gl.R16F,NB,NB);W.slot=tex(gl.RG32I,SLOTS,SLOTS);
  gl.bindTexture(gl.TEXTURE_2D,W.slot);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,SLOTS,SLOTS,gl.RG_INTEGER,gl.INT,new Int32Array(SLOTS*SLOTS*2).fill(-0x40000000));
  gl.bindTexture(gl.TEXTURE_2D,W.hmax);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,NB,NB,gl.RED,gl.FLOAT,dil);
}
const infTmp=new Uint8Array(CS*CS*4);
/** Makes sure every given chunk is resident; returns how many were uploaded. On a globe a chunk is held as its copy
 *  nearest chunk column nearCx (the slot table records that copy's index, which is what the march asks for; the
 *  slots themselves repeat round the world, 960 being a whole number of 32) */
export function ensureResident(list:(Chunk|null)[],nearCx=0):number{
  if(!W.top)init();let n=0;
  for(const ch of list){if(!ch)continue;const s=(ch.cy&31)*SLOTS+(ch.cx&31),lx=isGlobe()?ch.cx+RING_CHUNKS*Math.round((nearCx-ch.cx)/RING_CHUNKS):ch.cx;
    if(held[s]===ch){if(heldX[s]!==lx){heldX[s]=lx;gl.bindTexture(gl.TEXTURE_2D,W.slot);gl.texSubImage2D(gl.TEXTURE_2D,0,ch.cx&31,ch.cy&31,1,1,gl.RG_INTEGER,gl.INT,new Int32Array([lx,ch.cy]));}continue;}
    upload(ch,s,lx);n++;}
  return n;
}
function upload(ch:Chunk,s:number,lx:number){
  held[s]=ch;heldX[s]=lx;const x0=(ch.cx&31)*CS,y0=(ch.cy&31)*CS;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  gl.bindTexture(gl.TEXTURE_2D,W.top);gl.texSubImage2D(gl.TEXTURE_2D,0,x0,y0,CS,CS,gl.RED,gl.FLOAT,ch.top);
  gl.bindTexture(gl.TEXTURE_2D,W.col);gl.texSubImage2D(gl.TEXTURE_2D,0,x0,y0,CS,CS,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(ch.col.buffer,ch.col.byteOffset,CS*CS*4));
  for(let c=0;c<CS*CS;c++){const w=ch.wn[c];infTmp[c*4]=ch.side[c];infTmp[c*4+1]=ch.wf[c];infTmp[c*4+2]=ch.wh[c];infTmp[c*4+3]=Math.floor((w-Math.floor(w))*256)&255;}
  gl.bindTexture(gl.TEXTURE_2D,W.inf);gl.texSubImage2D(gl.TEXTURE_2D,0,x0,y0,CS,CS,gl.RGBA_INTEGER,gl.UNSIGNED_BYTE,infTmp);
  gl.bindTexture(gl.TEXTURE_2D,W.slot);gl.texSubImage2D(gl.TEXTURE_2D,0,ch.cx&31,ch.cy&31,1,1,gl.RG_INTEGER,gl.INT,new Int32Array([lx,ch.cy]));
  // block maxima for this chunk, then re-dilate the blocks it can influence
  const bx0=x0/BLK,by0=y0/BLK,k=CS/BLK;
  for(let by=0;by<k;by++)for(let bx=0;bx<k;bx++){let m=VOID_H;for(let y=0;y<BLK;y++)for(let x=0;x<BLK;x++){const t=ch.top[(by*BLK+y)*CS+bx*BLK+x];if(t>m)m=t;}raw[(by0+by)*NB+bx0+bx]=Math.max(m,0);}
  const sub=new Float32Array((k+2)*(k+2));
  for(let j=-1;j<=k;j++)for(let i=-1;i<=k;i++){const X=(bx0+i+NB)%NB,Y=(by0+j+NB)%NB;let m=VOID_H;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)m=Math.max(m,raw[((Y+dy+NB)%NB)*NB+(X+dx+NB)%NB]);dil[Y*NB+X]=m;sub[(j+1)*(k+2)+i+1]=m;}
  gl.bindTexture(gl.TEXTURE_2D,W.hmax);
  // the (k+2)² neighbourhood may wrap around the edge of the window: upload block by block in that case
  if(bx0>0&&by0>0&&bx0+k<NB&&by0+k<NB)gl.texSubImage2D(gl.TEXTURE_2D,0,bx0-1,by0-1,k+2,k+2,gl.RED,gl.FLOAT,sub);
  else for(let j=-1;j<=k;j++)for(let i=-1;i<=k;i++){const X=(bx0+i+NB)%NB,Y=(by0+j+NB)%NB;gl.texSubImage2D(gl.TEXTURE_2D,0,X,Y,1,1,gl.RED,gl.FLOAT,new Float32Array([dil[Y*NB+X]]));}
}
/** GLSL access helpers; bind with bindWorld(prog, firstUnit) */
export const WORLD_GLSL=`
uniform highp sampler2D u_wTop,u_wMax;uniform sampler2D u_wCol;uniform highp usampler2D u_wInf;uniform highp isampler2D u_wSlot;
bool resident(ivec2 c){ivec2 ch=c>>6;return texelFetch(u_wSlot,ch&31,0).rg==ch;}
ivec2 wt(ivec2 c){return c&${N-1};}
`;
export function bindWorld(u:Record<string,WebGLUniformLocation|null>,unit:number){
  const set=(name:string,t:WebGLTexture|null,i:number)=>{gl.activeTexture(gl.TEXTURE0+unit+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(u[name],unit+i);};
  set('u_wTop',W.top,0);set('u_wCol',W.col,1);set('u_wInf',W.inf,2);set('u_wMax',W.hmax,3);set('u_wSlot',W.slot,4);
}
