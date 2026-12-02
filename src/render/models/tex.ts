// render/models/tex.ts — tiny procedural pixel-art textures (ABGR pixels, 0 = transparent).
import {abgr} from '../../core/color';
export interface Tex { w:number; h:number; px:Uint32Array }
export interface Face { pts:number[][]; tex:Tex; n:number[]; dbl?:number }
/** f returns 0xRRGGBB, or a negative number for a transparent pixel */
export function mkTex(w:number,h:number,f:(x:number,y:number)=>number):Tex{
  const px=new Uint32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const c=f(x,y);px[y*w+x]=c<0?0:abgr(c);}return{w,h,px};
}
/** an axis-aligned box's four sides and top as textured faces (uv in texels of tex) */
export function boxFaces(out:Face[],x0:number,y0:number,x1:number,y1:number,z0:number,z1:number,tex:Tex,top?:Tex){
  const c=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  for(let i=0;i<4;i++){const A=c[i],B=c[(i+1)%4],L=Math.hypot(B[0]-A[0],B[1]-A[1]),nx=(B[1]-A[1])/L,ny=-(B[0]-A[0])/L;
    out.push({pts:[[A[0],A[1],z1,0,0],[B[0],B[1],z1,tex.w,0],[B[0],B[1],z0,tex.w,tex.h],[A[0],A[1],z0,0,tex.h]],tex,n:[nx,ny,0]});}
  const t=top||tex;out.push({pts:[[x0,y0,z1,0,0],[x1,y0,z1,t.w,0],[x1,y1,z1,t.w,t.h],[x0,y1,z1,0,t.h]],tex:t,n:[0,0,1]});
}
