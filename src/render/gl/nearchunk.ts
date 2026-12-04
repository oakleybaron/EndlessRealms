// render/gl/nearchunk.ts — GPU data for chunks close to the first-person camera: a smooth ground mesh (heights
// on the cell lattice), per-cell data textures with a one-cell border from the neighbours, and instance lists
// for tree and hedge billboards.
import {gl} from './core';
import {spriteRect} from './spriteatlas';
import {CS,CSH,CM,TREE_STRIDE,HEDGE_STRIDE,PLANT_STRIDE} from '../../world/chunk';
import type {Chunk} from '../../world/chunk';
import {chunkAt} from '../../world/stream';
import {treeSprite,hedgeSprite,plantSprite} from '../cpu/sprites';
import {art} from '../artrules';

export interface NearMesh { ground:WebGLVertexArrayObject; heights:WebGLBuffer; gc:WebGLTexture; inf:WebGLTexture; fl:WebGLTexture;
  trees:WebGLVertexArrayObject|null; nTrees:number; hedges:WebGLVertexArrayObject|null; nHedges:number; plants:WebGLVertexArrayObject|null; nPlants:number; bufs:WebGLBuffer[]; complete:boolean }

const L=CS+1,B=CS+2;
let index:WebGLBuffer|null=null;const N_IDX=CS*CS*6;
function indexBuf(){if(index)return index;const a=new Uint16Array(N_IDX);let k=0;
  for(let j=0;j<CS;j++)for(let i=0;i<CS;i++){const v=j*L+i;a[k++]=v;a[k++]=v+1;a[k++]=v+L;a[k++]=v+1;a[k++]=v+L+1;a[k++]=v+L;}
  index=gl.createBuffer()!;gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,a,gl.STATIC_DRAW);return index;}

/** cell (lx,ly) relative to this chunk, looked up in a neighbour if outside; null if that neighbour isn't loaded */
function cellOf(ch:Chunk,lx:number,ly:number):[Chunk,number]|null{
  if(lx>=0&&ly>=0&&lx<CS&&ly<CS)return[ch,(ly<<CSH)|lx];
  const n=chunkAt(ch.cx*CS+lx,ch.cy*CS+ly);if(!n)return null;return[n,((ly&CM)<<CSH)|(lx&CM)];}

/** instance layout for billboards (24 bytes): f32 x,y (chunk-local), f32 ground, f32 height, u16 atlas x,y,w,h; with
 *  far (the trees drawn twice, render/cpu/trees.ts), 32 bytes: then u16 atlas x,y,w,h of the half-size copy too */
function billboards(xs:number[],far=false):{vao:WebGLVertexArrayObject,buf:WebGLBuffer}{
  const per=far?12:8,B=far?32:24,n=xs.length/per,ab=new ArrayBuffer(n*B),f=new Float32Array(ab),u=new Uint16Array(ab);
  for(let i=0;i<n;i++){const o=i*per,fo=i*B/4,uo=i*B/2;for(let k=0;k<4;k++)f[fo+k]=xs[o+k];for(let k=0;k<per-4;k++)u[uo+8+k]=xs[o+4+k];}
  const vao=gl.createVertexArray()!;gl.bindVertexArray(vao);const buf=gl.createBuffer()!;gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,ab,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,B,0);gl.vertexAttribDivisor(0,1);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.UNSIGNED_SHORT,false,B,16);gl.vertexAttribDivisor(1,1);
  if(far){gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.UNSIGNED_SHORT,false,B,24);gl.vertexAttribDivisor(2,1);}
  gl.bindVertexArray(null);return{vao,buf};
}

