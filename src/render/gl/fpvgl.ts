// render/gl/fpvgl.ts — the perspective view on the GPU: first person, and the map's close view. Mirrors the CPU
// view: sky with clouds, distant terrain as boxes, smooth ground near the camera with dithered colour, water,
// billboard trees/hedges/tufts, textured buildings, windmill sails, ships and wakes, distance fog, then the map
// overlays in the close view. Camera: render/perspcam.ts (planar depth, horizon line hz: pitch shifts the
// horizon instead of tilting, so verticals stay vertical).
import {gl,T,OFF,targets,commonUniforms,blit,FULLSCREEN_VS} from './core';
import {program,rgbOfABGR,rgbOfHex,flatRGB} from './glutil';
import type {Program} from './glutil';
import {FRESHW,HEAD,COMMON,WATER,SEAW,WAVEZ} from './glsl';
import {SWELL,FALLS,FW,WET,art} from '../artrules';
import {boxFor,sweepCache} from './chunkgl';
import {buildNear,freeNear,N_IDX} from './nearchunk';
import {FAR_AT} from '../cpu/trees';
import type {NearMesh} from './nearchunk';
import {atlasTex,spriteRect,atlasGen} from './spriteatlas';
import {peopleNear,PERSON_H,lairSights} from '../people';
import {buildMesh,freeMesh,makeAtlas,pushFaces,vaoFor,STRIDE} from './models';
import type {Tex} from './models';
import type {Mesh,Atlas} from './models';
import {bladeFaces,MODEL_FS_BODY,siteAtlas} from './mapextras';
import {constructionSites} from '../models/construction';
import {abgr,lightRGB} from '../../core/color';
import {CLOUD} from '../cpu/clouds';
import {h32} from '../../core/noise';
import {SIDEPAL} from '../../world/palette';
import {L3,LXY} from '../../world/sun';
import {daylight,WINDOW} from '../daylight';
import {CS,CSH,CM,BLD_STRIDE} from '../../world/chunk';
import type {Chunk} from '../../world/chunk';
import {chunks,chunkAt,ck,focus,qset,queue} from '../../world/stream';
import {clock} from '../../app/state';
import {cam,perspFrame,MIRROR} from '../perspcam';
import {groundAt,gndAt} from '../../world/stream';
import {SHIPS} from '../../game/ships';
import {CLIFF_SLOPE,STRATA,STEEP_SIDE,FADE0,FADE1} from '../cpu/fpv';
import {shipModel,shipPose} from '../cpu/ships';
import {buildHouse,BLADE,STOCK} from '../cpu/models';
import {tuftSprite,flameSprite,twiceFrame} from '../cpu/sprites';
import {game} from '../../game/state';
import {dX,ringCell} from '../../world/shape';
import {settlementFaces,SETTLEMENT_TEXTURES,FIRE_OFFSET} from '../models/settlement';
import {FOGC,SKYH,FOUND,FOAM} from '../cpu/palette';

const FAR=420,TREE_R=150,NEAR=.1,FARCLIP=600;
/** building models kept at least (more while more are in view) */
const BLD_CACHE=260;
const CAM=`
uniform vec4 u_fr;uniform vec4 u_pp;uniform vec3 u_cz;
vec4 projF(vec2 rel,float z){float d=rel.x*u_fr.x+rel.y*u_fr.y,lat=rel.x*u_fr.z+rel.y*u_fr.w,n=u_cz.y,fa=u_cz.z;
  return vec4(lat*u_pp.x/(u_pp.z*.5),d*(1.-2.*(u_pp.y-.5)/u_pp.w)+(z-u_cz.x)*2.*u_pp.x/u_pp.w,d*(fa+n)/(fa-n)-2.*fa*n/(fa-n),d);}
float zndc(float d){float n=u_cz.y,fa=u_cz.z;return (fa+n)/(fa-n)-2.*fa*n/((fa-n)*d);}
`;
// the hour's light (render/daylight.ts): everything lit is graded (dayc) after its fog; what glows (fires, lit windows)
// isn't (fogE). u_desat < 0: no day and night (the game build), colours untouched
const DAYC=`uniform vec3 u_tint;uniform float u_desat;
vec3 dayc(vec3 c){if(u_desat<0.)return c;float y=dot(c,vec3(.3,.59,.11));return floor(min(mix(c,vec3(y),u_desat)*u_tint,1.)*255.+.001)/255.;}`;
const FOG=`uniform vec3 u_FOGC,u_SKYH;const float FAR=${FAR}.;`+DAYC+`
vec3 fogE(vec3 c,float d){if(d<=70.)return c;return mixPix(c,dayc(u_FOGC),min(1.,pow((d-70.)/(FAR-70.),1.25)));}
vec3 fog(vec3 c,float d){return dayc(d<=70.?c:mixPix(c,u_FOGC,min(1.,pow((d-70.)/(FAR-70.),1.25))));}`;
const FS_HEAD=HEAD+COMMON+FOG+CAM;
/** the water info a water pass writes beside its colour (render/perspcam.ts MIRROR): kind, and level in 1/256ths */
const WINFO=`layout(location=1) out vec4 o_w;
vec4 winfo(int kind,float L){float e=clamp(floor((L+64.)*256.+.5),0.,65535.);return vec4(float(kind)/255.,floor(e/256.)/255.,mod(e,256.)/255.,1.);}
int freshKind(int f,int dir){return dir>=255?${MIRROR.STILL}:${MIRROR.FLOW};}
`;

// ── sky
// (by the hour, render/daylight.ts: the horizon graded and warmed at dawn and dusk; the clouds and the top come as
// they are; the sun by day and the moon and stars by night where the light comes from, u_LD)
const SKY_FS=FS_HEAD+`uniform vec2 u_cxy;uniform vec3 u_SKYT,u_CLW,u_CLS,u_GLOW,u_LD;uniform float u_glowK,u_stars,u_sun;out vec4 o;
void main(){int x=int(gl_FragCoord.x),yd=int(u_pp.w)-1-int(gl_FragCoord.y);float hz=u_pp.y;
  if(float(yd)>=hz){o=vec4(dayc(u_FOGC),1.);return;}
  float dyp=hz-float(yd),f=u_pp.x,el=clamp(dyp/(u_pp.w*.5),0.,1.);vec3 hor=dayc(u_SKYH);if(u_glowK>0.)hor=mix(hor,u_GLOW,u_glowK*clamp(1.-el*2.5,0.,1.));
  vec3 skyc=floor(mix(hor,u_SKYT,el)*255.+.5)/255.;
  float tc=(260.-u_cz.x)*f/dyp,haze=clamp(tc/2600.,0.,1.),k=(float(x)+.5-u_pp.z*.5)/f;
  ivec2 c=ivec2(floor(u_cxy+(u_fr.xy+u_fr.zw*k)*tc))+${OFF};
  vec3 p=skyc;float cv=cloudCV(c);if(cv>114.){p=cv>140.?u_CLW:u_CLS;if(haze>0.)p=mixPix(p,skyc,haze);}
  else if(u_desat>=0.){vec3 dv=vec3(u_fr.xy+u_fr.zw*k,dyp/f);float l=length(dv),a=dot(dv,u_LD)/l;
    if(a>.99935)p=u_stars>.5?(a>.99975?vec3(.933,.941,.949):vec3(.784,.8,.847)):mixPix(p,vec3(1.,.973,.878),max(0.,u_sun));
    else if(u_stars>0.&&dv.z/l>.04){float h=h32(int(floor(atan(dv.y,dv.x)*160.)),int(floor(asin(dv.z/l)*160.)),77);if(h>1.-.0035*u_stars)p=mixPix(p,h>1.-.0012?vec3(1.):vec3(.722,.769,.863),u_stars);}}
  o=vec4(p,1.);}`;

