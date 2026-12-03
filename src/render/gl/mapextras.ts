// render/gl/mapextras.ts — ships (with wakes), turning windmill sails and the explorer marker in the GL map view.
import {dX} from '../../world/shape';
import {gl,T} from './core';
import {program,rgbOfABGR} from './glutil';
import type {Program} from './glutil';
import {HEAD,COMMON} from './glsl';
import {buildMesh,makeAtlas,pushFaces,vaoFor,STRIDE} from './models';
import type {Mesh,Atlas,Face} from './models';
import {MC,FY,FZ} from '../mapcam';
import type {MapFrame} from '../mapcam';
import {SHIPS} from '../../game/ships';
import {clock} from '../../app/state';
import {shipModel,shipPose} from '../cpu/ships';
import {millInfo} from '../cpu/mills';
import {BLADE,STOCK,millBlades} from '../cpu/models';
import {FOAM} from '../cpu/palette';
import {L3} from '../../world/sun';
import {mapOverlay} from '../overlays';
import {constructionSites} from '../models/construction';

const MODEL_VS=HEAD+`layout(location=0) in vec3 a_p;layout(location=1) in vec2 a_uv;layout(location=2) in vec4 a_rect;layout(location=3) in vec3 a_n;layout(location=4) in float a_dbl;
uniform mat4 u_m;uniform vec2 u_nrot;uniform vec4 u_cam;uniform vec4 u_scr;uniform vec2 u_dr;const float FY=${FY},FZ=${FZ};
out vec2 v_uv;flat out vec4 v_rect;flat out vec3 v_n;flat out float v_dbl;
void main(){v_dbl=a_dbl;vec4 w=u_m*vec4(a_p,1.);float u=w.x*u_cam.x+w.y*u_cam.y,v=w.x*u_cam.z+w.y*u_cam.w;
  float sx=u_scr.z+u,sy=u_scr.w-v*FY-w.z*FZ-.5;
  gl_Position=vec4(sx/u_scr.x*2.-1.,1.-sy/u_scr.y*2.,((FZ*v-FY*w.z)-u_dr.x)*u_dr.y*2.-1.,1.);
  v_uv=a_uv;v_rect=a_rect;v_n=vec3(a_n.x*u_nrot.x-a_n.y*u_nrot.y,a_n.x*u_nrot.y+a_n.y*u_nrot.x,a_n.z);}`;
export const MODEL_FS_BODY=`
in vec2 v_uv;flat in vec4 v_rect;flat in vec3 v_n;flat in float v_dbl;uniform sampler2D u_atlas;uniform int u_lit;uniform vec3 u_L3;
vec4 modelTexel(){ivec2 t=clamp(ivec2(floor(v_uv)),ivec2(v_rect.xy),ivec2(v_rect.zw)-1);return texelFetch(u_atlas,t,0);}
vec3 modelLight(vec3 p){if(u_lit==0)return p;float lf=clamp(1.+.85*(dot(v_n,u_L3)-u_L3.z),.5,1.3);return lf==1.?p:mulPix(p,vec3(lf,lf,lf*1.02));}`;
const MODEL_FS=HEAD+COMMON+MODEL_FS_BODY+`uniform vec3 u_view;out vec4 o;void main(){if(v_dbl<.5&&dot(v_n,u_view)>=0.)discard;vec4 c=modelTexel();if(c.a<.5)discard;o=vec4(modelLight(c.rgb),1.);}`;
const PTS_VS=HEAD+`layout(location=0) in vec2 a_xy;layout(location=1) in vec4 a_c;uniform vec2 u_wh;out vec4 v_c;
void main(){gl_PointSize=1.;gl_Position=vec4((a_xy.x+.5)/u_wh.x*2.-1.,1.-(a_xy.y+.5)/u_wh.y*2.,0.,1.);v_c=a_c;}`;
const PTS_FS=HEAD+`in vec4 v_c;uniform sampler2D u_mask;uniform int u_onWater;out vec4 o;
void main(){if(u_onWater==1&&texelFetch(u_mask,ivec2(gl_FragCoord.xy),0).r<.5/255.)discard;o=v_c;}`;

