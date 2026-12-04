// Run: npx esbuild tools/roads-proto.ts --bundle --platform=node --outfile=/tmp/rp.js --define:__SHOWCASE__=false --define:__CITIES__=false --define:__ADVENTURE__=false && mkdir -p out/roads && node /tmp/rp.js X0 Y0 ABC
// Road network prototypes on one patch of a round world: today's roads (A), roads that prefer roads (B), and a
// Physarum (Tero) network (C). Writes terrain.png and nets.json for the comparison page.
import {initWorld} from '../src/world/generator';
import {height,tempAt,moistAt} from '../src/world/terrain';
import {waterAt} from '../src/world/water';
import {nearSettlements,roadsNear,ROUTE} from '../src/world/settlements';
import * as fs from 'fs';import * as zlib from 'zlib';
const seed=4038400;initWorld(seed,'globe');
const X0=+(process.argv[2]||8000),Y0=+(process.argv[3]||8000),S=4000,M=700,PX=5,N=S/PX;const only=process.argv[4]||'ABC';
const t0=Date.now(),log=(...a:any[])=>console.log(((Date.now()-t0)/1000).toFixed(1)+'s',...a);
// ── terrain picture
const mix=(a:number,b:number,t:number)=>{const r=(a>>16)*(1-t)+(b>>16)*t,g=(a>>8&255)*(1-t)+(b>>8&255)*t,bl=(a&255)*(1-t)+(b&255)*t;return(r<<16)|(g<<8)|bl;};
if(!fs.existsSync(`out/roads/terrain_${X0}_${Y0}.png`)){
const hs=new Float32Array((N+1)*(N+1)),px=Buffer.alloc(N*N*3);
for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){const x=X0+i*PX,y=Y0+j*PX;let h=height(x,y);if(h>=0){const w=waterAt(x,y,h);if(w){h=w.wet?-.01-w.wl*0:w.ground;if(w.wet)h=-1e-3-(w.wl+100);}}hs[j*(N+1)+i]=h;}
log('heights');
for(let j=0;j<N;j++)for(let i=0;i<N;i++){const x=X0+i*PX+PX/2,y=Y0+j*PX+PX/2;let h=hs[j*(N+1)+i],c;
  if(h<-100){c=0x5b93ad;} // river or lake
  else if(h<0){const d=Math.min(1,-h/30);c=mix(0x5f9fb8,0x24557a,Math.sqrt(d));}
  else{const t=tempAt(x,y)-h/230,m=moistAt(x,y);
    if(t<.3)c=mix(0xeef0ee,0xd5dade,Math.min(1,h/80));else if(h<1.6)c=0xddcc98;else if(h>45)c=mix(0x8c8577,0xa7a296,Math.min(1,(h-45)/50));
    else if(m>.53)c=0x4d7a45;else if(m>.44)c=0x87a95c;else c=t>.62?0xc8b47e:0xa9ae72;
    const hx=hs[j*(N+1)+i+1],hy=hs[(j+1)*(N+1)+i],sh=Math.max(-.4,Math.min(.4,((h-Math.max(0,hx))+(h-Math.max(0,hy)))*.05));c=sh>0?mix(c,0xffffff,sh):mix(c,0x10202a,-sh);}
  const k=(j*N+i)*3;px[k]=c>>16;px[k+1]=c>>8&255;px[k+2]=c&255;}
