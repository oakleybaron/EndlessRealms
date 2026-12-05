"""Settlement layouts (world/plan.ts) on two worlds, over every settlement within 3,000 units of the start (the
showcase: 2,600 of the Elamark capital, app/showcase.ts):
- no two buildings overlap (a church and its bell tower are one building)
- no building stands in water, and no eave reaches the drawn edge of a road, street or spur (roadsNear: what
  chunks paint, within ROAD_HALF of a line plus half a square's diagonal)
- sizes are proportionate (world/settlements.ts TIERS): villages keep 18+ houses, a church with its bell tower and a smithy,
  hamlets 4+ with no church; buildings of neighbouring settlements never meet
- houses face a street or road (long side along it, door towards it)
- their people (world/people.ts) never stand in a building or in water, and nearly every house has someone
- towns: 80+ houses, a church with its tower, an inn, market stalls, forges
- cities (world/city.ts): 200+ houses, a keep (in a castle or bailey), two or more gatehouses, a church with its tower
  (the cathedral in a capital or a religious city), walls and wall
  towers; a city's stonework may meet (wall pieces, towers and gatehouses join), a gatehouse stands over its road
  and people walk through it
- the showcase's townsfolk never stand or walk in a hedge or through the clutter of the yards (a well, hay at a barn)
usage: python3 tests/towns.py <html> [showcase]"""
import sys, os
from playwright.sync_api import sync_playwright
HTML = sys.argv[1]; URL = "file://" + os.path.abspath(HTML)
CHECK = """([R,cx,cy])=>{const r=window.__realm,W=r.water;if(cx===null){cx=r.MC.x;cy=r.MC.y;}const sets=r.settlements.near(cx-R,cy-R,cx+R,cy+R),PAINT=1.6+.71,EAVE=.35;
  const cs=h=>{const c=Math.cos(h.rot),s=Math.sin(h.rot),b=h.kind===4?h.a:h.b;return[[h.a,b],[-h.a,b],[-h.a,-b],[h.a,-b]].map(([u,v])=>[h.x+u*c-v*s,h.y+u*s+v*c]);};
  const ov=(A,B)=>{const ca=cs(A),cb=cs(B);for(const R of[A,B])for(const t of[R.rot,R.rot+Math.PI/2]){const ax=Math.cos(t),ay=Math.sin(t),pa=ca.map(p=>p[0]*ax+p[1]*ay),pb=cb.map(p=>p[0]*ax+p[1]*ay);if(Math.max(...pa)<=Math.min(...pb)||Math.max(...pb)<=Math.min(...pa))return false;}return true;};
  // nearest point of road segments [ax,ay,bx,by,...]: [distance, segment angle, x, y]
  const near=(sg,x,y)=>{let d=1e9,r=[1e9,0,0,0];for(let i=0;i<sg.length;i+=4){const ax=sg[i],ay=sg[i+1],vx=sg[i+2]-ax,vy=sg[i+3]-ay,L2=vx*vx+vy*vy||1e-6,t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/L2)),px=ax+vx*t,py=ay+vy*t,q=Math.hypot(x-px,y-py);if(q<d){d=q;r=[q,Math.atan2(vy,vx),px,py];}}return r;};
  // points round the eaves, a unit apart
  const rim=h=>{const c=Math.cos(h.rot),s=Math.sin(h.rot),A=h.a+EAVE,B=(h.kind===4?h.a:h.b)+EAVE,o=[];
    if(h.kind===13){for(let k=0;k<24;k++)o.push([h.x+Math.cos(k/24*6.283)*A,h.y+Math.sin(k/24*6.283)*A]);return o;} // a round wall tower
    for(const[u0,v0,u1,v1]of[[-A,-B,A,-B],[A,-B,A,B],[A,B,-A,B],[-A,B,-A,-B]]){const n=Math.ceil(Math.hypot(u1-u0,v1-v0));for(let i=0;i<n;i++){const u=u0+(u1-u0)*i/n,v=v0+(v1-v0)*i/n;o.push([h.x+u*c-v*s,h.y+u*s+v*c]);}}return o;};
  let n=0,villages=0,small=0,overlaps=0,wet=0,onRoad=0,facing=0,door=0,houses=0,spurs=0,worst=99,cross=0;const tiers={};
  for(let i=0;i<sets.length;i++)for(let j=i+1;j<sets.length;j++)for(const a of sets[i].houses)for(const b of sets[j].houses)if(ov(a,b))cross++;
  for(const st of sets){const H=st.houses,M=st.rf+12,sg=r.settlements.roads(st.x-M,st.y-M,st.x+M,st.y+M),nh=H.filter(h=>h.kind===0).length;n+=H.length;if(st.spur)spurs++;tiers[st.tier]=(tiers[st.tier]||0)+1;
    if(st.tier==='village'){villages++;if(nh<18||!H.some(h=>h.kind===1)||!H.some(h=>h.kind===2)||!H.some(h=>h.role==='smithy'))small++;}
    if(st.tier==='hamlet'&&(nh<4||H.some(h=>h.kind===1)))small++;
    if(st.tier==='city'&&(nh<200||!H.some(h=>h.kind===15)||H.filter(h=>h.kind===14).length<3||!H.some(h=>h.kind===1&&(h.role==='cathedral')===(st.city.kinds.includes('cathedral')))||!H.some(h=>h.kind===12)||!H.some(h=>h.kind===13)))small++;
    if(st.tier==='town'&&(nh<80||!H.some(h=>h.kind===1)||!H.some(h=>h.kind===2)||!H.some(h=>h.role==='inn')||!H.some(h=>h.kind===8)||!H.some(h=>h.kind===9)))small++;
    for(let i=0;i<H.length;i++){const h=H[i];for(let j=i+1;j<H.length;j++){const o=H[j];if(h.kind+o.kind===3&&h.kind*o.kind===2)continue;if(h.kind>=12&&o.kind>=12)continue;if(ov(h,o))overlaps++;}
      if(h.kind===11||h.kind===14)continue; // a pier stands in the water at the end of its path, a gatehouse over its road
      const g=W.waterAt(h.x,h.y,W.landHeight(h.x,h.y));if(g&&g.wet)wet++;
      let e=99;for(const[px,py]of rim(h))e=Math.min(e,near(sg,px,py)[0]);worst=Math.min(worst,e);if(e<PAINT)onRoad++;
      const q=near(sg,h.x,h.y);
      if(st.village&&h.kind===0&&!h.role&&q[0]<12){houses++;const da=Math.abs(((h.rot-q[1])%Math.PI+Math.PI*1.5)%Math.PI-Math.PI/2);if(da>.35)facing++;
        // the door faces the street the house was planned on (by a crossing another may be nearer)
        const own=st.fronts&&h.on!==undefined?near((f=>{const o=[];for(let i=0;i+3<f.length;i+=2)o.push(f[i],f[i+1],f[i+2],f[i+3]);return o;})(st.fronts[h.on]),h.x,h.y):q;
        if((own[2]-h.x)*-Math.sin(h.rot)+(own[3]-h.y)*Math.cos(h.rot)<0)door++;}}}
  // people: sampled through twenty minutes of their loops
  const G=new Map(),gk=(x,y)=>Math.floor(x/8)*100003+Math.floor(y/8);for(const st of sets)for(const b of st.houses){if(b.kind===14)continue;const k=gk(b.x,b.y);if(!G.has(k))G.set(k,[]);G.get(k).push(b);}
  const inAny=(x,y)=>{for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)for(const b of G.get(gk(x+i*8,y+j*8))??[])if(Math.abs(b.x-x)<6&&Math.abs(b.y-y)<6&&inB(b,x,y))return true;return false;},inB=(b,x,y)=>{const c=Math.cos(b.rot),s=Math.sin(b.rot),u=(x-b.x)*c+(y-b.y)*s,v=-(x-b.x)*s+(y-b.y)*c;return Math.abs(u)<b.a&&Math.abs(v)<(b.kind===4?b.a:b.b);};
  let people=0,homes=0,pin=0,pwet=0,seen=0;
  for(const st of sets){const P=r.people.puppetsOf(st);people+=P.length;homes+=st.houses.filter(h=>h.kind===0).length;
    for(const p of P)for(let t=0;t<1200;t+=13){const q=r.people.poseAt(p,t);if(!q)continue;seen++;if(inAny(q.x,q.y))pin++;const g=W.waterAt(q.x,q.y,W.landHeight(q.x,q.y));if(g&&g.wet||W.landHeight(q.x,q.y)<0)pwet++;}}
  return{sets:sets.length,n,villages,small,overlaps,wet,onRoad,worst:+worst.toFixed(2),houses,facing,door,spurs,cross,tiers,people,homes,pin,pwet,seen};}"""
