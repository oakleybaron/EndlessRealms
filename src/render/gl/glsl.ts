// render/gl/glsl.ts — GLSL shared by the GL passes: seeded hash, ordered dither, cloud shadows, water colour.
// These mirror the CPU renderer's integer maths so both renderers agree on patterns (foam, glints, lanes).
import {FRESH_DEPTH,FRESH_BED} from '../../world/palette';
/** fresh water's depth bands and bed showing through (world/palette.ts), as GLSL floats */
const D=FRESH_DEPTH.map(v=>v.toFixed(3)),B=FRESH_BED.map(v=>v.toFixed(3));
export const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

export const COMMON = `
const float BAY[16]=float[16](.03125,.53125,.15625,.65625,.78125,.28125,.90625,.40625,.21875,.71875,.09375,.59375,.96875,.46875,.84375,.34375);
uniform uint u_seed;
float h32(int x,int y,int s){
  uint h=uint(x)*374761393u+uint(y)*668265263u+uint(s)*2246822519u+u_seed;
  h=(h^(h>>13u))*1274126177u;h^=h>>16u;return float(h)*(1./4294967296.);
}
uniform sampler2D u_cloud;   // 256×256 cloud cover (R8)
uniform ivec2 u_co;          // cloud drift: (cox, coy)
// 0 = sun, 1 = thin cloud shadow, 2 = thick; c = world cell + OFF (positive)
float cloudCV(ivec2 c){return texelFetch(u_cloud,ivec2(((c.x-u_co.x)>>2)&255,((c.y+u_co.y)>>2)&255),0).r*255.+BAY[((c.y&3)<<2)|(c.x&3)]*22.;}
int cloudLevel(ivec2 c){float cv=cloudCV(c);return cv>140.?2:cv>114.?1:0;}
vec3 mixPix(vec3 p,vec3 q,float t){return floor((p+(q-p)*t)*255.+.001)/255.;}
vec3 mulPix(vec3 c,vec3 f){return floor(min(c*255.*f,255.)+.001)/255.;}
vec3 cloudMul(vec3 c,int cl){return cl==2?mulPix(c,vec3(.72,.77,.85)):cl==1?mulPix(c,vec3(.86,.88,.92)):c;}
`;

export const WATER = `
uniform vec3 u_WC[6],u_WLINE[6],u_CALM[6],u_RIVC[3],u_RIVL,u_CEDGE,u_FOAM,u_FOAM2,u_GLINT;
uniform float u_t,u_ring;uniform int u_tq;
// f = flags (band | 8 crest | 16 river | openness<<5), hh = sparkle hash, c = world cell + OFF
vec3 waterColor(int f,int hh,float depth,float wn,ivec2 c,bool lanes){
  int b=f&7;vec3 p;
  if((f&16)!=0){p=u_RIVC[min(b,2)];if(lanes&&((hh+u_tq*37)&255)>247)p=u_RIVL;
    if(!lanes&&hh==255&&mod(u_t*1.7+float(c.x&15)*.7,2.4)<.22)p=u_GLINT;return p;}
  int op=f>>5;
  if(op>=5){p=u_WC[b];
    if(depth<.3)p=((hh+u_tq*53)&255)>90?u_FOAM:u_FOAM2;
    else{
      float k=lanes?float(op-4)*.34:1.;
      // wave crests: the phase wn grows out to sea (world/chunkgen.ts), so adding time brings each crest shoreward
      if(depth<7.5&&(f&8)!=0){float ph=wn+u_ring;float fr=ph-floor(ph);if(fr<(.11-depth*.01)*k)p=u_WLINE[b];}
      if(lanes){
        if(depth>.9&&depth<2.2&&((hh+u_tq*71)&255)>232)p=u_WLINE[b];
        if(b>=4){int lane=c.y/11;if(c.y-lane*11==0){int A=c.x+lane*41;float r=float(A%23)+u_t*5.;int seg=A/23+int(floor(r/23.));float o=r-23.*floor(r/23.);
          if(o<4.+h32(seg,lane,3)*5.&&h32(seg,lane,4)>.55)p=u_WLINE[b];}}
      }
    }
  }else{p=u_CALM[b];if(depth<.22)p=u_CEDGE;}
  if(hh==255&&mod(u_t*1.7+float(c.x&15)*.7,2.4)<.22)p=u_GLINT;
  return p;
}
`;