const raw=Buffer.alloc((N*3+1)*N);for(let j=0;j<N;j++){raw[j*(N*3+1)]=0;px.copy(raw,j*(N*3+1)+1,j*N*3,(j+1)*N*3);}
const crc=(b:Buffer)=>{let c=~0;for(const v of b){c^=v;for(let k=0;k<8;k++)c=(c>>>1)^(0xedb88320&-(c&1));}return~c>>>0;};
const chunk=(t:string,d:Buffer)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]),c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
const ih=Buffer.alloc(13);ih.writeUInt32BE(N,0);ih.writeUInt32BE(N,4);ih[8]=8;ih[9]=2;
fs.writeFileSync(`out/roads/terrain_${X0}_${Y0}.png`,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]));
log('terrain picture');}
// ── settlements (with a margin, so roads leaving the patch have somewhere to go)
const sets=nearSettlements(X0-M,Y0-M,X0+S+M,Y0+S+M).filter((s:any)=>s.x>X0-M&&s.x<X0+S+M&&s.y>Y0-M&&s.y<Y0+S+M);
const RANK:any={farm:0,hamlet:1,village:2,town:3};
log('settlements',sets.length,sets.map((s:any)=>s.tier).join(','));
const out:any={x0:X0,y0:Y0,size:S,px:PX,seed,sets:sets.map((s:any)=>({x:s.x,y:s.y,tier:s.tier,r:s.rf,houses:s.houses.map((h:any)=>[+(h.x).toFixed(1),+(h.y).toFixed(1),+(h.a).toFixed(2),+(h.b).toFixed(2),+(h.rot).toFixed(3),h.kind]),streets:s.streets.map((l:number[])=>l.map(v=>+v.toFixed(1)))})),nets:{}};
// ── a grid over patch + margin for routing and for measuring networks
const G=8,GX0=X0-M,GY0=Y0-M,GW=Math.ceil((S+2*M)/G)+1,GN=GW*GW;
const H=new Float32Array(GN);for(let k=0;k<GN;k++)H[k]=height(GX0+(k%GW)*G,GY0+((k/GW)|0)*G);
log('routing grid');
const cellOf=(x:number,y:number)=>Math.max(0,Math.min(GW-1,Math.round((y-GY0)/G)))*GW+Math.max(0,Math.min(GW-1,Math.round((x-GX0)/G)));
const{CLIMB,STEEP,STEEP_K,HIGH,HIGH_K}=ROUTE;
const stepCost=(i:number,j:number,d:number)=>{const sl=Math.abs(H[j]-H[i])/d;return d*(1+CLIMB*sl+STEEP_K*Math.max(0,sl-STEEP)+HIGH_K*Math.max(0,H[j]-HIGH));};
/** cheapest way from a cell to any goal cell over land: costs as the game's roads, with cells already on a road
 *  costing `reuse` of that (B); returns the cells walked */
function search(start:number,goal:(k:number)=>boolean,heur:(k:number)=>number,onRoad:Uint8Array|null,reuse:number,maxCost=Infinity){
  const g=new Float32Array(GN).fill(Infinity),from=new Int32Array(GN).fill(-1),hk:number[]=[],hf:number[]=[];
  const push=(i:number,f:number)=>{hk.push(i);hf.push(f);let c=hk.length-1;while(c){const p=(c-1)>>1;if(hf[p]<=hf[c])break;[hk[p],hk[c]]=[hk[c],hk[p]];[hf[p],hf[c]]=[hf[c],hf[p]];c=p;}};
  const pop=()=>{const t=hk[0],l=hk.pop()!,lf=hf.pop()!;if(hk.length){hk[0]=l;hf[0]=lf;let c=0;for(;;){const a=2*c+1,b=a+1;let q=c;if(a<hk.length&&hf[a]<hf[q])q=a;if(b<hk.length&&hf[b]<hf[q])q=b;if(q===c)break;[hk[q],hk[c]]=[hk[c],hk[q]];[hf[q],hf[c]]=[hf[c],hf[q]];c=q;}}return t;};
  g[start]=0;push(start,heur(start));
  while(hk.length){const i=pop();if(goal(i)){const cells=[];for(let c=i;c>=0;c=from[c])cells.push(c);return cells.reverse();}
    const ix=i%GW,iy=(i/GW)|0,gi=g[i];if(gi>maxCost)break;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const jx=ix+dx,jy=iy+dy;if(jx<0||jy<0||jx>=GW||jy>=GW)continue;const j=jy*GW+jx;
      if(H[j]<.2&&!goal(j))continue;const d=(dx&&dy?1.4142:1)*G;let c=stepCost(i,j,d);if(onRoad&&onRoad[j]&&onRoad[i])c*=reuse;
      const n=gi+c;if(n<g[j]){g[j]=n;from[j]=i;push(j,n+heur(j));}}}
  return null;}
