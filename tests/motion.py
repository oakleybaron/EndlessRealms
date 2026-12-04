"""Deterministic movement check: drives the player and the map camera with fixed time steps and records positions.
usage: python3 motion.py <html> <out.json>"""
import sys, json, os
from playwright.sync_api import sync_playwright
HTML, OUT = sys.argv[1], sys.argv[2]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME","/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1148, "height": 720}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script("window.__noAuto=true;")
    pg.goto("file://" + os.path.abspath(HTML) + os.environ.get("HASH","#seed=7331"))
    pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=120000)
    J = lambda c, *a: pg.evaluate(c, list(a))
    rec = {}
    def settle():
        pg.evaluate("window.__pause=false"); pg.wait_for_timeout(300)
        pg.wait_for_function("window.__realm.queue===0", timeout=90000); pg.wait_for_timeout(300)
        pg.evaluate("window.__pause=true"); pg.wait_for_timeout(100)
    SNAP = "()=>{const r=window.__realm,P=r.P,c=r.cam,M=r.MC;return {P:[P.x,P.y,P.z,P.vz,P.ground,P.fly,P.bob,P.yaw,P.pitch],cam:[c.x,c.y,c.z,c.yaw,c.pitch],MC:[M.x,M.y,M.a,M.z]};}"
    def run(name, keys, n, pre=""):
        J("([keys,n,pre])=>{const r=window.__realm;r.keys.clear();for(const k of keys)r.keys.add(k);if(pre)eval(pre);for(let i=0;i<n;i++)r.step(1/60);r.keys.clear();}", keys, n, pre)
        rec[name] = J(SNAP)
    J("()=>{const r=window.__realm;r.setCruise(false);}")
    # map camera
    J("()=>{const r=window.__realm;r.MC.x=-3302.1;r.MC.y=2566.1;r.MC.a=.35;r.zoom(3);}"); settle(); J("()=>{window.__realm.setTime(5);window.__realm.MC.z=0;}")
    run("map_pan_w", ["KeyW"], 60); run("map_rot_q", ["KeyQ"], 45); run("map_pan_ad", ["KeyA", "KeyS"], 50)
    run("map_cruise", [], 120, "r.setCruise(true)"); J("()=>window.__realm.setCruise(false)")
    # walking near the village (seed 7331, round), running, jumping, flying
    J("()=>{const r=window.__realm;r.enterFPV(-3322.1,2558.1,false);r.P.yaw=.3;r.P.pitch=0;}"); settle(); J("()=>window.__realm.setTime(5)")
    run("walk", ["KeyW"], 120); run("strafe_run", ["KeyD", "ShiftLeft"], 90); run("jump", ["KeyW"], 70, "r.P.vz=7.2;r.P.ground=false;")
    run("idle_settle", [], 60); run("fly", ["KeyW", "Space"], 90, "r.setFly(true)"); run("fly_down", ["KeyS", "ShiftLeft"], 60)
    run("land", [], 120, "r.setFly(false)")
    # walking into a tree / building edge: head toward the village centre for a while
    run("into_village", ["KeyW"], 240, "r.P.yaw=Math.atan2(2546.14-r.P.y,-3362.14-r.P.x)")
    rec["errors"] = errs
    json.dump(rec, open(OUT, "w"), indent=1)
    b.close()
