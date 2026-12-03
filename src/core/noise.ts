// core/noise.ts — Seeded value noise and hashing used by every generator. Deterministic across platforms.
import {mulberry32} from './math';

// Seeded noise. initNoise(seed) must run once before any of these are used (see world/generator.ts).
let SEED=0;
export const PERM=new Uint8Array(512),VAL=new Float32Array(256);
export function initNoise(seed){SEED=seed;const rng=mulberry32(SEED);
{const p=[...Array(256).keys()];for(let i=255;i>0;i--){const j=Math.floor(rng()*(i+1));[p[i],p[j]]=[p[j],p[i]];}for(let i=0;i<512;i++)PERM[i]=p[i&255];for(let i=0;i<256;i++)VAL[i]=rng();}
}
export function vn(x,y){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,X=xi&255,Y=yi&255;
  const a=VAL[PERM[PERM[X]+Y]],b=VAL[PERM[PERM[X+1]+Y]],c=VAL[PERM[PERM[X]+Y+1]],d=VAL[PERM[PERM[X+1]+Y+1]];
  const u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;}
export function fbm(x,y,o){let s=0,a=.5,n=0;for(let i=0;i<o;i++){s+=a*vn(x,y);n+=a;a*=.5;const nx=(x*.8-y*.6)*2+17.1,ny=(x*.6+y*.8)*2-9.3;x=nx;y=ny;}return s/n;}
export function ridged(x,y,o){let s=0,a=.5,n=0,w=1;for(let i=0;i<o;i++){let r=1-Math.abs(vn(x,y)*2-1);r*=r;s+=a*r*w;n+=a;w=Math.min(1,r*1.6);a*=.5;const nx=(x*.8-y*.6)*2+5.3,ny=(x*.6+y*.8)*2+11.7;x=nx;y=ny;}return s/n;}
export function h32(x,y,s){let h=(Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(s|0,2246822519)+SEED)|0;h=Math.imul(h^(h>>>13),1274126177);h^=h>>>16;return(h>>>0)/4294967296;}

// ── noise that repeats east–west, for a world that wraps (world/shape.ts): period P lattice cells in x. Lattice
// values come from the integer hash (h32) so any period works; octaves double the period and step the coordinates
// by offsets only (a rotation would break the repeat).
const lv=(X:number,Y:number,P:number,s:number)=>h32(((X%P)+P)%P,Y,s);
export function pvn(x:number,y:number,P:number,s=0){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi;
  const a=lv(xi,yi,P,s),b=lv(xi+1,yi,P,s),c=lv(xi,yi+1,P,s),d=lv(xi+1,yi+1,P,s);
  const u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;}
export function pfbm(x:number,y:number,o:number,P:number){let s=0,a=.5,n=0;for(let i=0;i<o;i++){s+=a*pvn(x,y,P,i*101);n+=a;a*=.5;x=x*2+.37*P;y=y*2-9.3;P*=2;}return s/n;}
export function pridged(x:number,y:number,o:number,P:number){let s=0,a=.5,n=0,w=1;for(let i=0;i<o;i++){let r=1-Math.abs(pvn(x,y,P,i*103+7)*2-1);r*=r;s+=a*r*w;n+=a;w=Math.min(1,r*1.6);a*=.5;x=x*2+.41*P;y=y*2+11.7;P*=2;}return s/n;}
