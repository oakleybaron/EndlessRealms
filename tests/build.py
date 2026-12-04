"""Build mode: placement rules, construction finishing and showing up in the world, roads, demolish, saves.
usage: python3 tests/build.py <html>"""
import sys, os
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
    def load(h):
        pg.goto("about:blank"); pg.goto(URL + h); pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=120000)
    J = lambda c, *a: pg.evaluate(c, list(a))
    def settle(ms=500):
        pg.wait_for_timeout(300); pg.wait_for_function("window.__realm.queue===0", timeout=90000); pg.wait_for_timeout(ms)
    CH = "([x,y])=>{const r=window.__realm,k=((x>>6)+32768)*65536+((y>>6)+32768),ch=r.chunks.get(k),ids=[];for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const q=r.chunks.get(k+i*65536+j);if(!q)continue;const B=q.bld;for(let n=0;n<B.length;n+=11)if(Math.abs(B[n]-x)<8&&Math.abs(B[n+1]-y)<8)ids.push(B[n+10]);}return{ids,top:ch.top[((y&63)<<6)|(x&63)],gnd:ch.gnd[((y&63)<<6)|(x&63)]}}"
    # a fresh realm saved in this browser (no #seed), on the CPU renderer for speed. CH: the buildings near a square
    # (from its chunk and the ones round it: a house can stand across a chunk's edge) and the ground there
    load("#cpu")
    J("()=>window.__realm.setCruise(false)")
    check(J("()=>window.__realm.placementCheck('house',[0,0],0).reason") == "Plant your banner first.", "building needs a settlement")
    # find a flat meadow with no stream or pond in the claim (the automatic road can't cross water) and found there
    spot = J("""()=>{const r=window.__realm;for(let i=0;i<20000;i++){const a=i*2.39996,d=150+i*1.3,x=Math.round(r.MC.x+Math.cos(a)*d),y=Math.round(r.MC.y+Math.sin(a)*d);
      let lo=1e9,hi=-1e9;for(let k=0;k<16;k++){const an=k/16*6.283;for(const rr of[0,10,20]){const h=r.probe(x+Math.cos(an)*rr,y+Math.sin(an)*rr).h;lo=Math.min(lo,h);hi=Math.max(hi,h);}}
      if(lo>1.5&&hi-lo<2.5&&hi<20&&r.water.waterDist(x,y)>32)return[x,y];}return null}""")
    check(spot is not None, f"found a meadow {spot}")
    J("([x,y])=>{const r=window.__realm;r.MC.x=x;r.MC.y=y;r.zoom(5)}", *spot); settle()
    ban = J("""([x,y])=>{const r=window.__realm;for(let i=0;i<4000;i++){const a=i*2.39996,d=i*.3,X=Math.round(x+Math.cos(a)*d),Y=Math.round(y+Math.sin(a)*d);if(r.foundingCheck(X,Y).ok){r.foundSettlement(X,Y);return[X,Y];}}return null}""", *spot)
    check(ban is not None, f"settlement founded {ban}")
    bx, by = ban
    v = J("([x,y])=>window.__realm.placementCheck('house',[x+30,y],0)", bx, by); check(not v["ok"] and "claim" in v["reason"], f"outside the claim: {v}")
    v = J("([x,y])=>window.__realm.placementCheck('house',[x-1,y-1],0)", bx, by); check(not v["ok"], f"on the banner: {v}")
    # place a house and a storehouse
    hs = J("""([bx,by])=>{const r=window.__realm;for(let i=0;i<3000;i++){const a=i*2.39996,d=9+i*.004,x=Math.round(bx+Math.cos(a)*d),y=Math.round(by+Math.sin(a)*d);if(r.placementCheck('house',[x,y],0).ok){r.placeBuilding('house',[x,y],0);return[x,y];}}return null}""", bx, by)
    check(hs is not None, f"house placed {hs}")
    v = J("([x,y])=>window.__realm.placementCheck('house',[x,y],0)", *hs); check(not v["ok"] and "already" in v["reason"], f"no overlap: {v}")
    check(J("()=>window.__realm.game.settlement.locked"), "the first building locks the settlement")
    dbg = J("()=>{const r=window.__realm,b=r.buildings()[0];return{seed:r.SEED,cell:b.cell,rot:b.rot,ban:r.game.settlement.cell}}")
    check(J("()=>window.__realm.game.roads.length") > 0, f"an automatic road was laid ({J('()=>window.__realm.game.roads.length/2')} squares) {dbg}")
    settle(800)
    c = J(CH, hs[0] + 1, hs[1] + 1); check(c["top"] == c["gnd"], f"the site is levelled bare ground while building: {c}")
    J("()=>window.__realm.run(60)"); settle(800)  # the founding household's two workers build it (game/economy.ts)
    check(J("()=>window.__realm.buildings()[0].work") >= 40, "construction finishes")
    c = J(CH, hs[0] + 1, hs[1] + 1); check(2000000 + 1 in c["ids"] and c["top"] > c["gnd"] + 2, f"the finished house is part of the world: {c}")
    # manual roads
    J("()=>{const r=window.__realm;r.game.settings.roadMode='manual';}")
    rd = J("""([bx,by])=>{const r=window.__realm;for(let i=0;i<400;i++){const a=i*2.39996,d=8+i*.02,x=Math.round(bx+Math.cos(a)*d),y=Math.round(by+Math.sin(a)*d);const n=r.game.roads.length;if(r.toggleRoad(x,y).ok&&r.game.roads.length>n)return[x,y];}return null}""", bx, by)
    check(rd is not None, f"a road square was laid by hand {rd}")
    if rd: n = J("()=>window.__realm.game.roads.length"); J("([x,y])=>window.__realm.toggleRoad(x,y)", *rd); check(J("()=>window.__realm.game.roads.length") == n - 2, "and lifted again")
    # persistence
    pg.evaluate("dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)
    load("#cpu")
    check(J("()=>window.__realm.buildings().length") == 1 and J("()=>window.__realm.buildings()[0].work") >= 40, "the house survives a reload")
    J("([x,y])=>{const r=window.__realm;r.setCruise(false);r.MC.x=x;r.MC.y=y;r.zoom(5)}", bx, by); settle(800)
    c = J(CH, hs[0] + 1, hs[1] + 1); check(2000000 + 1 in c["ids"], "and is in the world after reloading")
    # demolish
    J("()=>{const r=window.__realm;r.demolish(r.buildings()[0].id)}"); settle(800)
    c = J(CH, hs[0] + 1, hs[1] + 1); check(not any(i >= 2000000 for i in c["ids"]), f"demolished buildings leave the world: {c['ids']}")
    check(not J("()=>window.__realm.game.settlement.locked"), "with no buildings left the banner can move again")
    # every type has a working model: place each on a fresh claim spot via the rules, finish, and build its model
    J("()=>{const r=window.__realm;r.game.settings.roadMode='auto';Object.assign(r.game.resources,{wood:400,stone:200});r.game.households=4}")
    placed = J("""([bx,by])=>{const r=window.__realm,out={};for(const k of['house','field','lumber','storehouse','quarry']){
      for(let i=0;i<5000&&!out[k];i++){const a=i*2.39996,d=4+i*.004,x=Math.round(bx+Math.cos(a)*d),y=Math.round(by+Math.sin(a)*d);for(const ro of[0,1]){if(r.placementCheck(k,[x,y],ro).ok){r.placeBuilding(k,[x,y],ro);out[k]=[x,y,ro];break;}}}}
      r.run(120);return out}""", bx, by)
    check(all(k in placed for k in ['house', 'field', 'lumber', 'storehouse']), f"house, field, lumber camp and storehouse fit in the claim: {list(placed)}")
    settle(1200)
    J("([x,y])=>{const r=window.__realm;r.enterFPV(x,y,false)}", bx, by + 3); settle(1500)
    J("()=>window.__realm.render()")
    check(not errs, f"no page errors {errs[:3]}")
    b.close()
print("BUILD OK" if not fails else f"BUILD FAILED ({len(fails)})"); sys.exit(1 if fails else 0)
