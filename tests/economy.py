"""The settlement economy, zones and the steward (game/economy.ts, game/zones.ts, game/steward.ts), played forward
with the rules' own clock (window.__realm.run(seconds)):
- founding brings one household and its supplies; costs are paid when a site is laid out; idle workers build
- settlers arrive while a house stands empty and food holds; with the stores out of food, households leave
- fields make food by the land; the Steward's Hall needs people and unlocks zones
- painted zones are filled by the steward: houses in homes, fields in farmland, nothing outside its zone
- the claim grows with the people; zones, households and stores survive a reload
usage: python3 tests/economy.py <html>"""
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
    load("#cpu")
    J("()=>{window.__realm.setCruise(false);window.__pause=true}")  # the test drives the clock
    spot = J("""()=>{const r=window.__realm;for(let i=0;i<20000;i++){const a=i*2.39996,d=150+i*1.3,x=Math.round(r.MC.x+Math.cos(a)*d),y=Math.round(r.MC.y+Math.sin(a)*d);
      let lo=1e9,hi=-1e9;for(let k=0;k<16;k++){const an=k/16*6.283;for(const rr of[0,10,20,28]){const h=r.probe(x+Math.cos(an)*rr,y+Math.sin(an)*rr).h;lo=Math.min(lo,h);hi=Math.max(hi,h);}}
      if(lo>1.5&&hi-lo<2.5&&hi<20&&r.water.waterDist(x,y)>45)return[x,y];}return null}""")  # a wide dry meadow
    J("([x,y])=>{const r=window.__realm;r.MC.x=x;r.MC.y=y;r.zoom(5);window.__pause=false}", *spot); settle()
    J("()=>{window.__pause=true}")
    ban = J("""([x,y])=>{const r=window.__realm;for(let i=0;i<4000;i++){const a=i*2.39996,d=i*.3,X=Math.round(x+Math.cos(a)*d),Y=Math.round(y+Math.sin(a)*d);if(r.foundingCheck(X,Y).ok){r.foundSettlement(X,Y);return[X,Y];}}return null}""", *spot)
    check(ban is not None, f"settlement founded {ban}")
    bx, by = ban
    E = "window.__realm.economy"
    st = J(f"()=>({{h:window.__realm.game.households,res:{{...window.__realm.game.resources}},people:{E}.people()}})")
    check(st["h"] == 1 and st["res"]["wood"] == 80 and st["people"] == 5, f"the founding household arrives with its supplies {st}")
    v = J("([x,y])=>window.__realm.placementCheck('hall',[x+6,y+6],0)", bx, by)
    check(not v["ok"] and "people" in v["reason"], f"the hall needs people first: {v}")
    # a house: paid when laid out, built by the two workers
    FIND = """([bx,by,k,d0,a0=0])=>{const r=window.__realm;for(let i=0;i<4000;i++){const a=a0+i*2.39996,d=d0+i*.004,x=Math.round(bx+Math.cos(a)*d),y=Math.round(by+Math.sin(a)*d);for(const ro of[0,1])if(r.placementCheck(k,[x,y],ro).ok){r.placeBuilding(k,[x,y],ro);return[x,y,ro];}}return null}"""
    hs = J(FIND, bx, by, "house", 8)
    check(hs is not None and J("()=>window.__realm.game.resources.wood") == 60, f"a house costs 20 wood when laid out {hs}")
    s = J(f"()=>{E}.staffing()")
    check(s["builders"] == 2, f"the two idle workers build it ({s['builders']} builders)")
    J("()=>window.__realm.run(19)"); w1 = J("()=>window.__realm.buildings()[0].work")
    J("()=>window.__realm.run(2)"); w2 = J("()=>window.__realm.buildings()[0].work")
    check(w1 < 40 <= w2, f"40 builder-seconds of work take two builders 20 s ({w1} then {w2})")
    # newcomers
    J("()=>window.__realm.run(41)")
    check(J("()=>window.__realm.game.households") == 2, f"a household moves into the empty house ({J('()=>window.__realm.game.households')})")
    J("()=>window.__realm.run(60)")
    check(J("()=>window.__realm.game.households") == 2, "no more come while every home is full")
    eat = J(f"()=>{E}.rates().eaten")
    check(abs(eat - 2.0) < 1e-6, f"ten people eat 2 food a minute ({eat})")
    # a field makes food, by the land
    fd = J(FIND, bx, by, "field", 8); J("()=>window.__realm.run(30)")
    r = J(f"()=>{{const r=window.__realm,f=r.buildings().find(b=>b.type==='field');return{{q:f.q,made:{E}.rates().made.food,done:f.work>=15}}}}")
    check(fd is not None and r["done"] and r["made"] > 0 and abs(r["made"] - 3 * r["q"]) < 1e-6, f"a finished, staffed field grows food by its land {r}")
    # building never stalls behind full fields: one household's two workers, a field wanting both, a new site
    J("()=>{window.__realm.game.households=1}"); J(FIND, bx, by, "house", 8)
    st2 = J(f"()=>{{const s={E}.staffing();return{{jobs:[...s.at.values()].reduce((a,b)=>a+b,0),builders:s.builders}}}}")
    check(st2["builders"] >= 1 and st2["jobs"] >= 1, f"with a site waiting, a worker builds even though the field wants both {st2}")
    # the hall: people, then materials
    J("()=>{const r=window.__realm;r.game.households=3;Object.assign(r.game.resources,{wood:140,stone:60,gold:40,food:100})}")
    hl = J(FIND, bx, by, "hall", 10, 3.1416)  # west of the banner, out of the zones' way
    check(hl is not None, f"with fifteen people and the materials the Steward’s Hall is laid out {hl}")
    J("()=>window.__realm.run(80)")
    check(J("()=>window.__realm.zones.unlocked()"), "when the hall is finished zones open up")
    # zones: homes to the east of the banner, farmland to the west, filled by the steward
    n = J("""([bx,by])=>{const r=window.__realm;let n=0;for(let a=-1.1;a<=1.1;a+=.1)n+=r.zones.paint('homes',bx+.5+Math.cos(a)*14,by+.5+Math.sin(a)*14,3.5); // an arc of homes east of the banner
      return n+r.zones.paint('farm',bx-3,by-15,7)+r.zones.paint('farm',bx-3,by+16,7)}""", bx, by)
    check(n > 100, f"zones painted ({n} squares)")
    # every home full, and fields rich enough that food never holds the steward back (the land differs every run)
    J("()=>{const r=window.__realm;Object.assign(r.game.resources,{wood:150,stone:150,food:140});r.game.households=4;window.__food=r.economy.JOBS.field.makes.food;r.economy.JOBS.field.makes.food=30}")
    J("()=>window.__realm.run(300)")
    sb = J("""()=>{const r=window.__realm,out=[];for(const b of r.buildings())if(b.by==='steward')out.push([b.type,b.cell,b.rot]);return out}""")
    inzone = J("""()=>{const r=window.__realm,Z={house:'homes',field:'farm'},S={house:[4,3],field:[8,6]};let bad=0;
      for(const b of r.buildings()){if(b.by!=='steward')continue;const[w,d]=S[b.type],W=b.rot&1?d:w,D=b.rot&1?w:d;
        for(let y=b.cell[1];y<b.cell[1]+D;y++)for(let x=b.cell[0];x<b.cell[0]+W;x++)if(r.zones.at(x,y)!==Z[b.type])bad++;}return bad}""")
    check(any(t == "house" for t, _, _ in sb) and inzone == 0, f"the steward builds houses inside the homes zone, nothing outside its zone ({sb}, {inzone} squares out) {J('()=>window.__realm.steward.note.text') if not sb else ''}")
    J("()=>{window.__realm.economy.JOBS.field.makes.food=window.__food}")
    # what you see is what the panel says: a settler at every job and site, one of each household on errands
    pp = J(f"""()=>{{const r=window.__realm,s={E}.staffing(),P=r.people.settlers();const jobs=[...s.at.values()].reduce((a,b)=>a+b,0);
      return{{n:P.length,jobs,builders:s.builders,households:r.game.households,hoe:P.filter(p=>p.act===2).length,
        fields:[...s.at.entries()].filter(([id])=>r.buildings().find(b=>b.id===id).type==='field').reduce((a,[,n])=>a+n,0)}}}}""")
    check(pp["hoe"] == pp["fields"] and pp["jobs"] + pp["builders"] <= pp["n"] <= pp["jobs"] + pp["builders"] + pp["households"],
          f"settlers follow the economy: {pp['n']} people for {pp['jobs']} at jobs, {pp['builders']} building, {pp['households']} households; {pp['hoe']} hoeing {pp['fields']} field places")
    note = J("()=>window.__realm.steward.note.text")
    check(len(note) > 10, f"the steward says what he's doing: {note!r}")
    rad = J("()=>window.__realm.game.settlement.radius")
    check(rad > 20, f"the claim grows with the people (radius {rad})")
    # hunger: no food, no fields → households leave, but the founding one stays
    J("([bx,by])=>{const r=window.__realm;for(const b of [...r.buildings()])if(b.type==='field')r.demolish(b.id);r.game.resources.food=0;r.zones.paint(null,bx-3,by-15,7);r.zones.paint(null,bx-3,by+16,7)}", bx, by)
    h0 = J("()=>window.__realm.game.households"); J("()=>window.__realm.run(130)"); h1 = J("()=>window.__realm.game.households")
    check(h1 == h0 - 2 and h1 >= 1, f"out of food, a household leaves every minute ({h0} → {h1})")
    J("()=>window.__realm.run(600)")
    check(J("()=>window.__realm.game.households") == 1, "the founding household always stays")
    # moving workers: both at the field, then one sent to the lumber camp
    J("()=>{const r=window.__realm;Object.assign(r.game.resources,{wood:150,food:150})}")
    J(FIND, bx, by, "field", 8); J(FIND, bx, by, "lumber", 9); J("()=>window.__realm.run(90)")
    T = f"""()=>{{const r=window.__realm,s={E}.staffing(),by=t=>[...s.at].filter(([id])=>r.buildings().find(b=>b.id===id).type===t).reduce((n,[,k])=>n+k,0);return[by('field'),by('lumber')]}}"""
    J("()=>{window.__realm.game.households=1}")  # two workers (newcomers may have come in the meantime)
    a = J(T); J(f"()=>{E}.nudge('lumber',1)"); b2 = J(T)
    check(a == [2, 0] and b2 == [1, 1] and J(f"()=>{E}.wanted('lumber')") == 1, f"one more at the lumber camp takes a worker from the field ({a} → {b2})")
    # persistence
    before = J("()=>{const g=window.__realm.game;return{h:g.households,z:(g.zones.homes||[]).length,w:Math.floor(g.resources.wood),l:g.labour.lumber}}")
    pg.evaluate("dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)
    load("#cpu")
    after = J("()=>{const g=window.__realm.game;return{h:g.households,z:(g.zones.homes||[]).length,w:Math.floor(g.resources.wood),l:g.labour.lumber}}")
    check(after["h"] == before["h"] and after["z"] == before["z"] and abs(after["w"] - before["w"]) <= 1 and after["l"] == before["l"] == 1, f"households, zones, stores and who works where survive a reload {before} {after}")
    # the HUD shows the stores, the panel opens
    J("()=>{window.__pause=false}"); pg.wait_for_timeout(800)
    txt = J("()=>document.getElementById('stock').textContent"); pg.click("#stock"); pg.wait_for_timeout(700)
    panel = J("()=>document.getElementById('stockInfo').hidden?'':document.getElementById('stockInfo').textContent")
    check(len(txt) > 5 and "household" in panel, f"the stores show at the top and open the settlement panel ({txt!r})")
    pg.click("#stockInfo button[aria-label='Fewer workers: Lumber camp']"); pg.wait_for_timeout(300)
    check(J("()=>window.__realm.game.labour.lumber") == 0, "the panel's − takes the worker back off the lumber camp")
    # the brush: the zones button glides into the close view, and dragging paints
    J("([x,y])=>{const r=window.__realm;r.setCruise(false);r.MC.x=x+.5;r.MC.y=y+.5;r.zoom(5)}", bx, by); settle(300)
    pg.click("#b-zones"); pg.wait_for_timeout(2500); settle(400)
    pg.click("#zonebar [data-zone=work]"); pg.wait_for_timeout(100)
    n0 = J("()=>(window.__realm.game.zones.work||[]).length")
    sx, sy = J("([x,y])=>window.__realm.screenOf(x+.5,y+.5)", bx, by)  # across the banner: inside the claim
    pg.mouse.move(sx - 70, sy + 10); pg.mouse.down()
    for i in range(1, 11): pg.mouse.move(sx - 70 + i * 14, sy + 10 - i * 2); pg.wait_for_timeout(30)
    pg.mouse.up(); pg.wait_for_timeout(200)
    n1 = J("()=>(window.__realm.game.zones.work||[]).length")
    why = J("([x,y])=>{const e=document.elementFromPoint(x,y);return[e&&(e.id||e.tagName),document.body.className,document.getElementById('placeTxt').textContent,window.__realm.game.settlement.radius]}", sx - 70, sy + 10)
    check(J("()=>window.__realm.close") > 0 and n1 > n0 + 10, f"in the close view a drag paints the work zone ({n0 // 2} → {n1 // 2} squares) {why if n1 <= n0 + 10 else ''}")
    check(not errs, f"no page errors {errs[:3]}")
    b.close()
print("ECONOMY OK" if not fails else f"ECONOMY FAILED ({len(fails)})"); sys.exit(1 if fails else 0)
