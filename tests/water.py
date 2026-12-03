"""Water simulation checks (world/hydro.ts, world/water.ts), run in the page on two worlds:
- basins: no drainage basin is wider than the region margin (the reason regions need no stitching)
- seams: two neighbouring regions, worked out separately, agree cell for cell along their shared edge
- determinism: working a region out twice gives identical arrays
- rivers: the level never rises downstream along a piece; widths stay in range (pools widen them up to 35%)
- lakes: a broad shallow lake keeps no more than a pond; a deep one at most AMAX cells
- the big lake by the banner on 4038400 stays (option C), and queries find water there
- chunks by the banner: fresh water squares, no wall of water above the land beside it (a few at lake outlets),
  no trees or generated buildings in water; lily pads, reeds, cattails and stones present, none on buildings;
  generated buildings never overlap
- time: one region within BUDGET seconds (the page's main thread; workers do this in the game)
usage: python3 tests/water.py <html>"""
import sys, os
from playwright.sync_api import sync_playwright
HTML = sys.argv[1]; URL = "file://" + os.path.abspath(HTML); BUDGET = 8.0
COMMON = """const W=window.__realm.water,HY=W.HY;
const fnv=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let h=2166136261;for(let i=0;i<u.length;i++){h^=u[i];h=Math.imul(h,16777619)>>>0;}return h;};"""
BASINS = "()=>{" + COMMON + """
  const C=16,S=24576,N=S/C,NN=N*N,x0=-S/2,y0=-S/2,H=new Float32Array(NN);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++)H[j*N+i]=W.landHeight(x0+(i+.5)*C,y0+(j+.5)*C);
  // plain priority flood (no tie rules needed for a measurement), then the outlet of every cell
  const F=new Float32Array(NN),down=new Int32Array(NN).fill(-1),done=new Uint8Array(NN),seq=new Int32Array(NN),hk=new Float64Array(NN),hv=new Int32Array(NN);let hn=0,sn=0;
  const push=(v,k)=>{let i=hn++;while(i){const p=(i-1)>>1;if(hk[p]<=v)break;hk[i]=hk[p];hv[i]=hv[p];i=p;}hk[i]=v;hv[i]=k;};
  const pop=()=>{const k=hv[0],v=hk[--hn],x=hv[hn];let i=0;for(;;){const a=2*i+1;if(a>=hn)break;const b=a+1<hn&&hk[a+1]<hk[a]?a+1:a;if(hk[b]>=v)break;hk[i]=hk[b];hv[i]=hv[b];i=b;}hk[i]=v;hv[i]=x;return k;};
  for(let k=0;k<NN;k++){const i=k%N,j=(k/N)|0;if(H[k]<0||!i||!j||i===N-1||j===N-1){F[k]=Math.max(0,H[k]);done[k]=1;push(F[k],k);}}
  const DX=[1,-1,0,0,1,1,-1,-1],DY=[0,0,1,-1,1,-1,1,-1];
  while(hn){const k=pop();seq[sn++]=k;const i=k%N,j=(k/N)|0;for(let d=0;d<8;d++){const a=i+DX[d],b=j+DY[d];if(a<0||b<0||a>=N||b>=N)continue;const n=b*N+a;if(done[n])continue;done[n]=1;F[n]=Math.max(H[n],F[k]+1e-3);down[n]=k;push(F[n],n);}}
  const out=new Int32Array(NN);for(let s=0;s<NN;s++){const k=seq[s];out[k]=down[k]<0?k:out[down[k]];}
  const ext=new Map();for(let k=0;k<NN;k++){if(H[k]<0)continue;const o=out[k];if(H[o]>=0)continue;const i=k%N,j=(k/N)|0;let e=ext.get(o);if(!e)ext.set(o,e=[i,i,j,j]);
    e[0]=Math.min(e[0],i);e[1]=Math.max(e[1],i);e[2]=Math.min(e[2],j);e[3]=Math.max(e[3],j);}
  let span=0;for(const e of ext.values())span=Math.max(span,Math.max(e[1]-e[0],e[3]-e[2])*C);return{span,margin:HY.MARGIN};}"""
