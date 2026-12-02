// render/gl/mapgl.ts — the map view on the GPU: box terrain, water, cloud shadows, shoreline reflections.
import {gl,T,OFF,targets,commonUniforms,blit,FULLSCREEN_VS} from './core';
import {program,rgbOfABGR,flatRGB} from './glutil';
import type {Program} from './glutil';
import {HEAD,COMMON,WATER} from './glsl';
import {buildBox,freeBox} from './chunkgl';
import type {BoxMesh} from './chunkgl';
import {mapFrame,MC,FY,FZ,ZMAX} from '../mapcam';
import {abgr,lightRGB} from '../../core/color';
import {SIDEPAL} from '../../world/palette';
import {L3,LXY} from '../../world/sun';
import {CS} from '../../world/chunk';
import type {Chunk} from '../../world/chunk';
import {chunks,ck} from '../../world/stream';
import {clock} from '../../app/state';
import {BG} from '../cpu/palette';
import {drawMapExtras} from './mapextras';

const PROJ=`
layout(location=0) in uvec4 a_b;layout(location=1) in vec4 a_col;layout(location=2) in vec2 a_f;
uniform vec2 u_org;uniform ivec2 u_orgCell;uniform vec4 u_cam;uniform vec4 u_scr;uniform vec2 u_dr;
const float FY=${FY},FZ=${FZ};
flat out uvec4 v_b;flat out vec4 v_col;flat out vec2 v_f;flat out ivec2 v_c;
vec4 project(vec2 rel,float z){float u=rel.x*u_cam.x+rel.y*u_cam.y,v=rel.x*u_cam.z+rel.y*u_cam.w;
  float sx=u_scr.z+u,sy=u_scr.w-v*FY-z*FZ-.5;return vec4(sx/u_scr.x*2.-1.,1.-sy/u_scr.y*2.,((FZ*v-FY*z)-u_dr.x)*u_dr.y*2.-1.,1.);}
void pass(){v_b=a_b;v_col=a_col;v_f=a_f;v_c=u_orgCell+ivec2(a_b.xy);}
`;
const TOPS_VS=HEAD+PROJ+`void main(){vec2 k=vec2(float(gl_VertexID&1),float(gl_VertexID>>1));
  gl_Position=project(u_org+vec2(a_b.xy)+k,max(a_f.x,0.));pass();}`;
const WALLS_VS=HEAD+PROJ+`out float v_dpx;
void main(){int d=int(a_b.z);float t=float(gl_VertexID&1),hs=float(gl_VertexID>>1);vec2 p0,p1;
  if(d==0){p0=vec2(1,0);p1=vec2(1,1);}else if(d==1){p0=vec2(0,1);p1=vec2(0,0);}else if(d==2){p0=vec2(1,1);p1=vec2(0,1);}else{p0=vec2(0,0);p1=vec2(1,0);}
  float z=mix(a_f.x,a_f.y,hs);gl_Position=project(u_org+vec2(a_b.xy)+mix(p0,p1,t),z);v_dpx=(a_f.x-z)*FZ;pass();}`;
const FS_HEAD=HEAD+COMMON+`flat in uvec4 v_b;flat in vec4 v_col;flat in vec2 v_f;flat in ivec2 v_c;
layout(location=0) out vec4 o_col;layout(location=1) out vec4 o_mask;const float FY=${FY},FZ=${FZ};`;
const TOPS_FS=FS_HEAD+WATER+`void main(){int cl=cloudLevel(v_c);vec3 p;float m;
  if(v_f.x<0.){float depth=-v_f.x;p=waterColor(int(v_b.z),int(v_b.w),depth,v_f.y,v_c,true);m=depth<8.?(1.+min(254.,floor(depth*30.)))/255.:1.;}
  else{p=v_col.rgb;m=0.;}
  o_col=vec4(cloudMul(p,cl),1.);o_mask=vec4(m,0.,0.,1.);}`;
const WALLS_FS=FS_HEAD+`in float v_dpx;uniform vec3 u_S1[11],u_S2[11];
void main(){int cl=cloudLevel(v_c),sd=int(v_b.w);float span=(v_f.x-v_f.y)*FZ+FY,dp=v_dpx+FY;
  vec3 c=span<=3.||dp<2.?v_col.rgb:dp<7.?u_S1[sd]:u_S2[sd];
  o_col=vec4(cloudMul(c,cl),1.);o_mask=vec4(0.,0.,0.,1.);}`;
// shoreline reflections: each shallow-water pixel mirrors the land just above it on screen (same as the CPU view)
const REFL_FS=HEAD+COMMON+`uniform sampler2D u_col,u_mask;uniform ivec2 u_wh;uniform int u_rq;out vec4 o;
bool land(ivec2 p){return texelFetch(u_mask,p,0).r<.5/255.;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int x=p.x,yd=u_wh.y-1-p.y;vec4 c=texelFetch(u_col,p,0);
  int m=int(texelFetch(u_mask,p,0).r*255.+.5);if(m==0||m==255){o=c;return;}
  int d=0;for(int k=1;k<=26;k++){int yy=yd-k;if(yy<0)break;if(land(ivec2(x,u_wh.y-1-yy))){d=k;break;}}
  if(d==0){o=c;return;}int ym=yd-2*d;if(ym<0){o=c;return;}
  int xj=x+(h32(yd,u_rq,5)>.82?1:0);if(xj>=u_wh.x)xj=x;ivec2 sp=ivec2(xj,u_wh.y-1-ym);if(!land(sp)){o=c;return;}
  vec3 s=mulPix(texelFetch(u_col,sp,0).rgb,vec3(.78,.83,.9));o=vec4(floor((c.rgb+(s-c.rgb)*(.52*(1.-float(d)/26.)))*255.+.001)/255.,1.);}`;

