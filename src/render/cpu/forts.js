// render/cpu/forts.js — CPU renderer (the GL one draws the same faces) — a walled city's stonework (world/city.ts,
// world/chunk.ts KIND): a piece of wall that steps with the ground, with a walkway behind a crenellated parapet; a
// round tower with a conical roof; a gatehouse of two towers over an arched passage the road runs through; and the
// keep, a tall square tower with turrets at its corners; and the high points' towers (world/lookouts.ts): a watchtower
// (a square tower, its walkway behind a parapet) and a ruined one (its walls broken to ragged tops round a broken
// floor, fallen stones at its foot). Pre-lit textured faces, like the houses (models.js).
import {abgr,lightRGB,mix} from '../../core/color';
import {h32} from '../../core/noise';
import {height} from '../../world/terrain';
import {FORT,STAND} from '../../world/chunk';
import {ruinWall} from '../../world/lookouts';
import {faceLight} from './models'; // (models.js imports this file too; faceLight is only called when a model is built)

const TX=12;
const tex=(w,h,f)=>{w=Math.max(2,Math.round(w));h=Math.max(2,Math.round(h));const px=new Int32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)px[y*w+x]=f(x,y);return{w,h,px};};
const lit=(t,l)=>{const o=new Uint32Array(t.w*t.h);for(let i=0;i<o.length;i++)o[i]=t.px[i]<0?0:abgr(lightRGB(t.px[i],l));return{w:t.w,h:t.h,px:o};};
/** coursed stone; the top `cren` texels a parapet with gaps (crenels) every other merlon; arrow slits if asked */
function stone(w,h,seed,cren=0,slits=0){
  const M=Math.round(TX*.75);
  return tex(w,h,(x,y)=>{
    if(y<cren&&((x/M)|0)%2===1)return-1;
    const row=Math.floor(y/4),bw=9,off=(row&1)*4,bx=Math.floor((x+off)/bw);
    let c=((y&3)===3||((x+off)%bw)===0)?0x6f6c66:mix(0xa29f96,h32(bx,row+seed,4)>.5?0xb4b1a8:0x8e8b83,.5);
    if(y<cren&&y>=cren-2)c=0x7a776f; // the coping under the gaps
    if(slits){const sp=w/slits;for(let k=0;k<slits;k++){const cx=(k+.5)*sp;if(Math.abs(x-cx)<1.2&&y>cren+h*.25&&y<cren+h*.25+TX*1.1)c=0x2a2622;}}
    return c;});}
const flags=(w,h)=>tex(w,h,(x,y)=>((x%10)===0||(y%10)===0)?0x76736b:mix(0x9a978e,0x8a877f,h32(x/10|0,y/10|0,7)));
const roofT=(w,h,col,seed)=>tex(w,h,(x,y)=>{const row=Math.floor(y/3),off=(row&1)*2;return y%3===2?mix(col,0x1b2346,.35):((x+off)%4===0)?mix(col,0x1b2346,.18):mix(col,h32(((x+off)/4)|0,row+seed,15)>.5?0xffffff:0,.08);});

/** a ruined wall's stone: coursed like the rest, weathered darker toward the ground, cut off above `top(x)` (texels
 *  from the bottom) where the wall has fallen */
function broken(w,h,seed,top){
  return tex(w,h,(x,y)=>{const up=h-1-y,t=top(x);if(up>t)return-1;
    const row=Math.floor(y/4),bw=9,off=(row&1)*4,bx=Math.floor((x+off)/bw);
    let c=((y&3)===3||((x+off)%bw)===0)?0x5f5c56:mix(0x948f84,h32(bx,row+seed,4)>.5?0xa6a194:0x7e7a70,.5);
    if(up>t-2)c=mix(c,0xc4bfb2,.35); // the broken edge, lighter where it's fresh
    if(h32(x>>1,y>>1,seed+9)<.06)c=mix(c,0x6a7a3a,.5); // moss
    return c;});}