// ── distant terrain (box instances shared with the map view)
const BOX_VS_HEAD=HEAD+CAM+`layout(location=0) in uvec4 a_b;layout(location=1) in vec4 a_col;layout(location=2) in vec2 a_f;
uniform vec2 u_org;uniform ivec2 u_orgCell;uniform float u_lod;flat out uvec4 v_b;flat out vec4 v_col;flat out vec2 v_f;flat out ivec2 v_c;out float v_d;
void pass(vec2 rel){v_b=a_b;v_col=a_col;v_f=a_f;v_c=u_orgCell+ivec2(a_b.xy)*int(u_lod);v_d=rel.x*u_fr.x+rel.y*u_fr.y;}`;
const BOXTOP_VS=BOX_VS_HEAD+`void main(){vec2 rel=u_org+(vec2(a_b.xy)+vec2(float(gl_VertexID&1),float(gl_VertexID>>1)))*u_lod;gl_Position=projF(rel,max(a_f.x,0.));pass(rel);}`;
const BOXWALL_VS=BOX_VS_HEAD+`out float v_dpx;
void main(){int d=int(a_b.z);float t=float(gl_VertexID&1),hs=float(gl_VertexID>>1);vec2 p0,p1;
  if(d==0){p0=vec2(1,0);p1=vec2(1,1);}else if(d==1){p0=vec2(0,1);p1=vec2(0,0);}else if(d==2){p0=vec2(1,1);p1=vec2(0,1);}else{p0=vec2(0,0);p1=vec2(1,0);}
  vec2 rel=u_org+(vec2(a_b.xy)+mix(p0,p1,t))*u_lod;float z=mix(a_f.x,a_f.y,hs);gl_Position=projF(rel,z);pass(rel);
  v_dpx=(a_f.x-z)*u_pp.x/max(v_d,.1);}`;
const BOX_FS_HEAD=FS_HEAD+WATER+SEAW+FRESHW+`flat in uvec4 v_b;flat in vec4 v_col;flat in vec2 v_f;flat in ivec2 v_c;in float v_d;layout(location=0) out vec4 o;`;
const BOXTOP_FS=BOX_FS_HEAD+WINFO+`void main(){float d=v_d;if(d>FAR)discard;int cl=cloudLevel(v_c);vec3 p;o_w=vec4(0.);
  if(v_f.x<0.){p=u_rules==1?seaRules(vec2(v_c-${OFF})+.5,-v_f.x,v_f.y,vec2(1,0),float(int(v_b.z)>>5),2.,false,vec2(1,0)):waterColor(int(v_b.z),int(v_b.w),-v_f.x,v_f.y,v_c,false);p=mixPix(p,u_SKYH,clamp((d-12.)/180.,0.,.55));o_w=winfo(-v_f.x<.3||g_foam?0:${MIRROR.SEA},0.);}
  else if((v_b.z&64u)!=0u){vec2 wp=vec2(v_c-${OFF})+.5;p=freshColor(wp,v_f.y,int(v_b.z),int(v_b.w),BAY[((v_c.y&3)<<2)|(v_c.x&3)],1.);p=mixPix(p,u_SKYH,clamp((d-12.)/180.,0.,.55));
    o_w=winfo(g_pad&&u_rules==1?0:freshKind(int(v_b.z),int(v_b.w)),v_f.x);}
  else p=v_col.rgb;
  o=vec4(fog(cloudMul(p,cl),d),1.);}`;
const STRIPES=`vec3 cliff(vec3 q,int cl,float d,ivec2 c){q=fog(cloudMul(q,cl),d);vec3 q2=mulPix(q,vec3(.88,.88,.92));int yd=int(u_pp.w)-1-int(gl_FragCoord.y);
  return ((yd+((c.x*7+c.y*3)&3))&7)==0?q2:q;}`;
const BOXWALL_FS=BOX_FS_HEAD+`in float v_dpx;uniform vec3 u_FS[12];`+STRIPES+`
void main(){float d=v_d;if(d>FAR)discard;int cl=cloudLevel(v_c);float rise=v_f.x-v_f.y,step=d<3.2?.03:d*.0095;
  bool steep=rise>max(.5,step*1.5)&&rise*u_pp.x/d>4.&&v_dpx>=2.;
  o=vec4(steep?cliff(u_FS[int(v_b.w)],cl,d,v_c):fog(cloudMul(v_col.rgb,cl),d),1.);}`;

// ── smooth ground near the camera
// (with the art rules the sea stands up in waves, render/artrules.ts BREAKERS: the sea's corners rise by the wave there)
const GROUND_VS=HEAD+CAM+`layout(location=0) in float a_h;uniform vec2 u_org;uniform sampler2D u_fl;uniform highp usampler2D u_inf;uniform float u_t;uniform int u_rules;out vec2 v_l;out vec2 v_rel;out float v_d;out float v_z;`+WAVEZ+`
void main(){vec2 l=vec2(float(gl_VertexID%65),float(gl_VertexID/65)),rel=u_org+l;float z=max(a_h,0.);
  if(u_rules==1&&a_h<0.){ivec2 tv=ivec2(l)+1;z=waveZ(fract(wavePh(texelFetch(u_fl,tv,0).z)),-a_h,openK(float(texelFetch(u_inf,tv,0).r>>5u)));}
  gl_Position=projF(rel,z);v_l=l;v_rel=rel;v_d=rel.x*u_fr.x+rel.y*u_fr.y;v_z=z;}`;
