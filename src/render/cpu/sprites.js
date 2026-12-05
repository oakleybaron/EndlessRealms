// render/cpu/sprites.js — CPU renderer — pixel-art sprites for trees, grass tufts, hedges and plants by the water.
import {abgr,mix} from '../../core/color';
import {TAU,mulberry32} from '../../core/math';
import {h32} from '../../core/noise';
import {art} from '../artrules';
import {treeRiver,halve} from './trees';
import {personTwice,banditTwice,wolfTwice,plantTwice,tuftTwice,hedgeTwice,lootTwice,propTwice,puffTwice,flameTwice,horseTwice} from './twice';
import {yardTwice,YARD_H} from './yard';
import {FLAME} from '../models/settlement';

// ── by the art rules (render/artrules.ts; the showcase) every sprite here is drawn twice (render/cpu/trees.ts,
// render/cpu/twice.ts): twice the pixels for the same size in the world (.s = 2, for the few places that size a thing
// by its pixels), and a half-size copy as .far, drawn once the sprite is smaller on screen than its own pixels
// (render/cpu/trees.ts FAR_AT). Otherwise today's ones, below. Cached apart, so switching the rules back and forth
// costs nothing the second time.
const SPR=new Map(),TWICE=new Map();
function twice(key,make,dyn){let s=TWICE.get(key);if(s)return s;if(dyn&&spent>budget)return null;const t0=performance.now();s=make();s.s=2;s.far=halve(s);s.far.s=1;TWICE.set(key,s);spent+=performance.now()-t0;return s;}
// sprites drawn frame by frame (people, creatures, puffs, tufts, the flame) are drawn twice within a budget a frame:
// past it, today's sprite stands in until a later frame (a village coming into view has hundreds of looks and poses).
// Lists built once (a chunk's trees, hedges, plants) always get theirs. The renderers call twiceFrame each frame
let spent=0,budget=Infinity;
/** a new frame: ms more of drawing twice allowed (counted only while drawing) */
export function twiceFrame(ms){spent=0;budget=ms;}
/** the campfire's flame, frame k (render/models/settlement.ts FLAME) */
export function flameSprite(k){return art.rules&&twice('fl'+k,()=>flameTwice(k),1)||FLAME[k];}
export function treeSprite(kind,color,variant){
  if(art.rules)return twice('t'+kind+','+color+','+variant,()=>treeRiver(kind,color,variant));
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
  if(art.rules){const tw=twice('h'+v,()=>hedgeTwice(v),0);if(tw)return tw;}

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
export const TUFT=[[0x8fa452,0x6f8640,0xaabd68],[0xa3a65e,0x828a46,0xbcbf78],[0x6b8a3c,0x4f6a2e,0x86a64e],[0xc9c29a,0xa39c6e,0xe2dbb6],[0x6a4f80,0x4c3a62,0x8f6aa6]];
export function tuftSprite(cls,variant){
  if(cls>=5)return twice('u'+cls+','+variant,()=>tuftTwice(cls,variant)); // (ground clutter: drawn only the new way)
  if(art.rules){const tw=twice('u'+cls+','+variant,()=>tuftTwice(cls,variant),1);if(tw)return tw;}

  const key=-(cls*8+variant+1);let s=SPR.get(key);if(s)return s;
  const R=mulberry32(cls*53+variant*7+3),pal=TUFT[cls],w=11,h=cls===3?12:cls===4?7:9,b=new Uint32Array(w*h);
  if(cls===4){for(let y=0;y<h;y++)for(let x=0;x<w;x++){const d=Math.hypot((x+.5-w/2)/(w/2),(y+.5-h)/h);if(d>1||R()<.15)continue;b[y*w+x]=abgr(y>h-3?0x55663a:pal[R()<.3?2:R()<.5?1:0]);}}
  else{const n=cls===3?5:7;for(let k=0;k<n;k++){let x=1.5+R()*(w-3);const bh=Math.max(3,Math.round(h*(.45+R()*.55))),lean=(R()-.5)*.5,c=pal[(R()*3)|0];
    for(let q=0;q<bh;q++){const y=h-1-q,xi=Math.round(x+lean*q);if(xi>=0&&xi<w)b[y*w+xi]=abgr(q===bh-1?pal[2]:q<2?pal[1]:c);}}
    if(cls===0&&variant===2)for(let k=0;k<2;k++){const x=2+((R()*(w-4))|0),y=(R()*3)|0;b[y*w+x]=abgr([0xf4f1e4,0xf2d14a,0xec8fb0][(R()*3)|0]);}}
  s={w,h,px:b};SPR.set(key,s);return s;
}
/** plants by the water (world/chunk.ts PLANT): 0 reeds, 1 cattails (reeds with brown seed heads), 2 a few stones */
export const REED=[0x6f7f3a,0x58682e,0x8f9a52],REEDTIP=[0xb2a868,0xc4b67a],STONE=[0x8a8d88,0x75776f,0xa6a69c];
export function plantSprite(kind,variant){
  if(art.rules)return twice('p'+kind+','+variant,()=>plantTwice(kind,variant));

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

// ── people (world/people.ts puppets): 12×24 pixel figures. view: 0 front, 1 back, 2 facing right, 3 facing left
// (a mirror of 2); act: 0 walking, 1 standing, 2 hoeing, 3 hammering; frame 0/1 (a step, or the tool up/down).
// look picks skin, hair, tunic, legs or a long dress; cold adds a hooded cloak.
export const SKIN=[0xf0c8a0,0xd9a878,0xb07d52,0x8a5a3a],HAIR=[0x3a2a1e,0x5a3a22,0x8a6a3a,0xc8a25a,0x2a2a2a,0x9a9a92];
export const TUNIC=[0x6a7a3a,0x8a4a32,0x4a5a7a,0x9a8a5a,0x6a5a4a,0x7a3a3a,0x5a6a6a,0xb0a080],LEGS=[0x4a3a2a,0x5a4a3a,0x3a3a3a,0x6a5a40];
export const CLOAK=[0x6a5a4a,0x5a5a5a,0x7a6a50,0x4a4a5a],SHOE=0x33261a,WOOD=0x7a5634,IRON=0x6a6e72;
export function personSprite(look,cold,view,act,frame){
  if(art.rules){const tw=twice(`m${look},${cold?1:0},${view},${act},${frame}`,()=>personTwice(look,!!cold,view,act,frame),1);if(tw)return tw;}

  const key=-(2e9+((look%4096)*2+(cold?1:0))*64+view*8+act*2+frame);let s=SPR.get(key);if(s)return s;
  if(view===3){const r=personSprite(look,cold,2,act,frame),w=r.w,h=r.h,b=new Uint32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)b[y*w+x]=r.px[y*w+w-1-x];s={w,h,px:b};SPR.set(key,s);return s;}
  const w=12,h=24,b=new Uint32Array(w*h),q=k=>h32(look,k,97);
  const sk=SKIN[(q(1)*4)|0],hr=HAIR[(q(2)*6)|0],tu=TUNIC[(q(3)*8)|0],lg=LEGS[(q(4)*4)|0],dress=q(5)<.4,cl=CLOAK[(q(6)*4)|0];
  const R=(x,y,ww,hh,c)=>{for(let j=y;j<y+hh;j++)for(let i=x;i<x+ww;i++)if(i>=0&&j>=0&&i<w&&j<h)b[j*w+i]=abgr(c);};
  const dk=c=>mix(c,0x14182a,.3);
  const side=view===2,walk=act===0,step=walk&&frame===0;
  // legs and feet (a dress reaches the ankles)
  if(!side){const up=walk?frame:-1; // the leg mid-step is lifted a pixel
    if(!dress){R(4,16,2,up===0?5:6,lg);R(6,16,2,up===1?5:6,dk(lg));}
    R(4,up===0?21:22,2,1,SHOE);R(6,up===1?21:22,2,1,SHOE);}
  else if(step){ // stride: front leg forward, back leg behind
    if(!dress)for(const[x,y]of[[7,16],[7,17],[8,18],[8,19],[9,20],[9,21],[6,16],[6,17],[5,18],[5,19],[4,20],[4,21]])R(x,y,1,1,x>6?lg:dk(lg));
    R(9,22,2,1,SHOE);R(3,22,2,1,SHOE);}
  else{if(!dress)R(6,16,2,6,lg);R(6,22,3,1,SHOE);}
  if(dress){if(side)R(5,14,4,8,tu);else R(3,14,6,8,tu);R(side?5:3,21,side?4:6,1,dk(tu));}
  // body: tunic, belt, sleeves and hands
  if(side){R(5,8,4,8,tu);R(5,12,4,1,dk(dk(tu)));}
  else{R(3,8,6,8,tu);R(8,8,1,8,dk(tu));R(3,12,6,1,dk(dk(tu)));}
  const tool=act===2||act===3;
  if(side){
    if(act===2){ // hoe: raised over the shoulder, then struck down in front
      R(7,9,2,1,tu);R(9,10,1,1,sk);
      if(frame===0){for(let k=0;k<9;k++)R(9+((k/4)|0),10-k,1,1,WOOD);R(11,0,1,2,IRON);}
      else{for(let k=0;k<11;k++)R(9+((k/5)|0),11+k,1,1,WOOD);R(10,22,2,1,IRON);}}
    else if(act===3){ // hammer: up, then down
      if(frame===0){R(8,6,1,2,tu);R(9,5,1,1,sk);R(9,3,1,2,WOOD);R(9,1,3,2,IRON);}
      else{R(8,10,1,2,tu);R(9,12,1,1,sk);R(9,13,1,1,WOOD);R(9,14,3,2,IRON);}}
    else{const fw=walk&&frame===0;R(fw?7:6,9,2,4,dk(tu));R(fw?8:6,13,1,1,sk);}}
  else if(!tool){const sw=walk?(frame?1:-1):0;R(2,8+Math.max(0,sw),1,5,tu);R(9,8+Math.max(0,-sw),1,5,dk(tu));R(2,13+Math.max(0,sw),1,1,sk);R(9,13+Math.max(0,-sw),1,1,sk);}
  // head
  if(side){R(5,1,4,6,sk);R(5,1,4,2,hr);R(5,3,1,3,hr);R(9,4,1,1,sk);R(8,4,1,1,0x4a3020);R(6,7,2,1,sk);}
  else if(view===0){R(4,1,4,6,sk);R(4,1,4,2,hr);R(3,2,1,2,hr);R(8,2,1,2,hr);R(5,4,1,1,0x4a3020);R(7,4,1,1,0x4a3020);R(5,7,2,1,sk);}
  else{R(4,1,4,6,hr);R(3,2,6,3,hr);R(5,7,2,1,sk);}
  // a hooded cloak in the cold, over head and shoulders
  if(cold){if(side){R(4,0,5,3,cl);R(4,3,2,4,cl);R(4,7,5,7,cl);}
    else if(view===0){R(3,0,6,2,cl);R(3,2,1,5,cl);R(8,2,1,5,cl);R(2,7,8,7,cl);R(5,7,2,1,dk(cl));}
    else{R(3,0,6,7,cl);R(2,7,8,8,cl);}}
  s={w,h,px:b};SPR.set(key,s);return s;
}

/** a dark outline inside the sprite's bounds (codixel: outlines take their colour from the sprite): each clear pixel
 *  touching the figure becomes a darkened copy of its neighbour, so creatures read against grass and forest */
function outlineIn(b,w,h){const src=b.slice();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(src[y*w+x])continue;let n=0;
    for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<w&&Y<h&&src[Y*w+X]){n=src[Y*w+X];break;}}
    if(n){const r=n&255,g=(n>>8)&255,bb=(n>>16)&255;b[y*w+x]=abgr(mix((r<<16)|(g<<8)|bb,0x14100c,.72));}}
  return b;}
