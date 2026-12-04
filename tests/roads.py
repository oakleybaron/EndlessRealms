"""Roads round water (world/roads.ts drawnNear): where a road's way crosses water too wide to bridge, it is drawn going
round it. Checked at crossings the network makes on two worlds (found by sampling its roads: near the start, and in
the showcase's lake country, app/showcase.ts), and at one fixed spot:
- wet: along every drawn road near the spot, no stretch of water longer than a bridge (sampled a unit at a time)
- same from anywhere: the drawn roads' points inside a small square are the same asked for that square or a big one
  around it (every chunk finds the same ways round)
- an anchor out on the water: the track from a farm whose anchor is in a river leads round to the farm
usage: python3 tests/roads.py <html>"""
import sys, os
from playwright.sync_api import sync_playwright
HTML = sys.argv[1]
# seed, where to look for crossings (None: the start), fixed spots (x, y): on 90210, a farm whose anchor is in a river
WORLDS = [("4038400", (-27700, 1200), []), ("90210", None, [(1892, -1382)])]
FIND = """([R,c])=>{const r=window.__realm,W=r.water,B=r.roads.MAX_BRIDGE,x0=c?c[0]:r.MC.x,y0=c?c[1]:r.MC.y,out=[];
  const wet=(px,py)=>{const h=r.height(px,py);if(h<0)return true;const w=W.waterAt(px,py,h);return!!(w&&w.wet);};
  for(const q of r.roads.network(x0-R,y0-R,x0+R,y0+R)){const p=q.pts;let run=0,sx=0,sy=0;
    for(let i=0;i+3<p.length&&out.length<4;i+=2){const L=Math.hypot(p[i+2]-p[i],p[i+3]-p[i+1]);
      for(let t=0;t<L;t+=1){const px=p[i]+(p[i+2]-p[i])*t/L,py=p[i+1]+(p[i+3]-p[i+1])*t/L;if(Math.abs(px-x0)>R||Math.abs(py-y0)>R){run=0;continue;}
        if(wet(px,py)){if(!run){sx=px;sy=py;}run++;}else{if(run>B+2&&run<300&&out.every(o=>Math.hypot(o[0]-sx,o[1]-sy)>200))out.push([Math.round(sx),Math.round(sy)]);run=0;}}}}
  return out;}"""
CHECK = """([x,y])=>{const r=window.__realm,R=r.roads,W=r.water,S=60,B=R.MAX_BRIDGE+1;
  const wet=(px,py)=>{const h=r.height(px,py);if(h<0)return true;const w=W.waterAt(px,py,h);return!!(w&&w.wet);};
  const near=R.drawn(x-S,y-S,x+S,y+S),runs=[];
  for(const q of near){const p=q.pts;let run=0,sx=0,sy=0;
    for(let i=0;i+3<p.length;i+=2){const L=Math.hypot(p[i+2]-p[i],p[i+3]-p[i+1]);
      for(let t=0;t<L;t+=1){const px=p[i]+(p[i+2]-p[i])*t/L,py=p[i+1]+(p[i+3]-p[i+1])*t/L;
        if(Math.abs(px-x)>S||Math.abs(py-y)>S){run=0;continue;}
        if(wet(px,py)){if(!run){sx=px;sy=py;}run++;}else{if(run>B)runs.push([Math.round(sx),Math.round(sy),run]);run=0;}}}}
  // the same points inside a small square, asked for it alone and for a big square around it
  // centred on the drawn road's point nearest the spot (a way round moves the road off the old crossing)
  let cx=x,cy=y,bd=1e9;for(const q of near)for(let i=0;i<q.pts.length;i+=2){const d=Math.hypot(q.pts[i]-x,q.pts[i+1]-y);if(d<bd){bd=d;cx=q.pts[i];cy=q.pts[i+1];}}
  x=cx;y=cy;const s=12,pick=list=>list.flatMap(q=>{const o=[];for(let i=0;i<q.pts.length;i+=2){const px=q.pts[i],py=q.pts[i+1];if(Math.abs(px-x)<s&&Math.abs(py-y)<s)o.push(px.toFixed(6)+','+py.toFixed(6));}return o;}).sort().join(' ');
  const small=pick(R.drawn(x-s,y-s,x+s,y+s)),big=pick(R.drawn(x-400,y-400,x+400,y+400));
  return{roads:near.length,runs,same:small===big,pts:small.split(' ').filter(Boolean).length};}"""
ok = True
def check(cond, msg):
    global ok
    print(("ok   " if cond else "FAIL ") + msg); ok = ok and bool(cond)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    for seed, centre, fixed in WORLDS:
        pg = b.new_page(viewport={"width": 640, "height": 400}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.add_init_script("window.__noAuto=true;")
        pg.goto("file://" + os.path.abspath(HTML) + f"#seed={seed}&cpu")
        pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=180000)
        pg.evaluate("window.__realm.setCruise(false)")
        found = [tuple(s) for s in pg.evaluate(FIND, [1800, centre])]
        check(len(found) > 0, f"seed {seed}: crossings of water too wide to bridge, round {centre or 'the start'}: {found}")
        for (x, y) in found + fixed:
            r = pg.evaluate(CHECK, [x, y])
            check(r["roads"] > 0 and not r["runs"], f"seed {seed} ({x}, {y}): {r['roads']} roads drawn, no water longer than a bridge on them {r['runs']}")
            check(r["same"] and r["pts"] > 0, f"seed {seed} ({x}, {y}): the same way round asked from a small square or a big one ({r['pts']} points)")
        check(not errs, f"no page errors {errs[:3]}")
        pg.close()
print("ROADS OK" if ok else "ROADS FAILED"); sys.exit(0 if ok else 1)