const GROUND_FS=FS_HEAD+WATER+SEAW+FRESHW+WINFO+`uniform sampler2D u_gc,u_fl;uniform highp usampler2D u_inf;uniform ivec2 u_oc;uniform vec3 u_FOUND,u_FS[12];
// the swell's reach (world/chunkgen.ts EXPOSURE) of the square at texel q if it is sea, else o: the square's own
float seaOp(ivec2 q,float o){uvec4 i=texelFetch(u_inf,q,0);return (i.a&2u)!=0u&&i.b!=11u?float(i.r>>5u):o;}
in vec2 v_l;in vec2 v_rel;in float v_d;in float v_z;layout(location=0) out vec4 o;`+STRIPES+`
// near rock face (render/cpu/fpv.js CLIFF_SLOPE, STRATA): strata fixed in the world, the same from any distance
vec3 rock(vec3 q,int cl,float d,ivec2 c){float t=v_z/${STRATA.toFixed(2)}+float((c.x*7+c.y*3)&3)*.25,bnd=floor(t);
  q=mulPix(q,vec3(.92+h32(c.x,c.y*131+int(bnd),23)*.12));if(t-bnd<.1)q=mulPix(q,vec3(.82,.82,.88));return fog(cloudMul(q,cl),d);}
void main(){float d=v_d;if(d>FAR)discard;o_w=vec4(0.);
  ivec2 lc=clamp(ivec2(floor(v_l)),ivec2(0),ivec2(63));vec2 fr=v_l-vec2(lc);ivec2 t=lc+1;
  uvec4 inf=texelFetch(u_inf,t,0);vec4 fl=texelFetch(u_fl,t,0);ivec2 wc=u_oc+lc+${OFF};int cl=cloudLevel(wc);vec3 p;ivec2 bank=ivec2(-1);
  // fresh water (side 11): the water line is where the mesh crosses the level of the water squares at the
  // corners, so banks rise out of the water instead of the water square climbing them; a steep face with water at
  // its top and its foot is a waterfall
  if((inf.a&11u)==8u){uvec4 i1=texelFetch(u_inf,t+ivec2(1,0),0),i2=texelFetch(u_inf,t+ivec2(0,1),0),i3=texelFetch(u_inf,t+ivec2(1,1),0);
    bool w0=inf.b==11u,w1=i1.b==11u,w2=i2.b==11u,w3=i3.b==11u;
    if(w0||w1||w2||w3){vec4 f1=texelFetch(u_fl,t+ivec2(1,0),0),f2=texelFetch(u_fl,t+ivec2(0,1),0),f3=texelFetch(u_fl,t+ivec2(1,1),0);
      float a=fl.x,b=f1.x,c=f2.x,e=f3.x,lv=max(max(w0?a:-99.,w1?b:-99.),max(w2?c:-99.,w3?e:-99.));
      vec2 g=vec2((b-a)+(a-b-c+e)*fr.y,(c-a)+(a-b-c+e)*fr.x),wp=vec2(u_oc)+v_l;float rs=d<${FALLS.NEAR[0]}.?${FALLS.RES[0]}.:d<${FALLS.NEAR[1]}.?${FALLS.RES[1]}.:${FALLS.RES[2]}.;
      if(length(g)>${CLIFF_SLOPE.toFixed(2)}){float hi=max(max(a,b),max(c,e)),lo=min(min(a,b),min(c,e));
        bool top=(w0&&a==hi)||(w1&&b==hi)||(w2&&c==hi)||(w3&&e==hi),foot=(w0&&a==lo)||(w1&&b==lo)||(w2&&c==lo)||(w3&&e==lo);
        if(top&&foot){o=vec4(fog(cloudMul(u_rules==1?fallRules(wp,v_z,g,rs,lo,hi):fallColor(wp,v_z,g,rs),cl),d),1.);return;}
        if(w0){o=vec4(rock(u_FS[1],cl,d,wc),1.);return;}}
      else if(mix(mix(a,b,fr.x),mix(c,e,fr.x),fr.y)<lv-.02||(w0&&w1&&w2&&w3)){
        float dep=mix(mix(w0?fl.z:0.,w1?f1.z:0.,fr.x),mix(w2?f2.z:0.,w3?f3.z:0.,fr.x),fr.y);
        uvec4 src=w0?inf:w1?i1:w2?i2:i3;ivec2 s4=ivec2(floor(wp*rs));
        p=freshColor(wp,dep,int(src.r),int(src.g),BAY[((s4.y&3)<<2)|(s4.x&3)],rs);p=mixPix(p,u_SKYH,clamp((d-12.)/180.,0.,.55));
        o=vec4(fog(cloudMul(p,cl),d),1.);o_w=winfo(g_pad&&u_rules==1?0:freshKind(int(src.r),int(src.g)),lv);return;}
      else if(w0){ // the part of a water square above the water line: shaded as the bank around it (below)
        float bh=-99.;if(!w1&&b>bh){bh=b;bank=t+ivec2(1,0);}if(!w2&&c>bh){bh=c;bank=t+ivec2(0,1);}if(!w3&&e>bh){bh=e;bank=t+ivec2(1,1);}}}}
  if((inf.a&3u)!=0u){
    // a water square whose ground mesh climbs a cliff (a river at the foot of a wall): the face is rock, not water
    float a0=max(fl.x,0.),b0=max(texelFetch(u_fl,t+ivec2(1,0),0).x,0.),c0=max(texelFetch(u_fl,t+ivec2(0,1),0).x,0.),e0=max(texelFetch(u_fl,t+ivec2(1,1),0).x,0.);
    if(length(vec2((b0-a0)+(a0-b0-c0+e0)*fr.y,(c0-a0)+(a0-b0-c0+e0)*fr.x))>${CLIFF_SLOPE.toFixed(2)}){o=vec4(rock(u_FS[1],cl,d,wc),1.);return;}
    if(u_rules==1){ // (render/artrules.ts BREAKERS) depth and wave phase smooth across the square, so crests are lines, not steps
      vec4 q1=texelFetch(u_fl,t+ivec2(1,0),0),q2=texelFetch(u_fl,t+ivec2(0,1),0),q3=texelFetch(u_fl,t+ivec2(1,1),0);
      float dep=-mix(mix(fl.x,q1.x,fr.x),mix(q2.x,q3.x,fr.x),fr.y),wn=mix(mix(fl.z,q1.z,fr.x),mix(q2.z,q3.z,fr.x),fr.y);
      vec2 gw=vec2((q1.z-fl.z)+(fl.z-q1.z-q2.z+q3.z)*fr.y,(q2.z-fl.z)+(fl.z-q1.z-q2.z+q3.z)*fr.x);
      float o0=float(inf.r>>5u),o1=seaOp(t+ivec2(1,0),o0),o2=seaOp(t+ivec2(0,1),o0),o3=seaOp(t+ivec2(1,1),o0); // (the land's left out: the shore keeps the sea's)
      p=seaRules(vec2(u_oc)+v_l,max(dep,0.),wn,gw,mix(mix(o0,o1,fr.x),mix(o2,o3,fr.x),fr.y),d<9.?12.:d<40.?8.:4.,d<30.,u_fr.zw);}
    else p=waterColor(int(inf.r),int(inf.g),-min(fl.x,fl.y),fl.z,wc,false);
    p=mixPix(p,u_SKYH,clamp((d-12.)/180.,0.,.55));
    o_w=winfo(-min(fl.x,fl.y)<.3||g_foam?0:${MIRROR.SEA},v_z);} // (at the wave's own height, so the mirror lines up on a raised wave too)
  else if(inf.b>=8u&&inf.b<10u)p=u_FOUND;
  else{ivec2 tj=bank.x>=0?bank:t;
    if(bank.x<0&&d<40.){ivec2 s8=u_oc*6+ivec2(floor(v_l*6.));float of=BAY[((s8.y&3)<<2)|(s8.x&3)]-.5;vec2 j=fr+of*.9;
      tj=lc+ivec2(j.x>=1.?1:j.x<0.?-1:0,j.y>=1.?1:j.y<0.?-1:0)+1;uvec4 ni=texelFetch(u_inf,tj,0);if((ni.a&5u)!=0u||(ni.b>=8u&&ni.b<10u)||ni.b==11u)tj=t;}
    p=texelFetch(u_gc,tj,0).rgb;
    if(d<55.){int sub=d<9.?16:8;ivec2 hc=u_oc*sub+ivec2(floor(v_l*float(sub)))+${OFF}*sub;float kf=.9+h32(hc.x,hc.y,5)*.1;p=mulPix(p,vec3(kf));}
    float a=fl.x,b=texelFetch(u_fl,t+ivec2(1,0),0).x,c=texelFetch(u_fl,t+ivec2(0,1),0).x,e=texelFetch(u_fl,t+ivec2(1,1),0).x;
    vec2 g=vec2((b-a)+(a-b-c+e)*fr.y,(c-a)+(a-b-c+e)*fr.x);
    if(length(g)>${CLIFF_SLOPE.toFixed(2)}){const int SS[12]=int[12](${STEEP_SIDE.join(',')});o=vec4(rock(u_FS[inf.b<12u?SS[inf.b]:1],cl,d,wc),1.);return;}
    if(u_rules==1&&v_z<${WET.HIGH}.&&d<70.){ // (render/artrules.ts WET) the beach: the waves' sheet runs up it, the sand it
      // covered dark and drying; the waves taken from the nearest sea square, the distance from it standing for how
      // far up the beach this is
      float wn=0.,bd=99.,opn=0.;for(int dy=-${WET.FIND};dy<=${WET.FIND};dy++)for(int dx=-${WET.FIND};dx<=${WET.FIND};dx++){ivec2 s2=clamp(t+ivec2(dx,dy),ivec2(0),ivec2(65));
        uvec4 i2=texelFetch(u_inf,s2,0);if((i2.a&3u)!=0u){vec2 o2=vec2(dx,dy)+.5-fr;float dd=dot(o2,o2);if(dd<bd){bd=dd;wn=texelFetch(u_fl,s2,0).z;opn=openK(float(i2.r>>5u));}}}
      if(bd<99.&&opn>0.){vec2 wp=vec2(u_oc)+v_l;ivec2 s8=ivec2(floor(wp*8.));float bay=BAY[((s8.y&3)<<2)|(s8.x&3)],up=max(sqrt(bd)-.5,0.);
        float ph=wavePh(wn),f=fract(ph),R=${WET.REACH}*opn*(.45+.55*h32(int(floor((wp.x+wp.y)/${WET.LUMP}.)),int(floor(ph)),95));
        float run=f<${WET.RUN}?sin(f/${WET.RUN}*3.1416)*R:0.;
        if(up<run)p=run-up<.18?u_SEAF[3]:mixPix(u_WC[0],u_SEAF[2],.35); // the sheet, a white line at its front
        else{float w=(up<R?1.-clamp((f-${WET.RUN}*.5)/(1.-${WET.RUN}*.5),0.,1.):0.)+clamp(1.-up/${WET.DAMP_D},0.,1.)*.8,wb=w*2.+(bay-.5)*.5;
          if(wb>1.25)p=mulPix(p,vec3(${WET.WET.join(',')}));else if(wb>.55)p=mulPix(p,vec3(${WET.DAMP.join(',')}));}}}}
  o=vec4(fog(cloudMul(p,cl),d),1.);}`;