let modelP:Program,ptsP:Program,ready=false;
const shipMeshes:Mesh[]=[];
let bladeAtlas:Atlas,bladeBuf:WebGLBuffer,bladeVao:WebGLVertexArrayObject,ptsBuf:WebGLBuffer,ptsVao:WebGLVertexArrayObject;
function init(){
  modelP=program(gl,MODEL_VS,MODEL_FS,'map-model');ptsP=program(gl,PTS_VS,PTS_FS,'map-points');
  bladeAtlas=makeAtlas([BLADE,STOCK]);bladeBuf=gl.createBuffer()!;bladeVao=vaoFor(bladeBuf);
  ptsBuf=gl.createBuffer()!;ptsVao=gl.createVertexArray()!;gl.bindVertexArray(ptsVao);gl.bindBuffer(gl.ARRAY_BUFFER,ptsBuf);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,24,8);
  gl.bindVertexArray(null);ready=true;
}
const ID=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
/** texture atlases for buildings under construction, by building id (shared with first person) */
const siteAtlases=new Map<number,{n:number,a:Atlas}>();
export function siteAtlas(id:number,texs:import('./models').Tex[]):Atlas{const c=siteAtlases.get(id);if(c&&c.n===texs.length&&texs.every(t=>c.a.place.has(t)))return c.a;
  if(c)gl.deleteTexture(c.a.tex);const a=makeAtlas(texs);siteAtlases.set(id,{n:texs.length,a});
  if(siteAtlases.size>24){const k=siteAtlases.keys().next().value!;gl.deleteTexture(siteAtlases.get(k)!.a.tex);siteAtlases.delete(k);}return a;}

/** the four sails of every visible windmill, as textured quads (same geometry as the CPU view) */
export function bladeFaces(grid:(import('../../world/chunk').Chunk|null)[],t:number):Face[]{
  const out:Face[]=[];
  for(const ch of grid){if(!ch||!ch.bld.length)continue;const Bl=ch.bld;
    for(let i=0;i<Bl.length;i+=11){if(Bl[i+8]!==4)continue;const qs=millBlades(millInfo(Bl,i),t,[]);
      qs.forEach((q:number[][],k:number)=>out.push({pts:q.map((p,j)=>[p[0],p[1],p[2],k&1?[0,3,3,0][j]:[0,0,BLADE.w,BLADE.w][j],k&1?[0,0,8,8][j]:[0,BLADE.h,BLADE.h,0][j]]),tex:k&1?STOCK:BLADE,n:[0,0,1],dbl:1}));}}
  return out;
}