# every settlement but the city (its fields are few and its people many): its hedge squares as drawn, its clutter, and
# its people sampled every few seconds through twenty-five minutes
KEEP_OFF = """([R,cx,cy])=>{const r=window.__realm,sets=r.settlements.near(cx-R,cy-R,cx+R,cy+R).filter(s=>s.tier!=='city'),WIDE={well:1,cart:1.3,trough:.8,bench:.7,hay:.75,woodpile:.75};
  let seen=0,hedge=0,clutter=0;const kinds={};
  for(const st of sets){const M=st.rf+16,hs=new Set();
    for(let j=Math.floor((st.y-M)/64);j<=Math.floor((st.y+M)/64);j++)for(let k=Math.floor((st.x-M)/64);k<=Math.floor((st.x+M)/64);k++){const c=r.gen(k,j);for(let i=0;i<c.hedge.length;i+=4)hs.add(Math.floor(c.hedge[i])+','+Math.floor(c.hedge[i+1]));}
    const Y=r.adventure.yardOf(st);
    for(const p of r.people.puppetsOf(st))for(let t=0;t<1500;t+=3){const q=r.people.poseAt(p,t);if(!q)continue;seen++;
      if(hs.has(Math.floor(q.x)+','+Math.floor(q.y)))hedge++;
      for(const y of Y)if(Math.hypot(q.x-y.x,q.y-y.y)<(WIDE[y.kind]??.5)*.8){clutter++;kinds[y.kind]=(kinds[y.kind]||0)+1;break;}}}
  return{sets:sets.length,seen,hedge,clutter,kinds};}"""
