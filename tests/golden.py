"""Golden-output check for Endless Realm.
usage: python3 golden.py <html> <outdir>
Writes <outdir>/fingerprints.json (exact world-gen hashes) and <outdir>/*.png (frozen frames)."""
import sys, json, os
from playwright.sync_api import sync_playwright
HTML, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
FP_JS = """()=>{const r=window.__realm;
 const fnv=(u8,h)=>{for(let i=0;i<u8.length;i++){h^=u8[i];h=Math.imul(h,16777619)>>>0;}return h;};
 const out={};const CH=[[0,0],[5,-5],[-3,7],[65,2],[64,3],[4,-6],[-20,-20],[12,30],[-40,9],[100,-100]];
 for(const[cx,cy]of CH){const c=r.gen(cx,cy);const o={};for(const k of Object.keys(c).sort()){const v=c[k];
   if(ArrayBuffer.isView(v))o[k]=fnv(new Uint8Array(v.buffer,v.byteOffset,v.byteLength),2166136261);else o[k]=v;}out[cx+','+cy]=o;}
 const hs=new Float64Array(400);let i=0;for(let y=-10;y<10;y++)for(let x=-10;x<10;x++)hs[i++]=r.height(x*97.3+11,y*61.7-5);
 out.heights=fnv(new Uint8Array(hs.buffer),2166136261);return out;}"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME","/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1148, "height": 720}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.add_init_script("window.__noAuto=true;")
    pg.goto("file://" + os.path.abspath(HTML) + os.environ.get("HASH","#seed=7331"))
    pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')", timeout=120000)
    J = lambda c, *a: pg.evaluate(c, list(a))
    J("()=>window.__realm.setCruise(false)")
    pg.add_style_tag(content="body>*:not(#view):not(#glview){visibility:hidden!important}")
    json.dump(J(FP_JS), open(f"{OUT}/fingerprints.json", "w"), indent=1, sort_keys=True)
    def settle(ms=700):
        pg.evaluate("window.__pause=false"); pg.wait_for_timeout(400)
        pg.wait_for_function("window.__realm.queue===0", timeout=90000); pg.wait_for_timeout(ms)
    def shot(name, cam=None, ship=None):
        pg.evaluate("window.__pause=true"); pg.wait_for_timeout(120)
        J("()=>{const r=window.__realm;r.SHIPS.length=0;}")
        J("""([cam,ship])=>{const r=window.__realm;r.SHIPS.length=0;if(ship)r.SHIPS.push({x:ship[0],y:ship[1],hd:ship[2],sp:4,ph:1.3,wk:0,trail:[],v:ship[3]});
             if(cam)Object.assign(r.cam,cam);r.setTime(10);r.render();}""", cam, ship)
        pg.locator("#view").screenshot(path=f"{OUT}/{name}.png")
    def map_shot(name, x, y, z, a=.35):
        J("([x,y,z,a])=>{const r=window.__realm;if(r.mode!=='map')r.enterMap();r.MC.x=x;r.MC.y=y;r.MC.a=a;r.zoom(z);}", x, y, z, a); settle()
        # (the camera's height comes from the ground under it, so wait until that chunk is there)
        pg.wait_for_function("window.__realm.groundAt(window.__realm.MC.x,window.__realm.MC.y)!==null", timeout=120000)
        mz = "const r=window.__realm,g=r.groundAt(r.MC.x,r.MC.y);r.MC.z=Math.min(90,Math.max(0,g||0))*.8;"
        J("()=>{" + mz + "}"); settle(300)
        pg.evaluate("window.__pause=true"); pg.wait_for_timeout(120)
        J("([x,y])=>{" + mz + "r.MC.x=x;r.MC.y=y;}", x, y); shot(name)
    def fpv_shot(name, x, y, yaw, pitch, dz=1.6, fly=False, ship=None):
        J("([x,y,f,yaw,pitch])=>{const r=window.__realm;r.enterFPV(x,y,false);if(f&&!r.P.fly)r.setFly(true);r.P.yaw=yaw;r.P.pitch=pitch;}", x, y, fly, yaw, pitch); settle(900)
        pg.wait_for_function("([x,y])=>window.__realm.groundAt(x,y)!==null", arg=[x, y], timeout=120000)
        z = J("([x,y])=>window.__realm.groundAt(x,y)", x, y) or 0
        shot(name, {"x": x, "y": y, "z": z + dz, "yaw": yaw, "pitch": pitch}, ship)
    import math
    st = J("()=>[window.__realm.MC.x,window.__realm.MC.y-40]")
    map_shot("map_start", st[0], st[1] + 40, 3)
    map_shot("map_village_z6", -3362.14, 2546.14, 6)  # a village of 39 buildings (seed 7331, round), laid out by world/plan.ts
    map_shot("map_village_z2_rot", -3362.14, 2546.14, 2, 1.2)
    stp = J("""()=>{const r=window.__realm;for(let i=0;i<20000;i++){const a=i*2.39996,rr=60+i*4,x=Math.cos(a)*rr,y=Math.sin(a)*rr,q=r.probe(x,y);if(q.st>.7&&q.h>8&&q.h<30&&q.t>.45)return[x,y];}return null}""")
    map_shot("map_steppe", stp[0], stp[1], 2)
    map_shot("map_snow_coast", -4771, 14044, 3)  # a cold coast toward the pole: rolling, no terrace stripes
    def close_shot(name, x, y, d, a=.35):
        J("([x,y,d,a])=>{const r=window.__realm;if(r.mode!=='map')r.enterMap();r.MC.x=x;r.MC.y=y;r.MC.a=a;r.closeAt(d);}", x, y, d, a); settle(900)
        J("([x,y,d])=>{const r=window.__realm;r.MC.x=x;r.MC.y=y;r.closeAt(d);}", x, y, d); shot(name)
    close_shot("close_village_42", -3362.14, 2546.14, 42)
    close_shot("close_village_18", -3375.6, 2548.3, 18, 2.1)  # the smithy by the square
    bx, by = -2035.89, 4739.01; x, y = -2041.44, 4752.41  # a farmstead (seed 7331): its barn, from behind (round worlds have hardly any snowy ones)
    fpv_shot("fpv_barn", x, y, math.atan2(by - y, bx - x), .05)
    hx, hy = -3378.63, 2546.35; x, y = -3375.72, 2552.16  # the smithy, from the street in front of it
    fpv_shot("fpv_hedge", x, y, math.atan2(hy - y, hx - x) + .6, -.04)
    fpv_shot("fpv_village", x, y, math.atan2(hy - y, hx - x) + 3.7, -.04)
    fpv_shot("fpv_steppe", stp[0], stp[1], .4, -.12, dz=15.6, fly=True)
    J("()=>{const r=window.__realm;if(r.P.fly)r.setFly(false);}")
    sy = J("""([x,y])=>{for(let d=30;d<300;d+=5){const h=window.__realm.probe(x,y-d).h;if(h<-8)return y-d-14;}return y-80;}""", st[0], st[1])
    fpv_shot("fpv_ship", st[0], st[1], -math.pi / 2, -.1, dz=9, ship=[st[0] + 6, sy, 0.4, 2])
    print(json.dumps({"errors": errs[:5]}))
    b.close()