export function drawMapExtras(mf:MapFrame,W:number,H:number,dmin:number,dmax:number){
  if(!ready)init();
  const{Rx,Ry,Fx,Fy,cx,cy,grid}=mf,t=clock.time;
  gl.bindFramebuffer(gl.FRAMEBUFFER,T.postFbo);gl.viewport(0,0,W,H);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);
  gl.useProgram(modelP.prog);commonUniforms0(modelP);
  gl.uniform4f(modelP.u.u_cam,Rx,Ry,Fx,Fy);gl.uniform4f(modelP.u.u_scr,W,H,cx,cy);gl.uniform2f(modelP.u.u_dr,dmin,1/(dmax-dmin));
  gl.uniform3f(modelP.u.u_L3,L3.x,L3.y,L3.z);gl.uniform3f(modelP.u.u_view,Fx*FZ,Fy*FZ,-FY);gl.uniform1i(modelP.u.u_atlas,0);gl.activeTexture(gl.TEXTURE0);
  // windmill sails (unlit, double-sided)
  const blades=bladeFaces(grid,t);
  if(blades.length){const v:number[]=[];pushFaces(v,blades,bladeAtlas,MC.x,MC.y);
    gl.bindBuffer(gl.ARRAY_BUFFER,bladeBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(modelP.u.u_m,false,ID);gl.uniform2f(modelP.u.u_nrot,1,0);gl.uniform1i(modelP.u.u_lit,0);
    gl.bindTexture(gl.TEXTURE_2D,bladeAtlas.tex);gl.bindVertexArray(bladeVao);gl.drawArrays(gl.TRIANGLES,0,v.length/STRIDE);}
  // buildings going up (pre-lit like the building models)
  gl.uniformMatrix4fv(modelP.u.u_m,false,ID);gl.uniform2f(modelP.u.u_nrot,1,0);gl.uniform1i(modelP.u.u_lit,0);
  for(const st of constructionSites()){const at=siteAtlas(st.id,st.texs),v:number[]=[];pushFaces(v,st.faces,at,MC.x,MC.y);
    gl.bindTexture(gl.TEXTURE_2D,at.tex);gl.bindBuffer(gl.ARRAY_BUFFER,bladeBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.DYNAMIC_DRAW);
    gl.bindVertexArray(bladeVao);gl.drawArrays(gl.TRIANGLES,0,v.length/STRIDE);}
  // ships
  const pts:number[]=[];const foam=rgbOfABGR(FOAM);
  gl.uniform1i(modelP.u.u_lit,1);
  for(const sh of SHIPS){
    const dx=dX(sh.x-MC.x),dy=sh.y-MC.y,sx=Math.round(cx+dx*Rx+dy*Ry),sy=Math.round(cy-(dx*Fx+dy*Fy)*FY);
    if(sx<-30||sx>W+30||sy<-40||sy>H+20)continue;
    for(const tp of sh.trail){const age=t-tp.t;if(age>8)continue;const a=(1-age/8)*.8,spread=1.5+age*1.1,px=-Math.sin(tp.hd),py=Math.cos(tp.hd);
      for(const sd of[-1,1]){const wx=dX(tp.x+px*spread*sd-MC.x),wy=tp.y+py*spread*sd-MC.y,qx=Math.round(cx+wx*Rx+wy*Ry),qy=Math.round(cy-(wx*Fx+wy*Fy)*FY);
        if(qx<0||qy<0||qx>=W||qy>=H)continue;pts.push(qx,qy,foam[0],foam[1],foam[2],a);}}
    const m=shipMeshes[sh.v]||(shipMeshes[sh.v]=buildMesh(shipModel(sh.v)));const ps=shipPose(sh);
    gl.uniformMatrix4fv(modelP.u.u_m,false,new Float32Array([ps.c,ps.s,0,0,-ps.s,ps.c,ps.rl,0,0,0,1,0,dx,dy,ps.z,1]));
    gl.uniform2f(modelP.u.u_nrot,ps.c,ps.s);gl.bindTexture(gl.TEXTURE_2D,m.atlas);gl.bindVertexArray(m.vao);gl.drawArrays(gl.TRIANGLES,0,m.count);
  }
  gl.bindVertexArray(null);
  // wakes (only on water) and the marker, as single pixels
  gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(ptsP.prog);gl.uniform2f(ptsP.u.u_wh,W,H);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,T.mask);gl.uniform1i(ptsP.u.u_mask,1);
  const drawPts=(list:number[],onWater:number)=>{if(!list.length)return;gl.uniform1i(ptsP.u.u_onWater,onWater);gl.bindBuffer(gl.ARRAY_BUFFER,ptsBuf);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(list),gl.DYNAMIC_DRAW);gl.bindVertexArray(ptsVao);gl.drawArrays(gl.POINTS,0,list.length/6);};
  drawPts(pts,1);drawPts(mapOverlay(W,H),0);
  gl.disable(gl.BLEND);gl.bindVertexArray(null);
}
function commonUniforms0(p:Program){if(p.u.u_seed!==undefined)return;}