// ── a wolf (game/combat.ts), 22×12 from the side (facing right; view 3 mirrors it), 12×12 from the front (view 0) or
// behind (1). pose: 0 trotting (frame 0/1), 1 crouched to lunge, 2 lunging, 3 lying dead; hurt: 2 white (the first
// frames of a hit), 1 pale
export const FUR=0x7a7266,FUR_D=0x4e4840,FUR_L=0xa8a090,EYE=0xe0c040,NOSE=0x2a2622;
/** a horse (game/horse.ts): drawn only by the art rules (there's no old one), whatever the switch says */
export function horseSprite(view,pose,frame,coat){return twice(`h${view},${pose},${frame},${coat}`,()=>horseTwice(view,pose,frame,coat));}
export function wolfSprite(view,pose,frame,hurt){
  if(art.rules){const tw=twice(`w${view},${pose},${frame},${hurt===true?1:hurt||0}`,()=>wolfTwice(view,pose,frame,hurt===true?1:hurt||0),1);if(tw)return tw;}

  hurt=hurt===true?1:hurt||0;const key=-(3e9+view*64+pose*12+frame*3+hurt);let s=SPR.get(key);if(s)return s;
  if(view===3){const r=wolfSprite(2,pose,frame,hurt),w=r.w,h=r.h,b=new Uint32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)b[y*w+x]=r.px[y*w+w-1-x];s={w,h,px:b};SPR.set(key,s);return s;}
  const side=view===2,w=side?22:12,h=pose===3?7:12,b=new Uint32Array(w*h);
  const tint=c=>hurt===2?0xffffff:hurt?mix(c,0xffe0d0,.55):c; // (struck: a white flash, then pale a moment)
  const R=(x,y,ww,hh,c)=>{for(let j=y;j<y+hh;j++)for(let i=x;i<x+ww;i++)if(i>=0&&j>=0&&i<w&&j<h)b[j*w+i]=abgr(tint(c));};
  if(side){
    if(pose===3){ // lying on its side: body along the ground, legs out, head down, eye shut
      R(4,2,12,3,FUR);R(4,2,12,1,FUR_D);R(5,5,10,1,FUR_L);R(15,1,5,3,FUR);R(19,2,2,2,FUR);R(20,2,1,1,NOSE);R(17,2,1,1,FUR_D);R(16,0,1,1,FUR_D);
      R(1,3,3,1,FUR_D);R(0,4,1,1,FUR_D);for(const x of[6,8,12,14])R(x,6,2,1,FUR_D);}
    else{const dy=pose===1?1:0,hx=pose===2?1:0; // crouched: lower; lunging: head thrust forward
      R(4,4+dy,12,4,FUR);R(4,4+dy,12,1,FUR_D);R(5,8+dy,10,1,FUR_L);                       // body: back darker, belly lighter
      R(15+hx,2+dy*2,5,4,FUR);R(19+hx,4+dy*2,2,2,FUR);R(21+hx,4+dy*2,1,1,NOSE);R(18+hx,3+dy*2,1,1,EYE);R(16+hx,1+dy*2,1,1,FUR_D);R(18+hx,1+dy*2,1,1,FUR_D); // head, snout, eye, ears
      R(3,4+dy,1,1,FUR_D);R(2,5+dy,1,1,FUR_D);R(1,5+dy,1,2,FUR_D);R(0,6+dy,1,1,FUR_D);    // tail
      const legs=pose===2?[[4,8],[6,9],[15,8],[17,7]]:pose===1?[[5,9],[7,9],[13,9],[15,9]]:frame?[[4,9],[7,9],[13,9],[16,9]]:[[5,9],[6,9],[14,9],[15,9]];
      for(const[x,y]of legs)R(x,y,1,12-y,FUR_D);}}
  else if(view===0){ // from the front: head, ears up, eyes, snout, chest, forelegs
    const dy=pose===1?1:0;R(3,2+dy,6,5,FUR);R(3,0+dy,1,2,FUR_D);R(8,0+dy,1,2,FUR_D);R(4,3+dy,1,1,EYE);R(7,3+dy,1,1,EYE);R(5,5+dy,2,2,FUR_L);R(5,6+dy,2,1,NOSE);
    if(pose===3){R(2,4,8,3,FUR);}else{R(3,7+dy,6,3,FUR_L);R(4,10,1,2,FUR_D);R(7,10,1,2,FUR_D);}}
  else{ // from behind: back, raised tail, haunches, hind legs, ears over the top
    R(3,3,6,6,FUR);R(3,3,6,1,FUR_D);R(5,1,2,5,FUR_D);R(4,1,1,1,FUR_D);R(7,1,1,1,FUR_D);
    if(pose!==3){R(3,9,2,3,FUR_D);R(7,9,2,3,FUR_D);}}
  outlineIn(b,w,h);s={w,h,px:b};SPR.set(key,s);return s;
}

