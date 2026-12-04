// render/gl/glsl.ts — GLSL shared by the GL passes: seeded hash, ordered dither, cloud shadows, water colour.
// These mirror the CPU renderer's integer maths so both renderers agree on patterns (foam, glints, lanes).
import {FRESH_DEPTH,FRESH_BED} from '../../world/palette';
import {FALLS,FOAM_DASH,FOAM_LUMPS,FW,BREAKERS as BK} from '../artrules';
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

/** a number for GLSL: always with a decimal point, so a whole number isn't read as an int */
const fx=(v:number)=>v.toFixed(4);
// the sea's waves (render/artrules.ts BREAKERS): the phase of the wave at a place (wn its wave phase), how open the water
// is there (0 shut in, calm; 1 the open sea), how high it stands (f the phase's fraction, 0 at the crest)
export const WAVEZ = `
float wavePh(float wn){return wn*${fx(BK.SPACE)}+u_t*${fx(BK.RATE)};}
float openK(float op){return clamp((op-${fx(BK.OPEN)})/${fx(BK.OPEN_FULL-BK.OPEN)},0.,1.);}
float waveZ(float f,float depth,float ok){
  float A=depth>${fx(BK.BREAK)}?mix(${fx(BK.BUILD)},${fx(BK.SWELL)},clamp((depth-${fx(BK.BREAK)})/5.,0.,1.)):${fx(BK.BUILD)}*pow(depth/${fx(BK.BREAK)},.8);
  float k=f<${fx(BK.BACK)}?1.-f/${fx(BK.BACK)}:f>1.-${fx(BK.FACE)}?(f-1.+${fx(BK.FACE)})/${fx(BK.FACE)}:0.;return A*k*k*ok;}
`;
// the sea by the art rules, after the director's beach reference (render/artrules.ts BREAKERS) in the map's own
// muted colours: p the world position, depth there, wn the wave phase and gw its slope (crests run across it), op how
// open the water is (world/chunkgen.ts openness, 0–7), res pixels a unit, near: drawn up close (the lace only there),
// across: the screen's sideways direction on the ground (the lace's dashes lie level on screen). Sets g_foam where it
// drew foam (not mirrored). The depth bands of the map's palette, dithered only where two meet
export const SEAW = `
uniform vec3 u_SEAF[4];
`+WAVEZ+`
bool g_foam=false;
vec3 seaRules(vec2 p,float depth,float wn,vec2 gw,float op,float res,bool near,vec2 across){
  g_foam=false;ivec2 pc=ivec2(floor(p*res));float bay=BAY[((pc.y&3)<<2)|(pc.x&3)],ok=openK(op);
  // the band of the map's palette by depth (world/chunkgen.ts: .7, 1.8, 3.8, 8, 16), dithered where two meet
  float e=depth<.7?depth/.7:depth<1.8?1.+(depth-.7)/1.1:depth<3.8?2.+(depth-1.8)/2.:depth<8.?3.+(depth-3.8)/4.2:depth<16.?4.+(depth-8.)/8.:5.;
  float k=floor(e),fr=e-k;if(fr>.86&&bay>.5+(1.-fr)*3.5)k+=1.;int b=int(clamp(k,0.,5.));
  if(ok<=bay*.5)return u_CALM[b]; // shut in from the sea: calm (dithered where the swell starts)
  float ph=wavePh(wn),f=fract(ph),wave=floor(ph);vec2 n=length(gw)>1e-4?normalize(gw):vec2(1,0);float u=dot(p,vec2(-n.y,n.x));
  vec3 c=f<.035*ok?u_WLINE[b]:f>1.-.14*ok?u_WC[min(b+1,5)]:u_WC[b]; // a light line on each crest, a dark trough before it
  if(depth<${fx(BK.BREAK)}){ // breaking: a band of foam at the crest, lumpy along it, white in front, grey behind
    float hl=h32(int(floor(u/${fx(BK.LUMP)})),int(wave),91),k2=(1.-depth/${fx(BK.BREAK)})*ok;
    float wf=${fx(BK.FOAM)}*k2*(.55+.9*hl)*(near?1.:.8),fc=1.-f; // fc: how far down the face (shoreward of the crest)
    if(f<wf||fc<${fx(BK.FACE)}*.3*k2*(.6+.8*hl)){g_foam=true;float q=(f<wf?f/wf:0.)+(bay-.5)*.25;return q<.35?u_SEAF[3]:q<.7?u_SEAF[2]:u_SEAF[1];}
    if(fc<${fx(BK.FACE)}*ok){float q=fc/${fx(BK.FACE)};return q<.55?u_WC[max(b-1,0)]:q<.8?u_WC[min(b+1,5)]:u_WC[min(b+2,5)];} // the face: a wall of water, dark at its foot
    if(near&&f<wf+${fx(BK.LACE)}*k2){float a=(f-wf)/(${fx(BK.LACE)}*k2);int dr=int(floor(f*res*2.5));int dl=int(floor(dot(p,across)*res*.16+h32(dr,int(wave),94)*7.));
      if(h32(dl,dr+int(wave)*97,92)>.5+a*.5){g_foam=true;return h32(dl,dr,93)>.5?u_SEAF[2]:u_SEAF[1];}}
  }
  if(depth<${fx(BK.SWASH)}&&f<.12*ok){g_foam=true;return mixPix(u_SEAF[2],c,f/.12);} // the sheet of foam at the water's edge
  return c;}
`;
// fresh water (rivers and lakes above sea level; world/chunkgen.ts). p: world position; depth: water depth there;
// f: 64 | foam 0-3 | speed 0-3 << 2 | bed 0-3 << 4; dir: flow angle byte (255 = still); dith: ordered dither 0-1;
// res: lanes per unit. Depth picks a band (the bed showing through at the edge, with pebbles over gravel and cobbles,
// then teal, then deep blue); streaks drift downstream along lanes, faster on rapids; foam is carried along the same
// lanes; still water has slow, sparse ripples. Ideas from the riffle and mist studies in gokayfem/glsl-studies
// (MIT): absorption by depth, lanes along the flow, a moving sheet on falls.
export const FRESHW = `
uniform vec3 u_FR[5],u_FRL,u_FRF,u_FRF2,u_FALL,u_FALL2,u_BEDW[4],u_FW[6];uniform int u_rules;
// (render/artrules.ts) a tone from the falls' ramp (FALL_RAMP, six steps), with dither only where two bands meet: e in
// ramp steps, bay the ordered dither at the pixel; within .14 of a band edge the dither picks the side
vec3 rampF(float e,float bay){e=clamp(e,0.,5.);float k=floor(e+.5),f=e+.5-k;if(f<.14&&bay<.5-f*3.5)k-=1.;else if(f>.86&&bay>.5+(1.-f)*3.5)k+=1.;
  return u_FW[int(clamp(k,0.,5.))];}
vec3 freshFx(vec3 c,vec2 p,int f,int dir,float res){
  int foam=f&3,spd=(f>>2)&3;bool still=dir>=255;
  float a=float(dir)*.0247369;vec2 d=still?vec2(.8,.6):vec2(cos(a),sin(a));
  float s=dot(p,d),q=dot(p,vec2(-d.y,d.x))*res,lane=floor(q);float hl=h32(int(lane),still?7:dir,61);
  float sp=still?.22:.8+float(spd)*1.1,per=still?9.+hl*8.:3.+hl*3.,len=still?1.:.9+.45*float(spd);
  float ph=(s-u_t*sp)/per+hl*13.,seg=floor(ph);
  if(hl>(still?.7:.5)&&(ph-seg)*per<len&&h32(int(lane),int(seg),62)>.3)c=mixPix(c,u_FRL,still?.22:.3);
  if(foam==3&&u_rules==1){ // (render/artrules.ts FOAM_LUMPS) where falls land: round lumps of white, lit on their upper
    // left, carried off by the current
    vec2 fq=(p-d*u_t*${FOAM_LUMPS.DRIFT})*${FOAM_LUMPS.SIZE};ivec2 fc=ivec2(floor(fq));vec2 fo=fq-vec2(fc)-.5-(vec2(h32(fc.x,fc.y,76),h32(fc.x,fc.y,77))-.5)*.3;
    float fr=.28+.2*h32(fc.x,fc.y,78),fd=length(fo);
    if(h32(fc.x,fc.y,75)<${FOAM_LUMPS.SHARE}&&fd<fr){float lt=-(fo.x+fo.y)/fr;c=lt>.35?u_FW[${FW.WHITE}]:lt>-.45?u_FW[${FW.PALE}]:u_FW[${FW.LIGHT}];}
    else if(fd<fr+.12&&h32(fc.x,fc.y,75)<${FOAM_LUMPS.SHARE})c=mixPix(c,u_FW[${FW.LIGHT}],.5);}
  else if(foam>0&&u_rules==1){ // (render/artrules.ts) foam as dashes carried down some of the current's lanes (more lanes
    // and longer dashes the rougher the water), each with a white head and a tail breaking into pieces, not specks
    float hf=h32(int(lane),dir,65);
    if(hf<(foam==1?${FOAM_DASH.LANES[0]}:foam==2?${FOAM_DASH.LANES[1]}:${FOAM_DASH.LANES[2]})){float fp=fract((s-u_t*sp*1.25)*${FOAM_DASH.PER}+hf*7.13),dl=foam==1?${FOAM_DASH.LEN[0]}:foam==2?${FOAM_DASH.LEN[1]}:${FOAM_DASH.LEN[2]};
      if(fp<dl&&!(fp>dl*${FOAM_DASH.GAPS[0]}&&fp<dl*${FOAM_DASH.GAPS[1]})&&!(fp>dl*${FOAM_DASH.GAPS[2]}&&fp<dl*${FOAM_DASH.GAPS[3]}))c=fp>dl*${FOAM_DASH.WHITE}?(foam>1?u_FW[${FW.WHITE}]:u_FW[${FW.PALE}]):foam==1?mixPix(c,u_FW[${FW.PALE}],.6):u_FW[${FW.PALE}];}}
  else if(foam>0){float r=h32(int(lane),int(floor((s-u_t*sp*1.25)*res*.5)),63),fa=foam==1?.03:foam==2?.16:.32;if(r<fa)c=r<fa*.45?u_FRF:u_FRF2;}
  ivec2 gp=ivec2(floor(p*res*.5));if(h32(gp.x,gp.y,64)>.9993&&mod(u_t*1.7+float(gp.x&15)*.7,2.4)<.22)c=vec3(1.);
  return c;
}
// (set by freshColor where it drew a lily pad: with the art rules, a pad isn't water to mirror or ripple)
bool g_pad=false;
vec3 freshColor(vec2 p,float depth,int f,int dir,float dith,float res){
  g_pad=false;float dp=depth+(dith-.5)*.35;int bed=(f>>4)&3;
  int b=dp<${D[0]}?0:dp<${D[1]}?1:dp<${D[2]}?2:dp<${D[3]}?3:4;float bm=b==0?${B[0]}:b==1?${B[1]}:b==2?${B[2]}:0.;
  vec3 c=bm>0.?mixPix(u_FR[b],u_BEDW[bed],bm):u_FR[b];
  if(b==0&&(bed==1||bed==2)){ivec2 q=ivec2(floor(p*res*.5));float r=h32(q.x,q.y,66);if(r<.2)c=mulPix(c,vec3(.84));else if(r>.9)c=mixPix(c,vec3(.86,.85,.8),.3);}
  c=freshFx(c,p,f,dir,res);
  // lily pads (flag 128, world/chunk.ts LILIES): round leaves with a notch, a darker rim, now and then a flower
  if((f&128)!=0&&depth>=.4){ivec2 q=ivec2(floor(p/1.1));float hp=h32(q.x,q.y,81);
    if(hp<.62){vec2 cc=(vec2(q)+.22+.56*vec2(h32(q.x,q.y,82),h32(q.x,q.y,83)))*1.1,dv=p-cc;float rr=.27+.2*h32(q.x,q.y,84),d=length(dv);
      if(d<rr){float da=abs(mod(atan(dv.y,dv.x)-h32(q.x,q.y,85)*6.2832+3.1416,6.2832)-3.1416);
        if(da>.32||d<rr*.25){g_pad=true;c=d>rr-.07?vec3(.24,.4,.19):h32(int(floor(p.x*res)),int(floor(p.y*res)),86)>.7?vec3(.44,.6,.28):vec3(.33,.5,.23);
          if(hp<.08&&d<.11)c=hp<.04?vec3(.95,.94,.89):vec3(.91,.63,.72);}}}}
  return c;}
// a waterfall face by the pixel rules, after the director's reference falls (render/artrules.ts FALLS): the sheet in
// clumps two pixels wide, each lane cut into lengths that fall with the water and stretch as they speed up (spaced by
// the square root of the drop), each length a tone of its own; darker at the lip, paler as it falls and takes in
// air; a white curl at the lip; the foot churning white with a lumpy top. One ramp of six, dithered only where bands
// meet. lo, hi: the face's foot and lip. (The lanes run along the world axis nearest the face, not across the slope
// itself: the slope turns from pixel to pixel on a twisted face, and far from the origin that turned them to noise.)
vec3 fallRules(vec2 p,float z,vec2 g,float res,float lo,float hi){float q=(abs(g.x)>abs(g.y)?p.y:p.x)*res*${FALLS.LANE},lane=floor(q),hl=h32(int(lane),9,71);
  int lz=int(floor(z*res));float bay=BAY[((lz&3)<<2)|(int(floor(q*2.))&3)];
  float span=max(hi-lo,.3),drop=clamp((hi-z)/span,0.,1.),e=mix(${FALLS.TOP},${FALLS.BOTTOM},pow(drop,${FALLS.BRIGHTEN}));
  float sg=floor(sqrt(drop)*${FALLS.CLUMPS}.-u_t*(${FALLS.SPEED}+hl*.5)+hl*7.),hs=h32(int(lane),int(sg),73);e+=(hs-.5)*${FALLS.SPREAD};if(hs>.92)e+=1.;
  if(hi-z<${FALLS.LIP}*(.6+.8*hl))e=4.6;
  e+=clamp(1.-(z-lo)/(${FALLS.FOOT}*(.6+.8*h32(int(lane),11,74))),0.,1.)*${FALLS.CHURN};return rampF(e,bay);}
// a waterfall face: the sheet falls in vertical lanes across the face (g: the face's slope), with white streaks
vec3 fallColor(vec2 p,float z,vec2 g,float res){vec2 n=normalize(vec2(-g.y,g.x));float lane=floor(dot(p,n)*res),hl=h32(int(lane),9,71);
  vec3 c=fract(z*.45+u_t*(1.1+hl*.8)+hl*5.)<.55?u_FALL:u_FALL2;
  if(h32(int(lane),int(floor(z*res*.6+u_t*(6.+hl*3.))),72)>.82)c=u_FRF;return c;}
`;
