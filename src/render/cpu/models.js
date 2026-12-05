// render/cpu/models.js — CPU renderer — procedural textures and 3D models for houses, churches, barns and windmills
// (a city's walls, towers, gatehouses and keep are in forts.js).
import {abgr,lightRGB,mix} from '../../core/color';
import {TAU,clamp,mulberry32} from '../../core/math';
import {h32} from '../../core/noise';
import {height} from '../../world/terrain';
import {L3} from '../../world/sun';
import {buildFort} from './forts';
import {art} from '../artrules';
import {wallTwice,roofTwice,TX2,markGlass,WIN_LIT} from './twice';

// ── 3D buildings: pixel-art textured walls and roofs, rasterised with a depth buffer
const TX=12; // texels per world unit
/** texels a unit of the walls and roofs: by the art rules drawn twice (render/cpu/twice.ts wallTwice, roofTwice) */
const TXA=()=>art.rules?TX2:TX;
let bldArt=art.rules;
/** the models were built by the other rules: drop them (render/cpu/fpv.js asks each frame) */
export function checkBuildings(){if(art.rules!==bldArt){bldArt=art.rules;BLD.clear();}}
export const BLD=new Map();
function styleOf(wall,roof){
  const ws=(wall===0x9d9a90||wall===0xa3a096)?'stone':wall===0x9a7652?'log':wall===0xb7a07c?'plank':(wall===0x8a4a32||wall===0x9a7a52)?'barn':(wall===0xe9e5da||wall===0xe6e0d0)?'white':'timber';
  const rs=roof===0x5b5e68?'slate':(roof===0xb08f52||roof===0x7d7f86||roof===0x6e6a62)?'thatch':(roof===0x7c5a3e||roof===0x8a6a48||roof===0x6e5440)?'shingle':'tile';
  return[ws,rs];
}
export function wallTex(ws,lenU,hTop,hWall,o){if(art.rules)return wallTwice(ws,lenU,hTop,hWall,o); // o: {door,windows,gable,church,tower,seed,shutter,storeys}
  const w=Math.max(4,Math.round(lenU*TX)),h=Math.max(4,Math.round(hTop*TX)),px=new Int32Array(w*h),R=mulberry32(o.seed),glass=__SHOWCASE__?new Uint8Array(w*h):null;
  const gTop=Math.round((hTop-hWall)*TX); // rows above the eaves (gable)
  const plinth=Math.round(.35*TX);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let c;const n=h32(x+o.seed,y,3);
    if(ws==='stone'){const row=Math.floor(y/4),bw=9,off=(row&1)*4,bx=Math.floor((x+off)/bw);c=((y&3)===3||((x+off)%bw)===0)?0x6f6c66:mix(0xa29f96,h32(bx,row+o.seed,4)>.5?0xb4b1a8:0x8e8b83,.5);}
    else if(ws==='log'){const r=y%5;c=r===4?0x3e2c1e:r===0?0xa7825a:r<3?0x8a6644:0x6e5034;if(x<2||x>=w-2)c=0x5a4028;}
    else if(ws==='plank'){const r=x%5;c=r===0?0x6e5638:mix(0xb39a72,0x9c835e,n);}
    else if(ws==='barn'){const r=x%4,base=o.red?0x8a3b2a:0x8f7552;c=r===0?mix(base,0,.35):mix(base,h32(x>>2,o.seed,6)>.5?0xffffff:0,.08+n*.04);}
    else{c=mix(0xe0d8c4,0xcfc6b0,n*.8);} // plaster
    if(y>=h-plinth&&ws!=='log')c=((y-(h-plinth))%3===2||(x+Math.floor((y-(h-plinth))/3)*3)%7===0)?0x6c6962:mix(0x8f8c84,0x7d7a72,n);
    px[y*w+x]=c;}
  const set=(x,y,c)=>{x|=0;y|=0;if(x>=0&&y>=0&&x<w&&y<h)px[y*w+x]=c;};
  const rect=(x0,y0,x1,y1,c)=>{for(let y=Math.max(0,y0|0);y<Math.min(h,y1|0);y++)for(let x=Math.max(0,x0|0);x<Math.min(w,x1|0);x++)px[y*w+x]=c;};
  // half-timbering
  if(ws==='timber'){const B=0x4e3624,top=gTop,eave=h-plinth;
    rect(0,top,w,top+2,B);rect(0,eave-2,w,eave,B);rect(0,top+Math.round(hWall*TX*.45),w,top+Math.round(hWall*TX*.45)+2,B);
    const posts=Math.max(2,Math.round(lenU/1.5));for(let i=0;i<=posts;i++){const x=Math.round(i*(w-2)/posts);rect(x,top,x+2,eave,B);
      if(i<posts&&R()<.6){const x2=Math.round((i+1)*(w-2)/posts),mid=top+Math.round(hWall*TX*.45);for(let k=0;k<=1;k+=1/40){set(x+2+(x2-x-2)*k,mid-(mid-top)*k,B);set(x+3+(x2-x-2)*k,mid-(mid-top)*k,B);}}}
    if(gTop>2){for(let y=0;y<gTop;y++){const cx=w/2;set(cx,y,B);set(cx-1,y,B);}}}
  if(ws==='barn'){const T=0xe6dfd0;rect(0,gTop,w,gTop+2,T);rect(0,0,2,h,T);rect(w-2,0,w,h,T);
    if(o.bigdoor){const dw=Math.round(TX*2.4),dh=Math.round(TX*2.4),x0=Math.round(w/2-dw/2),y1=h;rect(x0-1,y1-dh-1,x0+dw+1,y1,T);rect(x0+1,y1-dh+1,x0+dw-1,y1,o.red?0x6e2c20:0x6e5638);
      for(let k=0;k<dw-2;k++){set(x0+1+k,y1-dh+1+k*(dh-2)/(dw-2),T);set(x0+dw-2-k,y1-dh+1+k*(dh-2)/(dw-2),T);}rect(x0+(dw>>1),y1-dh,x0+(dw>>1)+1,y1,T);}
    if(gTop>6){const s=Math.round(TX*.6),x0=Math.round(w/2-s/2),y0=Math.round(gTop*.45);rect(x0-1,y0-1,x0+s+1,y0+s+1,T);rect(x0,y0,x0+s,y0+s,0x2a2420);}
    return{w,h,px,glass};}
  // windows
  const shutter=o.shutter;
  const win=(cx,y0,ww,hh)=>{const x0=Math.round(cx-ww/2);rect(x0-1,y0-1,x0+ww+1,y0+hh+1,0x3e2c1e);rect(x0,y0,x0+ww,y0+hh,0x2f3d4b);
    for(let k=0;k<hh;k++)set(x0+(ww>>1),y0+k,0x3e2c1e);for(let k=0;k<ww;k++)set(x0+k,y0+(hh>>1),0x3e2c1e);set(x0+1,y0+1,0x8aa0b0);set(x0+(ww>>1)+1,y0+1,0x6f8698);
    if(shutter&&!o.church&&!o.tower){rect(x0-4,y0,x0-1,y0+hh,shutter);rect(x0+ww+1,y0,x0+ww+4,y0+hh,shutter);for(let k=1;k<hh;k+=2){set(x0-3,y0+k,mix(shutter,0,.3));set(x0+ww+2,y0+k,mix(shutter,0,.3));}}
    rect(x0-2,y0+hh+1,x0+ww+2,y0+hh+2,0x6a5038);markGlass(glass,w,h,x0,y0,ww,hh,px,0x3e2c1e,h32(o.seed,cx|0,81)<WIN_LIT);};
  const lancet=(cx,y0,ww,hh)=>{const x0=Math.round(cx-ww/2);for(let y=0;y<hh;y++){const t=y<ww?Math.sqrt(1-((ww-y)/ww)**2):1,half=ww/2*t;for(let x=0;x<ww;x++){if(Math.abs(x+.5-ww/2)<=half)set(x0+x,y0+y,(x===(ww>>1)||y%6===5)?0x46525e:0x2c3846);}}
    markGlass(glass,w,h,x0,y0,ww,hh,px,0x46525e,h32(o.seed,cx|0,82)<.5);};
  const wallTopRow=gTop,winY=wallTopRow+Math.round(hWall*TX*.28);
  if(o.tower){const bellY=Math.round(TX*1.2);lancet(w*.3,bellY,4,12);lancet(w*.7,bellY,4,12);lancet(w/2,Math.round(h*.55),3,9);}
  else if(o.church){const n=Math.max(2,Math.round(lenU/2.2));for(let i=0;i<n;i++)lancet((i+.5)*w/n,winY-2,5,Math.round(hWall*TX*.5));}
  else if(o.storeys===2){const n=o.windows,lo=wallTopRow+Math.round(hWall*TX*.6),up=wallTopRow+Math.round(hWall*TX*.14); // two rows: the upper storey's windows over the lower's
    for(let i=0;i<n;i++){const cx=(i+.5)*w/n;win(cx,up,Math.round(TX*.7),Math.round(TX*.85));if(o.door&&Math.abs(cx-w/2)<TX*1.1)continue;win(cx,lo,Math.round(TX*.7),Math.round(TX*.85));}
    if(o.gable&&gTop>TX*.9)win(w/2,Math.round(gTop*.45),Math.round(TX*.5),Math.round(TX*.55));}
  else{const n=o.windows;for(let i=0;i<n;i++){const cx=(i+.5)*w/n;if(o.door&&Math.abs(cx-w/2)<TX*1.1)continue;win(cx,winY,Math.round(TX*.7),Math.round(TX*.85));}
    if(o.gable&&gTop>TX*.9)win(w/2,Math.round(gTop*.45),Math.round(TX*.5),Math.round(TX*.55));}
  // door
  if(o.door){const dw=Math.round(TX*(o.church?1.3:.95)),dh=Math.round(TX*(o.church?2.3:1.75)),x0=Math.round(w/2-dw/2),y1=h-Math.round(TX*.05);
    for(let y=y1-dh;y<y1;y++)for(let x=x0;x<x0+dw;x++){const ry=y-(y1-dh),arch=o.church&&ry<dw/2&&Math.hypot(x+.5-(x0+dw/2),(y1-dh+dw/2)-(y+.5))>dw/2;if(arch)continue;
      set(x,y,((x-x0)%3===0)?0x4a301c:mix(0x6b4527,0x5a3920,h32(x,y,9)));}
    rect(x0-1,y1-dh-1,x0+dw+1,y1-dh,0x3e2c1e);for(const hy of[.25,.7])rect(x0,y1-dh+Math.round(dh*hy),x0+dw-2,y1-dh+Math.round(dh*hy)+1,0x2b2b2b);set(x0+dw-3,y1-Math.round(dh*.45),0xc9a24a);}
  return{w,h,px,glass};
}
export function roofTex(rs,col,lenU,slope,snow,seed){if(art.rules)return roofTwice(rs,col,lenU,slope,seed,snow);
  const w=Math.max(4,Math.round(lenU*TX)),h=Math.max(4,Math.round(slope*TX)),px=new Int32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let c;const n=h32(x+seed,y,11);
    if(rs==='thatch'){const band=y%7;c=mix(0xb59656,0x9c7f45,n*.7);if(h32(x,seed,12)>.7)c=mix(c,0xc9ad6c,.5);if(band===6)c=0x7c6436;if(y<3)c=0x7a6236;if(y>=h-2)c=0x6e5830;}
    else if(rs==='slate'){const row=Math.floor(y/3),off=(row&1)*2,sx=Math.floor((x+off)/5);c=(y%3===2)?0x3f424a:((x+off)%5===0)?0x474a53:mix(0x5b5e68,h32(sx,row+seed,13)>.5?0x666a75:0x50535c,.6);if(y<2)c=0x3a3d44;}
    else if(rs==='shingle'){const row=Math.floor(y/4),off=(row&1)*2,sx=Math.floor((x+off)/4);c=(y%4===3)?0x4a3524:mix(0x7c5a3e,h32(sx,row+seed,14)>.5?0x8a6848:0x6c4c32,.6);if(y<2)c=0x4a3524;}
    else{const row=Math.floor(y/4),off=(row&1)*2,sx=Math.floor((x+off)/4);const tc=mix(col,h32(sx,row+seed,15)>.5?0xffffff:0x000000,.08);c=(y%4===3)?mix(col,0x1b2346,.35):((x+off)%4===0)?mix(col,0x1b2346,.18):tc;if(y<2)c=mix(col,0x1b2346,.3);}
    if(snow&&y<h-2-((h32(x,seed,16)*3)|0))c=mix(0xe6e9e6,0xcdd6dc,n*.6);
    px[y*w+x]=c;}
  return{w,h,px};
}
/** litTex carries a window's glass mark (render/cpu/twice.ts markGlass) in the texel's alpha (254 lit, 253 dark), for
 *  the renderers to light by the hour (render/daylight.ts) */
