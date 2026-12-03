"""Reflections in the perspective views (render/perspcam.ts MIRROR), checked in the software renderer, which counts
them (render/cpu/fpv.js reflStats): standing on the shore of a forest lake (seed 7331) and looking across it, most
of the water in view is open (nothing standing in front of it) and much of that mirrors the trees on the far shore;
looking up at the sky there is no water to mirror.
usage: python3 tests/reflect.py <html>"""
import sys, os
from playwright.sync_api import sync_playwright
HTML = sys.argv[1]
ok = True
def check(cond, msg):
    global ok
    print(("ok   " if cond else "FAIL ") + msg); ok = ok and bool(cond)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 900, "height": 560}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script("window.__noAuto=true;")
    pg.goto("file://" + os.path.abspath(HTML) + "#seed=7331&cpu")
    pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=180000)
    J = lambda c, *a: pg.evaluate(c, list(a))
    J("()=>window.__realm.setCruise(false)")
    # out of the lake eastwards until dry ground, then look back west across it
    pos = J("""()=>{const r=window.__realm,W=r.water,x=-1040,y=-1110;let dry=0;
      for(let s=0;s<400;s++){const px=x+s,h=r.height(px,y),w=h<0?{wet:true}:W.waterAt(px,y,h);if(w&&w.wet)dry=0;else if(++dry>=4)return[px,y];}return null}""")
    check(pos is not None, f"a shore east of the forest lake {pos}")
    J("([x,y])=>{const r=window.__realm;r.enterFPV(x,y,false);r.P.yaw=Math.PI;r.P.pitch=-.03;}", pos[0], pos[1])
    pg.evaluate("window.__pause=false"); pg.wait_for_timeout(400); pg.wait_for_function("window.__realm.queue===0", timeout=300000); pg.wait_for_timeout(800)
    pg.evaluate("window.__pause=true"); pg.wait_for_timeout(100)
    look = "([x,y,pitch])=>{const r=window.__realm,z=r.groundAt(x,y)||0;Object.assign(r.cam,{x,y,z:z+2.5,yaw:Math.PI,pitch});r.setTime(10);r.render();return {...r.reflStats};}"
    s = J(look, pos[0], pos[1], -.03)
    check(s["water"] > 2000 and s["open"] > s["water"] * .8, f"looking across the lake: water in view, nearly all of it open {s}")
    check(s["hit"] > s["open"] * .3, f"much of the open water mirrors something on the far shore {s}")
    s = J(look, pos[0], pos[1], .8)
    check(s["water"] == 0, f"looking up at the sky: no water to mirror {s}")
    check(not errs, f"no page errors {errs[:3]}")
    b.close()
print("REFLECTIONS OK" if ok else "REFLECTIONS FAILED"); sys.exit(0 if ok else 1)
