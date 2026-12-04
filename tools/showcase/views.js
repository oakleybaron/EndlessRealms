// Picks the showcase views (docs/ARCHITECTURE.md, Showcase): run by views.py in the game page; prints views.json.
([cx,cy,R])=>{const r=window.__realm,W=r.water,HY=W.HY,C=HY.CORE,ro=v=>Math.floor((v+C/2)/C),CS=64,out={};
const wetAt=(x,y)=>{const h=r.height(x,y);if(h<0)return 2;const w=W.waterAt(x,y,h);return w&&w.wet?1:0;};
// a dry spot on the shore: from (x,y) out along angle a until dry for 3 units
const shore=(x,y,a,more=2)=>{let dry=0;for(let s=0;s<300;s++){const px=x+Math.cos(a)*s,py=y+Math.sin(a)*s;if(wetAt(px,py))dry=0;else if(++dry>=3)return[px+Math.cos(a)*more,py+Math.sin(a)*more];}return null;};
const facing=(fx,fy,tx,ty)=>+Math.atan2(ty-fy,tx-fx).toFixed(3);
// water from the regions
const falls=[],rapids=[],mouths=[],lakes=[];
for(let ry=ro(cy-R);ry<=ro(cy+R);ry++)for(let rx=ro(cx-R);rx<=ro(cx+R);rx++){const g=W.computeRegion(rx,ry),P=g.P,PS=14;
  for(let o=0;o<P.length;o+=PS){const x=(P[o]+P[o+2])/2,y=(P[o+1]+P[o+3])/2;if(Math.abs(x-cx)>R||Math.abs(y-cy)>R)continue;
    const fdx=P[o+10],fdy=P[o+11];
    if(P[o+12]>0)falls.push({x,y,w:P[o+6],fdx,fdy});else if(P[o+8]>.3&&P[o+6]>2)rapids.push({x,y,w:P[o+6],fdx,fdy,foam:P[o+8]});
    if(P[o+5]<=.05&&P[o+4]>.05&&P[o+6]>3)mouths.push({x:P[o+2],y:P[o+3],w:P[o+6]});}
  const n=g.n,F=g.F,H=g.H,seen=new Uint8Array(n*n),isL=k=>F[k]>.05&&F[k]-H[k]>.25;
  for(let k=0;k<n*n;k++){if(seen[k]||!isL(k))continue;const st=[k];seen[k]=1;let cnt=0,sx=0,sy=0,x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
    while(st.length){const q=st.pop(),i=q%n,j=(q/n)|0;cnt++;const wx=g.x0+(i+.5)*HY.CELL,wy=g.y0+(j+.5)*HY.CELL;sx+=wx;sy+=wy;x0=Math.min(x0,wx);x1=Math.max(x1,wx);y0=Math.min(y0,wy);y1=Math.max(y1,wy);
      for(const[di,dj]of[[1,0],[-1,0],[0,1],[0,-1]]){const a=i+di,c=j+dj;if(a<0||c<0||a>=n||c>=n)continue;const m=c*n+a;if(!seen[m]&&isL(m)){seen[m]=1;st.push(m);}}}
    const mx=sx/cnt,my=sy/cnt;if(Math.abs(mx-cx)>R||Math.abs(my-cy)>R||cnt<6)continue;lakes.push({x:mx,y:my,cells:cnt,x0,x1,y0,y1});}}
lakes.sort((a,b)=>b.cells-a.cells);
out.counts={falls:falls.length,rapids:rapids.length,mouths:mouths.length,lakes:lakes.length};
// small lakes: reeds and lilies, from their chunks
const small=lakes.filter(l=>l.cells>=20&&l.cells<500).slice(0,14),ponds=[];
for(const l of small){let reeds=0,lily=0,rx=0,ry=0,lx=0,ly=0;const RP=[],LP=[];
  for(let cyy=Math.floor((l.y0-8)/CS);cyy<=Math.floor((l.y1+8)/CS);cyy++)for(let cxx=Math.floor((l.x0-8)/CS);cxx<=Math.floor((l.x1+8)/CS);cxx++){const c=r.gen(cxx,cyy);
    const pl=c.plants;for(let i=0;i<pl.length;i+=5){if(((pl[i+4]/4)|0)<2){reeds++;rx+=pl[i];ry+=pl[i+1];RP.push([pl[i],pl[i+1]]);}}
    for(let k=0;k<CS*CS;k++)if(c.side[k]===11&&(c.wf[k]&128)){lily++;lx+=cxx*CS+(k%CS)+.5;ly+=cyy*CS+((k/CS)|0)+.5;LP.push([cxx*CS+(k%CS)+.5,cyy*CS+((k/CS)|0)+.5]);}}
  // the densest clump of reeds, and of lily pads (most others within 6 units)
  const dense=(P)=>{let best=null,bn=0;for(let i=0;i<P.length;i+=Math.max(1,(P.length/400)|0)){let k=0;for(const q of P)if(Math.abs(q[0]-P[i][0])<6&&Math.abs(q[1]-P[i][1])<6)k++;if(k>bn){bn=k;best=P[i];}}return best;};
  const rcl=dense(RP),lcl=dense(LP);
  ponds.push({x:Math.round(l.x),y:Math.round(l.y),cells:l.cells,reeds,lily,rc:rcl,lc:lcl});}
out.ponds=ponds;
const best=(arr,k)=>arr.slice().sort((a,b)=>b[k]-a[k])[0];
const reedy=best(ponds,'reeds'),lilyp=best(ponds.filter(p=>p!==reedy),'lily');
const fpvAt=(name,tx,ty,pitch,note)=>{for(let k=0;k<12;k++){const a=k*Math.PI/6,s=shore(tx,ty,a,1.5);if(s){out[name]={mode:'fpv',x:+s[0].toFixed(1),y:+s[1].toFixed(1),a:facing(s[0],s[1],tx,ty),pitch,note};return;}}};
if(reedy&&reedy.rc){fpvAt('reedy',reedy.rc[0],reedy.rc[1],-.12);out.reedsClose={mode:'close',x:Math.round(reedy.rc[0]),y:Math.round(reedy.rc[1]),a:.35,d:20};}
if(lilyp&&lilyp.lc)fpvAt('lily',lilyp.lc[0],lilyp.lc[1],-.18);
// rapids: beside the widest, facing it; waterfall: wading downstream of a wide one, facing up it
const rp=rapids.filter(q=>!falls.some(f=>Math.hypot(f.x-q.x,f.y-q.y)<35)).sort((a,b)=>b.w*(1+b.foam)-a.w*(1+a.foam))[0];if(rp){const nx=-rp.fdy,ny=rp.fdx,s=shore(rp.x,rp.y,Math.atan2(ny,nx),1);if(s)out.rapids={mode:'fpv',x:+s[0].toFixed(1),y:+s[1].toFixed(1),a:facing(s[0],s[1],rp.x,rp.y),pitch:-.1};out.rapidsClose={mode:'close',x:Math.round(rp.x),y:Math.round(rp.y),a:.35,d:28};}
const fl=falls.sort((a,b)=>b.w-a.w);out.fallList=fl.slice(0,6).map(f=>[Math.round(f.x),Math.round(f.y),+f.w.toFixed(1)]);
if(fl[0]){const f=fl[0],L=Math.hypot(f.fdx,f.fdy)||1,dx=f.fdx/L,dy=f.fdy/L;out.waterfall={mode:'fpv',x:+(f.x+dx*14).toFixed(1),y:+(f.y+dy*14).toFixed(1),a:+Math.atan2(-dy,-dx).toFixed(3),pitch:.25};
  // the place with the most falls close together, from above
  let bc=null,bn=0;for(const g of fl){const k=fl.filter(h=>Math.hypot(h.x-g.x,h.y-g.y)<40).length;if(k>bn){bn=k;bc=g;}}out.fallsClose={mode:'close',x:Math.round(bc.x),y:Math.round(bc.y),a:.5,d:22,falls:bn};}
const mo=mouths.sort((a,b)=>b.w-a.w)[0];if(mo)out.mouth={mode:'close',x:Math.round(mo.x),y:Math.round(mo.y),a:.35,d:26};
out.bigLake=lakes[0]?{mode:'map',x:Math.round(lakes[0].x),y:Math.round(lakes[0].y),a:.35,zoom:2,cells:lakes[0].cells}:null;
out.lakeList=lakes.slice(0,8).map(l=>[Math.round(l.x),Math.round(l.y),l.cells]);
// settlements
const sets=r.settlements.near(cx-R,cy-R,cx+R,cy+R),by=t=>sets.filter(s=>s.tier===t).sort((a,b)=>Math.hypot(a.x-cx,a.y-cy)-Math.hypot(b.x-cx,b.y-cy));
const town=by('town').filter(s=>s.houses.some(h=>h.kind===11))[0]||by('town')[0];
if(town){out.town={mode:'close',x:Math.round(town.x),y:Math.round(town.y),a:.35,d:120,n:town.n};const sq=town.square||town;out.market={mode:'close',x:Math.round(sq.x),y:Math.round(sq.y),a:.9,d:40};
  const front=(h,dist)=>{const fx=-Math.sin(h.rot),fy=Math.cos(h.rot),px=h.x+fx*dist,py=h.y+fy*dist;return{mode:'fpv',x:+px.toFixed(1),y:+py.toFixed(1),a:facing(px,py,h.x,h.y),pitch:-.05};};
  const inn=town.houses.find(h=>h.role==='inn');if(inn)out.inn=front(inn,12);
  const forge=town.houses.find(h=>h.kind===9);if(forge)out.forge=front(forge,9);
  const pier=town.houses.find(h=>h.kind===11);if(pier)out.pier={mode:'close',x:Math.round(pier.x),y:Math.round(pier.y),a:.35,d:36};}
const vil=by('village').filter(s=>Math.hypot(s.x-cx,s.y-cy)>700).sort((a,b)=>b.n-a.n)[0]||by('village')[0];
if(vil){out.village={mode:'close',x:Math.round(vil.x),y:Math.round(vil.y),a:.35,d:70,n:vil.n};const sq=vil.square||vil;out.vsquare={mode:'close',x:Math.round(sq.x),y:Math.round(sq.y),a:.9,d:44};
  out.villagers={mode:'fpv',x:+(sq.x+10).toFixed(1),y:+(sq.y+6).toFixed(1),a:facing(sq.x+10,sq.y+6,sq.x,sq.y),pitch:-.05};out.villagersClose={mode:'close',x:Math.round(sq.x),y:Math.round(sq.y),a:.9,d:60};}
const ham=by('hamlet').filter(s=>s.n>=6)[0];if(ham)out.hamlet={mode:'close',x:Math.round(ham.x),y:Math.round(ham.y),a:.4,d:55,n:ham.n};
const farm=by('farm').filter(s=>s.n>=3)[0];if(farm)out.farm={mode:'close',x:Math.round(farm.x),y:Math.round(farm.y),a:.6,d:42};
// roads: a lane ending on another lane; a track over a stream (a short wet stretch)
const roads=r.roads.drawn(cx-R,cy-R,cx+R,cy+R),lanes=roads.filter(q=>q.cls===1),tracks=roads.filter(q=>q.cls===0);
const near=(q,x,y)=>{const p=q.pts;let d=1e9;for(let i=0;i+3<p.length;i+=2){const ax=p[i],ay=p[i+1],vx=p[i+2]-ax,vy=p[i+3]-ay,L2=vx*vx+vy*vy||1e-9,t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/L2));d=Math.min(d,Math.hypot(x-ax-vx*t,y-ay-vy*t));}return d;};
search:for(const a of lanes){const p=a.pts;for(const e of[[p[0],p[1]],[p[p.length-2],p[p.length-1]]])for(const b2 of lanes){if(b2===a)continue;if(near(b2,e[0],e[1])<1.5){out.lanes={mode:'close',x:Math.round(e[0]),y:Math.round(e[1]),a:.35,d:40};break search;}}}
trk:for(const q of tracks){const p=q.pts;let run=0,sx=0,sy=0;for(let i=0;i+3<p.length;i+=2){const L=Math.hypot(p[i+2]-p[i],p[i+3]-p[i+1]);for(let t=0;t<L;t+=1){const x=p[i]+(p[i+2]-p[i])*t/L,y=p[i+1]+(p[i+3]-p[i+1])*t/L;
  if(wetAt(x,y)===1){if(!run){sx=x;sy=y;}run++;}else{if(run>=3&&run<=20){out.track={mode:'close',x:Math.round(sx),y:Math.round(sy),a:.35,d:34};break trk;}run=0;}}}}
return out;}