// ── billboards (trees, hedges, tufts): instance = chunk-local x,y, ground, height + atlas rect
// a_r2: a tree drawn twice has its half-size copy too, drawn once it's small (render/cpu/trees.ts FAR_AT); none
// (0 wide, the attribute's default where a list has no such column) for everything else
const BB_VS=HEAD+CAM+`layout(location=0) in vec4 a_i;layout(location=1) in vec4 a_r;layout(location=2) in vec4 a_r2;uniform vec2 u_org;uniform ivec2 u_oc;uniform int u_flip;uniform float u_cut;
out vec2 v_uv;flat out vec4 v_r;flat out ivec2 v_c;flat out float v_d;
void main(){vec2 rel=u_org+a_i.xy;float d=rel.x*u_fr.x+rel.y*u_fr.y;v_c=u_oc+ivec2(floor(a_i.xy))+${OFF};v_d=d;
  if(d<max(.6,u_cut)){gl_Position=vec4(2.,2.,2.,1.);return;}
  float lat=rel.x*u_fr.z+rel.y*u_fr.w,sc=u_pp.x/d,sx=u_pp.z*.5+lat*sc,by=u_pp.y+(u_cz.x-a_i.z)*sc,hs=a_i.w*sc;
  vec4 r=a_r2.z>0.&&hs<a_r.w*${FAR_AT.toFixed(2)}?a_r2:a_r;v_r=r;float ws=hs*r.z/r.w;
  float cx=float(gl_VertexID&1),cy=float(gl_VertexID>>1),x=sx-ws*.5+cx*ws,y=by-hs+cy*hs;
  gl_Position=vec4(x/u_pp.z*2.-1.,1.-y/u_pp.w*2.,zndc(d),1.);
  v_uv=vec2((u_flip==1?1.-cx:cx)*r.z,cy*r.w);}`;
const BB_FS=FS_HEAD+`uniform sampler2D u_atlas;uniform int u_emit,u_fade;in vec2 v_uv;flat in vec4 v_r;flat in ivec2 v_c;flat in float v_d;out vec4 o;
void main(){if(v_d>FAR)discard;
  if(u_fade==1&&v_d<${FADE1.toFixed(2)}){int yd=int(u_pp.w)-1-int(gl_FragCoord.y);if(BAY[((yd&3)<<2)|(int(gl_FragCoord.x)&3)]>=clamp((v_d-${FADE0.toFixed(2)})/${(FADE1-FADE0).toFixed(2)},0.,1.))discard;}ivec2 t=ivec2(v_r.xy)+clamp(ivec2(floor(v_uv)),ivec2(0),ivec2(v_r.zw)-1);vec4 c=texelFetch(u_atlas,t,0);if(c.a<.5)discard;
  o=vec4(u_emit==1?fogE(c.rgb,v_d):fog(cloudMul(c.rgb,cloudLevel(v_c)),v_d),1.);}`;

// ── textured models (buildings, sails, ships)
const MODEL_VS=HEAD+CAM+`layout(location=0) in vec3 a_p;layout(location=1) in vec2 a_uv;layout(location=2) in vec4 a_rect;layout(location=3) in vec3 a_n;layout(location=4) in float a_dbl;
uniform mat4 u_m;uniform vec2 u_nrot;out vec2 v_uv;flat out vec4 v_rect;flat out vec3 v_n;flat out float v_dbl;out float v_d;out vec3 v_w;
void main(){vec4 w=u_m*vec4(a_p,1.);v_w=w.xyz;v_dbl=a_dbl;gl_Position=projF(w.xy,w.z);v_d=w.x*u_fr.x+w.y*u_fr.y;v_uv=a_uv;v_rect=a_rect;
  v_n=vec3(a_n.x*u_nrot.x-a_n.y*u_nrot.y,a_n.x*u_nrot.y+a_n.y*u_nrot.x,a_n.z);}`;
// a window's glass (alpha 254, render/cpu/models.js) glows by the hour (u_win, render/daylight.ts WINDOW)
const MODEL_FS=FS_HEAD+MODEL_FS_BODY+`in float v_d;in vec3 v_w;uniform int u_cl;uniform float u_win;uniform vec3 u_WINDOW;out vec4 o;
void main(){if(v_dbl<.5&&dot(v_n,vec3(-v_w.xy,u_cz.x-v_w.z))<=0.)discard;vec4 c=modelTexel();if(c.a<.5)discard;
  if(u_win>0.&&c.a>.994&&c.a<.998){o=vec4(fogE(mixPix(c.rgb,u_WINDOW,u_win),v_d),1.);return;}
  o=vec4(fog(cloudMul(modelLight(c.rgb),u_cl),v_d),1.);}`;