const toPts=(cells:number[])=>{let p:number[]=[];for(const c of cells)p.push(GX0+(c%GW)*G,GY0+((c/GW)|0)*G);
  for(let it=0;it<2;it++){const o=[p[0],p[1]];for(let i=0;i+3<p.length;i+=2){const ax=p[i],ay=p[i+1],bx=p[i+2],by=p[i+3];o.push(ax*.75+bx*.25,ay*.75+by*.25,ax*.25+bx*.75,ay*.25+by*.75);}o.push(p[p.length-2],p[p.length-1]);p=o;}return p;};
/** marks a polyline's cells on a grid (8-connected), for measuring */
function stamp(grid:Uint8Array,pts:number[],v=1){for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],bx=pts[i+2],by=pts[i+3],n=Math.max(1,Math.ceil(Math.hypot(bx-ax,by-ay)/(G*.5)));
  for(let s=0;s<=n;s++){const k=cellOf(ax+(bx-ax)*s/n,ay+(by-ay)*s/n);grid[k]=Math.max(grid[k],v);}}}
/** network figures: length inside the patch, and for neighbouring settlements the way along the roads against
 *  the straight line (or not joined at all) */
function measure(lines:{w:number,pts:number[]}[]){
  // streets count for getting about (every variant has them); length and climbing are the network's own
  const R=new Uint8Array(GN);for(const l of lines)stamp(R,l.pts);for(const st of sets)for(const l of st.streets)stamp(R,l);
  let len=0;for(const l of lines)for(let i=0;i+3<l.pts.length;i+=2){const ax=l.pts[i],ay=l.pts[i+1],bx=l.pts[i+2],by=l.pts[i+3],mx=(ax+bx)/2,my=(ay+by)/2;if(mx>=X0&&mx<X0+S&&my>=Y0&&my<Y0+S)len+=Math.hypot(bx-ax,by-ay);}
  let climb=0;for(const l of lines)for(let i=0;i+3<l.pts.length;i+=2){const mx=(l.pts[i]+l.pts[i+2])/2,my=(l.pts[i+1]+l.pts[i+3])/2;if(mx>=X0&&mx<X0+S&&my>=Y0&&my<Y0+S)climb+=Math.max(0,Math.abs(height(l.pts[i+2],l.pts[i+3])-height(l.pts[i],l.pts[i+1]))-.05);}
  // the way between settlements within 1.2 km along road squares (or straight across a settlement's own ground)
  const inner=sets.filter((s:any)=>s.x>X0&&s.x<X0+S&&s.y>Y0&&s.y<Y0+S),pairs:number[]=[];let unjoined=0;
  for(let a=0;a<inner.length;a++){const A=inner[a];const ra=new Set<number>();
    for(let b=a+1;b<inner.length;b++){const B=inner[b],dd=Math.hypot(A.x-B.x,A.y-B.y);if(dd>1200||dd<1)continue;
      const near=(s:any,k:number)=>Math.hypot(GX0+(k%GW)*G-s.x,GY0+((k/GW)|0)*G-s.y)<Math.max(30,s.rf*.6);
      const dist=roadDist(R,A,B,near,dd);if(dist===null)unjoined++;else pairs.push(dist/dd);}void ra;}
  pairs.sort((x,y)=>x-y);
  return{km:+(len/1000).toFixed(1),climb:Math.round(climb),detour:pairs.length?+(pairs[pairs.length>>1]).toFixed(2):null,unjoined,pairs:pairs.length+unjoined};}
