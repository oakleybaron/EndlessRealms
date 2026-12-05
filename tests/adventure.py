"""The adventurer, first pass (game/hero.ts, game/combat.ts, ui/hero.ts), on the showcase (the only build with it):
python3 tests/adventure.py dist/showcase.html
- the "A first fight" view brings a pack of wolves (once the ground there exists) and heals you first
- wolves keep their distance (a few strides off) except when one lunges and staggers beside you
- backing away doesn't make the lunges miss (they creep after you and lead you)
- a bot that fights like a careful player (shield up when a wolf crouches, a cut while it staggers) beats two
  wolves, gaining XP and swordplay, and comes out alive; touch gestures drive it (tap cuts, hold blocks)
- a flick dodges without turning the view; a slower drag, or any swipe out of a fight, only looks; standing still gets you beaten: you wake in a settlement, poorer
- dead wolves stay to be searched (R, R again takes all); the torn pack by the road: a tap shows a thing, a second takes
  it, coins go to the purse; emptied finds go once you walk off
- wearing a find swaps it with what you wore; a pack full of pelts is too heavy to run
- stat points from a level are spent from the sheet; walking into a settlement finds it once (XP by its size)
- lairs: finding the capital brings rumours; a den's wolves rest until you come near, and killing them clears the den
  (saved); a camp's bandits likewise, with their stash
- high points: the use button climbs a watchtower from its foot; on top you look out (told, and the high point marked)
  and it climbs down again
- trade and travel: in a place the button trades (selling pays, buying costs; a lair cleared near it earns a
  bounty there); its notice board's quests are taken and handed in there; the stable hires a horse that you ride
  (quicker) and give back for the deposit; a tap on the map plans a journey, and walking it brings you there
- sorcery: a relic in a ruin's rubble gives a power that costs corruption; a pact at a shrine; a corrupt one is shut out
- feel: hit-stop on a heavy cut, a buffered cut, a short hop when the jump is let go early, sound on a touch
- a controller (a stand-in for navigator.getGamepads): sticks walk and look, RT cuts, LT blocks, B dodges, Y the
  sheet, View the map, A on the map drops in
The clock is stepped by hand (window.__pause, __realm.step) so it doesn't depend on the machine's speed."""
import os, sys, json
from playwright.sync_api import sync_playwright
HTML = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "dist/showcase.html")
fails = []
def check(ok, what):
    print(("ok   " if ok else "FAIL ") + what)
    if not ok: fails.append(what)

