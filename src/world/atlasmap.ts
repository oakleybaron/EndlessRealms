// world/atlasmap.ts — the atlas picture of a round world (world/shape.ts): one pixel per ATLAS.PX units, the whole
// way round east–west and from ice to ice, coloured like a painted map (sea by depth, land by climate and height,
// lit from the north-west). Worked out in rows, so generation workers can share it (world/worker.ts), and the
// same picture comes out on every thread.
import {height,tempAt,moistAt} from './terrain';
import {GLOBE} from './shape';
import {realmGrid} from './kingdoms';

export const ATLAS={PX:32};
/** the picture's size: W × H pixels, its top edge at y0 (x starts at -C/2). It spans the same rows as the kingdoms'
 *  grid (world/kingdoms.ts), a little past the ice wall at each pole */
export function atlasSize(){const{y0}=realmGrid();return{W:GLOBE.C/ATLAS.PX,H:-2*y0/ATLAS.PX,y0};}

const mix=(a:number,b:number,t:number)=>{const r=(a>>16)*(1-t)+(b>>16)*t,g=(a>>8&255)*(1-t)+(b>>8&255)*t,bl=(a&255)*(1-t)+(b&255)*t;return(r<<16)|(g<<8)|bl;};
/** rows j0..j1-1 of the picture, as ABGR pixels (ImageData order) */
export function atlasRows(j0:number,j1:number):Uint32Array{
  const{W,y0}=atlasSize(),S=ATLAS.PX,n=j1-j0,hs=new Float32Array((n+1)*W),out=new Uint32Array(n*W);
  for(let j=0;j<=n;j++)for(let i=0;i<W;i++)hs[j*W+i]=height(-GLOBE.C/2+(i+.5)*S,y0+(j0+j+.5)*S);
  for(let j=0;j<n;j++)for(let i=0;i<W;i++){const x=-GLOBE.C/2+(i+.5)*S,y=y0+(j0+j+.5)*S,h=hs[j*W+i];let c:number;
    if(h<0){const d=Math.min(1,-h/40);c=mix(0x4f8fb0,0x1d4466,Math.sqrt(d));if(tempAt(x,y)<.2)c=mix(c,0xdfe8ee,.82);} // sea, frozen near the poles
    else{const t=tempAt(x,y)-h/230,m=moistAt(x,y);
      if(t<.3)c=mix(0xf1f3f1,0xd6dbdf,Math.min(1,h/80));
      else if(h<1.4)c=0xdcc993;
      else if(h>45)c=mix(0x83796a,0xa29c90,Math.min(1,(h-45)/60));
      else if(m>.53)c=t>.68?0x386f34:0x3e6f3f;
      else if(m>.44)c=t>.68?0x759f45:0x84a652;
      else c=t>.62?0xd0b87e:0xb3ae70;
      if(h>24&&h<=45)c=mix(c,0x8a8268,(h-24)/40);
      const hx=hs[j*W+(i+1)%W],hy=hs[(j+1)*W+i],sh=Math.max(-.38,Math.min(.38,((h-Math.max(0,hx))+(h-Math.max(0,hy)))*.024));c=sh>0?mix(c,0xffffff,sh):mix(c,0x0a141c,-sh);}
    out[j*W+i]=(255<<24|(c&255)<<16|(c>>8&255)<<8|c>>16)>>>0;}
  return out;}