function litTex(t,l){const out=new Uint32Array(t.w*t.h),g=t.glass;for(let i=0;i<out.length;i++){out[i]=t.px[i]<0?0:abgr(lightRGB(t.px[i],l));if(g&&g[i]&&out[i])out[i]=((out[i]&0xffffff)|((g[i]===1?0xfe:0xfd)<<24))>>>0;}return{w:t.w,h:t.h,px:out};}
export const faceLight=(nx,ny,nz)=>clamp(1+.85*(nx*L3.x+ny*L3.y+nz*L3.z-L3.z),.5,1.3);
// roofs are slabs, not sheets: a dark plank underside (seen from below the eaves) and an edge strip around the
// open sides, so a roof never shows as a single sliver
const ROOF_T=.18,TEXC=new Map();
const sized=(key,w,h,fn)=>{const k=key+w+'x'+h;let t=TEXC.get(k);if(!t){t=rgbTex(w,h,fn);TEXC.set(k,t);}return t;};
const soffit=(lenU,widU)=>sized('soffit',Math.max(4,Math.round(lenU*TX)),Math.max(4,Math.round(widU*TX)),(x,y)=>y%5===4?0x2e2016:mix(0x4a3424,0x3e2b1d,h32(x>>3,y,21)));
const fascia=(lenU,col)=>sized('fascia'+col,Math.max(4,Math.round(lenU*TX)),Math.max(2,Math.round(ROOF_T*TX)),(x,y)=>y===0?mix(col,0x1b2346,.25):mix(col,0x1b2346,.5));
/** a roof slope as a slab: top quad p0 p1 (eave) p2 p3 (ridge) with texture rt and unit normal n, plus its
 *  underside and the strips along the eave and both rakes (the ridge edge meets the other slope) */
