// render/cpu/sprites.js — CPU renderer — pixel-art sprites for trees, grass tufts, hedges and plants by the water.
import {abgr,mix} from '../../core/color';
import {TAU,mulberry32} from '../../core/math';
import {h32} from '../../core/noise';

// pixel-art tree sprites
const SPR=new Map();
export function treeSprite(kind,color,variant){
  const key=kind*1e8+color*4+variant;let s=SPR.get(key);if(s)return s;
  const R=mulberry32(kind*977+variant*131+(color&0xffff)+7);const conif=(kind&1)===0,snowy=kind>=2;
  const BARK=0x553b27,BARKL=0x7a5a3c,BARKD=0x3c2a1c;
  const sh=(c,k)=>k>=0?mix(c,0xfff3d0,Math.min(.6,k)):mix(c,0x1b2346,Math.min(.8,-k));
  let w,h;const bufp=[];
  const put=(x,y,c)=>{if(x>=0&&y>=0&&x<w&&y<h)bufp[y*w+x]=abgr(c);};
  const clump=(x,y,sz)=>h32(Math.floor(x/sz)+variant*91,Math.floor(y/sz)+kind*37,color&1023);
  if(conif){
    // a bare trunk below the lowest branches (about a fifth of the height), so you can see between the trees
    w=36;h=86;const CH=69,layers=7+(variant%3),maxW=15+variant*1.2;
    for(let y=CH-2;y<h;y++)for(let x=16;x<=19;x++)put(x,y,x===16?BARKL:x===19?BARKD:BARK);
    for(let y=0;y<CH;y++){const g=Math.pow(y/CH,.92),lp=y/CH*layers,q=lp-Math.floor(lp);const hw=1+maxW*g*(.7+.3*Math.pow(q,.6))+(R()-.5)*1.6;
      for(let x=0;x<w;x++){const dx=x+.5-w/2;if(Math.abs(dx)>hw)continue;const edge=Math.abs(dx)>hw-1.5,sd=-dx/Math.max(1.5,hw);
        let k=.26*sd+(q>.86&&clump(x+1,y,2)>.35?-.13:q<.18?.07:0)+(clump(x,y,3)-.5)*.22+(R()-.5)*.08;if(edge&&R()<.35)continue;
        let c=sh(color,k);if(snowy){if((q<.4&&sd>-.5&&clump(x,y,2)>.25)||R()<.04)c=sd>.15?0xeef1f1:0xc6cfd2;}put(x,y,c);}}
  }else{
    // crown laid out on the original 52-pixel frame (CB); the extra height below is trunk
    const CB=52;w=48;h=60;
    for(let y=CB-14;y<h;y++){put(23,y,BARKL);put(24,y,BARK);put(25,y,BARKD);}
    for(let i=0;i<7;i++){put(22-i,CB-14-i,BARK);put(26+i,CB-15-i,BARKD);}
    const blobs=[[24,20,13]];for(let i=0;i<8;i++){const a=R()*TAU,r=R()*11;blobs.push([24+Math.cos(a)*r*1.2,20+Math.sin(a)*r*.85-2,6+R()*5]);}
    for(let y=0;y<CB-8;y++)for(let x=0;x<w;x++){let best=-1,bx=0,by=0,br=1;
      for(const[cx,cy,r]of blobs){const d=Math.hypot(x+.5-cx,y+.5-cy)/r;if(d<1&&1-d>best){best=1-d;bx=cx;by=cy;br=r;}}
      if(best<0)continue;const cl=clump(x,y,3);if(best<.15&&cl<.55)continue;if(y>CB-20&&cl<.18)continue;
      const nx=(x+.5-bx)/br,ny=(y+.5-by)/br,lam=-(nx*.68+ny*.73);let k=.3*lam+(cl-.5)*.3+(R()-.5)*.08-(best<.25?.08:0);put(x,y,sh(color,k));}
  }
  const arr=new Uint32Array(w*h);for(let i=0;i<w*h;i++)arr[i]=bufp[i]||0;s={w,h,px:arr};SPR.set(key,s);return s;
}
export function hedgeSprite(v){
  const key=-(500+v);let s=SPR.get(key);if(s)return s;const R=mulberry32(v*71+9),w=44,h=40,b=new Uint32Array(w*h),base=[0x3e4e2a,0x4a5a32,0x4f5f34,0x5a6a3a][v&3];
  const blobs=[];for(let i=0;i<11;i++)blobs.push([5+R()*(w-10),11+R()*(h-19),7+R()*6]);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let best=-1,bx=0,by=0,br=1;for(const[cx,cy,r]of blobs){const d=Math.hypot(x+.5-cx,y+.5-cy)/r;if(d<1&&1-d>best){best=1-d;bx=cx;by=cy;br=r;}}
    const low=y>=h-6&&x>3&&x<w-4;if(low)best=Math.max(best,.25);if(best<0)continue;
    const cl=h32((x/2)|0,(y/2)|0,v*13+5),fn=h32(x,y,v*7+11);if(best<.14&&(cl<.55||fn<.3))continue;
    const lam=-((x+.5-bx)/br*.68+(y+.5-by)/br*.73);let k=.3*lam+(cl-.5)*.32+(fn-.5)*.1;
    let c=k>=0?mix(base,0xf6efc8,Math.min(.45,k)):mix(base,0x1a2614,Math.min(.75,-k*1.1));
    if(low&&y>=h-3)c=mix(c,0x1f2a16,.55);
    if(y>=h-5&&x>3&&x<w-4&&h32(x>>1,7,v+31)>.86)c=0x4a3826; // stems peeking out at the base
    if(best>.18){if(v===2&&cl>.94)c=fn>.5?0xf2ede0:0xd8d2c2;if(v===3&&fn>.975)c=fn>.99?0xe0705a:0xb03a2a;if(v===1&&fn>.985)c=0xe9d36a;}
    b[y*w+x]=abgr(c);}
  s={w,h,px:b};SPR.set(key,s);return s;}
