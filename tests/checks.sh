#!/usr/bin/env bash
# tests/checks.sh — the checks every change must pass before it's committed (the quick suite the team runs; tests/run.py
# is the long one). Builds both pages, then: the game build's frozen frames (CPU and GL) must MATCH the references,
# the UI smoke test, movement unchanged; the showcase's water, adventure and towns. About 15–20 minutes: run it in
# the background and read the log, e.g.  bash tests/checks.sh > /tmp/checks.txt 2>&1 &
# Needs Python 3 with Playwright and Chrome (CHROME=/path/to/chrome; default /usr/bin/google-chrome).
cd "$(dirname "$0")/.." || exit 1
O=tests/out/checks; mkdir -p "$O"
echo "== build"; node build.mjs 2>&1 | tail -1; node build.mjs --showcase 2>&1 | tail -1
echo "== types"; npx tsc --noEmit -p . 2>&1 | tail -5
echo "== golden cpu"; HASH="#seed=7331&cpu" python3 tests/golden.py dist/index.html "$O/g_cpu" >/dev/null 2>&1; python3 tests/compare.py tests/reference/golden "$O/g_cpu" 2>&1 | tail -1
echo "== golden gl"; python3 tests/golden.py dist/index.html "$O/g_gl" >/dev/null 2>&1; python3 tests/compare.py tests/reference/golden-gl "$O/g_gl" 2>&1 | tail -1
echo "== ui smoke"; python3 tests/ui_smoke.py dist/index.html 2>&1 | tail -1
echo "== motion"; python3 tests/motion.py dist/index.html "$O/motion.json" >/dev/null 2>&1; python3 -c "
import json;a=json.load(open('tests/reference/motion.json'));b=json.load(open('$O/motion.json'));print('motion same' if a==b else 'motion DIFF')"
echo "== water (showcase)"; python3 tests/water.py dist/showcase.html 2>&1 | tail -6
echo "== adventure"; python3 tests/adventure.py dist/showcase.html 2>&1 | grep -E "^FAIL|ADVENTURE|no page errors"
echo "== towns"; python3 tests/towns.py dist/showcase.html showcase 2>&1 | tail -2
