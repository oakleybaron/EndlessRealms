import sys, os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME","/usr/bin/google-chrome"), args=["--no-sandbox"])
    for html in sys.argv[1:]:
        pg = b.new_page(viewport={"width": 1148, "height": 720}); pg.add_init_script("window.__noAuto=true;")
        pg.goto("file://" + os.path.abspath(html))
        pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=120000)
        J = lambda c: pg.evaluate(c)
        J("()=>{const r=window.__realm;r.setCruise(false);r.MC.x=302;r.MC.y=-339;r.zoom(3)}"); pg.wait_for_timeout(500)
        pg.wait_for_function("window.__realm.queue===0", timeout=90000); pg.wait_for_timeout(3000); m = J("()=>window.__realm.rt")
        J("()=>{const r=window.__realm;r.enterFPV(324,-328,false);r.P.yaw=.3}"); pg.wait_for_timeout(500)
        pg.wait_for_function("window.__realm.queue===0", timeout=90000); pg.wait_for_timeout(3000); f = J("()=>window.__realm.rt")
        print(f"{os.path.basename(html):12s} map {m:5.1f} ms   fpv {f:5.1f} ms"); pg.close()
    b.close()
