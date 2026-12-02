// render/models/construction.ts — buildings going up: the finished model clipped at a rising height, inside a
// scaffold. Renderer-neutral faces (textures pre-lit, like the building models); both renderers draw them.
import {buildHouse} from '../cpu/models';
import {buildings,isDone,progress,editOf} from '../../game/build';
import {recordOf,MODEL} from '../../world/edits';
import {mkTex} from './tex';
import type {Face,Tex} from './tex';
import {lightRGB} from '../../core/color';
import {clamp} from '../../core/math';
import {L3} from '../../world/sun';

interface Full{key:string;faces:Face[];zmin:number;zmax:number;rec:number[];texs:Tex[]}
const cache=new Map<number,Full>();
const scaffoldTex=new Map<number,Tex>();
function scaf(n:number[]):Tex{const l=clamp(1+.85*(n[0]*L3.x+n[1]*L3.y+n[2]*L3.z-L3.z),.5,1.3),k=Math.round(l*20);let t=scaffoldTex.get(k);
  if(!t){t=mkTex(4,16,(x,y)=>lightRGB(y%8===7?0x5e4430:x===0?0x9a7650:0x86643f,k/20));scaffoldTex.set(k,t);}return t;}
export const allScaffoldTextures=()=>{for(const n of[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[.7,.7,0],[-.7,.7,0],[.7,-.7,0],[-.7,-.7,0]])scaf(n);return[...scaffoldTex.values()];};

function full(rec:number[],id:number):Full{
  const key=rec.join(','),c=cache.get(id);if(c&&c.key===key)return c;
  const faces=buildHouse(rec) as Face[];let zmin=rec[7],zmax=rec[7]+.5;for(const f of faces)for(const p of f.pts)zmax=Math.max(zmax,p[2]);
  const f:Full={key,faces,zmin,zmax,rec,texs:[...new Set(faces.map(x=>x.tex))]};cache.set(id,f);return f;
}
function clipBelow(f:Face,z:number):Face|null{
  const P=f.pts,out:number[][]=[];
  for(let i=0;i<P.length;i++){const A=P[i],B=P[(i+1)%P.length],ia=A[2]<=z,ib=B[2]<=z;if(ia)out.push(A);
    if(ia!==ib){const t=(z-A[2])/(B[2]-A[2]);out.push(A.map((v,k)=>v+(B[k]-v)*t));}}
  return out.length>=3?{...f,pts:out}:null;
}
function box(out:Face[],x0:number,y0:number,x1:number,y1:number,z0:number,z1:number){
  const c=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  for(let i=0;i<4;i++){const A=c[i],B=c[(i+1)%4],L=Math.hypot(B[0]-A[0],B[1]-A[1]),n=[(B[1]-A[1])/L,-(B[0]-A[0])/L,0],t=scaf(n);
    out.push({pts:[[A[0],A[1],z1,0,0],[B[0],B[1],z1,t.w,0],[B[0],B[1],z0,t.w,t.h],[A[0],A[1],z0,0,t.h]],tex:t,n});}
  const t=scaf([0,0,1]);out.push({pts:[[x0,y0,z1,0,0],[x1,y0,z1,t.w,0],[x1,y1,z1,t.w,t.h],[x0,y1,z1,0,t.h]],tex:t,n:[0,0,1]});
}

export interface Site{id:number;faces:Face[];texs:Tex[];x:number;y:number}
/** every building still under construction, as faces for this moment */
export function constructionSites():Site[]{
  const out:Site[]=[];
  for(const b of buildings()){if(isDone(b))continue;
    const e=editOf(b),rec=recordOf(e),F=full(rec,b.id),p=progress(b),ease=1-(1-p)*(1-p);
    const cz=F.zmin-.05+(F.zmax-F.zmin+.1)*ease,faces:Face[]=[];
    for(const f of F.faces){const c=clipBelow(f,cz);if(c)faces.push(c);}
    if(e.model===MODEL.HOUSE||e.model===MODEL.BARN||e.model===MODEL.LUMBER){
      // scaffold: corner poles a little above the work, and a walkway ring at the working height
      const x0=e.x0-.35,y0=e.y0-.35,x1=e.x1+.35,y1=e.y1+.35,top=Math.min(F.zmax,cz+1.4),ring=Math.max(F.zmin+.25,cz-.2),r=.07;
      for(const[x,y]of[[x0,y0],[x1,y0],[x1,y1],[x0,y1]])box(faces,x-r,y-r,x+r,y+r,F.zmin,top);
      if(p<.97){const w=.3;box(faces,x0,y0-w/2,x1,y0+w/2,ring-.06,ring);box(faces,x0,y1-w/2,x1,y1+w/2,ring-.06,ring);
        box(faces,x0-w/2,y0,x0+w/2,y1,ring-.06,ring);box(faces,x1-w/2,y0,x1+w/2,y1,ring-.06,ring);}
    }
    out.push({id:b.id,faces,texs:[...F.texs,...allScaffoldTextures()],x:(e.x0+e.x1)/2,y:(e.y0+e.y1)/2});
  }
  for(const id of cache.keys())if(!out.some(s=>s.id===id))cache.delete(id);
  return out;
}