// ── things to search (game/loot.ts), seen from any side: a traveller's pack lying on its side (12×8: leather, a
// rolled blanket on top, a strap), a dropped bundle (8×6: cloth knotted at the top) and a chest (12×9: planks, iron
// bands, a lock). Billboards like the people.
export const LEATHER=0x6e4a2c,LEATHER_D=0x4c321e,BLANKET=0x8a3a32,BLANKET_L=0xa85a48,CLOTH=0xb8a880,CLOTH_D=0x8e7f5c,PLANK=0x7a5634,PLANK_D=0x5a3e24,BAND=0x55585c,BRASS=0xc8a24a;
export function lootSprite(kind){
  if(art.rules&&kind!=='remains')return twice('l'+kind,()=>lootTwice(kind));

  if(kind==='remains')return propSprite('remains');
  const key=-(4e9+(kind==='pack'?1:kind==='bundle'?2:3));let s=SPR.get(key);if(s)return s;
  const w=kind==='bundle'?8:12,h=kind==='bundle'?6:kind==='pack'?8:9,b=new Uint32Array(w*h);
  const R=(x,y,ww,hh,c)=>{for(let j=y;j<y+hh;j++)for(let i=x;i<x+ww;i++)if(i>=0&&j>=0&&i<w&&j<h)b[j*w+i]=abgr(c);};
  if(kind==='pack'){R(1,3,10,5,LEATHER);R(1,7,10,1,LEATHER_D);R(2,3,8,1,LEATHER_D);R(0,1,12,2,BLANKET);R(0,1,12,1,BLANKET_L);R(3,1,1,2,LEATHER_D);R(8,1,1,2,LEATHER_D);R(5,4,2,2,LEATHER_D);R(5,5,2,1,BRASS);R(10,4,2,1,LEATHER_D);}
  else if(kind==='bundle'){R(1,2,6,4,CLOTH);R(1,5,6,1,CLOTH_D);R(2,1,4,1,CLOTH_D);R(3,0,2,1,CLOTH);R(0,3,1,2,CLOTH_D);R(7,3,1,2,CLOTH_D);}
  else{R(0,2,12,7,PLANK);R(0,2,12,1,PLANK_D);R(0,5,12,1,PLANK_D);R(0,8,12,1,PLANK_D);R(1,1,10,1,PLANK);R(2,0,8,1,PLANK_D);R(2,0,1,9,BAND);R(9,0,1,9,BAND);R(5,4,2,2,BRASS);}
  s={w,h,px:b};SPR.set(key,s);return s;
}

