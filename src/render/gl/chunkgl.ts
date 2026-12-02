// render/gl/chunkgl.ts — GPU copies of chunks for the "box" terrain: one instance per cell top (land or water)
// and one per vertical wall face. Used by the map view and by distant terrain in first person.
import type {GL} from './glutil';
import {CS,CSH,CM} from '../../world/chunk';
import type {Chunk} from '../../world/chunk';
import {BASEZ} from '../mapcam';

export interface BoxMesh { tops:WebGLVertexArrayObject; nTops:number; walls:WebGLVertexArrayObject; nWalls:number; bufs:WebGLBuffer[] }

// instance layouts (bytes): tops 16 = u8 lx,ly,wf,wh | rgba8 colour | f32 top | f32 wave phase
//                           walls 16 = u8 lx,ly,dir,side | rgba8 colour | f32 ztop | f32 zbot
const N=CS*CS;
const topsTmp=new ArrayBuffer(N*16),wallsTmp=new ArrayBuffer(N*4*16);

export function buildBox(gl:GL,ch:Chunk):BoxMesh{
  const tu8=new Uint8Array(topsTmp),tu32=new Uint32Array(topsTmp),tf=new Float32Array(topsTmp);
  const wu8=new Uint8Array(wallsTmp),wu32=new Uint32Array(wallsTmp),wf=new Float32Array(wallsTmp);
  const top=ch.top,col=ch.col;let nw=0;
  for(let c=0;c<N;c++){
    const lx=c&CM,ly=c>>CSH,o=c*16,t=top[c];
    tu8[o]=lx;tu8[o+1]=ly;tu8[o+2]=ch.wf[c];tu8[o+3]=ch.wh[c];tu32[(o>>2)+1]=col[c];tf[(o>>2)+2]=t;tf[(o>>2)+3]=ch.wn[c];
    if(t<0)continue;
    // walls down to each lower neighbour (water counts as height 0); chunk edges go down to BASEZ (hidden where not needed)
    for(let d=0;d<4;d++){
      const nx=lx+(d===0?1:d===1?-1:0),ny=ly+(d===2?1:d===3?-1:0);
      let zb=BASEZ;
      if(nx>=0&&ny>=0&&nx<CS&&ny<CS){const tn=top[(ny<<CSH)|nx];zb=tn<0?0:tn;if(zb>=t-1e-4)continue;}
      const w=nw*16;wu8[w]=lx;wu8[w+1]=ly;wu8[w+2]=d;wu8[w+3]=ch.side[c];wu32[(w>>2)+1]=col[c];wf[(w>>2)+2]=t;wf[(w>>2)+3]=zb;nw++;
    }
  }
  const bufs:WebGLBuffer[]=[];
  const mk=(data:ArrayBufferView,setup:()=>void)=>{const vao=gl.createVertexArray()!;gl.bindVertexArray(vao);const b=gl.createBuffer()!;bufs.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);setup();gl.bindVertexArray(null);return vao;};
  const layout=()=>{ // shared by both instance kinds: uvec4 bytes, rgba8 colour, vec2 floats
    gl.enableVertexAttribArray(0);gl.vertexAttribIPointer(0,4,gl.UNSIGNED_BYTE,16,0);gl.vertexAttribDivisor(0,1);
    gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.UNSIGNED_BYTE,true,16,4);gl.vertexAttribDivisor(1,1);
    gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,16,8);gl.vertexAttribDivisor(2,1);};
  const tops=mk(new Uint8Array(topsTmp,0,N*16),layout);
  const walls=mk(new Uint8Array(wallsTmp,0,Math.max(1,nw)*16),layout);
  return {tops,nTops:N,walls,nWalls:nw,bufs};
}
export function freeBox(gl:GL,m:BoxMesh){gl.deleteVertexArray(m.tops);gl.deleteVertexArray(m.walls);for(const b of m.bufs)gl.deleteBuffer(b);}