with sync_playwright() as p:
    browser = p.chromium.launch(); ctx = browser.new_context(viewport={"width": 390, "height": 760}, has_touch=True, is_mobile=True); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("file://" + HTML + "#cpu"); pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=180000)
    pg.evaluate("()=>{window.__realm.adventure.events.EVENTS.RATE=0}")  # (no events but the ones a test asks for: game/events.ts)
    J = lambda c, *a: pg.evaluate(c, list(a))
    check(J("()=>!!window.__realm.adventure"), "the showcase has the adventurer")
    J("""()=>{window.__T=(type,x,y,id=7)=>document.getElementById('view').dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:id,clientX:x,clientY:y,bubbles:true,isPrimary:true}))}""")
    view = J("()=>window.__realm.showcase.views.findIndex(v=>v.name==='A first fight')")
    check(view >= 0, "there is a fight view")
    def tap_view(name):  # (the strip's buckets: open the view's bucket if it's shut, then tap the view)
        i = J("([n])=>window.__realm.showcase.views.findIndex(v=>v.name===n)", name); g = J("([i])=>window.__realm.showcase.views[i].group", i)
        if pg.locator(f'#viewMenu [data-view="{i}"]').is_hidden(): pg.locator(f'#views [data-group="{g}"]').click()
        pg.locator(f'#viewMenu [data-view="{i}"]').click()
    def enter():
        tap_view("A first fight")
        pg.wait_for_timeout(800); pg.wait_for_function("window.__realm.queue===0", timeout=90000)
        J("()=>{window.__pause=true}")
        # the pack may still be waiting for its ground: step until it's here
        for _ in range(60):
            if J("()=>window.__realm.adventure.creatures.length"): break
            J("()=>window.__realm.step(1/30)")
    H = lambda: J("()=>{const h=window.__realm.adventure.hero;return {hp:h.hp,max:40+h.stats.grit*10+h.level*4,st:h.stamina,xp:h.xp,level:h.level,points:h.points,gold:h.gold,beaten:h.beaten.length,sw:h.skills.swordplay.level*100+h.skills.swordplay.xp,bl:h.skills.block.level*100+h.skills.block.xp,found:h.found.length}}")
    near = """()=>{const r=window.__realm,P=r.P;let b=null,bd=1e9;for(const c of r.adventure.creatures){if(c.state==='dead'||c.state==='flee')continue;const d=Math.hypot(c.x-P.x,c.y-P.y);if(d<bd){bd=d;b=c}}
      const crouch=r.adventure.creatures.some(c=>(c.state==='windup'&&c.t<.45||c.state==='lunge')&&Math.hypot(c.x-P.x,c.y-P.y)<6);
      if(b)P.yaw=Math.atan2(b.y-P.y,b.x-P.x);return b?{d:bd,s:b.state,crouch}:null}"""

    # 1a. backing away is no answer: the wolves creep after you and lunge at where you'll be (no blocking, no cutting)
    enter()
    for _ in range(600):  # (until they've seen you and come)
        if J("()=>window.__realm.adventure.creatures.some(c=>c.state==='chase'||c.state==='windup')"): break
        J(near); J("()=>window.__realm.step(1/30)")
    hp0 = H()["hp"]; pg.keyboard.down("s")
    for k in range(600):
        J(near); J("()=>window.__realm.step(1/30)")
    pg.keyboard.up("s"); lost = hp0 - H()["hp"]; beaten_now = H()["beaten"]
    check(lost > 12 or beaten_now > 0, f"walking backwards, you still get bitten ({lost:.0f} health in 20 s)")
    J("()=>{const h=window.__realm.adventure.hero;h.beaten=[];h.gold=20}")

    # 1. a careful fight
    enter(); h0 = H()
    n = J("()=>window.__realm.adventure.creatures.length")
    check(n == 2, f"the view brings two wolves ({n})"); check(h0["hp"] == h0["max"], "and heals you first")
    closest = {}
    def careful_fight(closest):  # (the bot: block what's coming, cut what staggers; holds are real time, so a run can end with the pack fled, not dead)
        holding = False
        for k in range(1200):
            for st, d in J("()=>{const P=window.__realm.P;return window.__realm.adventure.creatures.filter(c=>c.state!=='dead').map(c=>[c.state,Math.hypot(c.x-P.x,c.y-P.y)])}"):
                closest[st] = min(closest.get(st, 99), d)
            w = J(near)
            if w is None and k > 30: break
            if w:
                if w["crouch"] and not holding:
                    J("()=>__T('pointerdown',300,400)"); holding = True; pg.wait_for_timeout(300)  # (a hold is 260 ms of real time)
                elif holding and not w["crouch"]:
                    J("()=>__T('pointerup',300,400)"); holding = False
                elif not holding and w["d"] < 2.8 and w["s"] == "stagger":
                    J("()=>{__T('pointerdown',300,400);__T('pointerup',300,400)}")
            J("()=>window.__realm.step(1/30)")
        if holding: J("()=>__T('pointerup',300,400)")
        return k
    k = careful_fight(closest)
    if not J("()=>window.__realm.adventure.creatures.some(c=>c.state==='dead')"):  # (the pack fled before any fell: once more)
        print("     (the pack fled; fighting again)"); enter(); k = careful_fight(closest)
    h1 = H(); dead = J("()=>window.__realm.adventure.creatures.filter(c=>c.state==='dead').length")
    print("     closest by state:", {k: round(v, 1) for k, v in closest.items()})
    check(closest.get("chase", 99) > 3 and closest.get("windup", 99) > 3, "wolves hold off a few strides until they lunge")
    check(J(near) is None, f"the pack is beaten or gone after {k / 30:.0f} s")
    check(dead >= 1 and h1["xp"] >= 20, f"wolves killed ({dead}), XP gained ({h1['xp']})")
    check(h1["sw"] > 0 and h1["bl"] > 0, f"swordplay and block learnt by use ({h1['sw']:.1f}, {h1['bl']:.1f})")
    check(0 < h1["hp"] < h1["max"] and h1["beaten"] == 0, f"hurt but standing ({h1['hp']:.0f} of {h1['max']})")
    feed = J("()=>[...document.querySelectorAll('#heroFeed div')].map(d=>d.textContent).join(' | ')")
    check("XP" in feed, f"the messages show it: {feed}")

    # 1b. the dead stay to be searched: R opens the nearest, R again takes it all; then the torn pack by the road
    J("()=>{window.__pause=false}"); pg.wait_for_timeout(300)  # (the search button follows you frame by frame)
    corpses = J("()=>window.__realm.adventure.containers.filter(c=>c.kind==='corpse').length")
    check(corpses == dead, f"each dead wolf can be searched ({corpses})")
    J("""()=>{const r=window.__realm,P=r.P,c=r.adventure.containers.find(c=>c.kind==='corpse');P.x=c.x-1.5;P.y=c.y;P.yaw=0}"""); pg.wait_for_timeout(300)
    check("dead wolf" in J("()=>document.getElementById('lootPrompt').textContent"), "a Search button comes up beside a body")
    pg.keyboard.press("r"); pg.wait_for_timeout(100)
    check(J("()=>!document.getElementById('lootWin').hidden") and "Take all" in J("()=>document.getElementById('lootWin').innerText"), "R opens it: what's inside, Take all")
    pg.keyboard.press("r"); pg.wait_for_timeout(100)
    pelts = J("()=>window.__realm.adventure.hero.pack.filter(i=>i&&i.id==='wolf-pelt').reduce((s,i)=>s+i.n,0)")
    check(pelts >= 1 and J("()=>document.getElementById('lootWin').hidden"), f"R again takes it all and shuts it ({pelts} pelt)")
    J("""()=>{const r=window.__realm,P=r.P,c=r.adventure.containers.find(c=>c.kind==='pack');P.x=c.x-1.5;P.y=c.y;P.yaw=0}"""); pg.wait_for_timeout(300)
    g0 = H()["gold"]; pg.locator("#lootPrompt").click(); pg.wait_for_timeout(100)
    n = J("()=>document.querySelectorAll('#lootWin .cell').length")
    pg.locator("#lootWin .cell").nth(0).click(); pg.locator("#lootWin .cell").nth(0).click(); pg.wait_for_timeout(100)
    check(n >= 3 and J("()=>document.querySelectorAll('#lootWin .cell').length") == n - 1, f"tap shows a thing, tap again takes it ({n} things)")
    pg.locator("#lootWin [data-all]").click(); pg.wait_for_timeout(100)
    check(H()["gold"] > g0, f"coins go to the purse ({g0} → {H()['gold']})")
    J("()=>{const P=window.__realm.P;P.x+=40}"); pg.wait_for_timeout(300)
    left = J("()=>window.__realm.adventure.containers.filter(c=>c.kind==='pack').length")
    J("()=>{const P=window.__realm.P;P.x-=40}")
    check(left == 0, "an emptied find is gone once you've walked off")
    J("()=>{window.__pause=true}")

    # 1c. the sheet: wear something found (what you wore takes its square), a full pack too heavy to run
    pg.locator("#heroBtn").click(); pg.locator("#heroSheet [data-tab=pack]").click()
    i = J("()=>window.__realm.adventure.hero.pack.findIndex(i=>i&&i.id==='hatchet')")
    pg.locator(f"#heroSheet [data-i='{i}']").click(); pg.locator("#heroSheet [data-act=wear]").click()
    check(J("()=>window.__realm.adventure.hero.equip.weapon.id") == "hatchet" and J(f"()=>window.__realm.adventure.hero.pack[{i}].id") == "arming-sword", "wearing the hatchet puts the sword in its square")
    pg.locator("#heroSheet [data-tab=gear]").click(); pg.locator("#heroSheet [data-slot=ring1]").click()
    check("Hollin" in J("()=>document.getElementById('heroSheet').innerText") or J("()=>!!window.__realm.adventure.hero.equip.ring1")==False, "the equipment tab shows the slots")
    J("()=>{const h=window.__realm.adventure.hero;for(let k=0;k<12;k++){const i=h.pack.indexOf(null);if(i<0)break;h.pack[i]={id:'wolf-pelt',q:1,n:5}}}")
    J("()=>window.__realm.step(1/30)")
    check(J("()=>window.__realm.P.burden") >= 1, f"a pack of pelts is too heavy to run (burden {J('()=>window.__realm.P.burden')})")
    J("()=>{const h=window.__realm.adventure.hero;h.pack=h.pack.map(i=>i&&i.id==='wolf-pelt'&&i.n===5?null:i)}"); J("()=>window.__realm.step(1/30)")
    pg.locator("#heroSheet .x").click()

    # 2. a flick dodges and leaves the view where it was
    J("()=>{window.__realm.adventure.hero.stamina=100;window.__realm.adventure.fight.since=0}") # (flicks dodge only in a fight)
    x0 = J("()=>[window.__realm.P.x,window.__realm.P.y,window.__realm.P.yaw]")
    J("()=>{__T('pointerdown',260,400,9);__T('pointermove',290,400,9);__T('pointermove',340,402,9)}")
    J("()=>__T('pointerup',340,402,9)")
    for _ in range(10): J("()=>window.__realm.step(1/30)")
    x1 = J("()=>[window.__realm.P.x,window.__realm.P.y,window.__realm.P.yaw]")
    moved = ((x1[0] - x0[0]) ** 2 + (x1[1] - x0[1]) ** 2) ** .5
    check(moved > 2 and abs(x1[2] - x0[2]) < 1e-9, f"a flick dodges {moved:.1f} units, the view unturned")
    # ... but a slower drag only looks round, and outside a fight a flick only looks round too
    def swipe(slow):
        x0 = J("()=>[window.__realm.P.x,window.__realm.P.y,window.__realm.P.yaw]")
        J("()=>{__T('pointerdown',260,400,9);__T('pointermove',280,400,9)}")
        if slow: pg.wait_for_timeout(260)
        J("()=>{__T('pointermove',340,402,9);__T('pointerup',340,402,9)}")
        for _ in range(10): J("()=>window.__realm.step(1/30)")
        x1 = J("()=>[window.__realm.P.x,window.__realm.P.y,window.__realm.P.yaw]")
        return ((x1[0] - x0[0]) ** 2 + (x1[1] - x0[1]) ** 2) ** .5, abs(x1[2] - x0[2])
    J("()=>{window.__realm.adventure.hero.stamina=100;window.__realm.adventure.fight.since=0}")
    m, turn = swipe(True); check(m < .1 and turn > .1, f"a slow drag in a fight turns the view ({turn:.2f}) without dodging ({m:.1f})")
    J("()=>{window.__realm.adventure.fight.since=99}")
    m, turn = swipe(False); check(m < .1 and turn > .1, f"out of a fight a flick turns the view ({turn:.2f}) without dodging ({m:.1f})")

    # 3. standing still: beaten, you wake in a settlement, a quarter of your gold gone
    J("()=>{window.__pause=false}"); enter(); g0 = H()["gold"]
    for k in range(1800):
        J("()=>{const r=window.__realm,P=r.P,c=r.adventure.creatures.find(c=>c.state!=='dead');if(c)P.yaw=Math.atan2(c.y-P.y,c.x-P.x)+Math.PI}")
        J("()=>window.__realm.step(1/30)")
        if H()["beaten"]: break
    h2 = H(); where = J("()=>{const r=window.__realm,P=r.P;return r.settlements.near(P.x-40,P.y-40,P.x+40,P.y+40).filter(s=>s.tier!=='farm').length}")
    check(h2["beaten"] == 1, f"beaten after {k / 30:.0f} s")
    check(where > 0 and abs(h2["hp"] - h2["max"] * .5) < 1, f"woke in a settlement at half health ({h2['hp']:.0f})")
    check(h2["gold"] == g0 - g0 // 4, f"a quarter of the gold gone ({g0} → {h2['gold']})")
    check(J("()=>window.__realm.adventure.creatures.length") == 0, "no wolves followed")
    for _ in range(40): J("()=>window.__realm.step(1/30)")
    check(H()["found"] >= 1, "the settlement you woke in is found")

    # 4. the sheet: points from a level are spent with its buttons
    J("()=>{const h=window.__realm.adventure.hero;h.points=2}")
    pg.locator("#heroBtn").click(); pg.wait_for_timeout(100); pg.locator("#heroSheet [data-tab=self]").click()
    m0 = J("()=>window.__realm.adventure.hero.stats.might")
    pg.locator("#heroSheet button[data-raise=might]").click(); pg.wait_for_timeout(100)
    check(J("()=>window.__realm.adventure.hero.stats.might") == m0 + 1 and H()["points"] == 1, "a point spent on might from the sheet")
    check(J("()=>getComputedStyle(document.getElementById('weapon')).display") == "block", "the sword overlay is up in first person")
    pg.locator("#heroBtn").click()

    # 5. a controller (navigator.getGamepads stood in for): sticks walk and look, triggers cut and block, B dodges,
    #    Y the sheet, View the map, and A on the map drops you in
    J("""()=>{window.__pad={axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{connected:true,mapping:'standard',axes:window.__pad.axes,buttons:window.__pad.buttons}]})}""")
    def padset(axes=None, press=()):
        J("([a,p])=>{if(a)window.__pad.axes.splice(0,4,...a);window.__pad.buttons.forEach((b,i)=>{b.pressed=p.includes(i);b.value=p.includes(i)?1:0})}", axes, list(press))
    def steps(n):
        for _ in range(n): J("()=>window.__realm.step(1/30)")
    where = lambda: J("()=>{const P=window.__realm.P;return [P.x,P.y,P.yaw]}")
    J("()=>{window.__realm.adventure.hero.stamina=100;window.__realm.adventure.fight.since=0}")
    a = where(); padset([0, -1, 0, 0]); steps(15); b = where()
    check(((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** .5 > 1, "the left stick walks")
    padset([0, 0, 1, 0]); steps(10); c = where(); padset([0, 0, 0, 0])
    check(c[2] - b[2] > .5, f"the right stick looks round ({c[2] - b[2]:.2f})")
    padset(press=[7]); steps(1); sw = J("()=>window.__realm.adventure.fight.swing"); padset(); steps(20)
    check(sw > 0, "RT cuts")
    padset(press=[6]); steps(2); bl = J("()=>window.__realm.adventure.fight.blocking"); padset(); steps(1)
    check(bl and not J("()=>window.__realm.adventure.fight.blocking"), "LT holds the shield up, letting go lowers it")
    a = where(); padset([-1, 0, 0, 0], [1]); steps(1); padset([0, 0, 0, 0]); steps(10); b = where()
    check(((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** .5 > 2, "B dodges the way the stick leans")
    padset(press=[3]); steps(1); padset(); steps(1)
    check(J("()=>!document.getElementById('heroSheet').hidden"), "Y opens the sheet")
    tab = lambda: J("()=>document.querySelector('#heroSheet [aria-selected=true]')?.dataset.tab")
    t0 = tab(); padset(press=[5]); steps(1); padset(); steps(1)
    check(tab() != t0, f"RB turns the sheet's page ({t0} to {tab()})")
    for _ in range(4):
        if tab() == "pack": break
        padset(press=[5]); steps(1); padset(); steps(1)
    si = J("()=>window.__realm.adventure.hero.pack.findIndex(i=>i&&i.id==='arming-sword')")
    J(f"()=>document.querySelector('#heroSheet [data-i=\"{si}\"]').focus()")
    padset(press=[0]); steps(1); padset(); pg.wait_for_timeout(60); steps(1)
    check(J("()=>document.activeElement?.dataset?.i") == str(si) and J("()=>!!document.querySelector('#heroSheet .detail')"), f"A on a square shows it, the highlight staying on it ({J('()=>document.activeElement?.dataset?.i')})")
    padset(press=[2]); steps(1); padset(); pg.wait_for_timeout(60); steps(1)
    check(J("()=>window.__realm.adventure.hero.equip.weapon.id") == "arming-sword" and J("()=>document.activeElement?.dataset?.i") == str(si), "X on a square wears it, the highlight staying put")
    padset(press=[9]); steps(1); padset(); steps(1)
    check(tab() == "log" and "Lately" in J("()=>document.getElementById('heroSheet').innerText"), f"Menu turns to the journal ({tab()})")
    padset(press=[3]); steps(1); padset(); steps(1)
    padset(press=[8]); steps(1); padset(); steps(1)
    check(J("()=>window.__realm.mode") == "map", "View goes to the map")
    padset(press=[0]); steps(1); padset(); steps(1)
    check(J("()=>!document.getElementById('travelWin').hidden"), "A on the map offers travel there")
    padset(press=[13]); steps(1); padset(); steps(10); padset(press=[0]); steps(1); padset(); steps(1)
    check(J("()=>window.__realm.mode") == "fpv", f"the D-pad moves to a button on it and A presses it (here: walk, or drop in) ({J('()=>window.__realm.mode')})")
    # 6. lairs (world/lairs.ts, game/lairlife.ts, game/lore.ts): a place found tells of dangers near; a den's wolves rest
    #    until you come close; killing them all clears it (saved, and said); a camp's bandits likewise
    def go(name):
        J("()=>{window.__pause=false}"); tap_view(name)
        pg.wait_for_timeout(800); pg.wait_for_function("window.__realm.queue===0", timeout=200000); J("()=>{window.__pause=true}")
        for _ in range(45): J("()=>window.__realm.step(1/30)")
    def bot(steps):
        holding = False
        for k in range(steps):
            w = J(near)
            if w is None and k > 30: break
            if w:
                if w["crouch"] and not holding: J("()=>__T('pointerdown',300,400)"); holding = True; pg.wait_for_timeout(300)
                elif holding and not w["crouch"]: J("()=>__T('pointerup',300,400)"); holding = False
                elif not holding and w["d"] < 2.8 and w["s"] == "stagger": J("()=>{__T('pointerdown',300,400);__T('pointerup',300,400)}")
                elif not holding and w["s"] in ("rest", "home"): J("()=>{const r=window.__realm,P=r.P;P.x+=Math.cos(P.yaw)*.12;P.y+=Math.sin(P.yaw)*.12}")  # (walk up to them)
            J("()=>window.__realm.step(1/30)")
        if holding: J("()=>__T('pointerup',300,400)")
        return k
    J("()=>{const h=window.__realm.adventure.hero;h.stats.grit=40;h.stats.might=14;h.hp=40+h.stats.grit*10+h.level*4;h.stamina=200}")  # (a strong hero: this tests the lairs, not the fighting)
    k0 = len(J("()=>Object.keys(window.__realm.adventure.lore.known)"))
    J("()=>{const P=window.__realm.P;P.x=-29963;P.y=2290}")
    for _ in range(150): J("()=>window.__realm.step(1/30)")
    k1 = len(J("()=>Object.keys(window.__realm.adventure.lore.known)"))
    check(k1 > k0, f"the capital tells of dangers near ({k1 - k0} rumours)")
    go("A wolf den")
    den = J("()=>window.__realm.adventure.creatures.filter(c=>c.home).map(c=>c.kind+':'+c.state)")
    check(len(den) >= 2 and all(x == "wolf:rest" for x in den), f"the den's wolves rest at home ({den})")
    lair = J("()=>window.__realm.adventure.creatures.find(c=>c.home).home.lair")
    check(J("()=>window.__realm.adventure.containers.some(c=>c.name==='Bones in the den')"), "the den holds bones to search")
    bot(2500)
    for _ in range(300): J("()=>window.__realm.step(1/30)")  # (one may have run: it's gone once it's well away)
    check(lair in J("()=>window.__realm.adventure.lore.cleared"), "killing the pack clears the den (saved with the lore)")
    check("quiet now" in J("()=>[...document.querySelectorAll('#heroFeed div')].map(d=>d.textContent).join(' | ')"), "and you're told")
    go("A bandit camp")
    camp = J("()=>window.__realm.adventure.creatures.filter(c=>c.home).map(c=>c.kind+':'+c.state)")
    check(len(camp) >= 3 and all(x == "bandit:rest" for x in camp), f"the camp's bandits stand about the fire ({camp})")
    check(J("()=>window.__realm.adventure.containers.some(c=>c.name.includes('stash'))"), "their stash is there to take")
    J("()=>{const h=window.__realm.adventure.hero;h.hp=40+h.stats.grit*10+h.level*4}")
    lair = J("()=>window.__realm.adventure.creatures.find(c=>c.home).home.lair")
    bot(4000)
    for _ in range(300): J("()=>window.__realm.step(1/30)")
    check(lair in J("()=>window.__realm.adventure.lore.cleared"), "killing the bandits breaks the camp")
    # 6b. high points (world/lookouts.ts, game/lookouts.ts): at a watchtower's foot the use button climbs it; on top you
    #     look out (signs of the lairs round it; the high point marked, saved with the lore); it climbs down again
    go("A watchtower")
    T = J("""()=>{const r=window.__realm,A=r.adventure,P=r.P,o=A.lookoutsNear(P.x-40,P.y-40,P.x+40,P.y+40).find(o=>o.kind==='watch'),L=o&&A.lookoutLayout(o);if(!L)return null;
      const hs=L.houses[0];P.x=o.x+Math.cos(hs.rot)*(hs.a+1);P.y=o.y+Math.sin(hs.rot)*(hs.a+1);P.yaw=hs.rot+Math.PI;return {id:o.id,h:hs.h}}""")
    check(T is not None, "there's a watchtower by its view")
    for _ in range(10): J("()=>window.__realm.step(1/30)")
    J("()=>{window.__pause=false}"); pg.wait_for_timeout(300); J("()=>{window.__pause=true}")  # (the button follows you frame by frame)
    label = J("()=>document.getElementById('lootPrompt').textContent")
    check(label == "Climb the watchtower", f"at its foot the button offers to climb it ({label!r})")
    J("()=>document.activeElement&&document.activeElement.blur()"); pg.keyboard.press("r")
    for _ in range(120): J("()=>window.__realm.step(1/30)")
    z = J("()=>window.__realm.P.z")
    check(z > T["h"] + 8, f"R climbs it ({z - T['h']:.1f} over its foot)")
    check(T["id"] in J("()=>window.__realm.adventure.lore.looked"), "on top you look out, and the high point is marked")
    feed = J("()=>[...document.querySelectorAll('#heroFeed div')].map(d=>d.textContent).join(' | ')")
    check("From the watchtower" in feed, f"and you're told what you see ({feed[-120:]!r})")
    J("()=>{window.__pause=false}"); pg.wait_for_timeout(300); J("()=>{window.__pause=true}")
    label = J("()=>document.getElementById('lootPrompt').textContent")
    check(label == "Climb down", f"from the top the button climbs down ({label!r})")
    pg.keyboard.press("r")
    for _ in range(10): J("()=>window.__realm.step(1/30)")
    z = J("()=>window.__realm.P.z")
    check(abs(z - T["h"]) < 1.5, f"R takes you down to its door ({z - T['h']:.1f} over its foot)")
    # 6c. trade, the horse and travel (game/market.ts, game/horse.ts, game/journey.ts): in a place the use button trades;
    #     selling pays, buying costs; the stable hires a horse that you ride (quicker) and give back for the deposit; a
    #     tap on the map plans a journey, and walking it brings you there in first person
    go("A city's market"); J("()=>{window.__pause=false;window.__realm.adventure.hero.gold=300}"); pg.wait_for_timeout(400)
    probs = J("()=>window.__realm.adventure.talkProblems()")
    check(probs == [], f"the talk scripts read cleanly ({probs[:3]})")
    roles = J("()=>{const r=window.__realm,P=r.P;return r.settlements.near(P.x-150,P.y-150,P.x+150,P.y+150).flatMap(st=>{const K=r.adventure.keepersOf(st);return [...K.keepers.map(k=>k.role),...(K.board?['board']:[])]})}")
    check(all(r in roles for r in ["butcher", "baker", "smith", "innkeeper", "stablemaster", "carter", "board"]), f"a city's people stand at their posts ({sorted(set(roles))})")
    def face(role):  # (stands you in front of the nearest keeper in that role, or the board, facing them; the button follows frame by frame)
        J(f"""()=>{{const r=window.__realm,P=r.P,R={json.dumps(role)};for(const st of r.settlements.near(P.x-150,P.y-150,P.x+150,P.y+150)){{const K=r.adventure.keepersOf(st),k=R==='board'?K.board:K.keepers.find(k=>k.role===R);
          if(k){{const d=R==='board'?1.4:2.2;P.x=k.x+Math.cos(k.yaw)*d;P.y=k.y+Math.sin(k.yaw)*d;P.yaw=k.yaw+Math.PI;return}}}}}}""")
        pg.wait_for_timeout(300); return J("()=>document.getElementById('lootPrompt').textContent")
    J("()=>{window.__realm.daytime.hour=12}")
    label = face("butcher")
    for _ in range(25):
        bk = J("()=>document.getElementById('barkLine')?.textContent||''")
        if bk: break
        pg.wait_for_timeout(250)
    check(":" in bk, f"folk say something as you pass ({bk!r})")
    check(label.startswith("Talk to ") and label.endswith(", the butcher"), f"at a stall the button talks to its merchant ({label!r})")
    pg.locator("#lootPrompt").click(); pg.wait_for_timeout(900)
    said = J("()=>document.querySelector('#talkWin .said').textContent")
    check(J("()=>!document.getElementById('talkWin').hidden") and len(said) > 10 and pg.locator("#talkWin [data-to]").count() >= 2, f"who says something, and gives you choices ({said[:60]!r})")
    J("()=>{const h=window.__realm.adventure.hero,i=Math.max(0,h.pack.findIndex(x=>!x));h.pack[i]={id:'wolf-meat',grade:1,n:3}}")
    pg.locator('#talkWin [data-to="/trade"]').click(); pg.wait_for_timeout(200)
    check(J("()=>!document.getElementById('marketWin').hidden&&document.getElementById('talkWin').hidden"), "and opens their counter")
    g0 = J("()=>window.__realm.adventure.hero.gold"); cells = pg.locator("#marketWin .grid > button:has(img)")
    cells.first.click(); cells.first.click(); g1 = J("()=>window.__realm.adventure.hero.gold")
    check(g1 < g0, f"buying costs ({g0} → {g1})")
    pg.locator("#marketWin [data-tab=sell]").click(); no = pg.locator("#marketWin .grid .no").count()
    cells.first.click(); cells.first.click(); g2 = J("()=>window.__realm.adventure.hero.gold")
    check(g2 > g1 and no > 0, f"they buy their own trade's goods ({g1} → {g2}) and not the rest ({no} dimmed)")
    pg.locator("#marketWin [data-back]").click(); pg.wait_for_timeout(200)
    check(J("()=>!document.getElementById('talkWin').hidden"), "Back returns to the talk")
    pg.locator('#talkWin [data-to="news"]').click(); pg.wait_for_timeout(1500)
    news = J("()=>document.querySelector('#talkWin .said').textContent")
    check(len(news) > 10, f"and they have news ({news[:70]!r})")
    pg.locator('#talkWin [data-to="/bye"]').click()
    # the notice board: notices from what's round it; taking one; done, it's handed in here for its reward
    label = face("board")
    check(label == "Read the notice board", f"by the inn's door, the notice board ({label!r})")
    pg.locator("#lootPrompt").click(); pg.wait_for_timeout(200)
    paid = J("()=>document.querySelector('#marketWin .msg')?.textContent||''")
    check("pays you" in paid, f"the den you cleared near it earns a bounty there ({paid!r})")
    n = pg.locator("#marketWin [data-take]").count()
    check(n >= 2, f"the board has notices ({n})")
    for _ in range(n): pg.locator("#marketWin [data-take]").first.click()
    taken = J("()=>window.__realm.adventure.quests.taken.map(q=>q.task.kind)")
    check(len(taken) == n, f"taking them makes them yours ({taken})")
    J("""()=>{const A=window.__realm.adventure,q=A.quests.taken.find(q=>q.task.kind==='clear'||q.task.kind==='scout');window.__q=q.id;
      if(q.task.kind==='clear')A.lore.cleared.push(q.task.lair);else A.lore.looked.push(q.task.look)}""")
    pg.locator("#marketWin [data-close]").click(); pg.locator("#lootPrompt").click(); pg.wait_for_timeout(200)
    paid = J("()=>document.querySelector('#marketWin .msg')?.textContent||''")
    check("Done:" in paid and not J("()=>window.__realm.adventure.quests.taken.some(q=>q.id===window.__q)"), f"a quest done is handed in for its reward ({paid[-60:]!r})")
    pg.locator("#marketWin [data-close]").click()
    pg.keyboard.press("KeyJ"); pg.wait_for_timeout(100)
    jt = J("()=>document.getElementById('heroSheet').innerText")
    still = J("()=>window.__realm.adventure.quests.taken.filter(q=>q.state==='open').map(q=>q.title)")
    check(not J("()=>document.getElementById('heroSheet').hidden") and all(t in jt for t in still) and "Done:" in jt, f"the journal (J): the quests still open and what happened ({jt[:160]!r})")
    check(J("()=>window.__realm.adventure.journal.places.length") >= 1 and "strides" in jt, f"it knows the places you've found and which way they are ({J('()=>window.__realm.adventure.journal.places.map(p=>p.name)')})")
    pg.keyboard.press("KeyJ"); pg.wait_for_timeout(100)
    check(J("()=>document.getElementById('heroSheet').hidden"), "J again shuts it")
    J("()=>{const h=window.__realm.adventure.hero;h.hp=10}"); face("innkeeper"); pg.locator("#lootPrompt").click(); pg.wait_for_timeout(200)
    pg.locator('#talkWin [data-to="/bed"]').click()
    hp, hour = J("()=>[window.__realm.adventure.hero.hp,window.__realm.daytime.hour]")
    check(hp > 50 and abs(hour - 7) < .2, f"a bed from the innkeeper: you wake at seven, rested ({hp:.0f} health, {hour:.2f})")
    pg.locator('#talkWin [data-to="/bye"]').click()
    label = face("stablemaster"); pg.locator("#lootPrompt").click(); pg.wait_for_timeout(200); pg.locator('#talkWin [data-to="/stable"]').click(); pg.locator("#marketWin [data-act=hire]").click()
    check(J("()=>!!window.__realm.adventure.travel.horse?.hired"), f"the stablemaster hires out a horse ({label!r})")
    pg.locator("#marketWin [data-close]").click()
    J("()=>{const r=window.__realm,H=r.adventure.travel.horse,P=r.P;P.x=H.x+1.5;P.y=H.y;P.yaw=Math.PI}"); pg.wait_for_timeout(300)
    label = J("()=>document.getElementById('lootPrompt').textContent")
    check(label == "Ride the hired horse", f"by it the button rides it ({label!r}; {J('()=>{const r=window.__realm,H=r.adventure.travel.horse,P=r.P;return [H&&H.x-P.x,H&&H.y-P.y,P.yaw,window.__pause,!document.getElementById(`talkWin`).hidden,!document.getElementById(`marketWin`).hidden]}')}; errors {errors[:2]})")
    pg.locator("#lootPrompt").click(); pg.wait_for_timeout(300)
    check(J("()=>window.__realm.adventure.travel.riding&&window.__realm.P.pace>=1.8"), f"riding is quicker (pace {J('()=>window.__realm.P.pace')})")
    pg.locator("#lootPrompt").click(); pg.wait_for_timeout(300)
    check(not J("()=>window.__realm.adventure.travel.riding"), "and the button gets you down")
    g3 = J("()=>window.__realm.adventure.hero.gold"); face("stablemaster"); pg.locator("#lootPrompt").click(); pg.wait_for_timeout(200)
    pg.locator('#talkWin [data-to="/stable"]').click(); pg.locator("#marketWin [data-act=back]").click()
    check(J("()=>window.__realm.adventure.travel.horse")is None and J("()=>window.__realm.adventure.hero.gold") == g3 + 40, "given back, the deposit comes back")
    pg.locator("#marketWin [data-close]").click()
    # in a village there are no stalls: whoever you talk to sells what their household has
    hour0 = J("()=>window.__realm.daytime.hour")  # (the rain view sets its own hour: the later tests keep the clock they had)
    tap_view("Rain in the village"); pg.wait_for_timeout(800); pg.wait_for_function("window.__realm.queue===0", timeout=90000)
    J("()=>{window.__pause=true;window.__realm.daytime.hour=11}"); who = None
    for _ in range(40):
        who = J("()=>{const r=window.__realm,P=r.P,a=r.adventure.aboutNear(P.x,P.y,120)[0];if(!a)return null;P.x=a.x-1.6;P.y=a.y;P.yaw=0;return a.id}")
        if who is not None: break
        J("()=>window.__realm.step(1)")
    J("()=>{window.__pause=false}"); pg.wait_for_timeout(150); J("()=>{window.__pause=true}"); label = J("()=>document.getElementById('lootPrompt').textContent")
    pg.locator("#lootPrompt").click(); pg.wait_for_timeout(200)
    has = pg.locator('#talkWin [data-to="/trade"]').count()
    if has: pg.locator('#talkWin [data-to="/trade"]').click()
    g4 = J("()=>window.__realm.adventure.hero.gold"); cells = pg.locator("#marketWin .grid > button:has(img)")
    if cells.count(): cells.first.click(); cells.first.click()
    check(who is not None and label.startswith("Talk to ") and has and J("()=>window.__realm.adventure.hero.gold") < g4, f"in a village, folk out and about sell what they have ({label!r})")
    pg.locator("#marketWin [data-close]").click(); go("A city's market"); J(f"()=>{{window.__realm.daytime.hour={hour0};window.__pause=false}}")
    J("()=>{window.__realm.adventure.creatures.length=0;const r=window.__realm;r.enterMap();r.MC.x=r.P.x+300;r.MC.y=r.P.y}"); pg.wait_for_timeout(600)
    J("()=>{const r=window.__realm;r.MC.x=r.P.x+300;r.MC.y=r.P.y}"); pg.wait_for_timeout(200)
    box = pg.locator("#view").bounding_box(); pg.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2); pg.wait_for_timeout(1200)
    check(pg.locator("#travelWin [data-pace=walk]").count() == 1, f"a tap on the map plans a journey ({J('()=>document.getElementById(\'travelWin\').innerText')[:80]!r})")
    x0 = J("()=>window.__realm.P.x"); pg.locator("#travelWin [data-pace=walk]").click()
    for _ in range(30):
        pg.wait_for_timeout(500)
        if J("()=>window.__realm.mode") == "fpv": break
    d = J("()=>window.__realm.P.x") - x0
    check(J("()=>window.__realm.mode") == "fpv" and (d > 250 or J("()=>window.__realm.adventure.creatures.length") > 0), f"walking it brings you there, or trouble finds you on the way ({d:.0f} along)")
    J("()=>{window.__pause=true;window.__realm.adventure.creatures.length=0}")
    # 6d. sorcery (game/sorcery.ts): a relic in a ruined tower's rubble gives witchfire, which burns what's in front and
    #     costs corruption; a pact at a shrine's altar gives the ward and the far eye; deep enough, a place shuts its doors
    go("A ruined tower")
    R = J("""()=>{const r=window.__realm,A=r.adventure,P=r.P,o=A.lookoutsNear(P.x-40,P.y-40,P.x+40,P.y+40).find(o=>o.kind==='ruin'),L=o&&A.lookoutLayout(o);if(!L)return null;
      const hs=L.houses[0];P.x=o.x+Math.cos(hs.rot)*(hs.a+1);P.y=o.y+Math.sin(hs.rot)*(hs.a+1);P.yaw=hs.rot+Math.PI;return {id:o.id,h:hs.h}}""")
    for _ in range(10): J("()=>window.__realm.step(1/30)")
    J("()=>{window.__pause=false}"); pg.wait_for_timeout(400); J("()=>{window.__pause=true}")  # (the use button follows you frame by frame)
    J("()=>document.activeElement&&document.activeElement.blur()"); pg.keyboard.press("r")
    for _ in range(30): J("()=>window.__realm.step(1/30)")
    check(R is not None and J("()=>window.__realm.adventure.containers.some(c=>c.name==='Something in the rubble')"), "on a ruin's broken floor, something lies in the rubble")
    J("()=>{const A=window.__realm.adventure,c=A.containers.find(c=>c.name==='Something in the rubble'),P=window.__realm.P;P.x=c.x-1;P.y=c.y;P.yaw=0}")
    for _ in range(5): J("()=>window.__realm.step(1/30)")
    pg.keyboard.press("r"); pg.keyboard.press("r")
    for _ in range(10): J("()=>window.__realm.step(1/30)")
    relic = J("()=>window.__realm.adventure.hero.pack.filter(Boolean).map(i=>i.id).find(i=>i==='ember-brand'||i==='far-eye-stone')")
    check(relic is not None, f"a relic, taken ({relic})")
    c0 = J("()=>window.__realm.adventure.sorcery.corruption")
    if relic == 'ember-brand':
        J("""()=>{const r=window.__realm,A=r.adventure,P=r.P;A.creatures.length=0;A.spawnPack(1,6);for(let i=0;i<5&&!A.creatures.length;i++)r.step(1/30);const c=A.creatures[0];c.x=P.x+Math.cos(P.yaw)*8;c.y=P.y+Math.sin(P.yaw)*8;c.state='rest';c.hp=99}""")
        pg.keyboard.press("1"); fly = J("()=>window.__realm.adventure.bolts.length"); s0 = J("()=>window.__realm.adventure.spells()")
        for _ in range(15): J("()=>window.__realm.step(1/30)")
        hp = J("()=>window.__realm.adventure.creatures[0]?.hp")
        check(fly == 1 and s0 > 0 and hp is not None and hp < 99, f"witchfire flies from your hand ({fly} bolt, {s0} shown) and burns what's in front of you ({hp})")
    else:
        pg.keyboard.press("1"); J("()=>window.__realm.step(1/30)"); s0 = J("()=>window.__realm.adventure.spells()")
        check(s0 > 0, f"the far eye opens in the sky ahead ({s0} shown)")
        for _ in range(5): J("()=>window.__realm.step(1/30)")
    check(J("()=>window.__realm.adventure.sorcery.corruption") > c0, "and every use costs corruption")
    J("()=>{window.__realm.adventure.creatures.length=0}")
    go("A shrine"); J("()=>{window.__realm.adventure.creatures.length=0}")
    J("""()=>{const r=window.__realm,A=r.adventure,P=r.P,l=A.lairsNear(P.x-60,P.y-60,P.x+60,P.y+60).find(l=>l.kind==='shrine'),L=A.lairLayout(l),a=L.houses.find(h=>h.kind===24);
      const ox=a.x-L.stash[0],oy=a.y-L.stash[1],d=Math.hypot(ox,oy)||1;P.x=a.x+ox/d*1.4;P.y=a.y+oy/d*1.4;P.yaw=Math.atan2(-oy,-ox)}""")  # (the altar's far side from the offerings)
    for _ in range(5): J("()=>window.__realm.step(1/30)")
    pg.keyboard.press("r"); pg.wait_for_timeout(100)
    check(J("()=>!document.getElementById('pactWin').hidden"), "at the shrine's altar you can kneel, and something offers a pact")
    pg.locator("#pactWin [data-yes]").click()
    ps = J("()=>window.__realm.adventure.sorcery.pacts.length")
    check(ps == 1, f"the pact made ({J('()=>window.__realm.adventure.sorcery.pacts.map(p=>p.patron)')})")
    J("()=>{window.__realm.adventure.hero.stamina=99}"); r0 = J("()=>window.__realm.adventure.cast('ward')"); J("()=>window.__realm.step(1/30)"); J("()=>window.__realm.step(1/30)")
    n = J("()=>window.__realm.adventure.spells()")
    check(r0 is None and n >= 5, f"the black ward: runes turning round you, shadows at your knees ({n} shown)")
    # the patron's demand: kneel again; take it; met, kneel again: gold, and a favour owed (every power stronger)
    for _ in range(5): J("()=>window.__realm.step(1/30)")
    J("()=>{window.__pause=false}"); pg.wait_for_timeout(300); J("()=>{window.__pause=true}"); label = J("()=>document.getElementById('lootPrompt').textContent")
    pg.keyboard.press("r"); pg.wait_for_timeout(100)
    dem = J("()=>document.getElementById('pactWin').innerText")
    check(label.startswith("Kneel before ") and pg.locator("#pactWin [data-take]").count() == 1, f"kneel again, and the patron makes a demand ({dem[:90]!r})")
    pg.locator("#pactWin [data-take]").click()
    q = J("()=>window.__realm.adventure.quests.taken.find(q=>q.tpl==='patron')")
    check(q is not None, f"taken, it's one of your quests ({q and q['title']!r})")
    J("""()=>{const A=window.__realm.adventure,q=A.quests.taken.find(q=>q.tpl==='patron'),h=A.hero;if(q.task.kind==='clear')A.lore.cleared.push(q.task.lair);
      else{const i=Math.max(0,h.pack.findIndex(x=>!x));h.pack[i]={id:q.task.item,grade:1,n:q.task.n}}}""")
    J("()=>document.activeElement&&document.activeElement.blur()"); J("()=>{window.__pause=false}"); pg.wait_for_timeout(200); J("()=>{window.__pause=true}")
    g0 = J("()=>window.__realm.adventure.hero.gold"); pg.keyboard.press("r"); pg.wait_for_timeout(100)
    if pg.locator("#pactWin [data-meet]").count() == 0: print("     (no offer:", repr(J("()=>[document.getElementById('lootPrompt').textContent,document.getElementById('pactWin').innerText,JSON.stringify(window.__realm.adventure.quests.taken.filter(q=>q.tpl==='patron').map(q=>[q.task,q.state]))]")), ")")
    else: pg.locator("#pactWin [data-meet]").click()
    fav = J("()=>Object.values(window.__realm.adventure.sorcery.favour).reduce((a,b)=>a+b,0)")
    check(fav == 1 and J("()=>window.__realm.adventure.hero.gold") > g0, f"met and offered up: gold, and a favour owed ({fav})")
    # the red draught (a grave cup from a barrow) draws life into you; the dread (the Pale Rider's gift) sends them running
    J("""()=>{const r=window.__realm,A=r.adventure,P=r.P,h=A.hero,i=Math.max(0,h.pack.findIndex(x=>!x));h.pack[i]={id:'grave-cup',grade:1,n:1};h.hp=20;h.stamina=99;
      A.creatures.length=0;A.spawnPack(1,6);for(let k=0;k<5&&!A.creatures.length;k++)r.step(1/30);const c=A.creatures[0];c.x=P.x+Math.cos(P.yaw)*5;c.y=P.y+Math.sin(P.yaw)*5;c.state='rest';c.hp=99}""")
    r1 = J("()=>window.__realm.adventure.cast('drain')"); hp1 = J("()=>[window.__realm.adventure.creatures[0].hp,window.__realm.adventure.hero.hp]")
    check(r1 is None and hp1[0] < 99 and hp1[1] > 20, f"the red draught draws life out of it and into you ({hp1})")
    J("()=>{const A=window.__realm.adventure;A.sorcery.pacts.push({shrine:-7,patron:'The Pale Rider'});A.creatures[0].hp=99;A.creatures[0].state='rest'}")
    r2 = J("()=>window.__realm.adventure.cast('fear')"); st = J("()=>window.__realm.adventure.creatures[0].state")
    check(r2 is None and st == "flee", f"the dread sends it running ({st})")
    J("()=>{const A=window.__realm.adventure,S=A.sorcery;S.pacts=S.pacts.filter(p=>p.shrine!==-7);A.creatures.length=0;const h=A.hero;h.pack=h.pack.map(i=>i&&i.id==='grave-cup'?null:i)}")
    J("()=>{window.__realm.adventure.sorcery.corruption=55;window.__realm.adventure.travel.goodwill={}}"); tap_view("A city's market"); J("()=>{window.__pause=false}"); pg.wait_for_timeout(600)  # (a place that thinks well of you would still let you in)
    face("butcher"); pg.locator("#lootPrompt").click(); pg.wait_for_timeout(1500)
    check(pg.locator('#talkWin [data-to="/trade"]').count() == 0 and "not" in J("()=>document.querySelector('#talkWin .said').textContent"), f"deep enough in corruption, they won't deal with you ({J('()=>document.querySelector(`#talkWin .said`).textContent')!r})")
    tk = J("()=>[+getComputedStyle(document.getElementById('taintEdge')).opacity>0,document.body.classList.contains('fpv')]")
    check(tk[0], f"and the world looks it: dark at the edges of your sight ({tk})")
    pg.locator('#talkWin [data-to="/bye"]').click(); J("()=>{const S=window.__realm.adventure.sorcery;S.corruption=0;S.pacts.length=0;S.told=0;const h=window.__realm.adventure.hero;h.pack=h.pack.map(i=>i&&i.id.match(/brand|stone/)?null:i);window.__pause=true}")
    tap_view("A first fight")
    J("()=>{window.__pause=false}"); J("()=>{window.__realm.enterMap && 0}")

    # 7. feel: a cut that lands freezes the fight a few frames (more for a heavy one), throws sparks and a number; a cut
    #    pressed too soon comes out when it can; a jump let go early is a short hop; sound starts on a touch
    go("A first fight"); J("()=>{window.__realm.adventure.creatures.length=0}")
    J("""()=>{const r=window.__realm,P=r.P,A=r.adventure;A.spawnPack(1,6);for(let i=0;i<5&&!A.creatures.length;i++)r.step(1/30);const c=A.creatures[0];c.x=P.x+Math.cos(P.yaw)*2;c.y=P.y+Math.sin(P.yaw)*2;c.state='stagger';c.t=3;A.hero.stamina=100}""")
    J("()=>{__T('pointerdown',300,400);__T('pointerup',300,400)}")
    for _ in range(6): J("()=>window.__realm.step(1/30)")
    stop = J("()=>window.__realm.feel.stop"); combo = J("()=>window.__realm.adventure.fight.combo")
    check(stop > 0 or combo >= 1, f"a heavy cut lands with hit-stop ({stop:.3f} s) and counts toward a combo ({combo})")
    J("()=>{__T('pointerdown',300,400);__T('pointerup',300,400)}"); J("()=>window.__realm.step(1/30)")
    check(J("()=>!!window.__realm.adventure.fight.queued"), "a cut pressed during the last one waits its turn")
    for _ in range(20): J("()=>window.__realm.step(1/30)")
    check(J("()=>window.__realm.adventure.fight.queued===null"), "and comes out when it can")
    J("()=>{window.__realm.adventure.creatures.length=0}")
    for _ in range(30): J("()=>window.__realm.step(1/30)")
    J("()=>document.activeElement&&document.activeElement.blur()")  # (Space on a focused button presses the button)
    pg.keyboard.down("Space"); J("()=>window.__realm.step(1/30)"); v0 = J("()=>window.__realm.P.vz"); pg.keyboard.up("Space"); v1 = J("()=>window.__realm.P.vz")
    check(v0 > 4 and v1 < v0 * .6, f"a jump let go early is a short hop ({v0:.1f} → {v1:.1f})")
    pg.locator("#soundBtn").click(); pg.locator("#soundBtn").click()
    check(J("()=>window.__realm.sound.started"), f"sound starts on a touch ({J('()=>window.__realm.sound')})")
    # ... a cut reaches about its sword's length and a little more, no further
    J("()=>{window.__realm.adventure.creatures.length=0}")
    def reach(d):
        J("""([d])=>{const r=window.__realm,P=r.P,A=r.adventure;A.creatures.length=0;A.spawnPack(1,6);for(let i=0;i<5&&!A.creatures.length;i++)r.step(1/30);const c=A.creatures[0];
          c.x=P.x+Math.cos(P.yaw)*d;c.y=P.y+Math.sin(P.yaw)*d;c.state='stagger';c.t=3;c.hp=99;A.hero.stamina=100;A.fight.since=0}""", d)
        for _ in range(12): J("()=>window.__realm.step(1/30)")
        J("()=>{__T('pointerdown',300,400);__T('pointerup',300,400)}")
        for _ in range(12): J("()=>window.__realm.step(1/30)")
        return J("()=>window.__realm.adventure.creatures[0].hp") < 99
    near_hit, far_hit = reach(2.4), reach(3.3)
    check(near_hit and not far_hit, f"a cut reaches a wolf 2.4 away ({near_hit}) but not one 3.3 away ({far_hit})")
    J("()=>{window.__realm.adventure.creatures.length=0}")
    # ... and at low health the world drains of colour (both canvases: the GL one is drawn over the CPU one)
    J("()=>{const h=window.__realm.adventure.hero;h.hp=h.hp*0+4;window.__pause=false}"); pg.wait_for_timeout(1200)
    f = J("()=>[document.getElementById('view').style.filter,document.getElementById('glview')?.style.filter??'saturate']")
    check(all('saturate' in x for x in f), f"low health drains the colour ({f})")
    J("()=>{const h=window.__realm.adventure.hero;h.hp=999}"); pg.wait_for_timeout(1500)
    f = J("()=>[document.getElementById('view').style.filter,document.getElementById('glview')?.style.filter??'']"); J("()=>{window.__pause=true}")
    check(f == ['', ''], f"and comes back with health ({f})")

    # 7b. events (game/events.ts): a slot in a town picks something to happen round you; a thief takes your gold and
    #     runs, and you catch them; a second thief in that town is a gang's (escalation), the first never comes back
    #     there; the same thing never twice running; bandits on the road take a toll; a star falls in the wild; corrupt,
    #     a voice speaks to you out there
    go("A city's market"); J("()=>{const A=window.__realm.adventure,E=A.events;A.hero.gold=100;window.__realm.daytime.hour=12;E.EVENTS.RATE=1;E.EVENTS.WALK=0;E.history().done=[];E.history().fired=[];E.history().last=-99;window.__pause=false}")
    for _ in range(20):
        a = J("()=>window.__realm.adventure.events.active()")
        if a: break
        pg.wait_for_timeout(250)
    check(a is not None and a["id"] in ("pickpocket", "crier", "preacher"), f"in a town, something happens round you before long ({a and a['id']})")
    J("()=>{const A=window.__realm.adventure,E=A.events;E.EVENTS.RATE=0;E.history().fired=[];A.hero.gold=100}")
    J("()=>window.__realm.adventure.events.force('pickpocket')"); J("()=>{window.__pause=true}"); d0 = J("()=>{const r=window.__realm,f=r.adventure.events.active().folk[0];return Math.hypot(f.x-r.P.x,f.y-r.P.y)}")
    for _ in range(400):
        if J("()=>window.__realm.adventure.hero.gold") < 100: break
        J("()=>window.__realm.step(1/30)")
    g0 = J("()=>window.__realm.adventure.hero.gold"); check(d0 > 10, f"the thief comes from off to one side, not out of nowhere ({d0:.0f} strides)")
    J("""()=>{const r=window.__realm,P=r.P,f=r.adventure.events.active().folk[0];P.x=f.x-1.2;P.y=f.y;P.yaw=0}"""); J("()=>{window.__pause=false}"); pg.wait_for_timeout(400); J("()=>{window.__pause=true}")
    label = J("()=>document.getElementById('lootPrompt').textContent"); pg.locator("#lootPrompt").click(); pg.wait_for_timeout(300)
    pg.locator('#talkWin [data-to="/do:reeve"]').click(); g1 = J("()=>window.__realm.adventure.hero.gold")
    check(g0 < 100 and label == "Grab the thief" and g1 > 100, f"a thief lifts your purse ({100 - g0} gold); caught, you get it back and more ({g1})")
    pg.locator('#talkWin [data-to="/bye"]').click(); J("()=>{window.__pause=false}")
    el = J("()=>window.__realm.adventure.events.eligible()")
    check("thieves" in el and "pickpocket" not in el, f"the next thief in that town is a gang's, and the lone one doesn't come back ({el})")
    J("()=>window.__realm.adventure.events.force('crier')"); J("()=>window.__realm.adventure.events.do('listen')"); el = J("()=>window.__realm.adventure.events.eligible()")
    check("crier" not in el, f"the same thing never happens twice running ({el})")
    go("A first fight"); J("()=>{window.__realm.adventure.creatures.length=0;window.__realm.adventure.hero.gold=40}")
    J("()=>window.__realm.adventure.events.force('toll')"); a = J("()=>window.__realm.adventure.events.active()")
    r = J("()=>window.__realm.adventure.events.do('pay')"); st = J("()=>window.__realm.adventure.creatures.map(c=>c.state)")
    check(a and a["creatures"] == 2 and "15 gold" in r["say"] and all(s == "flee" for s in st), f"bandits take a toll on the road, and let you pass ({st})")
    J("()=>{window.__realm.adventure.creatures.length=0}"); J("()=>window.__realm.adventure.events.force('star')"); a = J("()=>window.__realm.adventure.events.active()")
    chest = J("()=>window.__realm.adventure.containers.some(c=>c.items.some(i=>i.id==='star-iron'))")
    check(a and a["lights"] == 1 and chest, f"a star falls, and star-iron lies where it landed ({a and a['lights']} light)")
    J("()=>{window.__realm.adventure.creatures.length=0;window.__realm.adventure.sorcery.corruption=30}"); J("()=>window.__realm.adventure.events.force('whisper')"); pg.wait_for_timeout(300)
    wt = J("()=>!document.getElementById('talkWin').hidden&&document.querySelector('#talkWin .choices').innerText")
    check(bool(wt) and "Take it" in wt, f"tainted and alone, a voice speaks to you from the dark ({wt!r})")
    pg.locator('#talkWin [data-to="/do:refuse"]').click(); pg.locator('#talkWin [data-to="/bye"]').click()
    J("()=>{const A=window.__realm.adventure;A.sorcery.corruption=0;A.events.EVENTS.RATE=0;A.events.EVENTS.WALK=40}")

    # 8. the art rules (render/artrules.ts, render/spray.ts): on in the showcase, the button switches them off and on;
    #    spray rises at the foot of the falls while they're on
    go("Waterfall")
    for _ in range(40): J("()=>window.__realm.step(1/30)")
    sp = J("()=>[window.__realm.showcase.art.rules,window.__realm.showcase.spray,document.getElementById('artBtn').getAttribute('aria-pressed')]")
    check(sp[0] and sp[1] > 5 and sp[2] == 'true', f"the falls by the art rules spray at their foot ({sp})")
    # (the CPU view draws the falls from the rules' ramp, render/artrules.ts FALL_RAMP: its pale and white steps show)
    core = "()=>{const r=window.__realm;r.render();const v=document.getElementById('view'),d=v.getContext('2d').getImageData(0,0,v.width,v.height).data;let n=0;for(let i=0;i<d.length;i+=4)if((d[i]===0xf0&&d[i+1]===0xf5&&d[i+2]===0xf4)||(d[i]===0xdf&&d[i+1]===0xea&&d[i+2]===0xea))n++;return n}"
    white_on = J(core)
    for _ in range(6):  # (the falls' chunks can still be coming in: a few more frames)
        if white_on > 200: break
        J("()=>{window.__pause=false}"); pg.wait_for_timeout(500); J("()=>{window.__pause=true}"); white_on = J(core)
    J("()=>{window.__pause=false}"); pg.locator("#artBtn").click(); J("()=>{window.__pause=true}")
    for _ in range(5): J("()=>window.__realm.step(1/30)")
    white_off = J(core)
    ctx = J("()=>{const r=window.__realm;return [r.daytime.hour,r.weather.cloud,r.weather.rain,r.weather.hold,r.adventure.sorcery.corruption,r.mode]}")
    check(white_on > 200 and white_off < white_on / 10, f"the CPU view draws the falls by the rules ({white_on} white-core pixels, {white_off} without; hour, cloud, rain, hold, corruption, mode {ctx})")
    sp = J("()=>[window.__realm.showcase.art.rules,window.__realm.showcase.spray,document.getElementById('artBtn').getAttribute('aria-pressed')]")
    check(not sp[0] and sp[1] == 0 and sp[2] == 'false', f"and the button switches them off ({sp})")
    J("()=>{window.__pause=false}"); pg.locator("#artBtn").click(); J("()=>{window.__pause=true}")
    check(J("()=>window.__realm.showcase.art.rules"), "and on again")

    check(not errors, f"no page errors {errors[:2]}")
    browser.close()
print("ADVENTURE OK" if not fails else f"ADVENTURE FAILED: {len(fails)}")
sys.exit(1 if fails else 0)
