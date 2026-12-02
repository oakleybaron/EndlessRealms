// world/settlements.ts — Villages, farms, cabins and the roads that join neighbouring settlements.
import {TAU,clamp} from '../core/math';
import {h32,vn} from '../core/noise';
import {gMM,gPM,gRV,height,tempAt} from './terrain';

const SG=250,SETS=new Map();
function settlement(gx,gy){
  const key=gx*100003+gy;if(SETS.has(key))return SETS.get(key);
  let st=null;
  if(h32(gx,gy,31)<.66){
    const x=(gx+.2+.6*h32(gx,gy,32))*SG,y=(gy+.2+.6*h32(gx,gy,33))*SG,h=height(x,y);
    if(h>1.6&&h<19&&gMM<.12&&gPM<.3&&!gRV){
      const sl=Math.abs(height(x+14,y)-h)+Math.abs(height(x,y+14)-h)+Math.abs(height(x-14,y)-h)+Math.abs(height(x,y-14)-h);
      if(sl<10){
        const big=h32(gx,gy,34),village=big>.62,n=village?8+((big*97)|0)%8:2+((big*53)|0)%3;
        st={x,y,h,a:h32(gx,gy,35)*Math.PI,n,village,rf:village?58+h32(gx,gy,36)*18:36+h32(gx,gy,36)*18,rc:village?24:9,id:(gx*7919+gy*104729)|0,houses:[]};
        const ca=Math.cos(st.a),sa=Math.sin(st.a),cold=tempAt(x,y)-h/230<.3;
        const roofs=village?[0xa84a32,0xb65a38,0x9c4430,0xa85a3c,0x7c5a3e,0x5b5e68]:[0xb08f52,0xb08f52,0x9a4e36,0x7c5a3e],walls=[0xdcd5c2,0xdcd5c2,0xe9e5da,0xb7a07c,0xa3a096];
        for(let k=0;k<n;k++){
          const q=h32(k,st.id,40),side=k&1?1:-1,along=(Math.floor(k/2)-(n-1)/4)*9+(q-.5)*3,off=side*(5.5+h32(k,st.id,41)*2.5);
          const lx=along,ly=off+(village?0:(q-.5)*10);
          const hx=x+lx*ca-ly*sa,hy=y+lx*sa+ly*ca;
          st.houses.push({x:hx,y:hy,a:2.4+q*1.6,b:1.7+h32(k,st.id,42)*.8,rot:st.a+(h32(k,st.id,43)<.25?Math.PI/2:0),roof:roofs[(h32(k,st.id,44)*roofs.length)|0],wall:walls[(h32(k,st.id,45)*walls.length)|0],h:Math.max(1,height(hx,hy)),kind:0});
        }
        if(village){st.houses.push({x:x-sa*0,y:y,a:4.6,b:2.4,rot:st.a+Math.PI/2,roof:0x5b5e68,wall:0x9d9a90,h:h,kind:1});
          st.houses.push({x:x+Math.cos(st.a+Math.PI/2)*4.8,y:y+Math.sin(st.a+Math.PI/2)*4.8,a:1.6,b:1.6,rot:st.a,roof:0x5b5e68,wall:0x9d9a90,h:h,kind:2});}
        if(!village){ // a barn beside the farmhouse
          const bx=x+ca*14-sa*(h32(gx,gy,37)<.5?9:-9),by=y+sa*14+ca*(h32(gx,gy,37)<.5?9:-9),bh=height(bx,by);
          if(bh>1)st.houses.push({x:bx,y:by,a:4.3,b:2.9,rot:st.a,roof:h32(gx,gy,38)<.5?0xb08f52:0x7c5a3e,wall:h32(gx,gy,39)<.6?0x8a4a32:0x9a7a52,h:bh,kind:3});}
        if(village||h32(gx,gy,40)<.5){ // a windmill out among the fields
          for(let tries=0;tries<6;tries++){const an=h32(gx,gy,41+tries)*TAU,rr=st.rf*(.55+.2*h32(gx,gy,48+tries)),wx=x+Math.cos(an)*rr,wy=y+Math.sin(an)*rr,wh=height(wx,wy);
            if(wh>1.2&&!gRV&&gMM<.2){st.houses.push({x:wx,y:wy,a:2,b:2,rot:h32(gx,gy,47)*TAU,roof:h32(gx,gy,46)<.5?0xb08f52:0x6e5440,wall:h32(gx,gy,45)<.7?0xe6e0d0:0xa3a096,h:wh,kind:4});break;}}}
        if(cold)for(const hs of st.houses)hs.snow=1;
      }
    }
  }
  SETS.set(key,st);return st;
}
export const CG=340,CABS=new Map();
export function cabin(gx,gy){const key=gx*100003+gy;if(CABS.has(key))return CABS.get(key);let c=null;
  if(h32(gx,gy,51)<.45){const x=(gx+.2+.6*h32(gx,gy,52))*CG,y=(gy+.2+.6*h32(gx,gy,53))*CG,h=height(x,y);
    if(h>24&&h<50&&gMM>.2){const sl=Math.abs(height(x+5,y)-h)+Math.abs(height(x,y+5)-h);if(sl<4)c={x,y,h,a:2.6,b:2,rot:h32(gx,gy,54)*Math.PI,roof:0x8a6a48,wall:0x9a7652,kind:0,snow:tempAt(x,y)-h/230<.3?1:0};}}
  CABS.set(key,c);return c;}