/** shortest way from settlement A to B over road squares (Dijkstra, 8-connected) */
function roadDist(R:Uint8Array,A:any,B:any,nearB:(s:any,k:number)=>boolean,dd:number){
  const g=new Float32Array(GN).fill(Infinity),q:number[]=[],qf:number[]=[];const okCell=(k:number,s:any)=>R[k]||Math.hypot(GX0+(k%GW)*G-s.x,GY0+((k/GW)|0)*G-s.y)<Math.max(30,s.rf*.6);
  const push=(i:number,f:number)=>{q.push(i);qf.push(f);let c=q.length-1;while(c){const p=(c-1)>>1;if(qf[p]<=qf[c])break;[q[p],q[c]]=[q[c],q[p]];[qf[p],qf[c]]=[qf[c],qf[p]];c=p;}};
  const pop=()=>{const t=q[0],l=q.pop()!,lf=qf.pop()!;if(q.length){q[0]=l;qf[0]=lf;let c=0;for(;;){const a=2*c+1,b=a+1;let m=c;if(a<q.length&&qf[a]<qf[m])m=a;if(b<q.length&&qf[b]<qf[m])m=b;if(m===c)break;[q[m],q[c]]=[q[c],q[m]];[qf[m],qf[c]]=[qf[c],qf[m]];c=m;}}return t;};
  const s0=cellOf(A.x,A.y);g[s0]=0;push(s0,0);
  while(q.length){const i=pop(),gi=g[i];if(gi>dd*4)return null;if(nearB(B,i)&&gi>0)return gi;const ix=i%GW,iy=(i/GW)|0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const jx=ix+dx,jy=iy+dy;if(jx<0||jy<0||jx>=GW||jy>=GW)continue;const j=jy*GW+jx;
      if(!(okCell(j,A)||okCell(j,B)))continue;const n=gi+(dx&&dy?1.4142:1)*G;if(n<g[j]){g[j]=n;push(j,n);}}}
  return null;}
const heurTo=(x:number,y:number)=>(k:number)=>Math.hypot(GX0+(k%GW)*G-x,GY0+((k/GW)|0)*G-y);

// ── A: today's roads (between anchors, and the spurs in)
if(only.includes('A')){
  const segs=roadsNear(X0-M,Y0-M,X0+S+M,Y0+S+M);
  // roadsNear returns the streets too: keep the pieces that aren't on a street
  const onStreet=(x:number,y:number)=>sets.some((st:any)=>Math.hypot(st.x-x,st.y-y)<st.ext+5&&st.streets.some((l:number[])=>{for(let i=0;i+3<l.length;i+=2){const ax=l[i],ay=l[i+1],vx=l[i+2]-ax,vy=l[i+3]-ay,L2=vx*vx+vy*vy||1e-9,t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/L2));if(Math.hypot(x-ax-vx*t,y-ay-vy*t)<.6)return true;}return false;}));
  const lines:{w:number,pts:number[]}[]=[];for(let i=0;i<segs.length;i+=4)if(!onStreet((segs[i]+segs[i+2])/2,(segs[i+1]+segs[i+3])/2))lines.push({w:2,pts:[segs[i],segs[i+1],segs[i+2],segs[i+3]]});
  out.nets.A={lines:mergeSegs(lines),stats:measure(lines)};log('A',out.nets.A.stats);}
/** joins touching two-point segments into polylines (for drawing) */
function mergeSegs(l:{w:number,pts:number[]}[]){const res:{w:number,pts:number[]}[]=[];let cur:number[]|null=null;
  for(const s of l){const p=s.pts;if(cur&&Math.hypot(cur[cur.length-2]-p[0],cur[cur.length-1]-p[1])<.01){cur.push(p[2],p[3]);}else{if(cur)res.push({w:2,pts:cur});cur=[...p];}}if(cur)res.push({w:2,pts:cur});return res;}

