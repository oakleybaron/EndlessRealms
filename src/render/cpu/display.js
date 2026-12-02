// render/cpu/display.js — Canvas, low-res framebuffer and the pixel scale (zoom) for both views.
import {app} from '../../app/state';
import {clamp} from '../../core/math';

// ════════════════ shared canvas
export const view=document.getElementById('view'),vctx=view.getContext('2d');
export const buf=document.createElement('canvas'),bctx=buf.getContext('2d');
export let DPR=1,S=3,W=2,H=2,img=null,img32=null,wmask=new Uint8Array(1),wl=new Int32Array(1),zb=new Float32Array(1);
function alloc(s){S=s;W=Math.ceil(view.width/S);H=Math.ceil(view.height/S);buf.width=W;buf.height=H;img=bctx.createImageData(W,H);img32=new Uint32Array(img.data.buffer);wmask=new Uint8Array(W*H);wl=new Int32Array(W);zb=new Float32Array(W*H);}
export function resize(){
  DPR=Math.min(window.devicePixelRatio||1,3);
  view.width=Math.max(2,Math.round(innerWidth*DPR));view.height=Math.max(2,Math.round(innerHeight*DPR));
  const sh=Math.min(view.width,view.height);
  scale.min=Math.max(1,Math.ceil(Math.sqrt(view.width*view.height/(330000*scale.perf))));scale.max=Math.max(scale.min+2,Math.round(sh/110));
  if(!scale.zoom)scale.zoom=scale.min;scale.zoom=clamp(scale.zoom,scale.min,scale.max);
  if(app.mode==='map')alloc(clamp(Math.round(scale.zoom),scale.min,scale.max));
  else alloc(Math.max(1,Math.ceil(Math.sqrt(view.width*view.height/((touchy?195000:150000)*scale.perf)))));
}
export const touchy=matchMedia('(pointer:coarse)').matches;

export const scale={zoom:0,min:2,max:12,perf:1};
export function applyZoom(){if(app.mode!=='map')return;const s=clamp(Math.round(scale.zoom),scale.min,scale.max);if(s!==S)alloc(s);}
export function zoomStep(d){scale.zoom=clamp(d>0?Math.max(scale.zoom*1.25,S+1):Math.min(scale.zoom/1.25,S-1),scale.min,scale.max);applyZoom();}