/** faces of building record B (x, y, a, b, rot, roof, wall, h, kind, flags, id) of kind 12–15, 20 and 21 */
export function buildFort(B){
  const[x,y,a,b,rot,roof,,h,kind,,id]=B,faces=[],U=[Math.cos(rot),Math.sin(rot)],V=[-U[1],U[0]],seed=id&65535;
  const P=(u,v,z)=>[x+u*U[0]+v*V[0],y+u*U[1]+v*V[1],z],LIT=new Map();
  // a lit copy per texture and light (a wall's steps share their sides' texture)
  const face=(pts,uv,t,n,dbl)=>{const l=faceLight(n[0],n[1],n[2]),k=Math.round(l*64);let m=LIT.get(t);if(!m)LIT.set(t,m=new Map());let tl=m.get(k);if(!tl)m.set(k,tl=lit(t,l));
    faces.push({pts:pts.map((p,i)=>[p[0],p[1],p[2],uv[i][0],uv[i][1]]),tex:tl,n,dbl});};
  const N=(su,sv)=>[U[0]*su+V[0]*sv,U[1]*su+V[1]*sv,0];
  /** a box in the building's frame, u0..u1 × v0..v1 from z0 to z1: sides textured t (cut from its top-left), top textured top */
  const box=(u0,u1,v0,v1,z0,z1,t,top,dbl)=>{
    const side=(A,B,n,L)=>face([P(A[0],A[1],z1),P(B[0],B[1],z1),P(B[0],B[1],z0),P(A[0],A[1],z0)],[[0,0],[L*TX,0],[L*TX,(z1-z0)*TX],[0,(z1-z0)*TX]],t,n,dbl);
    side([u0,v0],[u1,v0],N(0,-1),u1-u0);side([u1,v0],[u1,v1],N(1,0),v1-v0);side([u1,v1],[u0,v1],N(0,1),u1-u0);side([u0,v1],[u0,v0],N(-1,0),v1-v0);
    if(top)face([P(u0,v0,z1),P(u1,v0,z1),P(u1,v1,z1),P(u0,v1,z1)],[[0,0],[(u1-u0)*TX,0],[(u1-u0)*TX,(v1-v0)*TX],[0,(v1-v0)*TX]],top,[0,0,1]);};
  /** a crenellated tower block: walls up to z1 + parapet (the parapet's inside shows too), a walkway at z1 */
  const battlement=(u0,u1,v0,v1,z0,z1,slits)=>{const H=z1+FORT.PARAPET-z0,L=Math.max(u1-u0,v1-v0);
    const t=stone(L*TX,H*TX,seed,FORT.PARAPET*TX,slits);box(u0,u1,v0,v1,z0,z1+FORT.PARAPET,t,null,1);
    face([P(u0,v0,z1),P(u1,v0,z1),P(u1,v1,z1),P(u0,v1,z1)],[[0,0],[(u1-u0)*TX,0],[(u1-u0)*TX,(v1-v0)*TX],[0,(v1-v0)*TX]],flags((u1-u0)*TX,(v1-v0)*TX),[0,0,1]);};
  if(kind===12){ // a piece of wall: steps of about two units, each on the ground under it
    const n=Math.max(1,Math.round(a)),st=[];for(let i=0;i<n;i++){const u0=-a+2*a*i/n,u1=-a+2*a*(i+1)/n,c=P((u0+u1)/2,0,0),g=height(c[0],c[1]);st.push([u0,u1,g-.8,g+FORT.WALK]);}
    const H=Math.max(...st.map(s=>s[3]-s[2]))+FORT.PARAPET,side=stone(2*a*TX,H*TX,seed,FORT.PARAPET*TX),walk=flags(2*a*TX,2*b*TX),end=stone(2*b*TX,H*TX,seed+5);
    for(const[u0,u1,z0,z1]of st){const zt=z1+FORT.PARAPET,tu0=(u0+a)*TX,tu1=(u1+a)*TX,tv=(zt-z0)*TX;
      for(const sv of[1,-1]){const A=sv>0?u1:u0,Bu=sv>0?u0:u1;face([P(A,sv*b,zt),P(Bu,sv*b,zt),P(Bu,sv*b,z0),P(A,sv*b,z0)],[[sv>0?tu1:tu0,0],[sv>0?tu0:tu1,0],[sv>0?tu0:tu1,tv],[sv>0?tu1:tu0,tv]],side,N(0,sv),1);}
      face([P(u0,-b,z1),P(u1,-b,z1),P(u1,b,z1),P(u0,b,z1)],[[tu0,0],[tu1,0],[tu1,2*b*TX],[tu0,2*b*TX]],walk,[0,0,1]);
      for(const su of[1,-1]){const u=su>0?u1:u0;face([P(u,-su*b,zt),P(u,su*b,zt),P(u,su*b,z0),P(u,-su*b,z0)],[[0,0],[2*b*TX,0],[2*b*TX,tv],[0,tv]],end,N(su,0));}}
    return faces;}
  if(kind===13){ // a round tower: ten sides, arrow slits, a conical roof over the walls
    const S=10,r=a,z0=h-1,z1=h+FORT.TOWER,w=2*Math.PI*r/S,side=stone(w*TX,(z1-z0)*TX,seed,0,1),apex=z1+r*1.7,ro=r+.35,rt=roofT(w*1.04*TX*ro/r,Math.hypot(ro,apex-z1)*TX,roof,seed);
    for(let k=0;k<S;k++){const t0=k/S*2*Math.PI,t1=(k+1)/S*2*Math.PI,tm=(t0+t1)/2,c0=[x+Math.cos(t0)*r,y+Math.sin(t0)*r],c1=[x+Math.cos(t1)*r,y+Math.sin(t1)*r],n=[Math.cos(tm),Math.sin(tm),0];
      face([[c1[0],c1[1],z1],[c0[0],c0[1],z1],[c0[0],c0[1],z0],[c1[0],c1[1],z0]],[[0,0],[side.w,0],[side.w,side.h],[0,side.h]],side,n);
      const e0=[x+Math.cos(t0)*ro,y+Math.sin(t0)*ro],e1=[x+Math.cos(t1)*ro,y+Math.sin(t1)*ro],sl=(apex-z1)/ro,nn=Math.hypot(1,sl);
      face([[e1[0],e1[1],z1-.25],[e0[0],e0[1],z1-.25],[x,y,apex]],[[0,rt.h],[rt.w,rt.h],[rt.w/2,0]],rt,[n[0]*sl/nn,n[1]*sl/nn,1/nn]);}
    face(Array.from({length:S},(_,k)=>{const t=-k/S*2*Math.PI;return[x+Math.cos(t)*ro,y+Math.sin(t)*ro,z1-.25];}),Array.from({length:S},()=>[2,2]),tex(4,4,()=>0x3e2b1d),[0,0,-1]); // under the eaves
    return faces;}
  if(kind===14){ // a gatehouse: a tower each side of the passage (along U), the arch between them over the road
    const T=Math.min(2.6,b*.45),pv=b-T,z0=h-1,zt=h+FORT.GATE;
    for(const sv of[1,-1])battlement(-a,a,sv>0?pv:-b,sv>0?b:-pv,z0,zt,1);
    const za=h+FORT.ARCH,zb=zt-1.2,front=tex(2*pv*TX,(zb+FORT.PARAPET-za)*TX,(px,py)=>{const W=2*pv*TX,cx=W/2,R=W*.42,yy=(zb+FORT.PARAPET-za)*TX-py;
      if(py<FORT.PARAPET*TX&&((px/(TX*.75))|0)%2===1)return-1;
      const d=Math.hypot(px-cx,yy+R*.35);if(d<R&&yy<R*.6)return d>R-TX*.45?(((Math.atan2(yy+R*.35,px-cx)*9)|0)%2?0x8e8b83:0x7a776f):0x2e2a26; // voussoirs round the dark arch
      const row=Math.floor(py/4),off=(row&1)*4;return((py&3)===3||((px+off)%9)===0)?0x6f6c66:mix(0xa29f96,h32((px+off)/9|0,row+seed,4)>.5?0xb4b1a8:0x8e8b83,.5);});
    for(const su of[1,-1])face([P(su*a,-su*pv,zb+FORT.PARAPET),P(su*a,su*pv,zb+FORT.PARAPET),P(su*a,su*pv,za),P(su*a,-su*pv,za)],[[0,0],[front.w,0],[front.w,front.h],[0,front.h]],front,N(su,0),1);
    face([P(-a,-pv,zb),P(a,-pv,zb),P(a,pv,zb),P(-a,pv,zb)],[[0,0],[2*a*TX,0],[2*a*TX,2*pv*TX],[0,2*pv*TX]],flags(2*a*TX,2*pv*TX),[0,0,1]);
    face([P(-a,pv,za),P(a,pv,za),P(a,-pv,za),P(-a,-pv,za)],[[0,0],[2*a*TX,0],[2*a*TX,2*pv*TX],[0,2*pv*TX]],tex(2*a*TX,2*pv*TX,(px,py)=>py%6===5?0x2e2016:mix(0x4a3424,0x3e2b1d,h32(px>>3,py,21))),[0,0,-1]); // the passage's timber ceiling
    return faces;}
  if(kind===20){ // a watchtower: a square tower, walkway and parapet on top (you climb it: game/lookouts.ts), its door toward +U
    const z0=h-1,zt=h+STAND.WATCH;battlement(-a,a,-b,b,z0,zt,1);
    const dw=1.2,door=tex(dw*TX,2.2*TX,(px,py)=>{const d=Math.hypot(px-dw*TX/2,py-dw*TX/2);return py<dw*TX/2&&d>dw*TX/2?-1:((px%3)===0?0x3a2616:0x5a3920);});
    face([P(a+.03,-dw/2,h+2.2),P(a+.03,dw/2,h+2.2),P(a+.03,dw/2,h),P(a+.03,-dw/2,h)],[[0,0],[door.w,0],[door.w,door.h],[0,door.h]],door,N(1,0));
    return faces;}
  if(kind===21){ // a ruined tower: four walls broken to ragged tops (world/lookouts.ts ruinWall), a broken floor inside
    // at STAND.RUIN, a dark doorway toward +U, and fallen stones round its foot
    const z0=h-1,TH=Math.ceil((STAND.RUIN_WALL+2)*TX),T=.5,corner=[[a,-b],[a,b],[-a,b],[-a,-b]];
    for(let k=0;k<4;k++){const A=corner[k],B2=corner[(k+1)&3],L=Math.hypot(B2[0]-A[0],B2[1]-A[1]),W=Math.round(L*TX);
      const t=broken(W,TH,seed+k*5,px=>(ruinWall(x,y,k,(px+.5)/W)+1)*TX),n=[(B2[1]-A[1])/L,-(B2[0]-A[0])/L],zt=z0+TH/TX;
      // the outer face, and the inner one a wall's thickness in (both sides show through the gaps)
      face([P(A[0],A[1],zt),P(B2[0],B2[1],zt),P(B2[0],B2[1],z0),P(A[0],A[1],z0)],[[0,0],[W,0],[W,TH],[0,TH]],t,N(n[0],n[1]),1);
      const ia=[A[0]-Math.sign(A[0])*T,A[1]-Math.sign(A[1])*T],ib=[B2[0]-Math.sign(B2[0])*T,B2[1]-Math.sign(B2[1])*T];
      face([P(ib[0],ib[1],zt),P(ia[0],ia[1],zt),P(ia[0],ia[1],z0),P(ib[0],ib[1],z0)],[[W,0],[0,0],[0,TH],[W,TH]],t,N(-n[0],-n[1]),1);}
    const zf=h+STAND.RUIN,fl=tex(2*(a-T)*TX,2*(b-T)*TX,(px,py)=>h32(px>>2,py>>2,seed+3)<.12?-1:(py%6===5?0x3e2b1d:mix(0x6a5a46,0x7e6a52,h32(px>>3,py,seed)))); // planks, a few gone
    face([P(-a+T,-b+T,zf),P(a-T,-b+T,zf),P(a-T,b-T,zf),P(-a+T,b-T,zf)],[[0,0],[fl.w,0],[fl.w,fl.h],[0,fl.h]],fl,[0,0,1],1);
    const dw=1.1,dark=tex(4,4,()=>0x1a1612);face([P(a+.03,-dw/2,h+2),P(a+.03,dw/2,h+2),P(a+.03,dw/2,h),P(a+.03,-dw/2,h)],[[0,0],[4,0],[4,4],[0,4]],dark,N(1,0));
    const rub=stone(TX,TX,seed+7);
    for(let i=0;i<9;i++){const g=h32(id,i,661)*Math.PI*2,d=Math.max(a,b)+.4+h32(id,i,662)*2.2,s=.25+h32(id,i,663)*.35,cu=Math.cos(g)*d,cv=Math.sin(g)*d,gz=height(...P(cu,cv,0).slice(0,2));
      box(cu-s,cu+s,cv-s*.8,cv+s*.8,gz-.2,gz+s*1.2,rub,rub);}
    return faces;}
  // the keep: a square tower, walkway and parapet on top, a taller turret at each corner, the door toward +U
  const z0=h-1,zt=h+FORT.KEEP,T=1.7;battlement(-a,a,-b,b,z0,zt,3);
  for(const[su,sv]of[[1,1],[1,-1],[-1,1],[-1,-1]])battlement(su>0?a-T:-a-.2,su>0?a+.2:-a+T,sv>0?b-T:-b-.2,sv>0?b+.2:-b+T,zt-1,zt+FORT.TURRET,0);
  const dw=1.4,door=tex(dw*TX,2.4*TX,(px,py)=>{const d=Math.hypot(px-dw*TX/2,py-dw*TX/2);return py<dw*TX/2&&d>dw*TX/2?-1:((px%3)===0?0x3a2616:0x5a3920);});
  face([P(a+.03,-dw/2,h+2.4),P(a+.03,dw/2,h+2.4),P(a+.03,dw/2,h),P(a+.03,-dw/2,h)],[[0,0],[door.w,0],[door.w,door.h],[0,door.h]],door,N(1,0));
  return faces;
}