// fresh water (rivers and lakes above sea level; world/chunkgen.ts). p: world position; depth: water depth there;
// f: 64 | foam 0-3 | speed 0-3 << 2 | bed 0-3 << 4; dir: flow angle byte (255 = still); dith: ordered dither 0-1;
// res: lanes per unit. Depth picks a band (the bed showing through at the edge, with pebbles over gravel and cobbles,
// then teal, then deep blue); streaks drift downstream along lanes, faster on rapids; foam is carried along the same
// lanes; still water has slow, sparse ripples. Ideas from the riffle and mist studies in gokayfem/glsl-studies
// (MIT): absorption by depth, lanes along the flow, a moving sheet on falls.
export const FRESHW = `
uniform vec3 u_FR[5],u_FRL,u_FRF,u_FRF2,u_FALL,u_FALL2,u_BEDW[4];
vec3 freshFx(vec3 c,vec2 p,int f,int dir,float res){
  int foam=f&3,spd=(f>>2)&3;bool still=dir>=255;
  float a=float(dir)*.0247369;vec2 d=still?vec2(.8,.6):vec2(cos(a),sin(a));
  float s=dot(p,d),q=dot(p,vec2(-d.y,d.x))*res,lane=floor(q);float hl=h32(int(lane),still?7:dir,61);
  float sp=still?.22:.8+float(spd)*1.1,per=still?9.+hl*8.:3.+hl*3.,len=still?1.:.9+.45*float(spd);
  float ph=(s-u_t*sp)/per+hl*13.,seg=floor(ph);
  if(hl>(still?.7:.5)&&(ph-seg)*per<len&&h32(int(lane),int(seg),62)>.3)c=mixPix(c,u_FRL,still?.22:.3);
  if(foam>0){float r=h32(int(lane),int(floor((s-u_t*sp*1.25)*res*.5)),63),fa=foam==1?.03:foam==2?.16:.32;if(r<fa)c=r<fa*.45?u_FRF:u_FRF2;}
  ivec2 gp=ivec2(floor(p*res*.5));if(h32(gp.x,gp.y,64)>.9993&&mod(u_t*1.7+float(gp.x&15)*.7,2.4)<.22)c=vec3(1.);
  return c;
}
vec3 freshColor(vec2 p,float depth,int f,int dir,float dith,float res){
  float dp=depth+(dith-.5)*.35;int bed=(f>>4)&3;
  int b=dp<${D[0]}?0:dp<${D[1]}?1:dp<${D[2]}?2:dp<${D[3]}?3:4;float bm=b==0?${B[0]}:b==1?${B[1]}:b==2?${B[2]}:0.;
  vec3 c=bm>0.?mixPix(u_FR[b],u_BEDW[bed],bm):u_FR[b];
  if(b==0&&(bed==1||bed==2)){ivec2 q=ivec2(floor(p*res*.5));float r=h32(q.x,q.y,66);if(r<.2)c=mulPix(c,vec3(.84));else if(r>.9)c=mixPix(c,vec3(.86,.85,.8),.3);}
  c=freshFx(c,p,f,dir,res);
  // lily pads (flag 128, world/chunk.ts LILIES): round leaves with a notch, a darker rim, now and then a flower
  if((f&128)!=0&&depth>=.4){ivec2 q=ivec2(floor(p/1.1));float hp=h32(q.x,q.y,81);
    if(hp<.62){vec2 cc=(vec2(q)+.22+.56*vec2(h32(q.x,q.y,82),h32(q.x,q.y,83)))*1.1,dv=p-cc;float rr=.27+.2*h32(q.x,q.y,84),d=length(dv);
      if(d<rr){float da=abs(mod(atan(dv.y,dv.x)-h32(q.x,q.y,85)*6.2832+3.1416,6.2832)-3.1416);
        if(da>.32||d<rr*.25){c=d>rr-.07?vec3(.24,.4,.19):h32(int(floor(p.x*res)),int(floor(p.y*res)),86)>.7?vec3(.44,.6,.28):vec3(.33,.5,.23);
          if(hp<.08&&d<.11)c=hp<.04?vec3(.95,.94,.89):vec3(.91,.63,.72);}}}}
  return c;}
// a waterfall face: the sheet falls in vertical lanes across the face (g: the face's slope), with white streaks
vec3 fallColor(vec2 p,float z,vec2 g,float res){vec2 n=normalize(vec2(-g.y,g.x));float lane=floor(dot(p,n)*res),hl=h32(int(lane),9,71);
  vec3 c=fract(z*.45+u_t*(1.1+hl*.8)+hl*5.)<.55?u_FALL:u_FALL2;
  if(h32(int(lane),int(floor(z*res*.6+u_t*(6.+hl*3.))),72)>.82)c=u_FRF;return c;}
`;