const TUFT=[[0x8fa452,0x6f8640,0xaabd68],[0xa3a65e,0x828a46,0xbcbf78],[0x6b8a3c,0x4f6a2e,0x86a64e],[0xc9c29a,0xa39c6e,0xe2dbb6],[0x6a4f80,0x4c3a62,0x8f6aa6]];
export function tuftSprite(cls,variant){
  const key=-(cls*8+variant+1);let s=SPR.get(key);if(s)return s;
  const R=mulberry32(cls*53+variant*7+3),pal=TUFT[cls],w=11,h=cls===3?12:cls===4?7:9,b=new Uint32Array(w*h);
  if(cls===4){for(let y=0;y<h;y++)for(let x=0;x<w;x++){const d=Math.hypot((x+.5-w/2)/(w/2),(y+.5-h)/h);if(d>1||R()<.15)continue;b[y*w+x]=abgr(y>h-3?0x55663a:pal[R()<.3?2:R()<.5?1:0]);}}
  else{const n=cls===3?5:7;for(let k=0;k<n;k++){let x=1.5+R()*(w-3);const bh=Math.max(3,Math.round(h*(.45+R()*.55))),lean=(R()-.5)*.5,c=pal[(R()*3)|0];
    for(let q=0;q<bh;q++){const y=h-1-q,xi=Math.round(x+lean*q);if(xi>=0&&xi<w)b[y*w+xi]=abgr(q===bh-1?pal[2]:q<2?pal[1]:c);}}
    if(cls===0&&variant===2)for(let k=0;k<2;k++){const x=2+((R()*(w-4))|0),y=(R()*3)|0;b[y*w+x]=abgr([0xf4f1e4,0xf2d14a,0xec8fb0][(R()*3)|0]);}}
  s={w,h,px:b};SPR.set(key,s);return s;
}
/** plants by the water (world/chunk.ts PLANT): 0 reeds, 1 cattails (reeds with brown seed heads), 2 a few stones */
const REED=[0x6f7f3a,0x58682e,0x8f9a52],REEDTIP=[0xb2a868,0xc4b67a],STONE=[0x8a8d88,0x75776f,0xa6a69c];
export function plantSprite(kind,variant){
  const key=-(1000+kind*8+variant);let s=SPR.get(key);if(s)return s;
  const R=mulberry32(kind*131+variant*17+5);let w,h,b;
  if(kind===2){ // stones: two to four rounded pebbles, lit from the upper left
    w=12;h=6;b=new Uint32Array(w*h);const n=2+((R()*3)|0);
    for(let k=0;k<n;k++){const cx=1.5+R()*(w-3),rx=1+R()*1.6,ry=.9+R()*1.1,c=STONE[(R()*3)|0];
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){const dx=(x+.5-cx)/rx,dy=(y+.5-(h-ry))/ry;if(dx*dx+dy*dy>1)continue;
        b[y*w+x]=abgr(dx+dy<-.6?mix(c,0xe2e0d6,.35):dx+dy>.7?mix(c,0x3a3c3a,.35):c);}}}
  else{ // reeds: thin blades, some arching; cattails add stiff stalks with a brown head below the tip
    w=12;h=26;b=new Uint32Array(w*h);const n=7+((R()*4)|0);
    for(let k=0;k<n;k++){const x0=1.5+R()*(w-3),bh=Math.round(h*(.45+R()*.55)),lean=(R()-.5)*.35,curl=(R()-.5)*.012,c=REED[(R()*3)|0];
      for(let q=0;q<bh;q++){const y=h-1-q,xi=Math.round(x0+lean*q+curl*q*q);if(xi<0||xi>=w)continue;b[y*w+xi]=abgr(q>bh-3?REEDTIP[(R()*2)|0]:q<3?0x4a5628:c);}}
    if(kind===1)for(let k=0;k<2+((R()*2)|0);k++){const x=2+((R()*(w-4))|0),top=(R()*5)|0;
      for(let y=top;y<h;y++)b[y*w+x]=abgr(y<top+2?0x8f9a52:0x5e6a30);for(let y=top+2;y<top+7&&y<h;y++){b[y*w+x]=abgr(y===top+2?0x7a5634:0x5a3c22);if(x+1<w)b[y*w+x+1]=abgr(0x6b4a2a);}}}
  s={w,h,px:b};SPR.set(key,s);return s;
}