function roofSlab(face,q,uv,rt,n,col){
  face(q,uv,rt,n);
  const dn=q.map(p=>[p[0]-n[0]*ROOF_T,p[1]-n[1]*ROOF_T,p[2]-n[2]*ROOF_T]),L=Math.hypot(q[1][0]-q[0][0],q[1][1]-q[0][1],q[1][2]-q[0][2]),W=Math.hypot(q[3][0]-q[0][0],q[3][1]-q[0][1],q[3][2]-q[0][2]);
  const st=soffit(L,W);face([dn[1],dn[0],dn[3],dn[2]],[[0,st.h],[st.w,st.h],[st.w,0],[0,0]],st,[-n[0],-n[1],-n[2]]);
  const cx=(q[0][0]+q[1][0]+q[2][0]+q[3][0])/4,cy=(q[0][1]+q[1][1]+q[2][1]+q[3][1])/4,cz=(q[0][2]+q[1][2]+q[2][2]+q[3][2])/4;
  for(const[i,j]of[[0,1],[1,2],[3,0]]){const A=q[i],B=q[j],e=[B[0]-A[0],B[1]-A[1],B[2]-A[2]];
    let m=[e[1]*n[2]-e[2]*n[1],e[2]*n[0]-e[0]*n[2],e[0]*n[1]-e[1]*n[0]];const ml=Math.hypot(...m);m=m.map(v=>v/ml);
    const mx=(A[0]+B[0])/2-cx,my=(A[1]+B[1])/2-cy,mz=(A[2]+B[2])/2-cz;if(m[0]*mx+m[1]*my+m[2]*mz<0)m=m.map(v=>-v);
    const ft=fascia(Math.hypot(...e),col),Ad=dn[i],Bd=dn[j];
    // wind the strip so that its stored normal faces outward
    face([A,B,Bd,Ad],[[0,0],[ft.w,0],[ft.w,ft.h],[0,ft.h]],ft,m);}
}
export function buildHouse(B){
  const[x,y,a,b,rot,roof,wall,h,kind,flags,id]=B;const[ws,rs]=styleOf(wall,roof),snow=flags&1,player=flags&4;
  if(kind>=5&&kind<=7)return buildPlayerKind(B,rs);
  if(kind===8||kind===9)return buildTownKind(B,rs);
  if(kind===10||kind===11)return buildBridge(B,kind===11);
  if(kind>=12&&kind<=15||kind===20||kind===21)return buildFort(B); // a city's walls, towers, gatehouses and keep; a watchtower, a ruined tower
  if(kind>=16)return buildLairKind(B); // what lairs are made of (world/lairs.ts), and a hilltop's cairn
  const U=[Math.cos(rot),Math.sin(rot)],V=[-Math.sin(rot),Math.cos(rot)],Pt=(lu,lv,z)=>[x+lu*U[0]+lv*V[0],y+lu*U[1]+lv*V[1],z];
  const faces=[],R=mulberry32(id),shutter=player?0x3a5a9a:[0x4c6b4a,0x5a6f8c,0x8c4a3a,0x6e5a3a][(R()*4)|0];
  const face=(pts,uv,tex,n)=>faces.push({pts:pts.map((p,i)=>[p[0],p[1],p[2],uv[i][0],uv[i][1]]),tex:litTex(tex,faceLight(n[0],n[1],n[2])),n});
  if(kind===2){ // church tower with a pyramid spire
    const top=h+(flags&32?19:11),apex=top+a*2.6; // a city's cathedral tower (GRAND) stands taller
    for(const[su,sv]of[[1,0],[-1,0],[0,1],[0,-1]]){const n=[U[0]*su+V[0]*sv,U[1]*su+V[1]*sv,0];
      const c0=su?Pt(su*a,-su*a,h):Pt(sv*a,sv*a,h),c1=su?Pt(su*a,su*a,h):Pt(-sv*a,sv*a,h);
      const t=wallTex('stone',2*a,top-h,top-h,{tower:1,seed:id+su*3+sv*7});const tw=t.w,th=t.h;
      face([c0,c1,[c1[0],c1[1],top],[c0[0],c0[1],top]],[[0,th],[tw,th],[tw,0],[0,0]],t,n);
      const rt=roofTex('slate',roof,2*a,Math.hypot(a,apex-top),0,id+su+sv*5),rw=rt.w,rh=rt.h,sl=(apex-top)/a,nn=Math.hypot(1,sl);
      face([[c0[0],c0[1],top],[c1[0],c1[1],top],[x,y,apex]],[[0,rh],[rw,rh],[rw/2,0]],rt,[n[0]*sl/nn,n[1]*sl/nn,1/nn]);}
    return faces;
  }
  if(kind===4)return buildMill(B,ws,rs);
  const tall=kind===0&&(flags&8),WH=kind===1?(flags&32?7.5:4.2):kind===3?3.1:tall?4.9:2.6,zw=h+WH,zr=zw+b*.95+.5,o=.35,ze=zw-o*.95,winN=Math.max(1,Math.round(a*2/2.3)),seed=id&65535;
  const church=kind===1,rd=R(),doorSide=(flags&2)?1:player?-1:rd<.5?1:-1; // DOOR: on the +V side (player-built, and village houses facing their street)
  for(const sv of[1,-1]){ // long walls
    const t=wallTex(ws,2*a,WH,WH,{door:kind!==3&&(sv===doorSide||church&&sv===1),windows:kind===3?0:winN,church,seed:seed+sv*13,shutter,red:wall===0x8a4a32,storeys:tall?2:1}),tw=t.w,th=t.h;
    const p0=Pt(-a*sv,sv*b,h),p1=Pt(a*sv,sv*b,h);
    face([p0,p1,[p1[0],p1[1],zw],[p0[0],p0[1],zw]],[[0,th],[tw,th],[tw,0],[0,0]],t,[V[0]*sv,V[1]*sv,0]);}
  for(const su of[1,-1]){ // gable ends
    const t=wallTex(ws,2*b,zr-h,WH,{gable:1,windows:church||kind===3?0:1,door:church&&su===1,bigdoor:kind===3,church,seed:seed+su*29,shutter,red:wall===0x8a4a32,storeys:tall?2:1}),tw=t.w,th=t.h;
    const p0=Pt(su*a,su*b,h),p1=Pt(su*a,-su*b,h),pr=Pt(su*a,0,zr);
    face([p0,p1,[p1[0],p1[1],zw],[pr[0],pr[1],zr],[p0[0],p0[1],zw]],[[0,th],[tw,th],[tw,th-WH*TXA()],[tw/2,0],[0,th-WH*TXA()]],t,[U[0]*su,U[1]*su,0]);}
  const sl=Math.hypot(b+o,zr-ze),rt0=roofTex(rs,roof,2*a+2*o,sl,snow,seed),rw=rt0.w,rh=rt0.h,pitch=(zr-ze)/(b+o),nn=Math.hypot(pitch,1);
  for(const sv of[1,-1]){const p0=Pt(-(a+o)*sv,sv*(b+o),ze),p1=Pt((a+o)*sv,sv*(b+o),ze),p2=Pt((a+o)*sv,0,zr),p3=Pt(-(a+o)*sv,0,zr);
    roofSlab(face,[p0,p1,p2,p3],[[0,rh],[rw,rh],[rw,0],[0,0]],rt0,[V[0]*sv*pitch/nn,V[1]*sv*pitch/nn,1/nn],roof);}
  if(flags&16){ // an inn's sign: a board hung from a bracket by the door
    const sv=doorSide,bu=Math.min(a-.6,1.9),z=h+3.3,p0=Pt(bu,sv*b,z+.55),p1=Pt(bu,sv*(b+1.05),z+.55);beam(face,p0,p1,.05,POST);
    const c=SIGN_TEX,L=Pt(bu-.42,sv*(b+.85),z),R2=Pt(bu+.42,sv*(b+.85),z);
    for(const dir of[1,-1])face([[L[0],L[1],z+.4],[R2[0],R2[1],z+.4],[R2[0],R2[1],z-.2],[L[0],L[1],z-.2]].map(p=>[p[0]+V[0]*sv*.04*dir,p[1]+V[1]*sv*.04*dir,p[2]]),[[0,0],[c.w,0],[c.w,c.h],[0,c.h]],c,[V[0]*sv*dir,V[1]*sv*dir,0]);
    for(const du of[-.3,.3])beam(face,Pt(bu+du,sv*(b+.85),z+.4),Pt(bu+du,sv*(b+.85),z+.55),.015,ROPE);}
  if(!church&&ws!=='log'&&kind!==3){ // chimney
    const cu=a*.45,cv=-b*.35,cs=.32,zt=zr+.7,t=wallTex('stone',2*cs,zt-zw,zt-zw,{seed:seed+77});
    for(const[su,sv]of[[1,0],[-1,0],[0,1],[0,-1]]){const n=[U[0]*su+V[0]*sv,U[1]*su+V[1]*sv,0];
      const c0=su?Pt(cu+su*cs,cv-su*cs,zw):Pt(cu+sv*cs,cv+sv*cs,zw),c1=su?Pt(cu+su*cs,cv+su*cs,zw):Pt(cu-sv*cs,cv+sv*cs,zw);
      face([c0,c1,[c1[0],c1[1],zt],[c0[0],c0[1],zt]],[[0,t.h],[t.w,t.h],[t.w,0],[0,0]],t,n);}}
  return faces;
}
function buildMill(B,ws,rs){
  const[x,y,a,,rot,roof,wall,h,,flags,id]=B,snow=flags&1,faces=[],TOP=h+8.6,r0=a,r1=a*.68,N=8;
  const face=(pts,uv,tex,n)=>faces.push({pts:pts.map((p,i)=>[p[0],p[1],p[2],uv[i][0],uv[i][1]]),tex:litTex(tex,faceLight(n[0],n[1],n[2])),n});
  const side=2*r0*Math.sin(Math.PI/N),t=wallTex(ws==='stone'?'stone':'white',side,TOP-h,TOP-h,{seed:id&65535});
  const doorF=Math.floor(h32(id,1,3)*N);
  for(let i=0;i<N;i++){const a0=rot+i/N*TAU+Math.PI/N,a1=a0+TAU/N,am=(a0+a1)/2,n=[Math.cos(am),Math.sin(am),.12];
    const tex=i===doorF?wallTex(ws==='stone'?'stone':'white',side,TOP-h,TOP-h,{door:1,seed:(id&65535)+i}):i%3===1?wallTex(ws==='stone'?'stone':'white',side,TOP-h,TOP-h,{windows:1,seed:(id&65535)+i*7}):t;
    face([[x+Math.cos(a0)*r0,y+Math.sin(a0)*r0,h],[x+Math.cos(a1)*r0,y+Math.sin(a1)*r0,h],[x+Math.cos(a1)*r1,y+Math.sin(a1)*r1,TOP],[x+Math.cos(a0)*r1,y+Math.sin(a0)*r1,TOP]],[[0,tex.h],[tex.w,tex.h],[tex.w,0],[0,0]],tex,n);}
  // boat-shaped cap
  const U=[Math.cos(rot),Math.sin(rot)],V=[-Math.sin(rot),Math.cos(rot)],Pt=(lu,lv,z)=>[x+lu*U[0]+lv*V[0],y+lu*U[1]+lv*V[1],z],cl=1.9,cw=1.45,cz=TOP+1.9;
  const rt=roofTex(rs,roof,2*cl,Math.hypot(cw,cz-TOP),snow,id&999),nn=Math.hypot(1,cw/(cz-TOP));
  for(const sv of[1,-1])face([Pt(-cl*sv,sv*cw,TOP),Pt(cl*sv,sv*cw,TOP),Pt(cl*sv,0,cz),Pt(-cl*sv,0,cz)],[[0,rt.h],[rt.w,rt.h],[rt.w,0],[0,0]],rt,[V[0]*sv/nn,V[1]*sv/nn,(cw/(cz-TOP))/nn]);
  for(const su of[1,-1]){const gt=wallTex('plank',2*cw,cz-TOP,cz-TOP,{seed:id+su});face([Pt(su*cl,su*cw,TOP),Pt(su*cl,-su*cw,TOP),Pt(su*cl,0,cz)],[[0,gt.h],[gt.w,gt.h],[gt.w/2,0]],gt,[U[0]*su,U[1]*su,0]);}
  // the cap's floor, seen from below where it overhangs the tower
  const ft=soffit(2*cl,2*cw);face([Pt(-cl,cw,TOP),Pt(cl,cw,TOP),Pt(cl,-cw,TOP),Pt(-cl,-cw,TOP)],[[0,0],[ft.w,0],[ft.w,ft.h],[0,ft.h]],ft,[0,0,-1]);
  return faces;
}
export const BLADE=(()=>{const w=10,h=72,px=new Uint32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let c=0;
  if(x===0||x===w-1||y%7===0)c=0x5a4028;else if(x>1&&x<w-1&&y>6)c=(x+y)%9===0?0xcfc6ad:0xe6dfcc;px[y*w+x]=c?abgr(c):0;}return{w,h,px};})();
