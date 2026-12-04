"""Finds showcase views round a centre on a round world (docs/ARCHITECTURE.md, Showcase).
usage: python3 tools/showcase/views.py dist/index.html <seed> <x> <y> <radius>   (writes views.json)"""
import sys, os, json, math
from playwright.sync_api import sync_playwright
HTML, SEED, CX, CY, R = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5])
JS = "".join(l for l in open(os.path.join(os.path.dirname(__file__), "views.js")) if not l.startswith("//"))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 400, "height": 300}); pg.add_init_script("window.__noAuto=true;")
    pg.goto("file://" + os.path.abspath(HTML) + f"#seed={SEED}&cpu"); pg.wait_for_function("window.__realm", timeout=120000)
    r = pg.evaluate(JS, [CX, CY, R])
    json.dump(r, open("views.json", "w"), indent=1); print(json.dumps(r, indent=1)[:6000])
    b.close()
