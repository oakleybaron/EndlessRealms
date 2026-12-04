// render/gl/core.ts — WebGL2 context, low-res render targets, shared textures and the final upscale to the screen.
import {art,FALL_RAMP,NT,waterNoise,SEA_FOAM} from '../artrules';
import {program,emptyTex,nearest,rgbOfABGR,rgbOfHex,flatRGB} from './glutil';
import {FRESH,BED} from '../../world/palette';
import type {GL,Program} from './glutil';
import {HEAD} from './glsl';
import {daylight} from '../daylight';
import {CLOUD,CT} from '../cpu/clouds';
import {view as viewEl} from '../cpu/display';
const view=viewEl as HTMLCanvasElement;
import {WC,WLINE,CALM,RIVC,RIVL,CEDGE,FOAM,FOAM2,GLINT} from '../cpu/palette';
import {SEED} from '../../app/world';

export let gl:GL=null as unknown as GL;
export let canvas:HTMLCanvasElement;
/** world-cell offset that keeps integer cell maths positive (same as the CPU renderer) */
export const OFF=1<<22;
let cloudTex:WebGLTexture,noiseTex:WebGLTexture;

/** Creates the GL canvas on top of the CPU one (input still goes to #view underneath). Returns false if WebGL2 is unavailable. */
export function initGL():boolean{
  canvas=document.createElement('canvas');canvas.id='glview';
  canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none;display:none';
  view.after(canvas);
  const g=canvas.getContext('webgl2',{antialias:false,depth:false,stencil:false,alpha:false,premultipliedAlpha:false,powerPreference:'high-performance'});
  if(!g){canvas.remove();return false;}
  gl=g;
  cloudTex=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,cloudTex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,CT,CT,0,gl.RED,gl.UNSIGNED_BYTE,CLOUD);nearest(gl);
  // the water's swell (render/artrules.ts waterNoise): smooth, so filtered, mipmapped and tiling
  noiseTex=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,noiseTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,NT,NT,0,gl.RED,gl.UNSIGNED_BYTE,waterNoise());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
  blitProg=program(gl,FULLSCREEN_VS,BLIT_FS,'blit');
  return true;
}
export function showGL(on:boolean){canvas.style.display=on?'block':'none';}

// ── low-res targets: scene (colour A + the map's water mask + depth) and post (colour B + the perspective view's
// water info, same depth); refl writes colour A alone, for passes that read B and the depth (perspective reflections)
export const T={W:0,H:0,sceneFbo:null as WebGLFramebuffer|null,postFbo:null as WebGLFramebuffer|null,reflFbo:null as WebGLFramebuffer|null,
  colA:null as WebGLTexture|null,mask:null as WebGLTexture|null,colB:null as WebGLTexture|null,winfo:null as WebGLTexture|null,depth:null as WebGLTexture|null};
export function targets(W:number,H:number){
  if(canvas.width!==view.width||canvas.height!==view.height){canvas.width=view.width;canvas.height=view.height;}
  if(T.W===W&&T.H===H)return;
  for(const t of[T.colA,T.mask,T.colB,T.winfo,T.depth])if(t)gl.deleteTexture(t);
  for(const f of[T.sceneFbo,T.postFbo,T.reflFbo])if(f)gl.deleteFramebuffer(f);
  T.W=W;T.H=H;
  T.colA=emptyTex(gl,W,H,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE);T.colB=emptyTex(gl,W,H,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE);
  T.mask=emptyTex(gl,W,H,gl.R8,gl.RED,gl.UNSIGNED_BYTE);T.winfo=emptyTex(gl,W,H,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE);
  T.depth=emptyTex(gl,W,H,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT);
  const fbo=(cols:WebGLTexture[],depth:boolean)=>{const f=gl.createFramebuffer()!;gl.bindFramebuffer(gl.FRAMEBUFFER,f);
    cols.forEach((t,i)=>gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,t,0));
    if(depth)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,T.depth,0);return f;};
  T.sceneFbo=fbo([T.colA,T.mask],true);gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
  // the water info is written only by the passes that draw water (render/gl/fpvgl.ts water(true))
  T.postFbo=fbo([T.colB,T.winfo],true);gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.NONE]);
  T.reflFbo=fbo([T.colA],false);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
}

