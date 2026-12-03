"""Settlement layouts (world/plan.ts) on two worlds, over every settlement within 2,000 units of the origin:
- no two buildings overlap (a church and its bell tower are one building)
- no building stands in water or on a street
- every village keeps at least 5 buildings; houses face a street (their long side along it)
usage: python3 tests/towns.py <html>"""
import sys, os
from playwright.sync_api import sync_playwright
HTML = sys.argv[1]; URL = "file://" + os.path.abspath(HTML)
CHECK = """()=>{const r=window.__realm,W=r.water,sets=r.settlements.near(-2000,-2000,2000,2000);
  const cs=h=>{const c=Math.cos(h.rot),s=Math.sin(h.rot),b=h.kind===4?h.a:h.b;return[[h.a,b],[-h.a,b],[-h.a,-b],[h.a,-b]].map(([u,v])=>[h.x+u*c-v*s,h.y+u*s+v*c]);};
  const ov=(A,B)=>{const ca=cs(A),cb=cs(B);for(const R of[A,B])for(const t of[R.rot,R.rot+Math.PI/2]){const ax=Math.cos(t),ay=Math.sin(t),pa=ca.map(p=>p[0]*ax+p[1]*ay),pb=cb.map(p=>p[0]*ax+p[1]*ay);if(Math.max(...pa)<=Math.min(...pb)||Math.max(...pb)<=Math.min(...pa))return false;}return true;};
  const near=(pts,x,y)=>{let d=1e9,ang=0;for(let i=0;i+3<pts.length;i+=2){const ax=pts[i],ay=pts[i+1],vx=pts[i+2]-ax,vy=pts[i+3]-ay,L2=vx*vx+vy*vy||1e-6,t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/L2)),q=Math.hypot(x-ax-vx*t,y-ay-vy*t);if(q<d){d=q;ang=Math.atan2(vy,vx);}}return[d,ang];};
  let n=0,villages=0,small=0,overlaps=0,wet=0,onStreet=0,facing=0,houses=0;
  for(const st of sets){const H=st.houses;n+=H.length;if(st.village){villages++;if(H.length<5)small++;}
    for(let i=0;i<H.length;i++){const h=H[i];for(let j=i+1;j<H.length;j++){const o=H[j];if(h.kind+o.kind===3&&h.kind*o.kind===2)continue;if(ov(h,o))overlaps++;}
      const g=W.waterAt(h.x,h.y,W.landHeight(h.x,h.y));if(g&&g.wet)wet++;
      let best=[1e9,0];for(const p of st.streets){const q=near(p,h.x,h.y);if(q[0]<best[0])best=q;}
      if(best[0]<1.5)onStreet++;
      if(st.village&&h.kind===0&&best[0]<12){houses++;const da=Math.abs(((h.rot-best[1])%Math.PI+Math.PI*1.5)%Math.PI-Math.PI/2);if(da>.35)facing++;}}}
  return{sets:sets.length,n,villages,small,overlaps,wet,onStreet,houses,facing};}"""
fails = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    for seed in [4038400, 7331]:
        pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{URL}#seed={seed}&cpu"); pg.wait_for_function("window.__realm", timeout=120000)
        r = pg.evaluate(CHECK)
        ok = r["sets"] > 8 and r["villages"] > 2 and r["small"] == 0 and r["overlaps"] == 0 and r["wet"] == 0 and r["onStreet"] == 0 and r["facing"] <= r["houses"] * .1 and not errs
        print(("ok   " if ok else "FAIL ") + f"seed {seed}: {r['sets']} settlements ({r['villages']} villages, {r['small']} too small), {r['n']} buildings: "
              f"{r['overlaps']} overlapping, {r['wet']} in water, {r['onStreet']} on a street; {r['facing']} of {r['houses']} street houses not facing it {errs[:1]}")
        if not ok: fails.append(seed)
        pg.close()
    b.close()
print("TOWNS OK" if not fails else "TOWNS FAILED"); sys.exit(1 if fails else 0)