export const STOCK=(()=>{const w=3,h=8,px=new Uint32Array(w*h).fill(abgr(0x4a3424));return{w,h,px};})();
// the four sails as world-space quads at time t (the same geometry drives both views)
export function millBlades(m,t,out){const ang=m.ph+t*m.spd,[hx,hy,hz]=m.hub,S=[m.V[0],m.V[1]];
  for(let k=0;k<4;k++){const a=ang+k*Math.PI/2,dz=Math.cos(a),ds=Math.sin(a),ez=-ds,es=dz;
    const P=(r,w)=>[hx+S[0]*(ds*r+es*w),hy+S[1]*(ds*r+es*w),hz+dz*r+ez*w];
    out.push([P(.3,0),P(6.2,0),P(6.2,.95),P(.3,.95)],[P(-.1,-.12),P(6.4,-.12),P(6.4,.08),P(-.1,.08)]);}
  return out;}

// ── buildings only the player builds: lumber camp (5), quarry (6), farm field fence (7)
const rgbTex=(w,h,f)=>{const px=new Int32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)px[y*w+x]=f(x,y);return{w,h,px};};
export const POST=rgbTex(4,24,(x,y)=>y%8===7?0x4e3520:x===0?0x7f5a36:x===3?0x4e3520:0x6b4a2c);
const LOGSIDE=rgbTex(24,6,(x,y)=>y===0?0x8a6440:y===5?0x3e2a19:(x*3+y)%7===0?0x4e3520:0x6b4a2c);
const LOGEND=rgbTex(6,6,(x,y)=>{const d=Math.hypot(x-2.5,y-2.5);return d>2.9?-1:d>2.2?0x5a3e26:((d*2)|0)%2?0xc9a46a:0xb58c55;});
const STONEB=rgbTex(8,8,(x,y)=>(x===0||y===0)?0xe0dacb:(x===7||y===7)?0x9e988a:((x*5+y*3)%7===0?0xb9b3a4:0xcfc8b6));
const ROPE=rgbTex(2,8,()=>0xb9a27a);
/** a prism around the segment p0→p1 with half-width r (beams, legs, ropes) */
function beam(face,p0,p1,r,tex){
  const d=[p1[0]-p0[0],p1[1]-p0[1],p1[2]-p0[2]],L=Math.hypot(...d),u=d.map(v=>v/L),ref=Math.abs(u[2])<.9?[0,0,1]:[1,0,0];
  let a=[u[1]*ref[2]-u[2]*ref[1],u[2]*ref[0]-u[0]*ref[2],u[0]*ref[1]-u[1]*ref[0]];const al=Math.hypot(...a);a=a.map(v=>v/al);
  const b=[u[1]*a[2]-u[2]*a[1],u[2]*a[0]-u[0]*a[2],u[0]*a[1]-u[1]*a[0]];
  const off=(s,t)=>[a[0]*s+b[0]*t,a[1]*s+b[1]*t,a[2]*s+b[2]*t],C=[off(-r,-r),off(r,-r),off(r,r),off(-r,r)];
  for(let i=0;i<4;i++){const A=C[i],B=C[(i+1)%4],n=[(A[0]+B[0]),(A[1]+B[1]),(A[2]+B[2])],nl=Math.hypot(...n);
    face([[p0[0]+A[0],p0[1]+A[1],p0[2]+A[2]],[p0[0]+B[0],p0[1]+B[1],p0[2]+B[2]],[p1[0]+B[0],p1[1]+B[1],p1[2]+B[2]],[p1[0]+A[0],p1[1]+A[1],p1[2]+A[2]]],
      [[0,tex.h],[tex.w,tex.h],[tex.w,0],[0,0]],tex,n.map(v=>v/nl));}
}
function buildPlayerKind(B,rs){
  const[x,y,a,b,rot,roof,,h,kind,flags,id]=B,snow=flags&1,faces=[];
  const U=[Math.cos(rot),Math.sin(rot)],V=[-Math.sin(rot),Math.cos(rot)],Pt=(lu,lv,z)=>[x+lu*U[0]+lv*V[0],y+lu*U[1]+lv*V[1],z];
  const face=(pts,uv,tex,n,dbl)=>faces.push({pts:pts.map((p,i)=>[p[0],p[1],p[2],uv[i][0],uv[i][1]]),tex:litTex(tex,faceLight(n[0],n[1],n[2])),n,dbl});
  const box=(lu0,lv0,lu1,lv1,z0,z1,side,top,end)=>{const c=[[lu0,lv0],[lu1,lv0],[lu1,lv1],[lu0,lv1]];
    for(let i=0;i<4;i++){const A=c[i],B2=c[(i+1)%4],du=B2[0]-A[0],dv=B2[1]-A[1],L=Math.hypot(du,dv),nu=dv/L,nv=-du/L,t=end&&Math.abs(du)<1e-6?end:side;
      face([Pt(A[0],A[1],z1),Pt(B2[0],B2[1],z1),Pt(B2[0],B2[1],z0),Pt(A[0],A[1],z0)],[[0,0],[t.w,0],[t.w,t.h],[0,t.h]],t,[U[0]*nu+V[0]*nv,U[1]*nu+V[1]*nv,0]);}
    face([Pt(lu0,lv0,z1),Pt(lu1,lv0,z1),Pt(lu1,lv1,z1),Pt(lu0,lv1,z1)],[[0,0],[top.w,0],[top.w,top.h],[0,top.h]],top,[0,0,1]);};
  if(kind===5){ // lumber camp: open shed with a thatched roof, a log pile in front
    const s0=-a,s1=-a*.15,zw=h+2.4,ze=zw+.3,zr=ze+b*.8,seed=id&65535;
    for(const[lu,lv]of[[s0+.2,b-.25],[s0+.2,-b+.25],[s1-.15,b-.25],[s1-.15,-b+.25]])box(lu-.1,lv-.1,lu+.1,lv+.1,h,zw,POST,POST);
    const pt=wallTex('plank',2*b,zw-h,zw-h,{seed});box(s0,-b+.15,s0+.12,b-.15,h,zw,pt,pt);
    const rt=roofTex(rs,roof,s1-s0+.4,Math.hypot(b+.3,zr-ze),snow,seed),pitch=(zr-ze)/(b+.3),nn=Math.hypot(pitch,1);
    for(const sv of[1,-1]){const q=[Pt(s0-.2,sv*(b+.3),ze),Pt(s1+.2,sv*(b+.3),ze),Pt(s1+.2,0,zr),Pt(s0-.2,0,zr)];
      roofSlab(face,q,[[0,rt.h],[rt.w,rt.h],[rt.w,0],[0,0]],rt,[V[0]*sv*pitch/nn,V[1]*sv*pitch/nn,1/nn],roof);}
    const gt=wallTex('plank',2*b,zr-zw,zr-zw,{seed:seed+3});face([Pt(s0,b,zw),Pt(s0,-b,zw),Pt(s0,0,zr)],[[0,gt.h],[gt.w,gt.h],[gt.w/2,0]],gt,[-U[0],-U[1],0],1);
    const l0=a*.3,l1=a-.1,W=b*.75;
    for(let layer=0;layer<3;layer++){const n=4-layer,w=(2*W)/4;for(let i=0;i<n;i++){const lv=-W+w*(i+.5+layer*.5),z0=h+layer*.32;box(l0+layer*.1,lv-w*.45,l1-layer*.1,lv+w*.45,z0,z0+.32,LOGSIDE,LOGSIDE,LOGEND);}}
    box(-a*.05,b*.35,a*.15,b*.55,h,h+.45,LOGSIDE,LOGEND);
  }else if(kind===6){ // quarry: a wooden crane over stacks of cut stone (the cut itself is terrain)
    for(let gy=Math.floor((y-b)/2);gy<=Math.floor((y+b)/2);gy++)for(let gx=Math.floor((x-a)/2);gx<=Math.floor((x+a)/2);gx++){
      const cx=gx*2+1,cy=gy*2+1;if(Math.abs(cx-x)>a-1.5||Math.abs(cy-y)>b-1.5||h32(gx,gy,88)>=.28)continue;const t=h+.6+h32(gx,gy,89)*.5;
      const X0=gx*2+.15,X1=gx*2+1.85,Y0=gy*2+.15,Y1=gy*2+1.85;
      for(const[A,B2,n]of[[[X0,Y0],[X1,Y0],[0,-1]],[[X1,Y0],[X1,Y1],[1,0]],[[X1,Y1],[X0,Y1],[0,1]],[[X0,Y1],[X0,Y0],[-1,0]]])
        face([[A[0],A[1],t],[B2[0],B2[1],t],[B2[0],B2[1],h],[A[0],A[1],h]],[[0,0],[8,0],[8,8],[0,8]],STONEB,[n[0],n[1],0]);
      face([[X0,Y0,t],[X1,Y0,t],[X1,Y1,t],[X0,Y1,t]],[[0,0],[8,0],[8,8],[0,8]],STONEB,[0,0,1]);}
    const c=Pt(-a*.45,0,h),apex=Pt(-a*.45,0,h+4.6),tip=Pt(a*.2,0,h+4.1);
    beam(face,Pt(-a*.45-1,-1.3,h),apex,.09,POST);beam(face,Pt(-a*.45-1,1.3,h),apex,.09,POST);beam(face,apex,tip,.08,POST);beam(face,Pt(-a*.45-1.1,0,h+3.2),apex,.06,POST);
    beam(face,tip,[tip[0],tip[1],h+1.3],.03,ROPE);
    const bx=tip[0],by=tip[1];for(const[A,B2,n]of[[[bx-.4,by-.4],[bx+.4,by-.4],[0,-1]],[[bx+.4,by-.4],[bx+.4,by+.4],[1,0]],[[bx+.4,by+.4],[bx-.4,by+.4],[0,1]],[[bx-.4,by+.4],[bx-.4,by-.4],[-1,0]]])
      face([[A[0],A[1],h+1.3],[B2[0],B2[1],h+1.3],[B2[0],B2[1],h+.55],[A[0],A[1],h+.55]],[[0,0],[8,0],[8,8],[0,8]],STONEB,[n[0],n[1],0]);
    void c;
  }else{ // farm field: a post-and-rail fence following the ground, with a gate gap at the front
    const ground=(lu,lv)=>{const p=Pt(lu,lv,0);return height(p[0],p[1]);};
    const posts=[];const step=2,A=a-.1,Bv=b-.1;
    const path=[];for(let u=-A;u<A;u+=step)path.push([u,-Bv]);for(let v=-Bv;v<Bv;v+=step)path.push([A,v]);for(let u=A;u>-A;u-=step)path.push([u,Bv]);for(let v=Bv;v>-Bv;v-=step)path.push([-A,v]);
    for(const[lu,lv]of path){const g=ground(lu,lv);posts.push([lu,lv,g]);box(lu-.07,lv-.07,lu+.07,lv+.07,g,g+.95,POST,POST);}
    for(let i=0;i<posts.length;i++){const p0=posts[i],p1=posts[(i+1)%posts.length];if(p0[0]>A-.5&&p1[0]>A-.5&&Math.abs((p0[1]+p1[1])/2)<1.3)continue; // gate
      for(const hz of[.42,.8])beam(face,Pt(p0[0],p0[1],p0[2]+hz),Pt(p1[0],p1[1],p1[2]+hz),.04,POST);}
  }
  return faces;
}

