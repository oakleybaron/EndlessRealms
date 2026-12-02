// core/color.ts — Colour helpers: RGB ints (0xRRGGBB), canvas pixels (ABGR), painterly lighting, ordered dither.
import {clamp} from './math';

// ════════════════════════════════════ colour helpers (rgb ints 0xRRGGBB; pixels as ABGR)
export const mix=(a,b,t)=>{const ar=a>>16&255,ag=a>>8&255,ab=a&255;return(Math.round(ar+((b>>16&255)-ar)*t)<<16)|(Math.round(ag+((b>>8&255)-ag)*t)<<8)|Math.round(ab+((b&255)-ab)*t);};
export const abgr=c=>(0xff000000|((c&255)<<16)|(c&0xff00)|((c>>16)&255))>>>0;
export function lightRGB(c,l){ // painterly shading: cool shadows, warm lights
  let r=(c>>16&255)*l,g=(c>>8&255)*l,b=(c&255)*l;
  if(l<1){const k=(1-l)*.35;r+=(58-r)*k;g+=(74-g)*k;b+=(94-b)*k;}else{const k=(l-1)*.5;r+=(255-r)*k;g+=(246-g)*k;b+=(222-b)*k;}
  return(clamp(r|0,0,255)<<16)|(clamp(g|0,0,255)<<8)|clamp(b|0,0,255);}
export function mulPix(p,fr,fg,fb){return(0xff000000|(Math.min(255,(p>>16&255)*fb)<<16)|(Math.min(255,(p>>8&255)*fg)<<8)|Math.min(255,(p&255)*fr))>>>0;}
export function mixPix(p,q,t){const r=p&255,g=p>>8&255,b=p>>16&255;return(0xff000000|((b+((q>>16&255)-b)*t)<<16)|((g+((q>>8&255)-g)*t)<<8)|(r+((q&255)-r)*t))>>>0;}
export const BAY=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v=>(v+.5)/16);