// ── wake foam: screen pixels with a depth
const PTS_VS=HEAD+CAM+`layout(location=0) in vec3 a_p;layout(location=1) in vec4 a_c;out vec4 v_c;
void main(){gl_PointSize=1.;gl_Position=vec4((a_p.x+.5)/u_pp.z*2.-1.,1.-(a_p.y+.5)/u_pp.w*2.,zndc(a_p.z),1.);v_c=a_c;}`;
const PTS_FS=HEAD+`in vec4 v_c;out vec4 o;void main(){o=v_c;}`;
// ── reflections (render/perspcam.ts MIRROR; render/cpu/fpv.js reflectFPV): each water pixel steps up its column for
// what its mirrored view meets, else the sky at the mirrored height (where the frame shows it there, else its colour
// without clouds), wavering in short runs (more on running water and the sea)
const gf=(v:number)=>v.toFixed(4);
// With the art rules (render/artrules.ts) the water swells: two layers of smooth noise (render/artrules.ts
// waterNoise), a big slow one and a small quicker one, scroll across the water's surface in different directions
// (laid on the water in the world, so they shrink into the distance; filtered by how much water a pixel covers, so
// far off they even out to calm). Their sum is cut into three bands, dithered only where bands meet: troughs darker
// and less of a mirror, crests lit by the water's light colour, the rest a little less of a mirror than before. The
// reflection wobbles with them (sideways with both, up and down with the big one), less far off
const SSR_FS=HEAD+COMMON+DAYC+`uniform sampler2D u_col,u_win,u_dep,u_wnoise;uniform vec4 u_pp,u_fr;uniform vec3 u_cz,u_SKYT,u_SKYH,u_FW[6];uniform int u_rq,u_rules;uniform vec2 u_cxy;uniform float u_t;out vec4 o;
// the swell at a water pixel d ahead, lat to the side, h below the eye (f: the focal length): the big layer in x, the
// small in y, each -.5 to .5; a pixel covers about d/f of water across and a row d²/(h·f) of it along
vec2 swell(float d,float lat,float h,float f){
  vec2 wp=u_cxy+u_fr.xy*d+u_fr.zw*lat,dx=u_fr.zw*(d/f),dy=u_fr.xy*(d*d/(h*f));
  const float A=${gf(SWELL.A_SIZE)},B=${gf(SWELL.B_SIZE)};
  vec2 a=(wp+vec2(${SWELL.A_WIND.map(gf).join(',')})*u_t)/A,b=(wp+vec2(${SWELL.B_WIND.map(gf).join(',')})*u_t)/B+.37;
  return vec2(textureGrad(u_wnoise,a,dx/A,dy/A).r,textureGrad(u_wnoise,b,dx/B,dy/B).r)-.5;}
float lin(float z){float n=u_cz.y,fa=u_cz.z;return 2.*fa*n/((fa+n)-(z*2.-1.)*(fa-n));}
ivec2 at(int x,int yd){return ivec2(x,int(u_pp.w)-1-yd);}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int x=p.x,yd=int(u_pp.w)-1-p.y;vec3 c=texelFetch(u_col,p,0).rgb;
  vec4 w=texelFetch(u_win,p,0);int kind=int(w.r*255.+.5);
  float f=u_pp.x,hz=u_pp.y,a=float(yd)+1.-hz,L=(floor(w.g*255.+.5)*256.+floor(w.b*255.+.5))/256.-64.,h=u_cz.x-L;
  if(kind==0||a<=0.||h<=.05){o=vec4(c,1.);return;}
  // something in front of the water here (a tree, a house): nearer than the water would be
  float dw=h*f/a;if(lin(texelFetch(u_dep,p,0).r)<dw-max(.6,dw*.04)){o=vec4(c,1.);return;}
  int ph=yd*5+u_rq+(x>>3)*3,tri=(ph>>2)&7,xo=tri<2?0:tri<4?1:tri<6?0:-1,yo=0;if(kind!=${MIRROR.STILL})xo*=2;
  vec2 sw=vec2(0);if(u_rules==1){sw=swell(dw,(float(x)+.5-u_pp.z*.5)/f*dw,h,f)*(kind==${MIRROR.STILL}?1.:kind==${MIRROR.SEA}?${gf(SWELL.SEA)}:${gf(SWELL.FLOW)});
    float px=f/dw;xo=int(floor(clamp((sw.x+sw.y)*${gf(SWELL.WOB)}*px,-3.,3.)+.5));yo=int(floor(clamp(sw.x*${gf(SWELL.WOB_Y)}*px,-2.,2.)+.5));}
  int xs=clamp(x+xo,0,int(u_pp.z)-1);
  vec3 rc,tint=vec3(${MIRROR.TINT.map(gf).join(',')});bool hit=false;
  for(int k=1;k<=${MIRROR.ROWS};k++){int y=yd-k;if(y<0)break;float den=float(y)+1.-hz+a;if(den<=0.)break;float D=2.*h*f/den;if(D>${FAR}.)break;
    float s=lin(texelFetch(u_dep,at(xs,y),0).r);if(s<=D&&s>=D-(${gf(MIRROR.THICK)}+D*${gf(MIRROR.THICK_K)})){rc=texelFetch(u_col,at(xs,clamp(y+yo,0,yd-1)),0).rgb;hit=true;break;}}
  if(!hit){int ym=int(2.*hz)-2-yd;tint=vec3(${MIRROR.SKY_TINT.map(gf).join(',')});
    if(ym>=0&&texelFetch(u_dep,at(xs,ym),0).r>=1.)rc=texelFetch(u_col,at(xs,ym),0).rgb;
    else rc=floor(mix(u_SKYH,u_SKYT,clamp((hz-float(ym))/(u_pp.w*.5),0.,1.))*255.+.5)/255.;}
  float g=1.-min(1.,a/f/${gf(MIRROR.FLAT_TAN)}),k=(${gf(MIRROR.K_DOWN)}+${gf(MIRROR.K_FLAT-MIRROR.K_DOWN)}*g*g)*(kind==${MIRROR.SEA}?${gf(MIRROR.K_SEA)}:kind==${MIRROR.FLOW}?${gf(MIRROR.K_FLOW)}:1.);
  if(u_rules==1){float n=sw.x*${gf(SWELL.MIX)}+sw.y*${gf(1-SWELL.MIX)}+(BAY[((yd&3)<<2)|(x&3)]-.5)*${gf(SWELL.DITH)};k*=${gf(SWELL.MIRROR)};
    if(n<${gf(SWELL.TROUGH_AT)}){o=vec4(mixPix(mulPix(c,vec3(${SWELL.TROUGH.map(gf).join(',')})),mulPix(rc,tint),k*${gf(SWELL.TROUGH_MIRROR)}),1.);return;}
    if(n>${gf(SWELL.CREST_AT)}){o=vec4(mixPix(mixPix(c,mulPix(rc,tint),k),dayc(u_FW[${FW.PALE}]),${gf(SWELL.CREST)}),1.);return;}}
  o=vec4(mixPix(c,mulPix(rc,tint),k),1.);}`;

let P_sky:Program,P_top:Program,P_wall:Program,P_gnd:Program,P_bb:Program,P_model:Program,P_pts:Program,P_ssr:Program,ready=false;
/** buildings in the last frame: drawn, models built, and left out because the frame's building time ran out */
export const bldStats={drawn:0,built:0,missing:0,cached:0};
const near=new Map<Chunk,NearMesh>();const bldMeshes=new Map<number,Mesh>();const shipMeshes:Mesh[]=[];
let bladeAtlas:Atlas,townAtlas:Atlas,dynBuf:WebGLBuffer,dynVao:WebGLVertexArrayObject,tuftBuf:WebGLBuffer,tuftVao:WebGLVertexArrayObject,ptsBuf:WebGLBuffer,ptsVao:WebGLVertexArrayObject;
let sweepN=0;
function init(){
  P_sky=program(gl,FULLSCREEN_VS,SKY_FS,'fpv-sky');P_top=program(gl,BOXTOP_VS,BOXTOP_FS,'fpv-tops');P_wall=program(gl,BOXWALL_VS,BOXWALL_FS,'fpv-walls');
  P_gnd=program(gl,GROUND_VS,GROUND_FS,'fpv-ground');P_bb=program(gl,BB_VS,BB_FS,'fpv-billboards');P_model=program(gl,MODEL_VS,MODEL_FS,'fpv-model');
  P_pts=program(gl,PTS_VS,PTS_FS,'fpv-points');P_ssr=program(gl,FULLSCREEN_VS,SSR_FS,'fpv-reflections');
  bladeAtlas=makeAtlas([BLADE,STOCK]);townAtlas=makeAtlas(SETTLEMENT_TEXTURES);dynBuf=gl.createBuffer()!;dynVao=vaoFor(dynBuf);
  tuftBuf=gl.createBuffer()!;tuftVao=gl.createVertexArray()!;gl.bindVertexArray(tuftVao);gl.bindBuffer(gl.ARRAY_BUFFER,tuftBuf);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,32,0);gl.vertexAttribDivisor(0,1);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,32,16);gl.vertexAttribDivisor(1,1);
  ptsBuf=gl.createBuffer()!;ptsVao=gl.createVertexArray()!;gl.bindVertexArray(ptsVao);gl.bindBuffer(gl.ARRAY_BUFFER,ptsBuf);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,28,12);
  gl.bindVertexArray(null);ready=true;
}
/** a sprite's atlas rect, or its half-size copy's once it's drawn smaller than its own pixels (render/cpu/trees.ts
 *  FAR_AT; only the sprites drawn twice have one) */
function farRect(t:Tex&{far?:Tex},hs:number){return spriteRect(t.far&&hs<t.h*FAR_AT?t.far:t);}
let nearArt=art.rules,nearAtlas=0;
function sweepNear(){
  // the art rules switched (the showcase's button): the near chunks' sprites and the buildings' walls and roofs are
  // drawn otherwise (render/cpu/sprites.js, models.js), so build them again
  if(art.rules!==nearArt){nearArt=art.rules;for(const m of near.values())freeNear(m);near.clear();for(const m of bldMeshes.values())freeMesh(m);bldMeshes.clear();}
  // the sprite atlas was full and started again (render/gl/spriteatlas.ts): the near chunks' lists point into the old one
  if(atlasGen.n!==nearAtlas){nearAtlas=atlasGen.n;for(const m of near.values())freeNear(m);near.clear();}
  if(++sweepN%60)return;for(const[ch,m]of near)if(chunks.get(ck(ch.cx,ch.cy))!==ch){freeNear(m);near.delete(ch);}}

