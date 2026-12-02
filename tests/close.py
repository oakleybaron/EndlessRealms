"""Close view: zooming in past the map's closest level hands over to the close camera, picking and panning in
perspective, the build bar gliding there, building by clicking, and zooming back out to the map.
usage: python3 tests/close.py <html>"""
import sys, os, math
from playwright.sync_api import sync_playwright
HTML = sys.argv[1]; URL = "file://" + os.path.abspath(HTML)
fails = []
def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1000, "height": 640}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script("window.__noAuto=true;")
    pg.goto(URL + "#seed=7331&cpu"); pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=120000)
    J = lambda c, *a: pg.evaluate(c, list(a))
    def settle(ms=500):
        pg.wait_for_timeout(300); pg.wait_for_function("window.__realm.queue===0", timeout=90000); pg.wait_for_timeout(ms)
    J("()=>window.__realm.setCruise(false)")
    spot = J("""()=>{const r=window.__realm;for(let i=0;i<20000;i++){const a=i*2.39996,d=150+i*1.3,x=Math.round(r.MC.x+Math.cos(a)*d),y=Math.round(r.MC.y+Math.sin(a)*d);
      let lo=1e9,hi=-1e9;for(let k=0;k<16;k++){const an=k/16*6.283;for(const rr of[0,10,20]){const h=r.probe(x+Math.cos(an)*rr,y+Math.sin(an)*rr).h;lo=Math.min(lo,h);hi=Math.max(hi,h);}}
      if(lo>1.5&&hi-lo<2.5&&hi<20)return[x,y];}return null}""")
    J("([x,y])=>{const r=window.__realm;r.MC.x=x;r.MC.y=y;r.zoom(5)}", *spot); settle()
    ban = J("""([x,y])=>{const r=window.__realm;for(let i=0;i<4000;i++){const a=i*2.39996,d=i*.3,X=Math.round(x+Math.cos(a)*d),Y=Math.round(y+Math.sin(a)*d);if(r.foundingCheck(X,Y).ok){r.foundSettlement(X,Y);return[X,Y];}}return null}""", *spot)
    check(ban is not None, f"settlement founded {ban}")
    bx, by = ban
    # 1. the wheel at the map's closest zoom hands over to the close view, which glides to its home distance
    J("([x,y])=>{const r=window.__realm;r.MC.x=x+.5;r.MC.y=y+.5;r.zoom(99)}", bx, by); settle(300)
    check(J("()=>window.__realm.close") == 0, "at the map's closest zoom, still the overview")
    pg.mouse.move(500, 320); pg.mouse.wheel(0, 150); pg.wait_for_timeout(1500)
    d = J("()=>window.__realm.close"); check(35 < d < 50, f"one wheel step further glides into the close view (distance {d:.1f})")
    check(J("()=>document.body.classList.contains('close')"), "body has the close class")
    check(J("()=>window.__realm.currentView().camera.close") > 30, "the close view is part of the saved view")
    settle(400)
    # 2. picking in perspective: the point drawn at a pixel is the point picked there
    errs_pick = J("""([bx,by])=>{const r=window.__realm,out=[];for(const[dx,dy]of[[0,0],[6,3],[-8,5],[4,-9],[-5,-6]]){const x=bx+dx+.5,y=by+dy+.5,s=r.screenOf(x,y);if(!s){out.push(99);continue;}
      const h=r.pickView(s[0],s[1]);out.push(h?Math.hypot(h[0]-x,h[1]-y):99);}return out}""", bx, by)
    check(max(errs_pick) < .6, f"picking matches the projection (errors {[round(e,2) for e in errs_pick]})")
    # 3. dragging keeps the grabbed ground under the pointer
    p0 = J("()=>window.__realm.pickView(500,360)")
    pg.mouse.move(500, 360); pg.mouse.down()
    for k in range(1, 11): pg.mouse.move(500 + 9 * k, 360 + 5 * k); pg.wait_for_timeout(16)
    pg.wait_for_timeout(120); p1 = J("()=>window.__realm.pickView(590,410)"); pg.mouse.up()
    check(p0 and p1 and math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 1.2, f"the dragged ground follows the pointer ({p0} → {p1})")
    # 4. zooming out past the close view's furthest stop glides back to the map, at its closest zoom
    def wheel_out():
        pg.mouse.move(500, 320)
        for _ in range(15):
            pg.mouse.wheel(0, -150); pg.wait_for_timeout(700)
            if J("()=>window.__realm.close") == 0: return True
        return False
    out = wheel_out(); top = J("()=>window.__realm.zoomState.t")
    check(out and J("()=>window.__realm.S") == round(top), f"zooming out returns to the map overview at its closest zoom (S={J('()=>window.__realm.S')}, target {top:.2f})")
    # 5. a build button from far out glides into the close view over the settlement
    J("([x,y])=>{const r=window.__realm;r.MC.x=x+120;r.MC.y=y-60;r.zoom(2)}", bx, by); settle(300)
    pg.click("#b-house"); pg.wait_for_timeout(2500)
    st = J("()=>({close:window.__realm.close,x:window.__realm.MC.x,y:window.__realm.MC.y,bar:!document.getElementById('placebar').hidden})")
    check(st["close"] > 30 and math.hypot(st["x"] - bx - .5, st["y"] - by - .5) < 3 and st["bar"], f"the build bar glides into the close view over the settlement {st}")
    settle(400)
    # 6. click a free spot, confirm, and the house goes up
    corner = J("""([bx,by])=>{const r=window.__realm;for(let i=0;i<3000;i++){const a=i*2.39996,d=6+i*.004,x=Math.round(bx+Math.cos(a)*d),y=Math.round(by+Math.sin(a)*d);
      if(r.placementCheck('house',[x,y],0).ok){const s=r.screenOf(x+2.5,y+1.5);if(s&&s[0]>60&&s[0]<900&&s[1]>80&&s[1]<520)return[x,y];}}return null}""", bx, by)
    check(corner is not None, f"a free spot on screen {corner}")
    n0 = J("()=>window.__realm.buildings().length")
    s = J("([x,y])=>window.__realm.screenOf(x+2.5,y+1.5)", *corner)
    pg.mouse.click(s[0], s[1]); pg.wait_for_timeout(200)
    txt = J("()=>document.getElementById('placeTxt').textContent")
    check("Build a house here?" in txt, f"the prompt asks to confirm: {txt!r}")
    pg.click("#placeOk"); pg.wait_for_timeout(200)
    bl = J("()=>window.__realm.buildings()")
    check(len(bl) == n0 + 1 and bl[-1]["cell"] == corner, f"the house was placed where clicked ({bl[-1]['cell'] if bl else None} vs {corner})")
    # 7. zooming out to the overview puts the build tool away
    check(wheel_out() and J("()=>document.getElementById('placebar').hidden"), "back on the overview the build tool is put away")
    # 8. tapping the land in the close view drops you in, and M brings you back to the close view
    J("([x,y])=>{const r=window.__realm;r.MC.x=x+.5;r.MC.y=y+.5;r.closeAt(30)}", bx, by); settle(400)
    pg.mouse.click(500, 420); pg.wait_for_timeout(300)
    check(J("()=>window.__realm.mode") == "fpv", "a tap in the close view drops you in")
    pg.keyboard.press("KeyM"); pg.wait_for_timeout(400)
    check(J("()=>window.__realm.mode") == "map" and J("()=>window.__realm.close") > 0, "M returns to the close view")
    # 9. the close view is saved with the view (a realm saved in this browser, no #seed)
    pg.goto("about:blank"); pg.goto(URL + "#cpu"); pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=120000)
    J("()=>{const r=window.__realm;r.setCruise(false);r.closeAt(30)}"); pg.wait_for_timeout(300)
    pg.evaluate("dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)
    pg.goto("about:blank"); pg.goto(URL + "#cpu"); pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=120000)
    d = J("()=>window.__realm.close"); check(29 < d < 31, f"a reload comes back to the close view (distance {d:.1f})")
    check(not errs, f"no page errors {errs[:3]}")
    b.close()
print("CLOSE VIEW OK" if not fails else f"CLOSE VIEW FAILED ({len(fails)})"); sys.exit(1 if fails else 0)