export function buildNear(ch:Chunk):NearMesh{
  let complete=true;const ox=ch.cx*CS,oy=ch.cy*CS;
  // lattice heights (bare ground), continuing into the +x/+y neighbours
  const hz=new Float32Array(L*L);
  for(let j=0;j<L;j++)for(let i=0;i<L;i++){const c=cellOf(ch,i,j);if(c)hz[j*L+i]=c[0].gnd[c[1]];else{complete=false;hz[j*L+i]=ch.gnd[(Math.min(j,CM)<<CSH)|Math.min(i,CM)];}}
  // per-cell data with a one-cell border
  const gc=new Uint32Array(B*B),inf=new Uint8Array(B*B*4),fl=new Float32Array(B*B*4);
  for(let j=0;j<B;j++)for(let i=0;i<B;i++){let c=cellOf(ch,i-1,j-1);if(!c){complete=false;c=[ch,(Math.min(Math.max(j-1,0),CM)<<CSH)|Math.min(Math.max(i-1,0),CM)];}
    const[q,k]=c,t=j*B+i,g=q.gcol[k],gn=q.gnd[k],tp=q.top[k];
    gc[t]=(g||q.col[k])|0xff000000;
    inf[t*4]=q.wf[k];inf[t*4+1]=q.wh[k];inf[t*4+2]=q.side[k];inf[t*4+3]=(gn<0?1:0)|(tp<0?2:0)|(g?0:4);
    fl[t*4]=gn;fl[t*4+1]=tp;fl[t*4+2]=q.wn[k];}
  // bit 8: fresh water at one of the square's corners (this cell, +x, +y, +xy), so the ground shader only looks
  // at the neighbours where a water line can run
  for(let j=0;j<B-1;j++)for(let i=0;i<B-1;i++){const t=j*B+i;if(inf[t*4+2]===11||inf[(t+1)*4+2]===11||inf[(t+B)*4+2]===11||inf[(t+B+1)*4+2]===11)inf[t*4+3]|=8;}
  const mkTex=(internal:number,format:number,type:number,data:ArrayBufferView)=>{const tx=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,tx);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    gl.texImage2D(gl.TEXTURE_2D,0,internal,B,B,0,format,type,data);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);return tx;};
  const bufs:WebGLBuffer[]=[];
  const ground=gl.createVertexArray()!;gl.bindVertexArray(ground);const heights=gl.createBuffer()!;bufs.push(heights);
  gl.bindBuffer(gl.ARRAY_BUFFER,heights);gl.bufferData(gl.ARRAY_BUFFER,hz,gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,1,gl.FLOAT,false,4,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuf());gl.bindVertexArray(null);
  // billboards
  // (by the art rules, the sprites drawn twice, with their half-size copies: render/cpu/sprites.js)
  const T=ch.trees,tl:number[]=[],twice=art.rules;
  for(let i=0;i<T.length;i+=TREE_STRIDE){const sp=treeSprite(T[i+3],T[i+6],((T[i]*7+T[i+1]*13)&3)%3),r=spriteRect(sp);
    tl.push(T[i]-ox,T[i+1]-oy,T[i+2],T[i+4],...r,...(twice?spriteRect(sp.far??sp):[]));}
  const Hg=ch.hedge,hl:number[]=[];
  for(let i=0;i<Hg.length;i+=HEDGE_STRIDE){const sp=hedgeSprite(Hg[i+3]);hl.push(Hg[i]-ox,Hg[i+1]-oy,Hg[i+2],1.7+Hg[i+3]*.18,...spriteRect(sp),...(twice?spriteRect(sp.far??sp):[]));}
  const Pl=ch.plants,pl:number[]=[];
  for(let i=0;i<Pl.length;i+=PLANT_STRIDE){const sp=plantSprite(Pl[i+4]>>2,Pl[i+4]&3);pl.push(Pl[i]-ox,Pl[i+1]-oy,Pl[i+2],Pl[i+3],...spriteRect(sp),...(twice?spriteRect(sp.far??sp):[]));}
  let trees=null,hedges=null,plants=null;
  if(pl.length){const b=billboards(pl,twice);plants=b.vao;bufs.push(b.buf);}
  if(tl.length){const b=billboards(tl,twice);trees=b.vao;bufs.push(b.buf);}
  if(hl.length){const b=billboards(hl,twice);hedges=b.vao;bufs.push(b.buf);}
  return {ground,heights,gc:mkTex(gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(gc.buffer)),inf:mkTex(gl.RGBA8UI,gl.RGBA_INTEGER,gl.UNSIGNED_BYTE,inf),
    fl:mkTex(gl.RGBA32F,gl.RGBA,gl.FLOAT,fl),trees,nTrees:tl.length/(twice?12:8),hedges,nHedges:hl.length/(twice?12:8),plants,nPlants:pl.length/(twice?12:8),bufs,complete};
}
export function freeNear(m:NearMesh){gl.deleteVertexArray(m.ground);if(m.trees)gl.deleteVertexArray(m.trees);if(m.hedges)gl.deleteVertexArray(m.hedges);if(m.plants)gl.deleteVertexArray(m.plants);
  for(const b of m.bufs)gl.deleteBuffer(b);for(const t of[m.gc,m.inf,m.fl])gl.deleteTexture(t);}
export {N_IDX};
