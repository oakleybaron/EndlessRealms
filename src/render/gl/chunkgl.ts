// render/gl/chunkgl.ts — GPU copies of chunks for the "box" terrain: one instance per cell top (land or water)
// and one per vertical wall face. Used for distant terrain in first person.
import type {GL} from './glutil';
import {gl} from './core';
import {chunks,ck} from '../../world/stream';
import {CS,CSH,CM} from '../../world/chunk';
import type {Chunk} from '../../world/chunk';
import {BASEZ} from '../mapcam';

export interface BoxMesh { tops:WebGLVertexArrayObject; nTops:number; walls:WebGLVertexArrayObject; nWalls:number; bufs:WebGLBuffer[] }

// instance layouts (bytes): tops 16 = u8 lx,ly,wf,wh | rgba8 colour | f32 top | f32 wave phase
//                           walls 16 = u8 lx,ly,dir,side | rgba8 colour | f32 ztop | f32 zbot
const N=CS*CS;
const topsTmp=new ArrayBuffer(N*16),wallsTmp=new ArrayBuffer(N*4*16);

/** lod L: one instance per L×L block (sampled at the block's centre cell), for distant chunks */
export function buildBox(gl:GL,ch:Chunk,L=1):BoxMesh{
  const tu8=new Uint8Array(topsTmp),tu32=new Uint32Array(topsTmp),tf=new Float32Array(topsTmp);
  const wu8=new Uint8Array(wallsTmp),wu32=new Uint32Array(wallsTmp),wf=new Float32Array(wallsTmp);
  const top=ch.top,col=ch.col,n=CS/L,o2=L>>1;let nw=0;
  const at=(bx:number,by:number)=>((by*L+o2)<<CSH)|(bx*L+o2);
  for(let by=0;by<n;by++)for(let bx=0;bx<n;bx++){
    const c=at(bx,by),i=by*n+bx,o=i*16,t=top[c];
    tu8[o]=bx;tu8[o+1]=by;tu8[o+2]=ch.wf[c];tu8[o+3]=ch.wh[c];tu32[(o>>2)+1]=col[c];tf[(o>>2)+2]=t;tf[(o>>2)+3]=ch.wn[c];
    if(t<0)continue;
    // walls down to each lower neighbour (water counts as height 0); chunk edges go down to BASEZ (hidden where not needed)
    for(let d=0;d<4;d++){
      const nx=bx+(d===0?1:d===1?-1:0),ny=by+(d===2?1:d===3?-1:0);
      let zb=BASEZ;
      if(nx>=0&&ny>=0&&nx<n&&ny<n){const tn=top[at(nx,ny)];zb=tn<0?0:tn;if(zb>=t-1e-4)continue;}
      const w=nw*16;wu8[w]=bx;wu8[w+1]=by;wu8[w+2]=d;wu8[w+3]=ch.side[c];wu32[(w>>2)+1]=col[c];wf[(w>>2)+2]=t;wf[(w>>2)+3]=zb;nw++;
    }
  }
  const bufs:WebGLBuffer[]=[];
  const mk=(data:ArrayBufferView,setup:()=>void)=>{const vao=gl.createVertexArray()!;gl.bindVertexArray(vao);const b=gl.createBuffer()!;bufs.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);setup();gl.bindVertexArray(null);return vao;};
  const layout=()=>{ // shared by both instance kinds: uvec4 bytes, rgba8 colour, vec2 floats
    gl.enableVertexAttribArray(0);gl.vertexAttribIPointer(0,4,gl.UNSIGNED_BYTE,16,0);gl.vertexAttribDivisor(0,1);
    gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.UNSIGNED_BYTE,true,16,4);gl.vertexAttribDivisor(1,1);
    gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,16,8);gl.vertexAttribDivisor(2,1);};
  const tops=mk(new Uint8Array(topsTmp,0,n*n*16),layout);
  const walls=mk(new Uint8Array(wallsTmp,0,Math.max(1,nw)*16),layout);
  return {tops,nTops:n*n,walls,nWalls:nw,bufs};
}
export function freeBox(gl:GL,m:BoxMesh){gl.deleteVertexArray(m.tops);gl.deleteVertexArray(m.walls);for(const b of m.bufs)gl.deleteBuffer(b);}

const cache=new Map<Chunk,(BoxMesh|undefined)[]>();let sweep=0;
export function boxFor(ch:Chunk,L:number,allowBuild:boolean):BoxMesh|null{let e=cache.get(ch);if(!e){e=[];cache.set(ch,e);}
  let m=e[L];if(!m&&allowBuild){m=buildBox(gl,ch,L);e[L]=m;}return m||null;}
/** frees GPU copies of chunks the streamer has dropped */
export function sweepCache(){if(++sweep%60)return;for(const[ch,e]of cache)if(chunks.get(ck(ch.cx,ch.cy))!==ch){for(const m of e)if(m)freeBox(gl,m);cache.delete(ch);}}
