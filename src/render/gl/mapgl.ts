// render/gl/mapgl.ts — the map view on the GPU. Each pixel runs the same column march as the CPU view
// (render/cpu/map.js) against the world textures, so the cost depends on screen size, not on how much
// terrain is visible. Then: shoreline reflections, ships/sails/marker, haze and upscale.
import {gl,T,OFF,targets,commonUniforms,blit,FULLSCREEN_VS} from './core';
import {program,rgbOfABGR,flatRGB} from './glutil';
import type {Program} from './glutil';
import {HEAD,COMMON,WATER,FRESHW} from './glsl';
import {ensureResident,bindWorld,WORLD_GLSL} from './worldtex';
import {mapFrame,MC,FY,FZ,ZMAX,BASEZ,REFL,SHINE,sunFace} from '../mapcam';
import {CS} from '../../world/chunk';
import {isGlobe,GLOBE} from '../../world/shape';
import {abgr,lightRGB} from '../../core/color';
import {SIDEPAL} from '../../world/palette';
import {L3,LXY} from '../../world/sun';
import {clock} from '../../app/state';
import {BG} from '../cpu/palette';
import {drawMapExtras} from './mapextras';

const MARCH_FS=HEAD+COMMON+WATER+FRESHW+WORLD_GLSL+`
uniform ivec2 u_base;uniform int u_lap;uniform vec2 u_frac;uniform vec4 u_cam;uniform vec4 u_scr;uniform int u_vS,u_steps;uniform float u_zTop;uniform vec2 u_dr;
uniform vec3 u_S1[12],u_S2[12],u_BG;
layout(location=0) out vec4 o_col;layout(location=1) out vec4 o_mask;
const float FY=${FY},FZ=${FZ},BASEZ=${BASEZ}.;
void main(){
  int x=int(gl_FragCoord.x),y=int(u_scr.y)-1-int(gl_FragCoord.y);float cy=u_scr.w;
  vec2 o=u_frac+(float(x)-u_scr.z+.5)*u_cam.xy,F=u_cam.zw;
  int yb=int(u_scr.y);bool prevVoid=true;
  int k=max(0,int(floor((cy-u_zTop*FZ-1.-float(y))/FY))-6-u_vS);
  for(;k<u_steps;k++){
    float v=float(u_vS+k);ivec2 c=u_base+ivec2(floor(o+v*F));
    if(!resident(c)){prevVoid=true;continue;}
    // empty space: nothing in this neighbourhood is tall enough to reach row y before v reaches vlim
    float vlim=floor((cy-texelFetch(u_wMax,(c>>4)&127,0).r*FZ-float(y)-1.)/FY);
    if(vlim>=v){k=min(int(vlim),u_vS+k+15)-u_vS;prevVoid=false;continue;}
    float h=texelFetch(u_wTop,wt(c),0).r;bool water=h<0.;
    if(prevVoid){yb=min(yb,int(floor(cy-v*FY-BASEZ*FZ))+1);prevVoid=false;}
    int sy=int(floor(cy-v*FY-(water?0.:h)*FZ));
    if(sy>=yb)continue;
    if(y>=yb)break;
    if(sy<=y){
      // patterns (foam lanes, glints, lily pads) go by the square's one copy on a round world, so they match whichever
      // side of the date line the map looks from (u_lap: squares round the world, 0 on a plane)
      ivec2 cr=c;if(u_lap>0)cr.x-=u_lap*int(floor((float(c.x)+float(u_lap)*.5)/float(u_lap)));
      uvec4 inf=texelFetch(u_wInf,wt(c),0);ivec2 wc=cr+${OFF};int cl=cloudLevel(wc);vec3 p;float m;
      if(water){float depth=-h;p=waterColor(int(inf.g),int(inf.b),depth,float(inf.a)/256.,wc,true);m=depth<8.?(1.+min(254.,floor(depth*30.)))/255.:${SHINE.DEEP}./255.;}
      else{int sd=int(inf.r),top2=yb-sy<=3?yb:sy+2;p=y<top2?texelFetch(u_wCol,wt(c),0).rgb:y-sy<7?u_S1[sd]:u_S2[sd];m=0.;
        // fresh water drifts downstream, and mirrors the land above it (still or running: the reflection pass), but not
        // where lily pads float on it
        if(sd==11&&y<top2){p=freshFx(p,vec2(cr)+.5,int(inf.g),int(inf.b),1.);m=((int(inf.g)&128)!=0?255.:int(inf.b)>=255?${REFL.STILL}.:${REFL.FLOW}.)/255.;}} // lily pads float above it
      o_col=vec4(cloudMul(p,cl),1.);o_mask=vec4(m,0.,0.,1.);
      gl_FragDepth=clamp(((FZ*v-FY*(water?0.:h))-u_dr.x)*u_dr.y,0.,1.);return;}
    yb=sy;
  }
  o_col=vec4(u_BG,1.);o_mask=vec4(1.,0.,0.,1.);gl_FragDepth=1.;
}`;
// reflections (render/mapcam.ts REFL): each water pixel mirrors the land just above it on screen, about the shore
// between them (same as the CPU view). The sea's shallows faintly, with a flicker; lakes and rivers further and
// stronger, wavering in short runs (more on running water), with now and then a light ripple across it. Then the
// light on all water (SHINE): a sheen of sky on the far water, and sun glitter in patches that drift with the wind.
const gf=(v:number)=>v.toFixed(4);
const REFL_FS=HEAD+COMMON+`uniform sampler2D u_col,u_mask;uniform ivec2 u_wh;uniform int u_rq;uniform float u_t,u_face;uniform vec4 u_cam,u_ctr;out vec4 o;
bool land(ivec2 p){return texelFetch(u_mask,p,0).r<.5/255.;}
float patchAt(vec2 w){vec2 q=w/${gf(SHINE.CELL)};ivec2 i=ivec2(floor(q));vec2 f=q-vec2(i),s=f*f*(3.-2.*f);
  return mix(mix(h32(i.x,i.y,17),h32(i.x+1,i.y,17),s.x),mix(h32(i.x,i.y+1,17),h32(i.x+1,i.y+1,17),s.x),s.y);}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int x=p.x,yd=u_wh.y-1-p.y;vec4 c=texelFetch(u_col,p,0);
  int m=int(texelFetch(u_mask,p,0).r*255.+.5);if(m==0||m==255){o=c;return;}
  vec3 col=c.rgb;
  if(m!=${SHINE.DEEP}){bool fresh=m>=${REFL.STILL};int RW=fresh?${REFL.FRESH}:${REFL.SEA};
    int d=0;for(int k=1;k<=${REFL.FRESH};k++){int yy=yd-k;if(yy<0||k>RW)break;if(land(ivec2(x,u_wh.y-1-yy))){d=k;break;}}
    int ym=yd-2*d;
    if(d>0&&ym>=0){int xj=x;float a;vec3 tint;
      if(fresh){int ph=yd*5+u_rq+(x>>3)*3,tri=(ph>>2)&7,xo=tri<2?0:tri<4?1:tri<6?0:-1;if(m==${REFL.FLOW})xo*=2;if(d*2>RW)xo*=2;xj=x+xo;
        float f=float(d)/float(RW);a=(m==${REFL.FLOW}?${REFL.K_FLOW}:${REFL.K})*(1.-f*f);if(h32(yd*13+(x>>2),u_rq>>1,6)>.92)a*=.25;tint=vec3(${REFL.TINT.map(gf).join(',')});}
      else{xj=x+(h32(yd,u_rq,5)>.82?1:0);a=.52*(1.-float(d)/float(RW));tint=vec3(.78,.83,.9);}
      if(xj<0||xj>=u_wh.x)xj=x;ivec2 sp=ivec2(xj,u_wh.y-1-ym);
      if(land(sp))col=mixPix(col,mulPix(texelFetch(u_col,sp,0).rgb,tint),a);}}
  // sky sheen on the far water
  float hs=float(u_wh.y)*${gf(SHINE.SHEEN_TO)};if(float(yd)<hs){float s=1.-float(yd)/hs;col=mixPix(col,vec3(${[16,8,0].map(b=>gf(((SHINE.SKY>>b)&255)/255)).join(',')}),${gf(SHINE.SHEEN)}*s*s);}
  // sun glitter: where on the water (by the frame's camera, at sea level) and how much
  if(u_face>0.){float v=(u_ctr.w-float(yd))/${FY};vec2 w=u_ctr.xy+(float(x)-u_ctr.z+.5)*u_cam.xy+v*u_cam.zw;w.x+=u_t*${gf(SHINE.DRIFT)};
    float dens=u_face*(${gf(SHINE.MAX)}*smoothstep(.55,.85,patchAt(w))+${gf(SHINE.STRAY)});
    int dk=x/${SHINE.DASH};if(h32(dk,yd,(u_rq>>1)+40)<dens&&x-dk*${SHINE.DASH}<1+int(h32(dk,yd,41)*${SHINE.DASH}.))col=mixPix(col,vec3(1.,1.,.97),.8);}
  o=vec4(col,1.);}`;