// ── the litter round a lair (world/lairs.ts Layout props) and a den's remains: bones (8×3), a skull (5×4), a deer
// carcass picked half clean (16×6), a log to sit on (10×3), a barrel (5×7), a crate (6×6), a heap of bones (9×5)
export const BONE=0xe6dcc0,BONE_D=0xa89e84,HIDE=0x8a6440,HIDE_D=0x5e4430,RIB=0xd8ccb0,FLESH=0x8a3a30;
export const PROP_H={bones:.22,skull:.28,carcass:.6,log:.32,barrel:.95,crate:.72,remains:.42,board:1.9,...YARD_H};
export function propSprite(kind){
  if(art.rules){const tw=twice('r'+kind,()=>kind in YARD_H?yardTwice(kind):propTwice(kind),0);if(tw)return tw;}
  // (the clutter of lived-in places, render/cpu/yard.ts, is drawn only by the art rules: world/yards.ts)
  const K=['bones','skull','carcass','log','barrel','crate','remains','board'].indexOf(kind),key=-(4.1e9+K);let s=SPR.get(key);if(s)return s;
  const dims=[[8,3],[5,4],[16,6],[10,3],[5,7],[6,6],[9,5],[10,12]][K],w=dims[0],h=dims[1],b=new Uint32Array(w*h);
  const R=(x,y,ww,hh,c)=>{for(let j=y;j<y+hh;j++)for(let i=x;i<x+ww;i++)if(i>=0&&j>=0&&i<w&&j<h)b[j*w+i]=abgr(c);};
  if(kind==='bones'){R(0,0,1,1,BONE);R(1,1,6,1,BONE);R(7,2,1,1,BONE);R(0,2,1,1,BONE_D);R(7,0,1,1,BONE_D);R(2,2,3,1,BONE_D);}
  else if(kind==='skull'){R(1,0,3,1,BONE);R(0,1,5,2,BONE);R(1,1,1,1,0x2a2622);R(3,1,1,1,0x2a2622);R(1,3,3,1,BONE_D);}
  else if(kind==='carcass'){R(2,2,10,3,HIDE);R(2,2,10,1,HIDE_D);R(5,3,5,2,FLESH);for(const x of[5,7,9])R(x,2,1,3,RIB);R(12,1,3,2,HIDE);R(14,0,1,1,HIDE_D);R(12,0,1,1,HIDE_D);
    for(const x of[3,5,9,11])R(x,5,1,1,HIDE_D);R(0,3,2,1,HIDE_D);}
  else if(kind==='log'){R(0,0,10,3,0x6b4a2c);R(0,0,10,1,0x8a6440);R(0,2,10,1,0x3e2a19);R(9,0,1,3,0xb58c55);}
  else if(kind==='barrel'){R(0,0,5,7,0x7a5634);R(1,0,3,7,0x8a6644);R(0,1,5,1,0x55585c);R(0,5,5,1,0x55585c);}
  else if(kind==='board'){R(2,6,1,6,0x5e4430);R(7,6,1,6,0x5e4430);R(0,1,10,6,0x8a6644);R(0,1,10,1,0x5a3e24);R(0,6,10,1,0x5a3e24);R(0,0,10,1,0x4a3a2c);R(2,2,2,2,0xe8dcc0);R(5,2,3,2,0xe8dcc0);R(5,4,2,2,0xe8dcc0);}
  else if(kind==='crate'){R(0,0,6,6,0x8a6644);R(0,0,6,1,0x5a3e24);R(0,5,6,1,0x5a3e24);R(0,0,1,6,0x5a3e24);R(5,0,1,6,0x5a3e24);for(let i=1;i<5;i++)R(i,i,1,1,0x5a3e24);}
  else{R(1,2,7,3,BONE_D);R(0,3,9,2,BONE_D);R(1,1,3,2,BONE);R(5,2,3,1,BONE);R(2,3,1,1,0x2a2622);R(6,0,2,2,BONE);R(4,4,4,1,BONE);}
  s={w,h,px:b};SPR.set(key,s);return s;
}
// ── smoke from a camp's fire (render/people.ts lairSights), seen from afar: a grey puff in three tones thinning to
// its edge by ordered dither, 10×10, three looks
const BAY4=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
export function smokeSprite(k){if(art.rules){const tw=twice('s'+k,()=>puffTwice('smoke',k),1);if(tw)return tw;}return puffSprite(-(4.2e9+k),77+k,[0xd2cec6,0xb0aca4,0x9a968e,0x7e7a74]);}
/** a puff of spray at the foot of a falls (render/spray.ts): the smoke's shape in the water's ramp, the lit side up */
export function mistSprite(k){if(art.rules){const tw=twice('i'+k,()=>puffTwice('mist',k),1);if(tw)return tw;}return puffSprite(-(4.25e9+k),131+k,[0xf0f5f4,0xdfeaea,0xdfeaea,0xb4cacc]);} // (render/artrules.ts FALL_RAMP: white, pale, light)
// a round puff (10×10) thinned toward its edge by ordered dither (pixel-vfx-codex: not random grain), cols: the core's
// top and bottom, the body, the rim
function puffSprite(key,seed,cols){
  let s=SPR.get(key);if(s)return s;const w=10,h=10,b=new Uint32Array(w*h),r=mulberry32(seed);
  const ox=(r()*3)|0,oy=(r()*3)|0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const d=Math.hypot(x-4.5,y-4.5+(x===ox?1:0))/4.8;if(d>1)continue;if(BAY4[((y+oy)&3)*4+((x+ox)&3)]/16>1.25-d*1.1)continue;
    b[y*w+x]=abgr(d<.45?(y<5?cols[0]:cols[1]):d<.8?cols[2]:cols[3]);}
  s={w,h,px:b};SPR.set(key,s);return s;
}
// ── a bandit: a person (look) in a dark hood with a cloth over the face and a sword. pose: 0 walking (frame 0/1),
// 1 sword raised (about to strike: the tell), 2 striking, 3 lying dead (24×7), 4 standing about; hurt: 2 white, 1 pale
export const STEEL=0xc4c8ce,STEEL_D=0x8a9098,MASK=0x2e2a26;
export function banditSprite(look,view,pose,frame,hurt){
  if(art.rules){const tw=twice(`b${look},${view},${pose},${frame},${hurt===true?1:hurt||0}`,()=>banditTwice(look,view,pose,frame,hurt===true?1:hurt||0),1);if(tw)return tw;}

  hurt=hurt===true?1:hurt||0;const key=-(4.3e9+(((look%512)*4+view)*48+pose*6+frame*3+hurt));let s=SPR.get(key);if(s)return s;
  if(view===3){const r=banditSprite(look,2,pose,frame,hurt),w=r.w,h=r.h,b=new Uint32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)b[y*w+x]=r.px[y*w+w-1-x];s={w,h,px:b};SPR.set(key,s);return s;}
  const q=k=>h32(look,k,97),tint=c=>hurt===2?0xffffff:hurt?mix(c,0xffe0d0,.55):c;
  if(pose===3){const w=24,h=7,b=new Uint32Array(w*h),R=(x,y,ww,hh,c)=>{for(let j=y;j<y+hh;j++)for(let i=x;i<x+ww;i++)if(i>=0&&j>=0&&i<w&&j<h)b[j*w+i]=abgr(tint(c));};
    const sk=SKIN[(q(1)*4)|0],tu=TUNIC[(q(3)*8)|0],lg=LEGS[(q(4)*4)|0],cl=CLOAK[(q(6)*4)|0];
    R(2,3,7,2,lg);R(0,3,2,2,SHOE);R(9,2,8,4,tu);R(10,2,7,2,cl);R(17,2,4,4,sk);R(17,2,4,1,cl);R(18,4,2,1,MASK);R(4,6,9,1,STEEL);R(13,6,2,1,0x4e3520);
    outlineIn(b,w,h);s={w,h,px:b};SPR.set(key,s);return s;}
  const base=personSprite(look,true,view,pose===1||pose===2?3:pose===4?1:0,pose===2?1:pose===1?0:frame),w=base.w,h=base.h,b=new Uint32Array(base.px);
  const R=(x,y,ww,hh,c)=>{for(let j=y;j<y+hh;j++)for(let i=x;i<x+ww;i++)if(i>=0&&j>=0&&i<w&&j<h)b[j*w+i]=abgr(c);};
  const wood=abgr(WOOD),iron=abgr(IRON);for(let i=0;i<b.length;i++)if(b[i]===wood||b[i]===iron)b[i]=0; // (no hammer)
  if(view===0)R(4,5,4,2,MASK);else if(view===2)R(7,5,3,2,MASK);
  if(view===2){if(pose===1){R(9,0,1,5,STEEL);R(10,1,1,3,STEEL_D);R(8,5,3,1,0xc8a24a);}else if(pose===2){R(9,13,1,1,0xc8a24a);for(let k=0;k<6;k++)R(10+(k>>1),13+k,1,1,STEEL);}else{R(8,13,1,1,0xc8a24a);R(9,14,1,6,STEEL);}}
  else if(view===0){if(pose===1){R(9,0,1,8,STEEL);R(8,8,3,1,0xc8a24a);R(9,9,1,4,TUNIC[(q(3)*8)|0]);}else if(pose===2){R(9,10,1,1,0xc8a24a);R(8,11,1,1,STEEL);R(7,12,1,1,STEEL);R(6,13,1,2,STEEL);}else{R(9,14,1,6,STEEL);R(8,13,3,1,0xc8a24a);}}
  else{if(pose===1)R(9,0,1,6,STEEL_D);else R(9,13,1,5,STEEL_D);}
  if(hurt)for(let i=0;i<b.length;i++)if(b[i]){const c=b[i],r=c&255,g=(c>>8)&255,bb=(c>>16)&255;b[i]=abgr(hurt===2?0xffffff:mix((r<<16)|(g<<8)|bb,0xffe0d0,.55));}
  outlineIn(b,w,h);s={w,h,px:b};SPR.set(key,s);return s;
}
