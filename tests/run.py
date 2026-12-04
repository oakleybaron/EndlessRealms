"""Regression suite: python3 tests/run.py [--update]
Renders frozen frames and drives deterministic movement on dist/index.html and compares against tests/reference.
--update replaces the reference after an intentional change (review the new images first!)."""
import subprocess, sys, os, json, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T = os.path.join(ROOT, "tests"); HTML = os.path.join(ROOT, "dist/index.html")
OUT = os.path.join(T, "out"); REF = os.path.join(T, "reference")
def py(*a): subprocess.run([sys.executable, *a], check=True, cwd=ROOT)
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
# software renderer (exact reference) and game logic; input/motion checks run on it because software GL is slow here
cpu = {**os.environ, "HASH": "#seed=7331&cpu"}
for a in ([f"{T}/golden.py", HTML, f"{OUT}/golden"], [f"{T}/motion.py", HTML, f"{OUT}/motion.json"], [f"{T}/ui_smoke.py", HTML]):
    subprocess.run([sys.executable, *a], check=True, cwd=ROOT, env=cpu)
# founding and saving (rules, placement flow, persistence across reloads)
py(f"{T}/settlement.py", HTML, f"{OUT}/settlement")
# build mode (rules, construction, roads, demolish, persistence)
py(f"{T}/build.py", HTML)
# the close view (hand-over from the map, picking and panning in perspective, building there)
py(f"{T}/close.py", HTML)
# terrain sanity: no sudden steps outside mountains and mesas
py(f"{T}/terrain.py", HTML)
# the water simulation: basin sizes, seamless regions, determinism, river levels, lake caps, time
py(f"{T}/water.py", HTML)
# the settlement economy, zones and the steward
py(f"{T}/economy.py", HTML)
# settlement layouts: no overlaps, nothing in water, eaves clear of every road, houses facing their streets
py(f"{T}/towns.py", HTML)
# the showcase's fixed world: further out, and at least two towns
py(f"{T}/towns.py", os.path.join(ROOT, "dist/showcase.html"), "showcase")
# the adventurer (showcase only for now): a fight, a dodge, being beaten, the sheet
py(f"{T}/adventure.py", os.path.join(ROOT, "dist/showcase.html"))
# roads go round water too wide to bridge, the same from any chunk
py(f"{T}/roads.py", HTML)
# reflections in the perspective views
py(f"{T}/reflect.py", HTML)
# round worlds: the date line from both sides, walking over it, building across it, the poles
py(f"{T}/globe.py", HTML, f"{OUT}/globe")
# the WebGL2 renderer, frozen frames only (software GL here is too slow for timing-based checks)
subprocess.run([sys.executable, f"{T}/golden.py", HTML, f"{OUT}/golden-gl"], check=True, cwd=ROOT, env={**os.environ, "HASH": "#seed=7331&gl"})
if "--update" in sys.argv:
    ig = shutil.ignore_patterns("diff_*")  # compare.py's difference images are not references
    shutil.rmtree(REF, ignore_errors=True); shutil.copytree(f"{OUT}/golden", f"{REF}/golden", ignore=ig); shutil.copytree(f"{OUT}/golden-gl", f"{REF}/golden-gl", ignore=ig); shutil.copy(f"{OUT}/motion.json", f"{REF}/motion.json")
    print("reference updated"); sys.exit(0)
ok = subprocess.run([sys.executable, f"{T}/compare.py", f"{REF}/golden", f"{OUT}/golden"], cwd=ROOT).returncode == 0
print("-- WebGL2 renderer"); ok = subprocess.run([sys.executable, f"{T}/compare.py", f"{REF}/golden-gl", f"{OUT}/golden-gl"], cwd=ROOT).returncode == 0 and ok
a = json.load(open(f"{REF}/motion.json")); b = json.load(open(f"{OUT}/motion.json"))
diff = [k for k in a if a[k] != b.get(k)]
print("motion identical" if not diff else f"MOTION DIFF in {diff}")
sys.exit(0 if ok and not diff else 1)