// an inn's sign: a wooden board with a tankard painted on it
const SIGN_TEX=rgbTex(14,8,(x,y)=>{if(x===0||y===0||x===13||y===7)return 0x4e3520;
  const t=x>=5&&x<=8&&y>=2&&y<=6,handle=(x===9&&y>=3&&y<=5)||(y===3&&x===9),foam=x>=5&&x<=8&&y===1;
  return foam?0xf2ead8:t?(x===5?0xc08a2a:0xe0a83a):handle?0xc08a2a:((x+y*3)%5===0?0x9a7a52:0xb39468);});
const CANVAS=(c,seed)=>rgbTex(16,8,(x,y)=>((x>>2)&1)?mix(c,0,.08*(y&1)):mix(0xeee4cc,0x000000,.05*(h32(x,y,seed)>.7?1:0)));
const GOODS=[0xc0392b,0xd8a03a,0x7a9a3a,0x8a5a3a,0xb0b0a8,0x5a6a9a];
/** a market stall (kind 8) or a forge (kind 9), for towns */
function buildTownKind(B,rs){
  const[x,y,a,b,rot,roof,wall,h,kind,flags,id]=B,snow=flags&1,faces=[],R=mulberry32(id),seed=id&65535;
  const U=[Math.cos(rot),Math.sin(rot)],V=[-Math.sin(rot),Math.cos(rot)],Pt=(lu,lv,z)=>[x+lu*U[0]+lv*V[0],y+lu*U[1]+lv*V[1],z];
  const face=(pts,uv,tex,n,dbl)=>faces.push({pts:pts.map((p,i)=>[p[0],p[1],p[2],uv[i][0],uv[i][1]]),tex:litTex(tex,faceLight(n[0],n[1],n[2])),n,dbl});
  const box=(lu0,lv0,lu1,lv1,z0,z1,side,top)=>{const c=[[lu0,lv0],[lu1,lv0],[lu1,lv1],[lu0,lv1]];
    for(let i=0;i<4;i++){const A=c[i],B2=c[(i+1)%4],du=B2[0]-A[0],dv=B2[1]-A[1],L=Math.hypot(du,dv),nu=dv/L,nv=-du/L;
      face([Pt(A[0],A[1],z1),Pt(B2[0],B2[1],z1),Pt(B2[0],B2[1],z0),Pt(A[0],A[1],z0)],[[0,0],[side.w,0],[side.w,side.h],[0,side.h]],side,[U[0]*nu+V[0]*nv,U[1]*nu+V[1]*nv,0]);}
    if(top)face([Pt(lu0,lv0,z1),Pt(lu1,lv0,z1),Pt(lu1,lv1,z1),Pt(lu0,lv1,z1)],[[0,0],[top.w,0],[top.w,top.h],[0,top.h]],top,[0,0,1]);};
  if(kind===8){ // stall: four posts, a striped awning sloping to the front (+V), a counter with goods
    const zf=h+1.85,zb=h+2.35;for(const[lu,lv]of[[-a+.1,-b+.1],[a-.1,-b+.1],[-a+.1,b-.1],[a-.1,b-.1]])box(lu-.06,lv-.06,lu+.06,lv+.06,h,lv>0?zf:zb,POST,POST);
    const cv=CANVAS(roof,seed),q=[Pt(-a-.15,b+.35,zf-.1),Pt(a+.15,b+.35,zf-.1),Pt(a+.15,-b-.1,zb),Pt(-a-.15,-b-.1,zb)],sl=(zb-zf+.1)/(2*b+.45),nn=Math.hypot(sl,1);
    face(q,[[0,cv.h],[cv.w,cv.h],[cv.w,0],[0,0]],cv,[V[0]*sl/nn,V[1]*sl/nn,1/nn],1);
    const ct=wallTex('plank',2*a,.9,.9,{seed});box(-a+.15,b-.55,a-.15,b-.15,h,h+.9,ct,ct);
    // goods in little heaps along the counter: fruit, cheeses, cloth, pots
    for(let i=0,n=5+((R()*3)|0);i<n;i++){const lu=-a+.3+(2*a-.6)*(i+.5)/n,c=GOODS[(R()*GOODS.length)|0],g=rgbTex(4,4,(px,py)=>mix(c,py===0?0xffffff:0,py===0?.25:py===3?.25:0)),hw=.07+R()*.05;
      box(lu-hw,b-.42,lu+hw,b-.26,h+.9,h+.9+.08+R()*.1,g,g);}
    return faces;
  }
  // forge: stone walls round the back half, the front open under the roof on two posts; a hearth glowing in the
  // back, an anvil at the front, a tall chimney
  const st=wallTex('stone',2*a,3,3,{seed}),sd=wallTex('stone',b,3,3,{seed:seed+5}),zw=h+3,ze=zw-.3,zr=zw+b*.7+.4,o=.35;
  box(-a,-b,a,-b+.3,h,zw,st);box(-a,-b,-a+.3,0,h,zw,sd);box(a-.3,-b,a,0,h,zw,sd);
  for(const lu of[-a+.15,a-.15])box(lu-.1,b-.25,lu+.1,b-.05,h,zw,POST,POST);
  beam(face,Pt(-a,b-.15,zw-.05),Pt(a,b-.15,zw-.05),.09,POST);
  const sl=Math.hypot(b+o,zr-ze),rt=roofTex(rs,roof,2*a+2*o,sl,snow,seed),pitch=(zr-ze)/(b+o),nn=Math.hypot(pitch,1);
  for(const sv of[1,-1]){const q=[Pt(-(a+o)*sv,sv*(b+o),ze),Pt((a+o)*sv,sv*(b+o),ze),Pt((a+o)*sv,0,zr),Pt(-(a+o)*sv,0,zr)];
    roofSlab(face,q,[[0,rt.h],[rt.w,rt.h],[rt.w,0],[0,0]],rt,[V[0]*sv*pitch/nn,V[1]*sv*pitch/nn,1/nn],roof);}
  for(const su of[1,-1]){const gt=wallTex('stone',2*b,zr-zw,zr-zw,{seed:seed+9});face([Pt(su*a,su*b,zw),Pt(su*a,-su*b,zw),Pt(su*a,0,zr)],[[0,gt.h],[gt.w,gt.h],[gt.w/2,0]],gt,[U[0]*su,U[1]*su,0],1);}
  const hearth=rgbTex(6,6,(px,py)=>py<2?(px%2?0xffa040:0xffd070):((px+py)%3?0x6f6c66:0x8e8b83)),ch=wallTex('stone',.9,zr+1.6-h,zr+1.6-h,{seed:seed+13});
  box(-a+.4,-b+.35,-a+1.5,-b+1.3,h,h+1,hearth,hearth); // the hearth, embers on top
  box(-a+.5,-b+.35,-a+1.4,-b+1.2,h+1,zr+1.6,ch,STONEB); // its chimney, up through the roof
  const anvil=rgbTex(4,4,(px,py)=>py===0?0x9aa0a6:0x4a4e54);box(.1,b*.15,.75,b*.15+.35,h+.45,h+.75,anvil,anvil);box(.3,b*.15+.08,.55,b*.15+.27,h,h+.45,POST,POST);
  return faces;
}

