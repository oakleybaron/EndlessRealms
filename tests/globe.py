"""Round worlds (world/shape.ts): the world repeats east–west and ends in polar ice.
usage: python3 globe.py <html> [outdir]
Checks, on a round world (#globe): the place across the date line looks the same seen from either side, in first
person and on the map; walking east over the line carries on without a jump; the player's buildings show on the far
side of the line; the poles stop you; a new world is round and a #seed visit is endless unless it asks."""
import sys, os, json, math
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
HTML = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/globe_out"; os.makedirs(OUT, exist_ok=True)
bad = []
def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c: bad.append(m)
def differ(a, b):
    A, B = Image.open(a).convert("RGB"), Image.open(b).convert("RGB"); d = ImageChops.difference(A, B).convert("L")
    return sum(1 for v in d.getdata() if v > 24) / (A.width * A.height)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    def open_page(hash_):
        pg = b.new_page(viewport={"width": 900, "height": 560}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.add_init_script("window.__noAuto=true;")
        pg.goto("file://" + os.path.abspath(HTML) + hash_)
        pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=180000)
        pg.evaluate("window.__realm.setCruise(false)")
        return pg, errs
    pg, errs = open_page("#seed=4038400&globe&cpu")
    J = lambda c, *a: pg.evaluate(c, list(a))
    ok(J("()=>window.__realm.shape") == "globe", "#globe opens the round world")
    C, Y = J("()=>[window.__realm.GLOBE.C,window.__realm.GLOBE.Y]")
    pg.add_style_tag(content="body>*:not(#view):not(#glview){visibility:hidden!important}")
    def settle(ms=600):
        pg.evaluate("window.__pause=false"); pg.wait_for_timeout(300)
        pg.wait_for_function("window.__realm.queue===0", timeout=180000); pg.wait_for_timeout(ms)
    # a dry place just west of the date line with land beyond it
    spot = J("""([C])=>{const r=window.__realm;for(let y=-9000;y<9000;y+=37){const x=C/2-30;const a=r.height(x,y),b=r.height(C/2+40,y),c=r.height(C/2+120,y);
      if(a>2&&a<14&&b>1.5&&c>1.5&&Math.abs(a-r.height(x+2,y))<.5)return[x,y];}return null;}""", C)
    ok(spot is not None, f"found land on both sides of the date line {spot}")
    x, y = spot
    # generation repeats: terrain, water, settlements and roads seen from either side of the line
    gen = J("""([C,Y])=>{const r=window.__realm,bad=[];let ns=0,worst=0,typ=0;
      for(let i=0;i<500;i++){const x=Math.round((Math.random()-.5)*C*64)/64,y=(Math.random()-.5)*2*Y;if(r.height(x,y)!==r.height(x+C,y))bad.push('height '+x);}
      for(let y=-14000;y<14000;y+=7){worst=Math.max(worst,Math.abs(r.height(C/2-.5,y)-r.height(-C/2+.5,y)));typ=Math.max(typ,Math.abs(r.height(C/2-.5,y)-r.height(C/2-1.5,y)));}
      for(let i=0;i<600;i++){const x=C/2-60+Math.round(Math.random()*120*64)/64,y=(Math.random()-.5)*20000,h=r.height(x,y);if(h<0)continue;
        if(JSON.stringify(r.water.waterAt(x,y,h))!==JSON.stringify(r.water.waterAt(x-C,y,h)))bad.push('water '+x+','+y);}
      for(let y=-12600;y<12600;y+=1800){const A=r.settlements.near(C/2-300,y,C/2+300,y+1800),B=r.settlements.near(-C/2-300,y,-C/2+300,y+1800);
        if(A.length!==B.length)bad.push('settlements at '+y);
        for(const a of A){const b=B.find(s=>s.id===a.id);if(!b){bad.push('no copy of '+a.id);continue;}ns++;
          if(Math.abs(a.x-C-b.x)>1e-6||a.houses.length!==b.houses.length)bad.push('settlement '+a.id);}
        const ra=r.settlements.roads(C/2-150,y,C/2+150,y+1800),rb=r.settlements.roads(-C/2-150,y,-C/2+150,y+1800);
        if(ra.length!==rb.length||ra.some((v,i)=>Math.abs(v-(i%2?0:C)-rb[i])>1e-6))bad.push('roads at '+y);}
      return{bad:bad.slice(0,5),n:bad.length,ns,worst,typ};}""", C, Y)
    ok(gen["n"] == 0, f"generation repeats round the world ({gen['ns']} settlements compared across the line) {gen['bad']}")
    ok(gen["worst"] < gen["typ"] * 1.5 + .5, f"no step at the date line: {gen['worst']:.2f} across it, {gen['typ']:.2f} beside it")
    # first person, looking east across the line: from home (x) and from one lap west (x - C), unwrapped
    def fpv(px, name, sel="#view"):
        J("([x,y])=>{const r=window.__realm;r.enterFPV(x,y,false);r.P.yaw=0;r.P.pitch=-.05;}", px, y); settle(900)
        pg.evaluate("window.__pause=true"); pg.wait_for_timeout(150)
        z = J("([x,y])=>window.__realm.groundAt(x,y)", px, y) or 0
        J("([x,y,z])=>{const r=window.__realm;r.SHIPS.length=0;Object.assign(r.cam,{x,y,z,yaw:0,pitch:-.05});r.setTime(10);r.render();}", px, y, z + 1.6)
        pg.locator(sel).screenshot(path=f"{OUT}/{name}.png")
    fpv(x, "fpv_home"); fpv(x - C, "fpv_lap")
    d = differ(f"{OUT}/fpv_home.png", f"{OUT}/fpv_lap.png"); ok(d < .01, f"first person across the line: the same from either lap ({d:.2%} of pixels differ)")
    # the map at the line, from either lap
    def mapv(mx, name, sel="#view"):
        J("([x,y])=>{const r=window.__realm;if(r.mode!=='map')r.enterMap();r.MC.x=x;r.MC.y=y;r.MC.a=.35;r.zoom(3);}", mx, y); settle()
        pg.evaluate("window.__pause=true"); pg.wait_for_timeout(150)
        J("([x,y])=>{const r=window.__realm;r.SHIPS.length=0;r.MC.x=x;r.MC.y=y;r.MC.z=Math.max(0,r.groundAt(x,y)||0)*.8;r.setTime(10);r.render();}", mx, y)
        pg.locator(sel).screenshot(path=f"{OUT}/{name}.png")
    mapv(C / 2, "map_home"); mapv(-C / 2, "map_lap")
    d = differ(f"{OUT}/map_home.png", f"{OUT}/map_lap.png"); ok(d < .01, f"the map across the line: the same from either lap ({d:.2%} differ)")
    # walking east over the line: P wraps to the west end, and the steps either side are ordinary steps
    J("([x,y])=>{const r=window.__realm;r.enterFPV(x,y,false);r.P.yaw=0;}", C / 2 - 3, y); settle(300)
    pg.evaluate("window.__pause=true")
    track = J("""()=>{const r=window.__realm,out=[];r.keys.add('KeyW');for(let i=0;i<120;i++){r.step(1/30);out.push([r.P.x,r.P.y,r.P.z]);}r.keys.delete('KeyW');return out;}""")
    xs = [t[0] for t in track]; wrapped = any(a > 0 and b < 0 for a, b in zip(xs, xs[1:]))
    steps = [abs(((b - a + C / 2) % C) - C / 2) for a, b in zip(xs, xs[1:])]
    ok(wrapped and max(steps) < .5, f"walked east over the date line: x {xs[0]:.1f} → {xs[-1]:.1f}, longest step {max(steps):.2f}")
    ok(all(-C / 2 - 1 <= v < C / 2 + 1 for v in xs), "the explorer stays on the world's one copy (wrapped each frame)")
    # the player's buildings across the line: a banner just west of it, a house just east (in lap coordinates)
    pg.evaluate("window.__pause=false")
    J("([x,y])=>{const r=window.__realm;r.enterMap();r.MC.x=x;r.MC.y=y;r.closeAt(40);}", x, y); settle(600)
    found = J("""([x,y,C])=>{const r=window.__realm;for(let dy=-12;dy<=12;dy+=2)for(let dx=-12;dx<=-4;dx+=2){const ix=Math.floor(C/2+dx),iy=Math.floor(y+dy);
      if(r.foundingCheck(ix,iy).ok){r.foundSettlement(ix,iy);return[ix,iy];}}return null;}""", x, y, C)
    ok(found is not None, f"founded a settlement by the date line at {found}")
    if found:
        J("()=>{const r=window.__realm;r.game.resources.wood=999;r.game.resources.stone=999;r.game.resources.gold=999;r.game.resources.food=999;}")
        placed = J("""([C])=>{const r=window.__realm,s=r.game.settlement;for(let dy=-12;dy<=12;dy++)for(let dx=3;dx<=18;dx++){const cx=s.cell[0]+dx,cy=s.cell[1]+dy;
          if(cx+2<=C/2)continue;for(const rot of[0,1,2,3])if(r.placementCheck('house',[cx,cy],rot).ok){r.placeBuilding('house',[cx,cy],rot);return[cx,cy,rot];}}return null;}""", C)
        ok(placed is not None, f"placed a house across the line from the banner at {placed}")
        if placed:
            J("()=>{const r=window.__realm;for(const b of r.game.buildings)b.work=1e9;r.changed('buildings');}"); settle(800)
            seen = J("""([cx,cy,C])=>{const r=window.__realm,k=Math.floor((cx+2-C)/64),j=Math.floor((cy+2)/64),ch=r.gen(k,j);
              for(let i=0;i<ch.bld.length;i+=11)if(ch.bld[i+10]>=2e6)return[ch.bld[i],ch.bld[i+1]];return null;}""", placed[0], placed[1], C)
            ok(seen is not None and abs(seen[0] - (placed[0] - C)) < 6, f"the house is in the world's one copy of that chunk {seen}")
    # the poles: you can't go past the ice wall
    J("([y])=>{const r=window.__realm;r.enterFPV(0,y,false);r.setFly(true);}", -Y * 1.3); pg.evaluate("window.__pause=true")
    py = J("()=>{const r=window.__realm;r.step(1/30);return r.P.y;}")
    ok(abs(py + J("()=>window.__realm.POLE_LIMIT")) < 1e-6, f"stopped at the southern ice ({py:.0f})")
    # the atlas: past the map's farthest zoom; its kingdoms (worked out in workers) match this thread's
    pg.evaluate("window.__pause=false")
    J("([x,y])=>{const r=window.__realm;r.enterMap();r.MC.x=x;r.MC.y=y;r.zoom(0);}", x, y); pg.wait_for_timeout(300)
    ok(J("()=>!document.getElementById('atlasBtn').hidden"), "the atlas button shows on a round world")
    J("()=>document.getElementById('view').dispatchEvent(new WheelEvent('wheel',{deltaY:-400,cancelable:true}))")
    ok(J("()=>window.__realm.atlas.state.open"), "zooming out past the map opens the atlas")
    k0 = J("()=>window.__realm.atlas.state.k")
    J("()=>document.getElementById('atlasView').dispatchEvent(new WheelEvent('wheel',{deltaY:-400,cancelable:true}))")
    ok(J("()=>window.__realm.atlas.state.open") and J("()=>window.__realm.atlas.state.k") < k0, "the wheel keeps zooming out the same way in the atlas")
    pg.wait_for_function("window.__realm.atlas.state.ready", timeout=180000)
    ks = J("()=>window.__realm.atlas.debug.realms.kingdoms.map(k=>k.name)")
    ok(len(ks) >= 5, f"{len(ks)} kingdoms: {', '.join(ks[:6])}…")
    ok(J("""()=>{const a=window.__realm.atlas.debug.realms,b=window.__realm.kingdoms();
      return a.kingdoms.length===b.kingdoms.length&&a.kingdoms.every((k,i)=>k.name===b.kingdoms[i].name&&k.x===b.kingdoms[i].x)&&a.owner.every((v,i)=>v===b.owner[i]);}"""),
       "the kingdoms are the same worked out in a worker or here")
    for k in (1/60, .004, .001):  # a region, the whole world, the globe
        J("([k])=>{const r=window.__realm;r.atlas.zoom(k*window.innerWidth/1000);}", k); pg.wait_for_timeout(250)
    J("([x])=>{const r=window.__realm;r.atlas.state.cx=x;r.atlas.state.cy=500;r.atlas.zoom(1);}", -C / 2 + 300)
    ok(not J("()=>window.__realm.atlas.state.open") and abs(J("()=>window.__realm.MC.x") - (-C / 2 + 300)) < 1, "zooming in past the atlas returns to the map where it looked")
    ok(not errs, f"no page errors {errs[:3]}")
    # the WebGL2 renderer: the same place across the line, from either lap
    pg.close(); pg, errs = open_page("#seed=4038400&globe&gl")
    pg.add_style_tag(content="body>*:not(#view):not(#glview){visibility:hidden!important}")
    ok(pg.evaluate("window.__realm.renderer") == "gl", "WebGL2 renderer running")
    for mode in ("fpv", "map"):
        for k, px in (("home", x if mode == "fpv" else C / 2), ("lap", (x if mode == "fpv" else C / 2) - C)):
            (fpv if mode == "fpv" else mapv)(px, f"gl_{mode}_{k}", "#glview")
        d = differ(f"{OUT}/gl_{mode}_home.png", f"{OUT}/gl_{mode}_lap.png"); ok(d < .01, f"WebGL2 {mode} across the line: the same from either lap ({d:.2%} differ)")
    ok(not errs, f"no page errors (WebGL2) {errs[:3]}")
    # shapes: a #seed visit and a brand-new world are both round (flat worlds are no longer made)
    pg2, e2 = open_page("#seed=4038400&cpu"); ok(pg2.evaluate("window.__realm.shape") == "globe", "a #seed visit opens the round world")
    ok(not pg2.evaluate("document.getElementById('atlasBtn').hidden"), "a round world has the atlas"); pg2.close()
    pg3, e3 = open_page("#cpu"); ok(pg3.evaluate("window.__realm.shape") == "globe", "a new world is round")
    # a flat world saved before round ones still opens flat, with no atlas
    # (the save is written as the page is left, so it is marked flat as the reloaded page starts, before the game reads it)
    pg3.add_init_script("(()=>{const k='endless-realm.save',t=localStorage.getItem(k);if(t){const s=JSON.parse(t);s.shape='plane';localStorage.setItem(k,JSON.stringify(s));}})()")
    pg3.reload(); pg3.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=180000)
    ok(pg3.evaluate("window.__realm.shape") == "plane" and pg3.evaluate("document.getElementById('atlasBtn').hidden"), "a flat world saved before still opens flat, with no atlas"); pg3.close()
    b.close()
print("ROUND WORLD OK" if not bad else f"{len(bad)} FAILED")
sys.exit(1 if bad else 0)
