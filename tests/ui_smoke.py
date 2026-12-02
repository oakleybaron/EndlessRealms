"""UI smoke test: click to drop in, walk, double-tap fly, M to map, zoom and view buttons. usage: python3 tests/ui_smoke.py [html]"""
import os, sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get("CHROME","/usr/bin/google-chrome"),args=["--no-sandbox"]);pg=b.new_page(viewport={"width":1148,"height":720});errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto("file://"+os.path.abspath(sys.argv[1] if len(sys.argv)>1 else "dist/index.html")+os.environ.get("HASH","#seed=7331"));pg.wait_for_function("window.__realm && document.getElementById('load').classList.contains('gone')",timeout=120000)
    R="window.__realm";E=pg.evaluate
    pg.mouse.click(574,420);pg.wait_for_timeout(1500);assert E(R+".mode")=="fpv", "click on land should drop into first person"
    pg.keyboard.down("KeyW");pg.wait_for_timeout(800);pg.keyboard.up("KeyW");
    pg.keyboard.press("Space");pg.wait_for_timeout(120);pg.keyboard.press("Space");pg.wait_for_timeout(300);assert E(R+".P.fly"), "double-tap Space should start flying"
    pg.keyboard.press("KeyM");pg.wait_for_timeout(600);assert E(R+".mode")=="map", "M should return to the map"
    pg.click("#zin");pg.wait_for_timeout(200);s1=E(R+".S");pg.click("#zout");pg.wait_for_timeout(200);assert E(R+".S")<s1, "zoom out should lower the pixel scale"
    pg.click("#walk");pg.wait_for_timeout(600);assert E(R+".mode")=="fpv", "walk button"
    pg.click("#map");pg.wait_for_timeout(600);assert E(R+".mode")=="map", "map button"; assert not errs, errs; print("ui smoke OK");b.close()
