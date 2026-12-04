"""Renders a list of showcase views ([[name, view], ...] JSON) to check them.
usage: python3 tools/showcase/render.py dist/index.html <seed> <list.json> <outdir>"""
import sys, os, json
from playwright.sync_api import sync_playwright
HTML, SEED, LIST, OUT = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
views = json.load(open(LIST)); os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader"])
    pg = b.new_page(viewport={"width": 640, "height": 400}); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script("window.__noAuto=true;")
    pg.goto("file://" + os.path.abspath(HTML) + f"#seed={SEED}")
    pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=300000)
    J = lambda c, *a: pg.evaluate(c, list(a))
    J("()=>window.__realm.setCruise(false)")
    pg.add_style_tag(content="body>*:not(#view):not(#glview){visibility:hidden!important}")
    def settle(ms=700):
        pg.evaluate("window.__pause=false"); pg.wait_for_timeout(2500)
        pg.wait_for_function("window.__realm.queue===0", timeout=300000); pg.wait_for_timeout(ms)
        pg.wait_for_function("window.__realm.queue===0", timeout=300000)
    GO = """([v])=>{const r=window.__realm;
      if(v.mode==='fpv'){r.enterFPV(v.x,v.y,false);r.P.yaw=v.a;r.P.pitch=v.pitch||0;return;}
      if(r.mode!=='map')r.enterMap();r.MC.x=v.x;r.MC.y=v.y;r.MC.a=v.a;if(v.mode==='close')r.closeAt(v.d||30);else r.zoom(v.zoom||3);}"""
    for name, v in views:
        J(GO, v); settle(); J(GO, v); settle(400)
        pg.evaluate("window.__pause=true"); pg.wait_for_timeout(100); J("()=>{const r=window.__realm;r.SHIPS.length=0;r.setTime(10);r.render();}")
        cv = "#glview" if pg.evaluate("getComputedStyle(document.querySelector('#glview')).display!=='none'") else "#view"
        pg.locator(cv).screenshot(path=f"{OUT}/{name}.png"); print("shot", name, J("()=>{const r=window.__realm;return [r.mode,Math.round(r.MC.x),Math.round(r.MC.y),r.chunks.size,r.queue,r.close]}"), flush=True)
    print("errors", errs[:3]); b.close()