/** Binds the shared uniforms (seed, clouds, water palette) that most programs declare. */
export function commonUniforms(p:Program,t:number){
  const u=p.u;
  if(u.u_seed)gl.uniform1ui(u.u_seed,SEED>>>0);
  if(u.u_cloud){gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,cloudTex);gl.uniform1i(u.u_cloud,7);}
  if(u.u_wnoise){gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,noiseTex);gl.uniform1i(u.u_wnoise,6);}
  if(u.u_co)gl.uniform2i(u.u_co,Math.floor(t*7),Math.floor(t*3.2));
  if(u.u_tint){const L=daylight();gl.uniform3fv(u.u_tint,L.tint);gl.uniform1f(u.u_desat,L.on?L.desat:-1);} // (the hour's light: render/daylight.ts)
  if(u.u_t)gl.uniform1f(u.u_t,t);if(u.u_ring)gl.uniform1f(u.u_ring,t*.3);if(u.u_tq)gl.uniform1i(u.u_tq,Math.floor(t*3));
  const set=(n:string,list:number[])=>{if(u[n])gl.uniform3fv(u[n],flatRGB(list.map(rgbOfABGR)));};
  set('u_WC',WC);set('u_WLINE',WLINE);set('u_CALM',CALM);set('u_RIVC',RIVC);set('u_RIVL',[RIVL]);set('u_CEDGE',[CEDGE]);
  set('u_FOAM',[FOAM]);set('u_FOAM2',[FOAM2]);set('u_GLINT',[GLINT]);
  const setH=(n:string,list:number[])=>{if(u[n])gl.uniform3fv(u[n],flatRGB(list.map(rgbOfHex)));};
  setH('u_FR',FRESH);setH('u_BEDW',BED.map(b=>b[0]));setH('u_FRL',[0xd3e4e2]);setH('u_FRF',[0xeef3ee]);setH('u_FRF2',[0xc4d8d4]);setH('u_FALL',[0xdde9ea]);setH('u_FALL2',[0xaecbd1]);setH('u_FW',FALL_RAMP);setH('u_SEAF',SEA_FOAM);if(u.u_rules)gl.uniform1i(u.u_rules,art.rules?1:0);
}

// ── fullscreen passes
export const FULLSCREEN_VS=HEAD+`void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}`;
const BLIT_FS=HEAD+`uniform sampler2D u_tex;uniform ivec4 u_d; // W,H,S,canvasH
uniform float u_haze;out vec4 o;
void main(){int cx=int(gl_FragCoord.x),cyd=u_d.w-1-int(gl_FragCoord.y);int x=cx/u_d.z,yd=cyd/u_d.z;
  if(x>=u_d.x||yd>=u_d.y){o=vec4(0,0,0,1);return;}
  vec3 c=texelFetch(u_tex,ivec2(x,u_d.y-1-yd),0).rgb;
  if(u_haze>0.){float hy=float(u_d.y)*.45,y=float(yd)+.5;if(y<hy)c=mix(c,vec3(176.,196.,210.)/255.,.42*(1.-y/hy));}
  o=vec4(c,1.);}`;
let blitProg:Program;
/** Upscales a low-res texture to the canvas with square pixels (optionally with the map's top haze). */
export function blit(tex:WebGLTexture,S:number,haze:boolean){
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);
  gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.useProgram(blitProg.prog);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(blitProg.u.u_tex,0);
  gl.uniform4i(blitProg.u.u_d,T.W,T.H,S,canvas.height);gl.uniform1f(blitProg.u.u_haze,haze?1:0);
  gl.drawArrays(gl.TRIANGLES,0,3);
}