fails = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    # the showcase has one fixed world, with towns: look further out, and insist on a town
    SHOW = len(sys.argv) > 2 and sys.argv[2] == "showcase"
    for seed in ([4038400] if SHOW else [4038400, 7331]):
        pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{URL}#seed={seed}&cpu"); pg.wait_for_function("window.__realm", timeout=120000)
        r = pg.evaluate(CHECK, [2600, -30048, 2208] if SHOW else [3000, None, None])
        ok = ((not SHOW or r["tiers"].get("town", 0) >= 2) and r["sets"] > 8 and r["villages"] >= 1 and r["spurs"] > 2 and r["small"] == 0 and r["overlaps"] == 0 and r["cross"] == 0 and r["wet"] == 0
              and r["onRoad"] == 0 and r["facing"] <= r["houses"] * .1 and r["door"] == 0
              and r["people"] >= r["homes"] * .9 and r["pin"] == 0 and r["pwet"] == 0 and not errs)
        print(("ok   " if ok else "FAIL ") + f"seed {seed}: {r['sets']} settlements {r['tiers']} ({r['small']} short of their tier), {r['n']} buildings, {r['cross']} meeting a neighbour's: "
              f"{r['overlaps']} overlapping, {r['wet']} in water, {r['onRoad']} with eaves over a road (nearest {r['worst']}); "
              f"{r['facing']} of {r['houses']} street houses not along it, {r['door']} with the door away from it; {r['spurs']} spurs; "
              f"{r['people']} people for {r['homes']} homes, {r['pin']} of {r['seen']} sightings in a building, {r['pwet']} in water {errs[:1]}")
        if not ok: fails.append(seed)
        if SHOW:  # the showcase's townsfolk keep off the hedges drawn (world/chunkgen.ts) and the yards' clutter (world/yards.ts)
            k = pg.evaluate(KEEP_OFF, [2600, -30048, 2208])
            ok = k["seen"] > 20000 and k["hedge"] == 0 and k["clutter"] == 0
            print(("ok   " if ok else "FAIL ") + f"showcase: townsfolk of {k['sets']} places keep off hedges ({k['hedge']}) and clutter ({k['clutter']} {k['kinds']}) in {k['seen']} sightings")
            if not ok: fails.append(seed)
        pg.close()
    b.close()
print("TOWNS OK" if not fails else "TOWNS FAILED"); sys.exit(1 if fails else 0)
