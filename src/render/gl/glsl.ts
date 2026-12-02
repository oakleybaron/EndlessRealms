// render/gl/glsl.ts — GLSL shared by the GL passes: seeded hash, ordered dither, cloud shadows, water colour.
// These mirror the CPU renderer's integer maths so both renderers agree on patterns (foam, glints, lanes).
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
      if(depth<7.5&&(f&8)!=0){float ph=wn-u_ring;float fr=ph-floor(ph);if(fr<(.11-depth*.01)*k)p=u_WLINE[b];}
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
