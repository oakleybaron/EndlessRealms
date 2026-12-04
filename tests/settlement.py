"""Founding and saving: rules, the placement flow, persistence across reloads, and frames of a settlement.
usage: python3 tests/settlement.py <html> <outdir>"""
import sys, os, json
from playwright.sync_api import sync_playwright
HTML, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
URL = "file://" + os.path.abspath(HTML)
fails = []
def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1148, "height": 720}); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script("window.__noAuto=true;")
    def load(h):
        pg.goto("about:blank"); pg.goto(URL + h); pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=120000)
    J = lambda c, *a: pg.evaluate(c, list(a))
    def settle(ms=600):
        pg.evaluate("window.__pause=false"); pg.wait_for_timeout(300); pg.wait_for_function("window.__realm.queue===0", timeout=90000); pg.wait_for_timeout(ms)
    # 1. rules, on the reference world (a visit: nothing is saved), round the hamlet nearest the start
    load("#seed=7331&cpu")
    check(J("()=>window.__realm.store.where") == "none", "a #seed visit is not saved")
    B = J("""()=>{const r=window.__realm,x=r.MC.x,y=r.MC.y,R=3000,s=r.settlements.near(x-R,y-R,x+R,y+R).filter(s=>s.tier==='hamlet').sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];return s?[Math.round(s.x),Math.round(s.y)]:null}""")
    check(B is not None, f"a hamlet near the start: {B}")
    J("([x,y])=>{const r=window.__realm;r.setCruise(false);r.MC.x=x;r.MC.y=y;r.zoom(3)}", *B); settle()
    v = J("""([bx,by])=>{const r=window.__realm;let v=null;for(let i=0;i<200;i++){const a=i*2.39996,d=25+i*.4,x=Math.round(bx+Math.cos(a)*d),y=Math.round(by+Math.sin(a)*d);v=r.foundingCheck(x,y);if(!v.ok&&/neighbouring hamlet/.test(v.reason))return v;}return v}""", *B)
    check(not v["ok"] and "neighbouring hamlet" in v["reason"], f"too close to a hamlet: {v}")
    sea = J("([bx,by])=>{const r=window.__realm;for(let i=0;i<6000;i++){const a=i*2.4,d=20+i*3,x=Math.round(bx+Math.cos(a)*d),y=Math.round(by+Math.sin(a)*d);if(r.probe(x+.5,y+.5).h<-3)return[x,y];}return null}", *B)
    v = J("([x,y])=>window.__realm.foundingCheck(x,y)", *sea); check(not v["ok"] and "water" in v["reason"], f"water: {v}")
    # a valid spot that the map camera can see (trees can hide a square): try candidates until one is on screen
    cands = J("""([bx,by])=>{const r=window.__realm,out=[];for(let i=0;i<6000&&out.length<12;i++){const a=i*2.39996,d=110+i*.6,x=Math.round(bx+Math.cos(a)*d),y=Math.round(by+Math.sin(a)*d);
        if(r.foundingCheck(x,y).ok&&out.every(o=>Math.hypot(o[0]-x,o[1]-y)>12))out.push([x,y]);}return out}""", *B)
    check(len(cands) > 0, f"found valid spots near the village: {len(cands)}")
    spot = target = None; started = False
    for c in cands:
        J("([x,y])=>{const r=window.__realm;r.MC.x=x+.5;r.MC.y=y+.5;r.zoom(4)}", *c); settle()
        if not started:
            # 2. the placement flow through the UI: button → tap the map → Plant
            pg.click("#town"); check(J("()=>window.__realm.placing.active"), "settlement button starts placement"); started = True
        # tap the map where the spot projects: search the screen for the pixel whose pick lands on the spot
        S = J("()=>window.__realm.S"); t = J("""([x,y,S])=>{const r=window.__realm;const W=Math.ceil(innerWidth/S),H=Math.ceil(innerHeight/S);
            for(let by=0;by<H;by++)for(let bx=0;bx<W;bx++){const h=r.pickMap(bx,by,H);if(h&&Math.floor(h[0])===x&&Math.floor(h[1])===y)return[(bx+.5)*S,(by+.5)*S];}return null}""", c[0], c[1], S)
        if t: spot, target = c, t; break
    check(target is not None, "the spot is on screen")
    if target:
        pg.mouse.click(target[0], target[1]); pg.wait_for_timeout(300)
        check(J("()=>window.__realm.placing.ok&&window.__realm.placing.locked"), "tap selects a valid spot")
        check("Plant" in pg.inner_text("#placeTxt"), "the bar asks to plant: " + pg.inner_text("#placeTxt"))
        pg.click("#placeOk"); pg.wait_for_timeout(300)
    s = J("()=>window.__realm.game.settlement"); check(s is not None and s["cell"] == spot, f"settlement founded at the spot: {s}")
    check(J("()=>window.__realm.placing.active") is False, "placement ends after planting")
    # frames: map close-up and first person by the banner, both renderers
    for r in ["cpu", "gl"]:
        J(f"()=>window.__realm.setRenderer('{r}')")
        J("([x,y])=>{const R=window.__realm;if(R.mode!=='map')R.enterMap();R.MC.x=x+.5;R.MC.y=y+.5;R.zoom(6)}", *spot); settle()
        pg.evaluate("window.__pause=true"); J("()=>{window.__realm.setTime(10);window.__realm.render()}"); pg.wait_for_timeout(150)
        pg.screenshot(path=f"{OUT}/town_map_{r}.png")
        J("([x,y])=>{const R=window.__realm;R.enterFPV(x+.5-7,y+.5+5,false);R.P.yaw=Math.atan2(-5,7)+.1;R.P.pitch=.02}", *spot); settle(900)
        pg.evaluate("window.__pause=true"); J("()=>{window.__realm.setTime(10);window.__realm.render()}"); pg.wait_for_timeout(150)
        pg.screenshot(path=f"{OUT}/town_fpv_{r}.png")
    # 3. saving: a fresh realm (no #seed) persists the settlement across a reload
    pg.evaluate("window.__pause=false"); load("#cpu")
    seed = J("()=>window.__realm.game.seed"); check(J("()=>window.__realm.store.where") == "local", f"a new world is saved in this browser (seed {seed})")
    v = J("""()=>{const r=window.__realm;const s=r.MC;for(let i=0;i<8000;i++){const a=i*2.39996,d=i*.5,x=Math.round(s.x+Math.cos(a)*d),y=Math.round(s.y+Math.sin(a)*d);
        if(r.probe(x+.5,y+.5).h>.5){r.MC.x=x;r.MC.y=y;return[x,y];}}return null}""")
    settle()
    spot2 = J("""()=>{const r=window.__realm;for(let i=0;i<8000;i++){const a=i*2.39996,d=i*.4,x=Math.round(r.MC.x+Math.cos(a)*d),y=Math.round(r.MC.y+Math.sin(a)*d);
        if(r.foundingCheck(x,y).ok)return[x,y];}return null}""")
    check(spot2 is not None, f"found a spot in the new world: {spot2}")
    if spot2:
        J("([x,y])=>window.__realm.foundSettlement(x,y)", *spot2)
        pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); pg.evaluate("dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)
        load("#cpu")
        check(J("()=>window.__realm.game.seed") == seed, "the same world reopens after a reload")
        s = J("()=>window.__realm.game.settlement"); check(s is not None and s["cell"] == spot2, f"the settlement survives a reload: {s}")
    check(not errs, f"no page errors {errs[:3]}")
    b.close()
print("SETTLEMENT OK" if not fails else f"SETTLEMENT FAILED ({len(fails)})"); sys.exit(1 if fails else 0)