/** a wooden bridge (kind 10) from bank to bank along U: a plank deck at h (just over the deck the chunk paints),
 *  posts and a rail along both sides, piles into the water */
const DECK=rgbTex(8,8,(x,y)=>y%4===3?0x4e3520:mix(0x8a6644,0x7a5636,h32(x>>2,y>>2,61)));
function buildBridge(B,pier){
  const[x,y,a,b,rot,,,h,,,id]=B,faces=[];
  const U=[Math.cos(rot),Math.sin(rot)],V=[-Math.sin(rot),Math.cos(rot)],Pt=(lu,lv,z)=>[x+lu*U[0]+lv*V[0],y+lu*U[1]+lv*V[1],z];
  const face=(pts,uv,tex,n)=>faces.push({pts:pts.map((p,i)=>[p[0],p[1],p[2],uv[i][0],uv[i][1]]),tex:litTex(tex,faceLight(n[0],n[1],n[2])),n});
  const box=(lu0,lv0,lu1,lv1,z0,z1,side,top)=>{const c=[[lu0,lv0],[lu1,lv0],[lu1,lv1],[lu0,lv1]];
    for(let i=0;i<4;i++){const A=c[i],B2=c[(i+1)%4],du=B2[0]-A[0],dv=B2[1]-A[1],L=Math.hypot(du,dv),nu=dv/L,nv=-du/L;
      face([Pt(A[0],A[1],z1),Pt(B2[0],B2[1],z1),Pt(B2[0],B2[1],z0),Pt(A[0],A[1],z0)],[[0,0],[side.w,0],[side.w,side.h],[0,side.h]],side,[U[0]*nu+V[0]*nv,U[1]*nu+V[1]*nv,0]);}
    if(top)face([Pt(lu0,lv0,z1),Pt(lu1,lv0,z1),Pt(lu1,lv1,z1),Pt(lu0,lv1,z1)],[[0,0],[top.w*Math.max(1,Math.round((lu1-lu0)/2)),0],[top.w*Math.max(1,Math.round((lu1-lu0)/2)),top.h],[0,top.h]],top,[0,0,1]);};
  const z=h+.06;box(-a,-b,a,b,z-.3,z,POST,DECK); // the deck
  const n=Math.max(2,Math.round(a/1.6));
  // a bridge has posts and a rail along both sides and piles under the middle; a pier (along +U, out to sea) piles
  // all along and a few mooring posts
  for(let i=0;i<=n;i++){const lu=-a+.2+(2*a-.4)*i/n;
    if(!pier)for(const sv of[1,-1])box(lu-.07,sv*(b-.12)-.07,lu+.07,sv*(b-.12)+.07,z,z+.95,POST,POST);
    if(pier?i>0:i>0&&i<n&&i%2===0)for(const sv of[1,-1])box(lu-.12,sv*(b-.25)-.12,lu+.12,sv*(b-.25)+.12,z-3,pier&&i%3===0?z+.5:z-.3,POST,POST);}
  if(!pier)for(const sv of[1,-1])beam(face,Pt(-a+.2,sv*(b-.12),z+.9),Pt(a-.2,sv*(b-.12),z+.9),.06,POST);
  void id;return faces;
}