// ── B: roads prefer roads. Main roads between towns and villages, most important first; each later road may run
// along earlier ones at a fraction of the cost (so it joins and branches); hamlets take a lane to the nearest road;
// farms a track
if(only.includes('B')){
  const R=new Uint8Array(GN),lines:{w:number,pts:number[],kind:string}[]=[],REUSE=.5;
  const major=sets.filter((s:any)=>RANK[s.tier]>=2),links:[number,any,any][]=[],seen=new Set<string>();
  for(const a of major){const near=major.filter((b:any)=>b!==a).map((b:any)=>[Math.hypot(a.x-b.x,a.y-b.y),b] as [number,any]).filter(p=>p[0]<1800).sort((p,q)=>p[0]-q[0]).slice(0,2);
    for(const[d,b]of near){const k=[sets.indexOf(a),sets.indexOf(b)].sort().join('_');if(seen.has(k))continue;seen.add(k);links.push([d,a,b]);}}
  links.sort((p,q)=>(RANK[q[1].tier]+RANK[q[2].tier])-(RANK[p[1].tier]+RANK[p[2].tier])||p[0]-q[0]);
  for(const[,a,b]of links){const cells=search(cellOf(a.x,a.y),k=>k===cellOf(b.x,b.y),heurTo(b.x,b.y),R,REUSE);if(!cells)continue;
    const fresh=splitFresh(cells,R);for(const f of fresh)lines.push({w:3,pts:toPts(f),kind:'main'});for(const c of cells)R[c]=2;}
  log('B main',lines.length);
  // a settlement with no main road near: lanes to the nearest road (or the nearest bigger place)
  const minor=sets.filter((s:any)=>RANK[s.tier]<2).sort((p:any,q:any)=>RANK[q.tier]-RANK[p.tier]);
  for(const s of minor){const lane=RANK[s.tier]===1,reach=lane?1100:650;
    let cells=search(cellOf(s.x,s.y),k=>R[k]>0,()=>0,R,.6,reach*1.6);
    if(!cells){const t=sets.filter((o:any)=>o!==s&&RANK[o.tier]>=RANK[s.tier]).sort((p:any,q:any)=>Math.hypot(p.x-s.x,p.y-s.y)-Math.hypot(q.x-s.x,q.y-s.y))[0];
      if(t&&Math.hypot(t.x-s.x,t.y-s.y)<reach*1.4)cells=search(cellOf(s.x,s.y),k=>k===cellOf(t.x,t.y),heurTo(t.x,t.y),R,.6);}
    if(!cells)continue;for(const f of splitFresh(cells,R))lines.push({w:lane?2:1.2,pts:toPts(f),kind:lane?'lane':'track'});for(const c of cells)if(!R[c])R[c]=1;}
  // where the way round by road is much longer than the way across, people cut a lane (nearest pairs first)
  const pairs:[number,any,any][]=[];for(let a=0;a<sets.length;a++)for(let b2=a+1;b2<sets.length;b2++){const A=sets[a],B=sets[b2],d=Math.hypot(A.x-B.x,A.y-B.y);if(d<900&&RANK[A.tier]+RANK[B.tier]>=1)pairs.push([d,A,B]);}
  pairs.sort((p,q)=>p[0]-q[0]);let cut=0;
  for(const[d,A,B]of pairs){const near=(s:any,k:number)=>Math.hypot(GX0+(k%GW)*G-s.x,GY0+((k/GW)|0)*G-s.y)<Math.max(30,s.rf*.6);
    const via=roadDist(R,A,B,near,d);if(via!==null&&via<d*1.9)continue;
    const cells=search(cellOf(A.x,A.y),k=>k===cellOf(B.x,B.y),heurTo(B.x,B.y),R,.6,d*3);if(!cells)continue;
    for(const f of splitFresh(cells,R))lines.push({w:2,pts:toPts(f),kind:'lane'});for(const c of cells)if(!R[c])R[c]=1;cut++;}
  log('B lanes for the long way round',cut);
  out.nets.B={lines,stats:measure(lines)};log('B',out.nets.B.stats);}
/** the stretches of a walked path that aren't already road (the rest runs along an existing road) */
function splitFresh(cells:number[],R:Uint8Array){const out:number[][]=[];let cur:number[]=[];
  for(let i=0;i<cells.length;i++){const c=cells[i];if(R[c]){if(cur.length){cur.push(c);if(cur.length>1)out.push(cur);cur=[];}else if(i+1<cells.length&&!R[cells[i+1]])cur=[c];}else cur.push(c);}
  if(cur.length>1)out.push(cur);return out;}