let tops:Program,walls:Program,refl:Program;
const cache=new Map<Chunk,BoxMesh>();
let sweep=0;
export function initMapGL(){
  tops=program(gl,TOPS_VS,TOPS_FS,'map-tops');walls=program(gl,WALLS_VS,WALLS_FS,'map-walls');refl=program(gl,FULLSCREEN_VS,REFL_FS,'map-refl');
}
export function boxFor(ch:Chunk,allowBuild:boolean):BoxMesh|null{let m=cache.get(ch);if(!m&&allowBuild){m=buildBox(gl,ch);cache.set(ch,m);}return m||null;}
/** frees GPU copies of chunks the streamer has dropped */
export function sweepCache(){if(++sweep%60)return;for(const[ch,m]of cache)if(chunks.get(ck(ch.cx,ch.cy))!==ch){freeBox(gl,m);cache.delete(ch);}}

export function renderMapGL(W:number,H:number,S:number,buildAll=false){
  const mf=mapFrame(W,H);const{Rx,Ry,Fx,Fy,cx,cy,vS,vE,grid}=mf;
  targets(W,H);sweepCache();
  const t=clock.time;
  // build missing chunk meshes, nearest first, within a time budget
  const t0=performance.now();
  const todo=grid.filter(ch=>ch&&!cache.has(ch)) as Chunk[];
  todo.sort((a,b)=>Math.hypot((a.cx+.5)*CS-MC.x,(a.cy+.5)*CS-MC.y)-Math.hypot((b.cx+.5)*CS-MC.x,(b.cy+.5)*CS-MC.y));
  for(const ch of todo){if(!buildAll&&performance.now()-t0>6)break;boxFor(ch,true);}
  // side colours depend on which way the camera faces the sun
  const fs=.6+.42*Math.max(0,(Fx*L3.x+Fy*L3.y)/LXY);
  const S1=flatRGB(SIDEPAL.map(c=>rgbOfABGR(abgr(lightRGB(c,fs))))),S2=flatRGB(SIDEPAL.map(c=>rgbOfABGR(abgr(lightRGB(c,fs*.82)))));
  const dmin=FZ*(vS-40)-FY*(ZMAX+40),dmax=FZ*(vE+40)+FY*40;
  gl.bindFramebuffer(gl.FRAMEBUFFER,T.sceneFbo);gl.viewport(0,0,W,H);
  const bg=rgbOfABGR(BG);gl.clearBufferfv(gl.COLOR,0,[bg[0],bg[1],bg[2],1]);gl.clearBufferfv(gl.COLOR,1,[1,0,0,1]);gl.clearBufferfi(gl.DEPTH_STENCIL,0,1,0);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
  for(const p of[tops,walls]){
    gl.useProgram(p.prog);commonUniforms(p,t);
    gl.uniform4f(p.u.u_cam,Rx,Ry,Fx,Fy);gl.uniform4f(p.u.u_scr,W,H,cx,cy);gl.uniform2f(p.u.u_dr,dmin,1/(dmax-dmin));
    if(p===walls){gl.uniform3fv(p.u.u_S1,S1);gl.uniform3fv(p.u.u_S2,S2);}
    for(const ch of grid){if(!ch)continue;const m=cache.get(ch);if(!m)continue;
      gl.uniform2f(p.u.u_org,ch.cx*CS-MC.x,ch.cy*CS-MC.y);gl.uniform2i(p.u.u_orgCell,ch.cx*CS+OFF,ch.cy*CS+OFF);
      if(p===tops){gl.bindVertexArray(m.tops);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,m.nTops);}
      else if(m.nWalls){gl.bindVertexArray(m.walls);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,m.nWalls);}}
  }
  gl.bindVertexArray(null);
  // reflections into the post target
  gl.bindFramebuffer(gl.FRAMEBUFFER,T.postFbo);gl.viewport(0,0,W,H);gl.disable(gl.DEPTH_TEST);
  gl.useProgram(refl.prog);commonUniforms(refl,t);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T.colA);gl.uniform1i(refl.u.u_col,0);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,T.mask);gl.uniform1i(refl.u.u_mask,1);
  gl.uniform2i(refl.u.u_wh,W,H);gl.uniform1i(refl.u.u_rq,Math.floor(t*6));
  gl.drawArrays(gl.TRIANGLES,0,3);
  // ships, sails and the explorer marker, depth-tested against the terrain
  drawMapExtras(mf,W,H,dmin,dmax);
  blit(T.colB!,S,true);
}