let march:Program,refl:Program;
export function initMapGL(){march=program(gl,FULLSCREEN_VS,MARCH_FS,'map-march');refl=program(gl,FULLSCREEN_VS,REFL_FS,'map-refl');}

let zTopSeen=ZMAX;
export function renderMapGL(W:number,H:number,S:number){
  const mf=mapFrame(W,H);const{Rx,Ry,Fx,Fy,cx,cy,vS,vE,steps,grid}=mf;
  targets(W,H);ensureResident(grid,MC.x/CS);
  let zm=12;for(const ch of grid)if(ch&&ch.mx>zm)zm=ch.mx;zTopSeen=Math.min(ZMAX,zm+4);
  const t=clock.time;
  // side colours depend on which way the camera faces the sun
  const fs=.6+.42*Math.max(0,(Fx*L3.x+Fy*L3.y)/LXY);
  const S1=flatRGB(SIDEPAL.map(c=>rgbOfABGR(abgr(lightRGB(c,fs))))),S2=flatRGB(SIDEPAL.map(c=>rgbOfABGR(abgr(lightRGB(c,fs*.82)))));
  const dmin=FZ*(vS-40)-FY*(ZMAX+40),dmax=FZ*(vE+40)+FY*40;
  gl.bindFramebuffer(gl.FRAMEBUFFER,T.sceneFbo);gl.viewport(0,0,W,H);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.ALWAYS);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
  gl.useProgram(march.prog);commonUniforms(march,t);bindWorld(march.u,1);
  const bx=Math.floor(MC.x),by=Math.floor(MC.y);
  gl.uniform2i(march.u.u_base,bx,by);gl.uniform1i(march.u.u_lap,isGlobe()?GLOBE.C:0);gl.uniform2f(march.u.u_frac,MC.x-bx,MC.y-by);
  gl.uniform4f(march.u.u_cam,Rx,Ry,Fx,Fy);gl.uniform4f(march.u.u_scr,W,H,cx,cy);gl.uniform1i(march.u.u_vS,vS);gl.uniform1i(march.u.u_steps,steps);
  gl.uniform1f(march.u.u_zTop,zTopSeen);gl.uniform2f(march.u.u_dr,dmin,1/(dmax-dmin));
  gl.uniform3fv(march.u.u_S1,S1);gl.uniform3fv(march.u.u_S2,S2);gl.uniform3fv(march.u.u_BG,rgbOfABGR(BG));
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.depthFunc(gl.LESS);
  // reflections into the post target
  gl.bindFramebuffer(gl.FRAMEBUFFER,T.postFbo);gl.viewport(0,0,W,H);gl.disable(gl.DEPTH_TEST);
  gl.useProgram(refl.prog);commonUniforms(refl,t);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T.colA);gl.uniform1i(refl.u.u_col,0);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,T.mask);gl.uniform1i(refl.u.u_mask,1);
  gl.uniform2i(refl.u.u_wh,W,H);gl.uniform1i(refl.u.u_rq,Math.floor(t*6));
  gl.uniform1f(refl.u.u_face,sunFace(Fx,Fy));gl.uniform4f(refl.u.u_cam,Rx,Ry,Fx,Fy);gl.uniform4f(refl.u.u_ctr,MC.x,MC.y,cx,cy);
  gl.drawArrays(gl.TRIANGLES,0,3);
  // ships, sails and the explorer marker, depth-tested against the terrain
  drawMapExtras(mf,W,H,dmin,dmax);
  blit(T.colB!,S,true);
}
