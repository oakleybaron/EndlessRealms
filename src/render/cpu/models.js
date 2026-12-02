// render/cpu/models.js — CPU renderer — procedural textures and 3D models for houses, churches, barns and windmills.
import {abgr,lightRGB,mix} from '../../core/color';
import {TAU,clamp,mulberry32} from '../../core/math';
import {h32} from '../../core/noise';
import {L3} from '../../world/sun';

// ── 3D buildings: pixel-art textured walls and roofs, rasterised with a depth buffer
const TX=12; // texels per world unit
export const BLD=new Map();
function styleOf(wall,roof){
  const ws=(wall===0x9d9a90||wall===0xa3a096)?'stone':wall===0x9a7652?'log':wall===0xb7a07c?'plank':(wall===0x8a4a32||wall===0x9a7a52)?'barn':(wall===0xe9e5da||wall===0xe6e0d0)?'white':'timber';
  const rs=roof===0x5b5e68?'slate':(roof===0xb08f52||roof===0x7d7f86||roof===0x6e6a62)?'thatch':(roof===0x7c5a3e||roof===0x8a6a48||roof===0x6e5440)?'shingle':'tile';
  return[ws,rs];
}
function wallTex(ws,lenU,hTop,hWall,o){ // o: {door,windows,gable,church,tower,seed,shutter}
  const w=Math.max(4,Math.round(lenU*TX)),h=Math.max(4,Math.round(hTop*TX)),px=new Int32Array(w*h),R=mulberry32(o.seed);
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
    return{w,h,px};}
  // windows
  const shutter=o.shutter;
  const win=(cx,y0,ww,hh)=>{const x0=Math.round(cx-ww/2);rect(x0-1,y0-1,x0+ww+1,y0+hh+1,0x3e2c1e);rect(x0,y0,x0+ww,y0+hh,0x2f3d4b);
    for(let k=0;k<hh;k++)set(x0+(ww>>1),y0+k,0x3e2c1e);for(let k=0;k<ww;k++)set(x0+k,y0+(hh>>1),0x3e2c1e);set(x0+1,y0+1,0x8aa0b0);set(x0+(ww>>1)+1,y0+1,0x6f8698);
    if(shutter&&!o.church&&!o.tower){rect(x0-4,y0,x0-1,y0+hh,shutter);rect(x0+ww+1,y0,x0+ww+4,y0+hh,shutter);for(let k=1;k<hh;k+=2){set(x0-3,y0+k,mix(shutter,0,.3));set(x0+ww+2,y0+k,mix(shutter,0,.3));}}
    rect(x0-2,y0+hh+1,x0+ww+2,y0+hh+2,0x6a5038);};
  const lancet=(cx,y0,ww,hh)=>{const x0=Math.round(cx-ww/2);for(let y=0;y<hh;y++){const t=y<ww?Math.sqrt(1-((ww-y)/ww)**2):1,half=ww/2*t;for(let x=0;x<ww;x++){if(Math.abs(x+.5-ww/2)<=half)set(x0+x,y0+y,(x===(ww>>1)||y%6===5)?0x46525e:0x2c3846);}}};
  const wallTopRow=gTop,winY=wallTopRow+Math.round(hWall*TX*.28);
  if(o.tower){const bellY=Math.round(TX*1.2);lancet(w*.3,bellY,4,12);lancet(w*.7,bellY,4,12);lancet(w/2,Math.round(h*.55),3,9);}
  else if(o.church){const n=Math.max(2,Math.round(lenU/2.2));for(let i=0;i<n;i++)lancet((i+.5)*w/n,winY-2,5,Math.round(hWall*TX*.5));}
  else{const n=o.windows;for(let i=0;i<n;i++){const cx=(i+.5)*w/n;if(o.door&&Math.abs(cx-w/2)<TX*1.1)continue;win(cx,winY,Math.round(TX*.7),Math.round(TX*.85));}
    if(o.gable&&gTop>TX*.9)win(w/2,Math.round(gTop*.45),Math.round(TX*.5),Math.round(TX*.55));}
  // door
  if(o.door){const dw=Math.round(TX*(o.church?1.3:.95)),dh=Math.round(TX*(o.church?2.3:1.75)),x0=Math.round(w/2-dw/2),y1=h-Math.round(TX*.05);
    for(let y=y1-dh;y<y1;y++)for(let x=x0;x<x0+dw;x++){const ry=y-(y1-dh),arch=o.church&&ry<dw/2&&Math.hypot(x+.5-(x0+dw/2),(y1-dh+dw/2)-(y+.5))>dw/2;if(arch)continue;
      set(x,y,((x-x0)%3===0)?0x4a301c:mix(0x6b4527,0x5a3920,h32(x,y,9)));}
    rect(x0-1,y1-dh-1,x0+dw+1,y1-dh,0x3e2c1e);for(const hy of[.25,.7])rect(x0,y1-dh+Math.round(dh*hy),x0+dw-2,y1-dh+Math.round(dh*hy)+1,0x2b2b2b);set(x0+dw-3,y1-Math.round(dh*.45),0xc9a24a);}
  return{w,h,px};
}
function roofTex(rs,col,lenU,slope,snow,seed){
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
function litTex(t,l){const out=new Uint32Array(t.w*t.h);for(let i=0;i<out.length;i++)out[i]=t.px[i]<0?0:abgr(lightRGB(t.px[i],l));return{w:t.w,h:t.h,px:out};}
export const faceLight=(nx,ny,nz)=>clamp(1+.85*(nx*L3.x+ny*L3.y+nz*L3.z-L3.z),.5,1.3);
export function buildHouse(B){
  const[x,y,a,b,rot,roof,wall,h,kind,snow,id]=B;const[ws,rs]=styleOf(wall,roof);
  const U=[Math.cos(rot),Math.sin(rot)],V=[-Math.sin(rot),Math.cos(rot)],Pt=(lu,lv,z)=>[x+lu*U[0]+lv*V[0],y+lu*U[1]+lv*V[1],z];
  const faces=[],R=mulberry32(id),shutter=[0x4c6b4a,0x5a6f8c,0x8c4a3a,0x6e5a3a][(R()*4)|0];
  const face=(pts,uv,tex,n)=>faces.push({pts:pts.map((p,i)=>[p[0],p[1],p[2],uv[i][0],uv[i][1]]),tex:litTex(tex,faceLight(n[0],n[1],n[2])),n});
  if(kind===2){ // church tower with a pyramid spire
    const top=h+11,apex=top+a*2.6;
    for(const[su,sv]of[[1,0],[-1,0],[0,1],[0,-1]]){const n=[U[0]*su+V[0]*sv,U[1]*su+V[1]*sv,0];
      const c0=su?Pt(su*a,-su*a,h):Pt(sv*a,sv*a,h),c1=su?Pt(su*a,su*a,h):Pt(-sv*a,sv*a,h);
      const t=wallTex('stone',2*a,top-h,top-h,{tower:1,seed:id+su*3+sv*7});const tw=t.w,th=t.h;
      face([c0,c1,[c1[0],c1[1],top],[c0[0],c0[1],top]],[[0,th],[tw,th],[tw,0],[0,0]],t,n);
      const rt=roofTex('slate',roof,2*a,Math.hypot(a,apex-top),0,id+su+sv*5),rw=rt.w,rh=rt.h,sl=(apex-top)/a,nn=Math.hypot(1,sl);
      face([[c0[0],c0[1],top],[c1[0],c1[1],top],[x,y,apex]],[[0,rh],[rw,rh],[rw/2,0]],rt,[n[0]*sl/nn,n[1]*sl/nn,1/nn]);}
    return faces;
  }
  if(kind===4)return buildMill(B,ws,rs);
  const WH=kind===1?4.2:kind===3?3.1:2.6,zw=h+WH,zr=zw+b*.95+.5,o=.35,ze=zw-o*.95,winN=Math.max(1,Math.round(a*2/2.3)),seed=id&65535;
  const church=kind===1,doorSide=R()<.5?1:-1;
  for(const sv of[1,-1]){ // long walls
    const t=wallTex(ws,2*a,WH,WH,{door:kind!==3&&(sv===doorSide||church&&sv===1),windows:kind===3?0:winN,church,seed:seed+sv*13,shutter,red:wall===0x8a4a32}),tw=t.w,th=t.h;
    const p0=Pt(-a*sv,sv*b,h),p1=Pt(a*sv,sv*b,h);
    face([p0,p1,[p1[0],p1[1],zw],[p0[0],p0[1],zw]],[[0,th],[tw,th],[tw,0],[0,0]],t,[V[0]*sv,V[1]*sv,0]);}
  for(const su of[1,-1]){ // gable ends
    const t=wallTex(ws,2*b,zr-h,WH,{gable:1,windows:church||kind===3?0:1,door:church&&su===1,bigdoor:kind===3,church,seed:seed+su*29,shutter,red:wall===0x8a4a32}),tw=t.w,th=t.h;
    const p0=Pt(su*a,su*b,h),p1=Pt(su*a,-su*b,h),pr=Pt(su*a,0,zr);
    face([p0,p1,[p1[0],p1[1],zw],[pr[0],pr[1],zr],[p0[0],p0[1],zw]],[[0,th],[tw,th],[tw,th-WH*TX],[tw/2,0],[0,th-WH*TX]],t,[U[0]*su,U[1]*su,0]);}
  const sl=Math.hypot(b+o,zr-ze),rt0=roofTex(rs,roof,2*a+2*o,sl,snow,seed),rw=rt0.w,rh=rt0.h,nn=Math.hypot(.95,1);
  for(const sv of[1,-1]){const p0=Pt(-(a+o)*sv,sv*(b+o),ze),p1=Pt((a+o)*sv,sv*(b+o),ze),p2=Pt((a+o)*sv,0,zr),p3=Pt(-(a+o)*sv,0,zr);
    face([p0,p1,p2,p3],[[0,rh],[rw,rh],[rw,0],[0,0]],rt0,[V[0]*sv*.95/nn,V[1]*sv*.95/nn,1/nn]);}
  if(!church&&ws!=='log'&&kind!==3){ // chimney
    const cu=a*.45,cv=-b*.35,cs=.32,zt=zr+.7,t=wallTex('stone',2*cs,zt-zw,zt-zw,{seed:seed+77});
    for(const[su,sv]of[[1,0],[-1,0],[0,1],[0,-1]]){const n=[U[0]*su+V[0]*sv,U[1]*su+V[1]*sv,0];
      const c0=su?Pt(cu+su*cs,cv-su*cs,zw):Pt(cu+sv*cs,cv+sv*cs,zw),c1=su?Pt(cu+su*cs,cv+su*cs,zw):Pt(cu-sv*cs,cv+sv*cs,zw);
      face([c0,c1,[c1[0],c1[1],zt],[c0[0],c0[1],zt]],[[0,t.h],[t.w,t.h],[t.w,0],[0,0]],t,n);}}
  return faces;
}
function buildMill(B,ws,rs){
  const[x,y,a,,rot,roof,wall,h,,snow,id]=B,faces=[],TOP=h+8.6,r0=a,r1=a*.68,N=8;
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