export function nearSettlements(x0,y0,x1,y1){const out=[];for(let gy=Math.floor((y0-110)/SG);gy<=Math.floor((y1+110)/SG);gy++)for(let gx=Math.floor((x0-110)/SG);gx<=Math.floor((x1+110)/SG);gx++){const st=settlement(gx,gy);if(st&&st.x+st.rf+8>x0&&st.x-st.rf-8<x1&&st.y+st.rf+8>y0&&st.y-st.rf-8<y1)out.push(st);}return out;}
export function settledAt(list,x,y){for(const st of list){const d=Math.hypot(x-st.x,y-st.y);if(d<st.rc)return[2,st];if(d<st.rf*(.82+.36*vn(x*.03+st.id%97,y*.03)))return[1,st];}return null;}
const ROADS=new Map();
function roadBetween(A,B){
  const key=A.id<B.id?A.id+'_'+B.id:B.id+'_'+A.id;if(ROADS.has(key))return ROADS.get(key);
  const dx=B.x-A.x,dy=B.y-A.y,L=Math.hypot(dx,dy),nx=-dy/L,ny=dx/L,amp=L*.13,sd=(A.id^B.id)&1023,pts=[];
  const NS=Math.max(16,Math.round(L/14));for(let i=0;i<=NS;i++){const t=i/NS,o=((vn(sd+t*2.6,sd*.37)-.5)*2*amp+(vn(sd*.11,t*7.3)-.5)*8)*Math.sin(Math.PI*t);pts.push(A.x+dx*t+nx*o,A.y+dy*t+ny*o);}
  ROADS.set(key,pts);return pts;}
const NEIGH=new Map();
function nearest2(gx,gy){const key=gx*100003+gy;if(NEIGH.has(key))return NEIGH.get(key);const A=settlement(gx,gy),c=[];
  if(A)for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){if(!i&&!j)continue;const B=settlement(gx+i,gy+j);if(!B)continue;const d=Math.hypot(B.x-A.x,B.y-A.y);if(d<950)c.push([d,gx+i,gy+j]);}
  c.sort((a,b)=>a[0]-b[0]);const r=c.slice(0,2);NEIGH.set(key,r);return r;}
export function roadsNear(x0,y0,x1,y1){
  const out=[],M=950,seen=new Set();
  for(let gy=Math.floor((y0-M)/SG);gy<=Math.floor((y1+M)/SG);gy++)for(let gx=Math.floor((x0-M)/SG);gx<=Math.floor((x1+M)/SG);gx++){
    const A=settlement(gx,gy);if(!A)continue;
    for(const[,bx,by]of nearest2(gx,gy)){const B=settlement(bx,by),key=A.id<B.id?A.id+'_'+B.id:B.id+'_'+A.id;if(seen.has(key))continue;seen.add(key);
      const L=Math.hypot(B.x-A.x,B.y-A.y);
      if(Math.min(A.x,B.x)-L*.2>x1||Math.max(A.x,B.x)+L*.2<x0||Math.min(A.y,B.y)-L*.2>y1||Math.max(A.y,B.y)+L*.2<y0)continue;
      const pts=roadBetween(A,B);for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],bx2=pts[i+2],by2=pts[i+3];
        if(Math.max(ax,bx2)+3<x0||Math.min(ax,bx2)-3>x1||Math.max(ay,by2)+3<y0||Math.min(ay,by2)-3>y1)continue;out.push(ax,ay,bx2,by2);}}}
  return out;}
export function roadDist(seg,x,y){let best=99;for(let i=0;i<seg.length;i+=4){const ax=seg[i],ay=seg[i+1],vx=seg[i+2]-ax,vy=seg[i+3]-ay,L2=vx*vx+vy*vy||1,t=clamp(((x-ax)*vx+(y-ay)*vy)/L2,0,1),d=Math.hypot(x-ax-vx*t,y-ay-vy*t);if(d<best)best=d;}return best;}
export function findSet(wantVillage,from){for(let r=0;r<40;r++)for(let gy=-r;gy<=r;gy++)for(let gx=-r;gx<=r;gx++){if(Math.max(Math.abs(gx),Math.abs(gy))!==r)continue;const st=settlement(gx+from,gy);if(st&&st.village===wantVillage)return[st.x,st.y,st.n];}return null;}