/** draws the perspective view; overlay: map overlay pixels ([x, y, r, g, b, a] in low-res pixels) for the close view */
export function renderFPVGL(W:number,H:number,S:number,buildAll=false,overlay:number[]|null=null){
  twiceFrame(buildAll?1e9:6); // (render/cpu/sprites.js: sprites drawn twice within a budget a frame)
  if(!ready)init();
  targets(W,H);sweepCache();sweepNear();
  const{fx,fy,rx,ry,f,hz}=perspFrame(W,H),t=clock.time;
  // chunks in range: request missing ones, split into near (smooth ground + billboards) and far (boxes)
  const mcx=Math.floor((cam.x-FAR)/CS),mcy=Math.floor((cam.y-FAR)/CS),gw=Math.floor((cam.x+FAR)/CS)-mcx+1,gh=Math.floor((cam.y+FAR)/CS)-mcy+1;
  focus.x=cam.x;focus.y=cam.y;focus.r=FAR/CS+3;
  const nearList:Chunk[]=[],farList:Chunk[]=[];
  for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const cx=mcx+i,cy=mcy+j;const dx=Math.max(0,Math.abs(cam.x-(cx+.5)*CS)-CS/2),dy=Math.max(0,Math.abs(cam.y-(cy+.5)*CS)-CS/2),dd=Math.hypot(dx,dy);if(dd>FAR)continue;
    const k=ck(cx,cy),ch=chunks.get(k);if(!ch){if(!qset.has(k)){qset.add(k);queue.push([cx,cy]);}continue;}
    // skip chunks entirely behind the camera
    const ccx=(cx+.5)*CS-cam.x,ccy=(cy+.5)*CS-cam.y;if(ccx*fx+ccy*fy<-CS*.75)continue;
    (dd<TREE_R?nearList:farList).push(ch);}
  const t0=performance.now(),budget=()=>buildAll||performance.now()-t0<6;
  nearList.sort((a,b)=>dist(a)-dist(b));
  for(const ch of nearList){const m=near.get(ch);if(!m&&budget())near.set(ch,buildNear(ch));else if(m&&!m.complete&&budget()&&neighboursReady(ch)){freeNear(m);near.set(ch,buildNear(ch));}}
  // near chunks whose ground mesh isn't built yet are drawn as boxes meanwhile (no holes when many arrive at once)
  for(const ch of nearList)if(!near.has(ch))farList.push(ch);
  // passes
  gl.bindFramebuffer(gl.FRAMEBUFFER,T.postFbo);gl.viewport(0,0,W,H);gl.clearBufferfi(gl.DEPTH_STENCIL,0,1,0);
  // the water info (for the reflections) is written by the passes that draw water, and cleared first
  const water=(on:boolean)=>gl.drawBuffers([gl.COLOR_ATTACHMENT0,on?gl.COLOR_ATTACHMENT1:gl.NONE]);
  water(true);gl.clearBufferfv(gl.COLOR,1,[0,0,0,0]);water(false);
  gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
  const camU=(p:Program)=>{gl.useProgram(p.prog);commonUniforms(p,t);gl.uniform4f(p.u.u_fr,fx,fy,rx,ry);gl.uniform4f(p.u.u_pp,f,hz,W,H);gl.uniform3f(p.u.u_cz,cam.z,NEAR,FARCLIP);
    if(p.u.u_FOGC)gl.uniform3fv(p.u.u_FOGC,rgbOfABGR(FOGC));if(p.u.u_SKYH)gl.uniform3fv(p.u.u_SKYH,rgbOfHex(SKYH));};
  // sky
  const DL=daylight();
  gl.disable(gl.DEPTH_TEST);camU(P_sky);gl.uniform2f(P_sky.u.u_cxy,cam.x,cam.y);gl.uniform3fv(P_sky.u.u_SKYT,rgbOfHex(DL.top));
  gl.uniform3fv(P_sky.u.u_GLOW,rgbOfHex(DL.glow));gl.uniform1f(P_sky.u.u_glowK,DL.glowK);gl.uniform1f(P_sky.u.u_stars,DL.stars);gl.uniform1f(P_sky.u.u_sun,DL.sun);gl.uniform3f(P_sky.u.u_LD,L3.x,L3.y,L3.z);
  gl.uniform3fv(P_sky.u.u_CLW,rgbOfHex(DL.clw));gl.uniform3fv(P_sky.u.u_CLS,rgbOfHex(DL.cls));gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);
  // distant boxes
  const fsd=.62+.42*Math.max(0,-(fx*L3.x+fy*L3.y)/LXY),FS=flatRGB(SIDEPAL.map(c=>rgbOfABGR(abgr(lightRGB(c,fsd)))));
  for(const p of[P_top,P_wall]){camU(p);water(p===P_top);if(p===P_wall)gl.uniform3fv(p.u.u_FS,FS);
    for(const ch of farList){const L=lodOf(ch),m=boxFor(ch,L,budget());if(!m)continue;gl.uniform1f(p.u.u_lod,L);gl.uniform2f(p.u.u_org,dX(ch.cx*CS-cam.x),ch.cy*CS-cam.y);gl.uniform2i(p.u.u_orgCell,ch.cx*CS+OFF,ch.cy*CS+OFF);
      if(p===P_top){gl.bindVertexArray(m.tops);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,m.nTops);}else if(m.nWalls){gl.bindVertexArray(m.walls);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,m.nWalls);}}}
  // near ground
  water(false);camU(P_gnd);water(true);gl.uniform3fv(P_gnd.u.u_FOUND,rgbOfABGR(FOUND));gl.uniform3fv(P_gnd.u.u_FS,FS);
  gl.uniform1i(P_gnd.u.u_gc,0);gl.uniform1i(P_gnd.u.u_inf,1);gl.uniform1i(P_gnd.u.u_fl,2);
  for(const ch of nearList){const m=near.get(ch);if(!m)continue;gl.uniform2f(P_gnd.u.u_org,dX(ch.cx*CS-cam.x),ch.cy*CS-cam.y);gl.uniform2i(P_gnd.u.u_oc,ch.cx*CS,ch.cy*CS);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,m.gc);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,m.inf);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,m.fl);
    gl.bindVertexArray(m.ground);gl.drawElements(gl.TRIANGLES,N_IDX,gl.UNSIGNED_SHORT,0);}
  water(false);
  // buildings, sails, ships
  camU(P_model);gl.uniform3f(P_model.u.u_L3,L3.x,L3.y,L3.z);gl.uniform1f(P_model.u.u_win,DL.win);gl.uniform3fv(P_model.u.u_WINDOW,rgbOfHex(WINDOW));gl.uniform1i(P_model.u.u_atlas,0);gl.activeTexture(gl.TEXTURE0);
  const cloudAt=(x:number,y:number)=>cloudLevelJS(Math.floor(x)+OFF,Math.floor(y)+OFF,t);
  gl.uniform1i(P_model.u.u_lit,0);gl.uniform2f(P_model.u.u_nrot,1,0);
  const mills:Chunk[]=[];
  // in the close view, buildings standing wholly nearer than the cut go, like the trees: their walls are below the
  // screen, and only roof tips and chimneys would poke up from the bottom edge
  const nearCut=cam.closeView?cam.closeView.cut:-1e9;bldStats.drawn=bldStats.built=bldStats.missing=0;
  for(const ch of nearList){const Bl=ch.bld;if(!Bl.length)continue;let hasMill=false;
    for(let i=0;i<Bl.length;i+=BLD_STRIDE){const ox=dX(Bl[i]-cam.x),oy=Bl[i+1]-cam.y,d=ox*fx+oy*fy;if(d<-14||d+Math.hypot(Bl[i+2],Bl[i+3])<nearCut)continue;if(Math.abs(ox*rx+oy*ry)>d*W/f+14)continue;
      if(Bl[i+8]===4)hasMill=true;
      const id=Bl[i+10]*7+Bl[i+8];let m=bldMeshes.get(id);
      if(m){bldMeshes.delete(id);bldMeshes.set(id,m);} // most recently drawn last: the oldest go first
      else{if(!budget()){bldStats.missing++;continue;}bldStats.built++;m=buildMesh(buildHouse(Array.from(Bl.subarray(i,i+BLD_STRIDE))),Bl[i],Bl[i+1]);bldMeshes.set(id,m);}
      gl.uniformMatrix4fv(P_model.u.u_m,false,translate(ox,oy,0));gl.uniform1i(P_model.u.u_cl,cloudAt(Bl[i],Bl[i+1]));
      gl.bindTexture(gl.TEXTURE_2D,m.atlas);gl.bindVertexArray(m.vao);gl.drawArrays(gl.TRIANGLES,0,m.count);bldStats.drawn++;}
    if(hasMill)mills.push(ch);}
  // keep at least what this frame drew (a city puts several hundred in view), and a margin for turning round
  const keep=Math.max(BLD_CACHE,Math.ceil((bldStats.drawn+bldStats.missing)*1.3));
  while(bldMeshes.size>keep){const k0=bldMeshes.keys().next().value!;freeMesh(bldMeshes.get(k0)!);bldMeshes.delete(k0);}
  bldStats.cached=bldMeshes.size;
  if(mills.length){const faces=bladeFaces(mills,t);gl.bindTexture(gl.TEXTURE_2D,bladeAtlas.tex);gl.uniformMatrix4fv(P_model.u.u_m,false,translate(0,0,0));
    for(let k=0;k<faces.length;k+=4){const v:number[]=[];pushFaces(v,faces.slice(k,k+4),bladeAtlas,cam.x,cam.y);const hub=faces[k].pts[0];
      gl.uniform1i(P_model.u.u_cl,cloudAt(hub[0],hub[1]));gl.bindBuffer(gl.ARRAY_BUFFER,dynBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.DYNAMIC_DRAW);
      gl.bindVertexArray(dynVao);gl.drawArrays(gl.TRIANGLES,0,v.length/STRIDE);}}
  // buildings going up (pre-lit like the building models)
  gl.uniform1i(P_model.u.u_lit,0);gl.uniform2f(P_model.u.u_nrot,1,0);gl.uniformMatrix4fv(P_model.u.u_m,false,translate(0,0,0));
  for(const st of constructionSites()){const d=dX(st.x-cam.x)*fx+(st.y-cam.y)*fy;if(d<-14||d>FAR)continue;
    const at=siteAtlas(st.id,st.texs),v:number[]=[];pushFaces(v,st.faces,at,cam.x,cam.y);gl.uniform1i(P_model.u.u_cl,cloudAt(st.x,st.y));
    gl.bindTexture(gl.TEXTURE_2D,at.tex);gl.bindBuffer(gl.ARRAY_BUFFER,dynBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.DYNAMIC_DRAW);
    gl.bindVertexArray(dynVao);gl.drawArrays(gl.TRIANGLES,0,v.length/STRIDE);}
  // the player's settlement: banner and campfire (lit like the ships)
  gl.uniform1i(P_model.u.u_lit,1);gl.uniform1i(P_model.u.u_cl,0);gl.uniform2f(P_model.u.u_nrot,1,0);
  let fire:number[]|null=null;const town=game.settlement;
  if(town){const x=town.cell[0]+.5,y=town.cell[1]+.5,d=dX(x-cam.x)*fx+(y-cam.y)*fy;
    if(d>-10&&d<FAR){const gz=groundAt(x,y)??0,fxw=x+FIRE_OFFSET[0],fyw=y+FIRE_OFFSET[1],gzF=groundAt(fxw,fyw)??gz,v:number[]=[];
      pushFaces(v,settlementFaces(x,y,gz,t,gzF),townAtlas,cam.x,cam.y);gl.uniformMatrix4fv(P_model.u.u_m,false,translate(0,0,0));gl.uniform1i(P_model.u.u_cl,cloudAt(x,y));
      gl.bindTexture(gl.TEXTURE_2D,townAtlas.tex);gl.bindBuffer(gl.ARRAY_BUFFER,dynBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.DYNAMIC_DRAW);
      gl.bindVertexArray(dynVao);gl.drawArrays(gl.TRIANGLES,0,v.length/STRIDE);gl.uniform1i(P_model.u.u_cl,0);fire=[fxw,fyw,gzF];}}
  const foam=rgbOfABGR(FOAM),pts:number[]=[];
  for(const sh of SHIPS){const ox=dX(sh.x-cam.x),oy=sh.y-cam.y,d=ox*fx+oy*fy;if(d<-10||d>FAR)continue;
    const m=shipMeshes[sh.v]||(shipMeshes[sh.v]=buildMesh(shipModel(sh.v)));const ps=shipPose(sh);
    gl.uniformMatrix4fv(P_model.u.u_m,false,new Float32Array([ps.c,ps.s,0,0,-ps.s,ps.c,ps.rl,0,0,0,1,0,ox,oy,ps.z,1]));gl.uniform2f(P_model.u.u_nrot,ps.c,ps.s);
    gl.bindTexture(gl.TEXTURE_2D,m.atlas);gl.bindVertexArray(m.vao);gl.drawArrays(gl.TRIANGLES,0,m.count);
    for(const tp of sh.trail){const age=t-tp.t;if(age>8)continue;const a=(1-age/8)*.8,spread=1.5+age*1.1,px=-Math.sin(tp.hd),py=Math.cos(tp.hd);
      for(const sd of[-1,1])for(let k=-1;k<=1;k++){const wx=dX(tp.x+px*spread*sd+Math.cos(tp.hd)*k*.6-cam.x),wy=tp.y+py*spread*sd+Math.sin(tp.hd)*k*.6-cam.y,dz=wx*fx+wy*fy;if(dz<.5)continue;
        const X=Math.round(W/2+(wx*rx+wy*ry)*f/dz),Y=Math.round(hz+cam.z*f/dz);if(X<0||Y<0||X>=W||Y>=H)continue;pts.push(X,Y,dz,foam[0],foam[1],foam[2],a);}}}
  // billboards: trees and hedges per near chunk, then tufts around the feet
  camU(P_bb);gl.vertexAttrib4f(2,0,0,0,0); // (a_r2 where a list has no half-size column: none)
  gl.uniform1i(P_bb.u.u_atlas,0);gl.uniform1i(P_bb.u.u_emit,0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,atlasTex());
  gl.uniform1i(P_bb.u.u_flip,(L3.x*rx+L3.y*ry)>0?1:0);gl.uniform1f(P_bb.u.u_cut,cam.closeView?cam.closeView.cut:0);gl.uniform1i(P_bb.u.u_fade,1);
  for(const ch of nearList){const m=near.get(ch);if(!m)continue;gl.uniform2f(P_bb.u.u_org,dX(ch.cx*CS-cam.x),ch.cy*CS-cam.y);gl.uniform2i(P_bb.u.u_oc,ch.cx*CS,ch.cy*CS);
    if(m.trees){gl.bindVertexArray(m.trees);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,m.nTrees);}
    if(m.hedges){gl.bindVertexArray(m.hedges);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,m.nHedges);}
    // plants by the water are small: they don't dissolve near the camera like trees
    if(m.plants){gl.uniform1i(P_bb.u.u_fade,0);gl.bindVertexArray(m.plants);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,m.nPlants);gl.uniform1i(P_bb.u.u_fade,1);}}
  const tufts=tuftList(fx,fy,rx,ry,f,W);
  gl.uniform1f(P_bb.u.u_cut,0);gl.uniform1i(P_bb.u.u_fade,0);
  if(tufts.length){gl.uniform2f(P_bb.u.u_org,-cam.x+Math.floor(cam.x),-cam.y+Math.floor(cam.y));gl.uniform2i(P_bb.u.u_oc,Math.floor(cam.x),Math.floor(cam.y));
    gl.bindBuffer(gl.ARRAY_BUFFER,tuftBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(tufts),gl.DYNAMIC_DRAW);gl.bindVertexArray(tuftVao);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,tufts.length/8);}
  // people (render/people.ts): billboards like the tufts, each turned to its own view and never mirrored for the sun
  const sights=cam.closeView?{fires:[],puffs:[]}:lairSights(cam.x,cam.y,t);
  {const det=cam.closeView,ppl=[...peopleNear(det?det.x:cam.x,det?det.y:cam.y,det?90:70,t,fx,fy,rx,ry),...sights.puffs];
    if(ppl.length){const bx=Math.floor(cam.x),by=Math.floor(cam.y),xs:number[]=[];for(const p of ppl){const h=p.h??PERSON_H;xs.push(p.x-bx,p.y-by,p.z,h,...farRect(p.tex,h*f/Math.max(.5,(p.x-cam.x)*fx+(p.y-cam.y)*fy)));}
      gl.uniform1f(P_bb.u.u_cut,det?det.cut:0);gl.uniform1i(P_bb.u.u_flip,0);gl.uniform2f(P_bb.u.u_org,bx-cam.x,by-cam.y);gl.uniform2i(P_bb.u.u_oc,bx,by);
      gl.bindBuffer(gl.ARRAY_BUFFER,tuftBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(xs),gl.DYNAMIC_DRAW);gl.bindVertexArray(tuftVao);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,ppl.length);
      gl.uniform1f(P_bb.u.u_cut,0);}}
  const fires=fire?[fire,...sights.fires]:sights.fires;
  if(fires.length){const bx=Math.floor(cam.x),by=Math.floor(cam.y),fl=flameSprite(Math.floor(t*8)%3),xs:number[]=[];for(const fr of fires)xs.push(dX(fr[0]-bx),fr[1]-by,fr[2]+.05,.95,...farRect(fl,.95*f/Math.max(.5,dX(fr[0]-cam.x)*fx+(fr[1]-cam.y)*fy)));
    gl.uniform1i(P_bb.u.u_emit,1);gl.uniform1i(P_bb.u.u_flip,0);gl.uniform2f(P_bb.u.u_org,bx-cam.x,by-cam.y);gl.uniform2i(P_bb.u.u_oc,bx,by);
    gl.bindBuffer(gl.ARRAY_BUFFER,tuftBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(xs),gl.DYNAMIC_DRAW);
    gl.bindVertexArray(tuftVao);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,fires.length);gl.uniform1i(P_bb.u.u_emit,0);}
  // wake foam last, blended, depth-tested
  if(pts.length){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);camU(P_pts);
    gl.bindBuffer(gl.ARRAY_BUFFER,ptsBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(pts),gl.DYNAMIC_DRAW);gl.bindVertexArray(ptsVao);gl.drawArrays(gl.POINTS,0,pts.length/7);
    gl.depthMask(true);gl.disable(gl.BLEND);}
  // reflections, into colour A
  gl.bindFramebuffer(gl.FRAMEBUFFER,T.reflFbo);gl.viewport(0,0,W,H);gl.disable(gl.DEPTH_TEST);camU(P_ssr);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T.colB);gl.uniform1i(P_ssr.u.u_col,0);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,T.winfo);gl.uniform1i(P_ssr.u.u_win,1);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,T.depth);gl.uniform1i(P_ssr.u.u_dep,2);
  gl.uniform3fv(P_ssr.u.u_SKYT,rgbOfHex(DL.top));gl.uniform3fv(P_ssr.u.u_SKYH,rgbOfHex(DL.horizon)); // (the sky seen in the water: as the sky is drawn)