// ── C: Physarum (Tero et al. 2010): tubes between grid nodes thicken with the flow through them and wither without
// it; flow is driven from one settlement to the others in turn, so the tubes that serve many journeys survive
if(only.includes('C')){
  const CG=28,CW=Math.ceil((S+2*M)/CG)+1,CN=CW*CW,CH=new Float32Array(CN),NX=new Float32Array(CN),NY=new Float32Array(CN);
  const jit=(k:number,s:number)=>{let h=Math.imul(k^0x9e3779b9,2654435761)^s;h=Math.imul(h^(h>>>15),2246822519);h^=h>>>13;return((h>>>0)/4294967296-.5)*.72;};
  for(let k=0;k<CN;k++){NX[k]=GX0+((k%CW)+jit(k,1))*CG;NY[k]=GY0+(((k/CW)|0)+jit(k,2))*CG;CH[k]=height(NX[k],NY[k]);}
  // edges: right, down, down-right, down-left
  const EA:number[]=[],EB:number[]=[],EL:number[]=[];
  for(let k=0;k<CN;k++){const x=k%CW,y=(k/CW)|0;if(CH[k]<.2)continue;for(const[dx,dy]of[[1,0],[0,1],[1,1],[-1,1]]){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=CW||ny>=CW)continue;const j=ny*CW+nx;if(CH[j]<.2)continue;
    const d=Math.hypot(NX[j]-NX[k],NY[j]-NY[k]),sl=Math.abs(CH[j]-CH[k])/d,c=d*(1+CLIMB*sl+STEEP_K*Math.max(0,sl-STEEP)+HIGH_K*Math.max(0,Math.max(CH[j],CH[k])-HIGH));EA.push(k);EB.push(j);EL.push(c/CG);}}
  const NE=EA.length,D=new Float32Array(NE).fill(1),Q=new Float32Array(NE);
  const food=sets.map((s:any)=>{let best=-1,bd=1e9;const cx=Math.round((s.x-GX0)/CG),cy=Math.round((s.y-GY0)/CG);
    for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){const x=cx+dx,y=cy+dy;if(x<0||y<0||x>=CW||y>=CW)continue;const k=y*CW+x;if(CH[k]<.2)continue;const d=(NX[k]-s.x)**2+(NY[k]-s.y)**2;if(d<bd){bd=d;best=k;}}
    return{k:best,w:[1,1.4,2,3][RANK[s.tier]]};}).filter((f:any)=>f.k>=0);
  log('C grid',CW+'²','edges',NE,'food',food.length);
  const p=new Float64Array(CN),b=new Float64Array(CN),r=new Float64Array(CN),z=new Float64Array(CN),Ap=new Float64Array(CN),dg=new Float64Array(CN),act=new Uint8Array(CN);
  for(let e=0;e<NE;e++){act[EA[e]]=1;act[EB[e]]=1;}
  const C=new Float64Array(NE);
  const mul=(x:Float64Array,y:Float64Array)=>{y.fill(0);for(let e=0;e<NE;e++){const a=EA[e],c=EB[e],v=C[e]*(x[a]-x[c]);y[a]+=v;y[c]-=v;}};
  const ITER=+(process.argv[5]||420),I0=+(process.argv[6]||8),MU=+(process.argv[7]||1.8),DT=.3;
  for(let it=0;it<ITER;it++){
    for(let e=0;e<NE;e++)C[e]=D[e]/EL[e];
    dg.fill(0);for(let e=0;e<NE;e++){dg[EA[e]]+=C[e];dg[EB[e]]+=C[e];}
    // one settlement (bigger ones more often) feeds the rest, in proportion to their size
    let tw=0;for(const f of food)tw+=f.w;let pick=((it*0.618033988)%1)*tw,src=food[0];for(const f of food){pick-=f.w;if(pick<=0){src=f;break;}}
    b.fill(0);const sw=tw-src.w;for(const f of food){if(f===src)continue;b[f.k]-=I0*f.w/sw;}b[src.k]+=I0;
    // solve L p = b (conjugate gradients, Jacobi-preconditioned, from last time's pressures)
    mul(p,Ap);let rz=0;for(let k=0;k<CN;k++){r[k]=act[k]?b[k]-Ap[k]:0;z[k]=dg[k]>0?r[k]/dg[k]:0;rz+=r[k]*z[k];}
    const dir=z.slice();
    let bb=0;for(let k=0;k<CN;k++)bb+=b[k]*b[k];
    for(let ci=0;ci<70;ci++){mul(dir,Ap);let pAp=0;for(let k=0;k<CN;k++)pAp+=dir[k]*Ap[k];if(pAp<=0)break;const al=rz/pAp;let rr=0,rz2=0;
      for(let k=0;k<CN;k++){p[k]+=al*dir[k];r[k]-=al*Ap[k];rr+=r[k]*r[k];z[k]=dg[k]>0?r[k]/dg[k]:0;rz2+=r[k]*z[k];}
      if(rr<1e-7*bb)break;const be=rz2/rz;rz=rz2;for(let k=0;k<CN;k++)dir[k]=z[k]+be*dir[k];}
    for(let e=0;e<NE;e++){const q=Math.abs(C[e]*(p[EA[e]]-p[EB[e]]));Q[e]=q;const f=Math.pow(q,MU)/(1+Math.pow(q,MU));D[e]+=DT*(f-D[e]);}
    if(it%40===0)log('C it',it);}
  // the surviving tubes: chains between junctions, smoothed like the other roads
  let mx=0;for(let e=0;e<NE;e++)mx=Math.max(mx,D[e]);const keep:number[]=[];for(let e=0;e<NE;e++)if(D[e]>mx*+(process.argv[8]||.04))keep.push(e);
  const adj=new Map<number,number[]>();for(const e of keep){for(const[a,c]of[[EA[e],EB[e]],[EB[e],EA[e]]]){let l=adj.get(a);if(!l)adj.set(a,l=[]);l.push(c);}}
  const eD=new Map<string,number>();for(const e of keep)eD.set(Math.min(EA[e],EB[e])+'_'+Math.max(EA[e],EB[e]),D[e]);
  const used=new Set<string>(),lines:{w:number,pts:number[]}[]=[];
  const key=(a:number,c:number)=>Math.min(a,c)+'_'+Math.max(a,c),pt=(k:number)=>[NX[k],NY[k]];
  for(const[a,l]of adj)if(l.length!==2)for(const n0 of l){if(used.has(key(a,n0)))continue;let prev=a,cur=n0,chain=[a,n0],dsum=eD.get(key(a,n0))!;used.add(key(a,n0));
    while((adj.get(cur)||[]).length===2){const nx=adj.get(cur)!.find(v=>v!==prev)!;if(used.has(key(cur,nx)))break;used.add(key(cur,nx));dsum+=eD.get(key(cur,nx))!;chain.push(nx);prev=cur;cur=nx;}
    let pts:number[]=[];for(const k of chain)pts.push(...pt(k));
    for(let i2=0;i2<2;i2++){const o=[pts[0],pts[1]];for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],bx=pts[i+2],by=pts[i+3];o.push(ax*.75+bx*.25,ay*.75+by*.25,ax*.25+bx*.75,ay*.25+by*.75);}o.push(pts[pts.length-2],pts[pts.length-1]);pts=o;}
    const dm=dsum/(chain.length-1)/mx;lines.push({w:dm>.45?3:dm>.18?2:1.2,pts});}
  out.nets.C={lines,stats:measure(lines)};log('C',out.nets.C.stats,'tubes kept',keep.length);}
const old=fs.existsSync(`out/roads/nets_${X0}_${Y0}.json`)?JSON.parse(fs.readFileSync(`out/roads/nets_${X0}_${Y0}.json`,'utf8')):null;
if(old)out.nets={...old.nets,...out.nets};
fs.writeFileSync(`out/roads/nets_${X0}_${Y0}.json`,JSON.stringify(out,(k,v)=>typeof v==='number'?(Math.abs(v)>50?Math.round(v*10)/10:Math.round(v*1000)/1000):v));
log('done');