SEAMS = "()=>{" + COMMON + """
  const A=W.computeRegion(0,0,true),B=W.computeRegion(1,0,true),Cr=W.computeRegion(0,1,true),A2=W.computeRegion(0,0);
  const same=fnv(A.F)===fnv(A2.F)&&fnv(A.P)===fnv(A2.P)&&fnv(A.D)===fnv(A2.D);
  const NC=HY.CORE/HY.CELL;let n=0,diff=0,rivers=0;
  const gOf=(w,k)=>k<0?-1:((Math.floor(k/w.NW)+w.gj0)*1e6+(k%w.NW)+w.gi0);
  for(const[X,Y,horiz]of[[A,B,true],[A,Cr,false]]){const a=X.window,b=Y.window,border=NC/2;
    for(let t=-NC/2;t<NC/2;t++)for(let o=-32;o<32;o++){const gi=horiz?border+o:t,gj=horiz?t:border+o;
      const ka=(gj-a.gj0)*a.NW+gi-a.gi0,kb=(gj-b.gj0)*b.NW+gi-b.gi0;n++;if(a.acc[ka]>=HY.T)rivers++;
      if(a.F[ka]!==b.F[kb]||a.acc[ka]!==b.acc[kb]||gOf(a,a.down[ka])!==gOf(b,b.down[kb]))diff++;}}
  // rivers: levels fall (or hold) along every piece, widths in range
  let rise=0,badW=0;const P=A.P;for(let o=0;o<P.length;o+=14){if(P[o+5]>P[o+4]+1e-4)rise++;if(!(P[o+6]>.8&&P[o+6]<=12.2&&P[o+7]>.8&&P[o+7]<=12.2))badW++;}
  // lakes: depressions (raised cells) inside the core grid, measured as hydro.ts does
  const n2=A.n,F=A.F,H=A.H,comp=new Int32Array(n2*n2).fill(-1);let over=0,worst='';
  const lake=k=>F[k]>.05&&F[k]-H[k]>.25,raised=k=>F[k]>.05&&F[k]>H[k];
  for(let s=0;s<n2*n2;s++){if(comp[s]>=0||!lake(s))continue;const l=[s];comp[s]=1;let area=0,vol=0,edge=false;
    for(let q=0;q<l.length;q++){const k=l[q],i=k%n2,j=(k/n2)|0;if(!i||!j||i===n2-1||j===n2-1)edge=true;if(lake(k)){area++;vol+=F[k]-H[k];}
      for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){const a=i+di,b=j+dj;if(a<0||b<0||a>=n2||b>=n2)continue;const m=b*n2+a;if(comp[m]<0&&raised(m)){comp[m]=1;l.push(m);}}}
    if(edge)continue;const cap=vol/area>=HY.DEEP?HY.AMAX:HY.SHALLOW;if(area>cap){over++;worst=`${area} cells, mean depth ${(vol/area).toFixed(1)}`;}}
  return{ms:[A.ms,B.ms,Cr.ms,A2.ms],same,n,diff,rivers,pieces:P.length/14,rise,badW,over,worst};}"""
BIG_LAKE = "()=>{" + COMMON + """
  const x=69,y=59,w=W.waterAt(x,y,W.landHeight(x,y));let wet=0,lakeArea=0;
  for(let j=-240;j<=240;j+=4)for(let i=-240;i<=240;i+=4){const h=W.landHeight(x+i,y+j),q=W.waterAt(x+i,y+j,h);if(q&&q.wet&&q.speed===0&&Math.abs(q.wl-(w?w.wl:0))<.5)lakeArea+=16;}
  return{wet:!!(w&&w.wet),wl:w?w.wl:null,lakeArea,dist:W.waterDist(x,y)};}"""