gl.uniform1i(P_ssr.u.u_rq,Math.floor(t*6));gl.uniform2f(P_ssr.u.u_cxy,cam.x,cam.y);gl.drawArrays(gl.TRIANGLES,0,3);
  // map overlays (close view): on top of everything
  if(overlay&&overlay.length){const v=new Float32Array(overlay.length/6*7);
    for(let i=0,j=0;i<overlay.length;i+=6,j+=7){v[j]=overlay[i];v[j+1]=overlay[i+1];v[j+2]=1;v[j+3]=overlay[i+2];v[j+4]=overlay[i+3];v[j+5]=overlay[i+4];v[j+6]=overlay[i+5];}
    gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);camU(P_pts);
    gl.bindBuffer(gl.ARRAY_BUFFER,ptsBuf);gl.bufferData(gl.ARRAY_BUFFER,v,gl.DYNAMIC_DRAW);gl.bindVertexArray(ptsVao);gl.drawArrays(gl.POINTS,0,v.length/7);
    gl.disable(gl.BLEND);}
  gl.bindVertexArray(null);
  blit(T.colA!,S,false);
}
const dist=(c:Chunk)=>Math.hypot(dX((c.cx+.5)*CS-cam.x),(c.cy+.5)*CS-cam.y);
/** distant chunks use coarser boxes, close to how sparsely the CPU view samples at that range */
const lodOf=(c:Chunk)=>{const dx=Math.max(0,Math.abs(dX(cam.x-(c.cx+.5)*CS))-CS/2),dy=Math.max(0,Math.abs(cam.y-(c.cy+.5)*CS)-CS/2),d=Math.hypot(dx,dy);return d<180?1:d<320?2:4;};
function neighboursReady(ch:Chunk){for(const[dx,dy]of[[1,0],[0,1],[1,1],[-1,0],[0,-1],[-1,-1],[1,-1],[-1,1]])if(!chunks.get(ck(ch.cx+dx,ch.cy+dy)))return false;return true;}
const translate=(x:number,y:number,z:number)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1]);
function cloudLevelJS(ix:number,iy:number,t:number){const cox=Math.floor(t*7),coy=Math.floor(t*3.2);
  const cv=CLOUD[((((iy+coy)>>2)&255)<<8)|(((ix-cox)>>2)&255)];return cv>140?2:cv>114?1:0;}

