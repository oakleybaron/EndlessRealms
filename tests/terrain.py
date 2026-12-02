"""Terrain sanity: no sudden steps. Samples a 4000x4000 area of two worlds and counts places where neighbouring
squares differ by more than 6 units outside mountains (mm > .3) and mesas/terraces (pm > .3, sheer by design).
A few isolated spots are tolerated (LIMIT per world); a regression shows up as dozens.
usage: python3 tests/terrain.py <html>"""
import sys, os
from playwright.sync_api import sync_playwright
HTML = sys.argv[1]; URL = "file://" + os.path.abspath(HTML); LIMIT = 8
SCAN = """()=>{const r=window.__realm;let n=0,steps=0;const ex=[];for(let y=-2000;y<2000;y+=7)for(let x=-2000;x<2000;x+=7){const q=r.probe(x,y);if(q.h<0||q.mm>.3||q.pm>.3)continue;n++;
  const h1=r.height(x+1,y),h2=r.height(x,y+1);if(Math.abs(h1-q.h)>6||Math.abs(h2-q.h)>6){steps++;if(ex.length<5)ex.push([x,y]);}}return{n,steps,ex}}"""
fails = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    for seed in [4038400, 7331]:
        pg = b.new_page(); pg.goto(f"{URL}#seed={seed}&cpu"); pg.wait_for_function("window.__realm", timeout=120000)
        r = pg.evaluate(SCAN); ok = r["steps"] <= LIMIT
        print(("ok   " if ok else "FAIL ") + f"seed {seed}: {r['steps']} sudden steps in {r['n']} samples {r['ex']}")
        if not ok: fails.append(seed)
        pg.close()
    b.close()
print("TERRAIN OK" if not fails else "TERRAIN FAILED"); sys.exit(1 if fails else 0)