CHUNKS = "()=>{" + COMMON + """
  // chunks around the banner on 4038400: fresh water squares, water standing above the dry land beside it (a "wall"
  // of water; tolerated at a few lake outlets), trees and generated buildings standing in water
  const r=window.__realm,C=[];for(let cy=-10;cy<=-4;cy++)for(let cx=-7;cx<=-1;cx++)C.push(r.gen(cx,cy));
  const at=new Map();for(const c of C)at.set(c.cx+','+c.cy,c);
  const cell=(x,y)=>{const c=at.get((x>>6)+','+(y>>6));return c?[c,((y&63)<<6)|(x&63)]:null;};
  let fresh=0,walls=0,trees=0,houses=0,beds=[0,0,0,0],lilies=0,plants=[0,0,0],plantsOnBuildings=0;
  for(const c of C){const P=c.plants;for(let i=0;i<P.length;i+=5){plants[P[i+4]>>2]++;const q=cell(Math.floor(P[i]),Math.floor(P[i+1]));if(q&&q[0].side[q[1]]>=8&&q[0].side[q[1]]<11)plantsOnBuildings++;}}
  for(const c of C)for(let k=0;k<4096;k++){if(c.side[k]!==11)continue;fresh++;beds[(c.wf[k]>>4)&3]++;if(c.wf[k]&128)lilies++;const x=c.cx*64+(k&63),y=c.cy*64+(k>>6),wl=c.gnd[k];
    for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const q=cell(x+dx,y+dy);if(!q)continue;const[d,j]=q;if(d.side[j]===11||d.top[j]<0||d.side[j]===2)continue;if(d.gnd[j]<wl-.3)walls++;}}
  const wetAt=(x,y)=>{const q=cell(Math.floor(x),Math.floor(y));return q&&q[0].side[q[1]]===11;};
  for(const c of C){const T=c.trees;for(let i=0;i<T.length;i+=7)if(wetAt(T[i],T[i+1]))trees++;const B=c.bld;for(let i=0;i<B.length;i+=11)if(B[i+8]<10&&wetAt(B[i],B[i+1]))houses++;} // (bridges and piers, kinds 10 and 11, stand over water)
  // generated buildings never overlap (a church and its bell tower are one building)
  const BL=[];for(const c of C){const B=c.bld;for(let i=0;i<B.length;i+=11)if(B[i+10]<2e6||true)BL.push({x:B[i],y:B[i+1],a:B[i+2],b:B[i+3],rot:B[i+4],kind:B[i+8]});}
  const cs=h=>{const c=Math.cos(h.rot),s=Math.sin(h.rot),b=h.kind===4?h.a:h.b;return[[h.a,b],[-h.a,b],[-h.a,-b],[h.a,-b]].map(([u,v])=>[h.x+u*c-v*s,h.y+u*s+v*c]);};
  const ov=(A,B)=>{const ca=cs(A),cb=cs(B);for(const R of[A,B])for(const t of[R.rot,R.rot+Math.PI/2]){const ax=Math.cos(t),ay=Math.sin(t),pa=ca.map(p=>p[0]*ax+p[1]*ay),pb=cb.map(p=>p[0]*ax+p[1]*ay);if(Math.max(...pa)<=Math.min(...pb)||Math.max(...pb)<=Math.min(...pa))return false;}return true;};
  let overlaps=0;for(let i=0;i<BL.length;i++)for(let j=i+1;j<BL.length;j++){const A=BL[i],B=BL[j];if(Math.hypot(A.x-B.x,A.y-B.y)>15||(A.kind+B.kind===3&&A.kind*B.kind===2))continue;if(ov(A,B))overlaps++;}
  return{fresh,walls,trees,houses,beds,lilies,plants,plantsOnBuildings,buildings:BL.length,overlaps};}"""
fails = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    for seed in [4038400, 7331]:
        pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{URL}#seed={seed}&cpu"); pg.wait_for_function("window.__realm", timeout=120000)
        def check(ok, msg):
            print(("ok   " if ok else "FAIL ") + f"seed {seed}: {msg}")
            if not ok: fails.append((seed, msg))
        r = pg.evaluate(BASINS)
        check(r["span"] <= r["margin"] - 256, f"widest drainage basin {r['span']} units (region margin {r['margin']})")
        r = pg.evaluate(SEAMS)
        check(r["diff"] == 0, f"seams: {r['diff']} of {r['n']} border cells differ between neighbouring regions ({r['rivers']} river cells there)")
        check(r["same"], "the same region twice gives identical arrays")
        check(r["rise"] == 0 and r["badW"] == 0 and r["pieces"] > 2000, f"{r['pieces']} river pieces: {r['rise']} with rising water, {r['badW']} with odd widths")
        check(r["over"] == 0, f"lakes over their cap: {r['over']} {r['worst']}")
        check(max(r["ms"]) < BUDGET * 1000, f"region times {r['ms']} ms (budget {BUDGET} s)")
        if seed == 4038400:
            r = pg.evaluate(CHUNKS)
            check(r["fresh"] > 500 and r["walls"] < 40 and r["trees"] == 0 and r["houses"] == 0,
                  f"chunks by the banner: {r['fresh']} fresh water squares (beds sand/gravel/cobbles/mud {r['beds']}), {r['walls']} water walls, {r['trees']} trees and {r['houses']} buildings in water")
            check(r["lilies"] > 0 and r["plants"][0] > 0 and r["plants"][1] > 0 and r["plants"][2] > 0 and r["plantsOnBuildings"] == 0,
                  f"life by the water: {r['lilies']} lily squares, reeds/cattails/stones {r['plants']}, {r['plantsOnBuildings']} on buildings")
            check(r["overlaps"] == 0, f"{r['buildings']} generated buildings by the banner, {r['overlaps']} overlapping (layouts: tests/towns.py)")
            r = pg.evaluate(BIG_LAKE)
            check(r["wet"] and r["lakeArea"] > 60000, f"the big lake stays: level {r['wl']}, about {r['lakeArea']} square units, water distance {r['dist']:.0f}")
        check(not errs, f"page errors {errs[:2]}")
        pg.close()
    b.close()
print("WATER OK" if not fails else "WATER FAILED"); sys.exit(1 if fails else 0)