/** grass and heather tufts on a jittered grid around the camera, or around the close view's focus (same
 *  choice rules as the CPU view) */
function tuftList(fx:number,fy:number,rx:number,ry:number,f:number,W:number):number[]{
  const det=cam.closeView,out:number[]=[],CRr=17,CG=.8,bx=Math.floor(cam.x),by=Math.floor(cam.y);
  const ox0=det?det.x:cam.x,oy0=det?det.y:cam.y,R=det?det.r:CRr;if(R<=0)return out;
  for(let gy=Math.floor((oy0-R)/CG);gy<=Math.floor((oy0+R)/CG);gy++)for(let gx=Math.floor((ox0-R)/CG);gx<=Math.floor((ox0+R)/CG);gx++){
    const hx=ringCell(gx,CG),hp=h32(hx,gy,70);if(hp>.42)continue;
    const wx=(gx+.1+.8*h32(hx,gy,71))*CG,wy=(gy+.1+.8*h32(hx,gy,72))*CG,ox=wx-cam.x,oy=wy-cam.y,d=ox*fx+oy*fy;if(d<1.1)continue;
    if(det?(wx-ox0)**2+(wy-oy0)**2>R*R:d>CRr)continue;
    const lat=ox*rx+oy*ry,sx=W/2+lat*f/d;if(sx<-20||sx>W+20)continue;
    const ix=Math.floor(wx),iy=Math.floor(wy),ch=chunkAt(ix,iy);if(!ch)continue;const ci=((iy&CM)<<CSH)|(ix&CM),sd=ch.side[ci],g=ch.gnd[ci];
    if(g<.15||sd===2||sd===4||sd===0||sd>=8||(sd===1&&g>40))continue; // no tufts on paths, snow, cliffs, buildings
    if(Math.hypot(gndAt(ix+1,iy)-g,gndAt(ix,iy+1)-g)>CLIFF_SLOPE)continue; // nor on ground drawn as rock
    let cls;if(sd===3){if(hp>.22||g<.5)continue;cls=3;}else{const q=ch.gcol[ci],r=q&255,gg=q>>8&255,bb=q>>16&255,L=(r+gg+bb)/3;if(r>gg+12&&bb>gg+18)cls=4;else{if(L>175||gg<r-14||(Math.max(r,gg,bb)-Math.min(r,gg,bb))<14)continue;cls=L<105?2:r>gg*.97?1:0;}}
    const z=groundAt(wx,wy);if(z===null)continue;const ht=cls===3?.7+h32(hx,gy,73)*.4:cls===4?.4:.28+h32(hx,gy,73)*.24;
    const r=farRect(tuftSprite(cls,((gx*3+gy)&3)%3),ht*f/d);out.push(wx-bx,wy-by,z,ht,...r);}
  return out;
}
