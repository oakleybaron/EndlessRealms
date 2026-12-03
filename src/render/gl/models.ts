// render/gl/models.ts — turns the renderer-neutral model descriptions (textured polygons, as built by
// render/cpu/models.js and ships.js) into GPU meshes with one texture atlas per model.
import {dX} from '../../world/shape';
import {gl} from './core';
import {Shelf} from './glutil';

export interface Tex { w:number; h:number; px:Uint32Array }
export interface Face { pts:number[][]; tex:Tex; n:number[]; dbl?:unknown }
export interface Mesh { vao:WebGLVertexArrayObject; buf:WebGLBuffer; count:number; atlas:WebGLTexture }

/** vertex: position xyz, atlas uv (texels), atlas rect (x0,y0,x1,y1), normal xyz, double-sided flag — 13 floats */
export const STRIDE=13;
export function vaoFor(buf:WebGLBuffer):WebGLVertexArrayObject{
  const vao=gl.createVertexArray()!;gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  const B=STRIDE*4;
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,B,0);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,B,12);
  gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.FLOAT,false,B,20);
  gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,3,gl.FLOAT,false,B,36);
  gl.enableVertexAttribArray(4);gl.vertexAttribPointer(4,1,gl.FLOAT,false,B,48);
  gl.bindVertexArray(null);return vao;
}

export interface Atlas { tex:WebGLTexture; place:Map<Tex,[number,number]> }
/** Packs textures into one atlas texture (1px gaps, nearest sampling). */
export function makeAtlas(texs:Tex[]):Atlas{
  const uniq=[...new Set(texs)].sort((a,b)=>b.h-a.h);
  let W=64;for(const t of uniq)W=Math.max(W,t.w+2);
  const area=uniq.reduce((s,t)=>s+(t.w+1)*(t.h+1),0);W=Math.max(W,1<<Math.ceil(Math.log2(Math.sqrt(area)*1.3)));
  let H=W,place=new Map<Tex,[number,number]>();
  for(;;){const sh=new Shelf(W,H);place=new Map();let ok=true;for(const t of uniq){const p=sh.place(t.w,t.h);if(!p){ok=false;break;}place.set(t,p);}if(ok)break;H*=2;}
  const px=new Uint32Array(W*H);
  for(const[t,[x0,y0]]of place)for(let y=0;y<t.h;y++)px.set(t.px.subarray(y*t.w,(y+1)*t.w),(y0+y)*W+x0);
  const tex=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,W,H,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(px.buffer));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  return {tex,place};
}

/** Appends fan-triangulated faces to a float array (positions relative to ox,oy). */
export function pushFaces(out:number[],faces:Face[],atlas:Atlas,ox=0,oy=0){
  for(const f of faces){const[ax,ay]=atlas.place.get(f.tex)!,r=[ax,ay,ax+f.tex.w,ay+f.tex.h],P=f.pts;
    for(let i=1;i<P.length-1;i++)for(const p of[P[0],P[i],P[i+1]])out.push(dX(p[0]-ox),p[1]-oy,p[2],ax+p[3],ay+p[4],r[0],r[1],r[2],r[3],f.n[0],f.n[1],f.n[2],f.dbl?1:0);}
}
export function buildMesh(faces:Face[],ox=0,oy=0):Mesh{
  const atlas=makeAtlas(faces.map(f=>f.tex)),v:number[]=[];pushFaces(v,faces,atlas,ox,oy);
  const buf=gl.createBuffer()!;gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.STATIC_DRAW);
  return {vao:vaoFor(buf),buf,count:v.length/STRIDE,atlas:atlas.tex};
}
export function freeMesh(m:Mesh){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.buf);gl.deleteTexture(m.atlas);}