// ── lairs (world/lairs.ts): a tent (16: an A-frame of patched canvas to the ground, its ridge along U, the open end
// at +U with a dark doorway), a wolf den (17: a heap of boulders with a dark hollow facing +V), a wrecked cart (18:
// a plank bed on its side, a wheel off, the shaft broken), a fire pit (19: a ring of stones, ash, crossed logs); a
// hilltop's cairn (22: a heap of stones, world/lookouts.ts); a shrine's standing stone (23: leaning a little, as tall
// as the record's wall field) and its altar (24: a slab on two blocks, stained); a barrow (25: a long grassy mound on
// the ground as it lies, a row of great stones across its end at +U with a dark door in them); a warren's hole (26:
// a grassy hump dug out at its front toward +U, the burrow dark in the earth face, the dug earth spilled in front)
const ROCKT=rgbTex(8,8,(x,y)=>(x+y*3)%7===0?0x5e5a52:(x*7+y)%9===0?0x8e8a80:0x76726a),HOLLOW=rgbTex(4,4,()=>0x14100c),ASHT=rgbTex(8,8,(x,y)=>(x*7+y*3)%4===0?0x5a4a3c:0x3a3430);
const PLANKT=rgbTex(12,6,(x,y)=>y===5?0x4e3520:(x%6===0?0x5a3e24:mix(0x8a6644,0x7a5636,h32(x>>2,y,63)))),WHEEL=rgbTex(6,6,(x,y)=>{const d=Math.hypot(x-2.5,y-2.5);return d>2.9?-1:d>2.1||Math.abs(x-y)<.8||Math.abs(x+y-5)<.8?0x4e3520:-1;});
/** weathered stone for standing stones, cairns and barrows: the stone's colour, darker cracks, lichen */
const MEGA=(c,seed)=>rgbTex(8,12,(x,y)=>{const q=h32(x>>1,y>>1,seed+71);return q<.08?mix(c,0xc8c060,.45):h32(x,y,seed+72)<.07?mix(c,0,.35):mix(c,q>.5?0xffffff:0,.08);});
const STAIN=rgbTex(8,8,(x,y)=>Math.hypot(x-3.5,y-3.5)<2.6+h32(x,y,73)?0x4a2a24:0x8e8b82),EARTH=rgbTex(8,8,(x,y)=>h32(x,y,74)<.3?0x4e3e2c:0x5e4a34);
const TURF=seed=>rgbTex(8,8,(x,y)=>{const q=h32(x,y,seed+75);return q<.15?0x4a6a30:q<.6?0x5e7a3a:0x6e8a44;});
/** a burrow's earth face: dug earth, the dark hole low in the middle (an arch) */
const BURROW=rgbTex(16,10,(x,y)=>{const d=Math.hypot((x-7.5)/4.2,(y-10)/6.4);return d<1?(d>.86?0x2a2018:0x100c0a):h32(x,y,76)<.3?0x4e3e2c:0x5e4a34;});
function buildLairKind(B){
  const[x,y,a,b,rot,roof,wall,h,kind,flags,id]=B,faces=[],R=mulberry32(id),seed=id&65535;
  const U=[Math.cos(rot),Math.sin(rot)],V=[-Math.sin(rot),Math.cos(rot)],Pt=(lu,lv,z)=>[x+lu*U[0]+lv*V[0],y+lu*U[1]+lv*V[1],z];
  const face=(pts,uv,tex,n,dbl)=>faces.push({pts:pts.map((p,i)=>[p[0],p[1],p[2],uv[i][0],uv[i][1]]),tex:litTex(tex,faceLight(n[0],n[1],n[2])),n,dbl});
  const N=(nu,nv,nz)=>{const l=Math.hypot(nu,nv,nz);return[(U[0]*nu+V[0]*nv)/l,(U[1]*nu+V[1]*nv)/l,nz/l];};
  const box=(lu0,lv0,lu1,lv1,z0,z1,side,top)=>{const c=[[lu0,lv0],[lu1,lv0],[lu1,lv1],[lu0,lv1]];
    for(let i=0;i<4;i++){const A=c[i],B2=c[(i+1)%4],du=B2[0]-A[0],dv=B2[1]-A[1],L=Math.hypot(du,dv),nu=dv/L,nv=-du/L;
      face([Pt(A[0],A[1],z1),Pt(B2[0],B2[1],z1),Pt(B2[0],B2[1],z0),Pt(A[0],A[1],z0)],[[0,0],[side.w,0],[side.w,side.h],[0,side.h]],side,N(nu,nv,0));}
    if(top)face([Pt(lu0,lv0,z1),Pt(lu1,lv0,z1),Pt(lu1,lv1,z1),Pt(lu0,lv1,z1)],[[0,0],[top.w,0],[top.w,top.h],[0,top.h]],top,[0,0,1]);};
  if(kind===16){ // tent
    const zr=h+Math.min(2,b*1.45),cv=CANVAS(roof,seed),sl=Math.hypot(b,zr-h);
    for(const sv of[1,-1]){const q=[Pt(-a,0,zr),Pt(a,0,zr),Pt(a,sv*b,h+.02),Pt(-a,sv*b,h+.02)];
      face(sv>0?q:[q[1],q[0],q[3],q[2]],[[0,0],[cv.w,0],[cv.w,cv.h],[0,cv.h]],cv,N(0,sv*(zr-h),b),1);}
    const end=rgbTex(8,8,(px,py)=>mix(roof,0,.18));
    face([Pt(-a,-b,h),Pt(-a,b,h),Pt(-a,0,zr)],[[0,8],[8,8],[4,0]],end,N(-1,0,0),1);
    face([Pt(a,b,h),Pt(a,-b,h),Pt(a,0,zr)],[[0,8],[8,8],[4,0]],end,N(1,0,0),1);
    face([Pt(a+.01,.45,h),Pt(a+.01,-.45,h),Pt(a+.01,0,h+(zr-h)*.62)],[[0,4],[4,4],[2,0]],HOLLOW,N(1,0,0),1); // the doorway
    box(-a-.08,-.05,-a+.02,.05,h,zr+.25,POST,POST);box(a-.02,-.05,a+.08,.05,h,zr+.25,POST,POST);
    return faces;}
  if(kind===17){ // den: boulders round a hollow
    const st=[[0,-.3,a*.9,b*.75,1.5],[-a*.55,.2,a*.5,b*.6,1.1],[a*.55,.25,a*.45,b*.55,1.0],[.1,-b*.5,a*.55,b*.45,1.9],[-a*.7,-b*.45,a*.35,b*.4,.8]];
    for(const[cu,cv0,hu,hv,ht]of st)box(cu-hu,cv0-hv,cu+hu,cv0+hv,h-.1,h+ht+R()*.2,ROCKT,ROCKT);
    face([Pt(-.6,b*.9+.02,h),Pt(.6,b*.9+.02,h),Pt(.45,b*.9+.02,h+.95),Pt(-.45,b*.9+.02,h+.95)],[[0,4],[4,4],[4,0],[0,0]],HOLLOW,N(0,1,0));
    box(-.75,b*.55,.75,b*.9,h-.1,h+.05,ASHT,ASHT); // trodden earth at the mouth
    return faces;}
  if(kind===18){ // a wrecked cart: the bed on its wheels, one side broken out, the far wheel off and lying in the grass, the shaft snapped
    const zb=h+.55;box(-a,-b,a,b,zb,zb+.12,PLANKT,PLANKT);box(-a,-b,a,-b+.08,zb+.12,zb+.55,PLANKT,PLANKT);box(-a,b-.08,-a*.2,b,zb+.12,zb+.55,PLANKT,PLANKT);
    box(-a,-b,-a+.08,b,zb+.12,zb+.45,PLANKT,PLANKT);
    const wheel=(cu,sv,z)=>{const r=.55,v=sv*(b+.05);face([Pt(cu-r,v,z+2*r),Pt(cu+r,v,z+2*r),Pt(cu+r,v,z),Pt(cu-r,v,z)],[[0,0],[6,0],[6,6],[0,6]],WHEEL,N(0,sv,0),1);};
    wheel(-a*.3,-1,h);wheel(-a*.3,1,h);
    const r=.55,cu=a*.9,cv0=b+1.4;face([Pt(cu-r,cv0-r,h+.04),Pt(cu+r,cv0-r,h+.04),Pt(cu+r,cv0+r,h+.04),Pt(cu-r,cv0+r,h+.04)],[[0,0],[6,0],[6,6],[0,6]],WHEEL,[0,0,1],1);
    box(a*.35-.05,b,a*.35+.05,b+.1,h,zb,POST,POST); // the near corner propped on a stub (its wheel gone)
    beam(face,Pt(a,0,zb+.05),Pt(a+1.5,.5,h+.05),.06,POST);return faces;}
  if(kind===22){ // cairn: a rough cone of stones of every size heaped on the crest, a long one standing at the top
    const t=MEGA(roof,seed),H=1.35;
    for(let i=0;i<22;i++){const r=a*Math.sqrt(R()),g=R()*Math.PI*2,cu=Math.cos(g)*r,cv=Math.sin(g)*r,s=.14+R()*.2*(1-r/a*.5),z=h+H*(1-r/a)-s;
      box(cu-s,cv-s*.8,cu+s,cv+s*.8,Math.max(h-.1,z-s),z+s*.9,t,t);}
    box(-.11,-.09,.11,.09,h+H-.3,h+H+.45,t,t);
    return faces;}
  if(kind===23){ // standing stone: a slab narrowing to its top, leaning a little
    const tall=wall,lu=(R()-.5)*.35,lv=(R()-.5)*.25,t=MEGA(roof,seed),bot=[[-a,-b],[a,-b],[a,b],[-a,b]],top=bot.map(([u,v])=>[u*.72+lu,v*.8+lv]);
    for(let i=0;i<4;i++){const j=(i+1)&3,A=bot[i],B2=bot[j],du=B2[0]-A[0],dv=B2[1]-A[1],L=Math.hypot(du,dv);
      face([Pt(top[i][0],top[i][1],h+tall),Pt(top[j][0],top[j][1],h+tall),Pt(B2[0],B2[1],h-.2),Pt(A[0],A[1],h-.2)],[[0,0],[t.w,0],[t.w,t.h],[0,t.h]],t,N(dv/L,-du/L,.12));}
    face([Pt(top[0][0],top[0][1],h+tall),Pt(top[1][0],top[1][1],h+tall+.08),Pt(top[2][0],top[2][1],h+tall+.08),Pt(top[3][0],top[3][1],h+tall)],[[0,0],[4,0],[4,4],[0,4]],MEGA(roof,seed+1),[0,0,1]);
    return faces;}
  if(kind===24){ // altar: a slab on two blocks, dark with old stains on top
    const t=MEGA(roof,seed);box(-a+.15,-b+.1,-a+.5,b-.1,h-.1,h+.6,t,t);box(a-.5,-b+.1,a-.15,b-.1,h-.1,h+.6,t,t);
    box(-a,-b,a,b,h+.6,h+.85,t,STAIN);return faces;}
  /** a mound on a grid over the ground as it lies (a: half its length along U, b: half its width, H: its height),
   *  cut off at u = cut·a by an upright face (`end`, textured across its whole width) */
  const mound=(H,cut,NU,NV,turf,end)=>{const bump=(u,v)=>{const d2=(u/a)**2+(v/b)**2;return d2>=1?0:H*Math.pow(1-d2,.6);},gz=(u,v)=>{const p=Pt(u,v,0);return height(p[0],p[1]);};
    const uu=i=>-a+(a+cut*a)*i/NU,vv=j=>-b+2*b*j/NV;
    for(let i=0;i<NU;i++)for(let j=0;j<NV;j++){const q=[[uu(i),vv(j)],[uu(i+1),vv(j)],[uu(i+1),vv(j+1)],[uu(i),vv(j+1)]];if(q.every(([u,v])=>bump(u,v)<=0))continue;
      const p=q.map(([u,v])=>Pt(u,v,gz(u,v)+bump(u,v)-.05)),e1=[p[2][0]-p[0][0],p[2][1]-p[0][1],p[2][2]-p[0][2]],e2=[p[3][0]-p[1][0],p[3][1]-p[1][1],p[3][2]-p[1][2]];
      let n=[e1[1]*e2[2]-e1[2]*e2[1],e1[2]*e2[0]-e1[0]*e2[2],e1[0]*e2[1]-e1[1]*e2[0]];const nl=Math.hypot(...n)||1;n=n.map(c=>c/nl);if(n[2]<0)n=n.map(c=>-c);
      face(p,[[0,turf.h],[turf.w,turf.h],[turf.w,0],[0,0]],turf,n,1);}
    const ue=cut*a,Ht=bump(ue,0)+.1,tx=v=>(v+b)/(2*b)*end.w,ty=z=>(1-z/Ht)*end.h;
    for(let j=0;j<NV;j++){const v0=vv(j),v1=vv(j+1),z0=bump(ue,v0),z1=bump(ue,v1);if(z0<=0&&z1<=0)continue;
      face([Pt(ue,v0,gz(ue,v0)+z0),Pt(ue,v1,gz(ue,v1)+z1),Pt(ue,v1,gz(ue,v1)-.1),Pt(ue,v0,gz(ue,v0)-.1)],[[tx(v0),ty(z0)],[tx(v1),ty(z1)],[tx(v1),end.h],[tx(v0),end.h]],end,N(1,0,0));}
    return gz;};
  if(kind===25){ // barrow: a long mound cut off at .8a by a row of great stones, a dark door between the middle two
    const gz=mound(2.4,.8,9,6,TURF(seed),TURF(seed+1)),ue=.8*a,st=MEGA(0x8e8b82,seed),ns=6,w=2*b*.62/ns;
    for(let k=0;k<ns;k++){const v0=-b*.62+k*w,v1=v0+w*.9,door=k===ns/2-1||k===ns/2;if(door)continue;const z=gz(ue+.3,(v0+v1)/2);
      box(ue+.05,v0,ue+.55,v1,z-.2,z+1.3+R()*.5,st,st);}
    const zd=gz(ue+.2,0);box(ue+.05,-w*1.05,ue+.55,w*1.05,zd+1.45,zd+1.85,st,st); // the lintel over the door
    face([Pt(ue+.06,-w,zd+1.45),Pt(ue+.06,w,zd+1.45),Pt(ue+.06,w,zd-.05),Pt(ue+.06,-w,zd-.05)],[[0,0],[4,0],[4,4],[0,4]],HOLLOW,N(1,0,0));
    return faces;}
  if(kind===26){ // a warren's hole: a grassy hump dug out at its front, the dark burrow in the earth face, a stone
    // either side of it, the dug earth spilled down the slope in front
    const gz=mound(.95,.3,5,5,TURF(seed),BURROW),ue=.3*a,t=MEGA(roof,seed);
    for(const sv of[-1,1]){const v=sv*.62,z=gz(ue+.2,v);box(ue-.05,v-.2,ue+.35,v+.2,z-.1,z+.55+R()*.2,t,t);}
    const z=gz(ue+.8,0);box(ue+.1,-.55,ue+1.5,.55,z-.2,z+.08,EARTH,EARTH);
    return faces;}
  // fire pit
  for(let i=0;i<9;i++){const g=i/9*Math.PI*2,su=Math.cos(g)*a*.85,sv=Math.sin(g)*a*.85;box(su-.13,sv-.13,su+.13,sv+.13,h-.05,h+.2,STONEB,STONEB);}
  face([Pt(-a*.6,-a*.6,h+.03),Pt(a*.6,-a*.6,h+.03),Pt(a*.6,a*.6,h+.03),Pt(-a*.6,a*.6,h+.03)],[[0,0],[8,0],[8,8],[0,8]],ASHT,[0,0,1]);
  box(-a*.55,-.06,a*.55,.06,h+.05,h+.17,LOGSIDE,LOGSIDE);box(-.06,-a*.55,.06,a*.55,h+.12,h+.24,LOGSIDE,LOGSIDE);
  return faces;
}
