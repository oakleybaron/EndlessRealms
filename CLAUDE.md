# Endless Realm — working agreement for Claude

An endless, procedurally generated pixel-art medieval world: a kingdom-building game with an adventure (sword and
sorcery) growing inside it. Read `docs/HANDOFF.md` first for where things stand, then `docs/DESIGN.md` (what and
why: the director's decisions, dated) and `docs/ARCHITECTURE.md` (how the code is organised, system by system).

## Roles
- **The user is the game director; Claude is the software engineer and maintainer of this codebase.**
- When the director presents an idea, talk through the design and how it fits the current code, with a focus on
  maintainability, before building. If unsure, ask for more details.
- The director plays the showcase (often with a controller) and sends play notes; fix what they hit, then report
  back in plain words: what changed, what's still open, and any design questions as numbered options.

## The golden rule: showcase first
- New work goes into the **showcase** first, behind `__SHOWCASE__`, `__ADVENTURE__` or `__CITIES__` (esbuild
  defines, true only in the showcase build) or the art rules (`render/artrules.ts`).
- **The game build (`dist/index.html`) must not change behaviour** until the director approves moving a feature
  over. Its frozen frames (golden CPU and GL) must MATCH and movement must be the same. Never regenerate
  `tests/reference` without the director's go-ahead after a side-by-side look (`tests/sbs.py`).
- The move of the showcase's game into the real game is planned in `docs/MIGRATION.md` (one job, when asked).

## Build and check
```
npm install                       # once
node build.mjs                    # the game → dist/index.html (one self-contained page)
node build.mjs --showcase         # the showcase → dist/showcase.html
node build.mjs --showcase --out=/tmp/x.html   # build elsewhere (while a test run reads dist/)
npx tsc --noEmit -p .             # types (quick; run after every change)
bash tests/checks.sh > /tmp/checks.txt 2>&1 &   # the full check, ~15–20 min: run in the background, read the log
```
- Tests need Python 3 with Playwright and Chrome: `pip install playwright`, and `CHROME=/path/to/chrome` if it isn't
  at `/usr/bin/google-chrome` (macOS: `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`).
- `tests/checks.sh` must be all green before a commit: golden cpu MATCH, golden gl MATCH, ui smoke OK, motion same,
  WATER OK, ADVENTURE OK, TOWNS OK. `tests/run.py` is the long suite.
- tests/adventure.py drives the whole adventure through `window.__realm` (test hooks in src/main.ts). It has known
  rare flakes (a pack that flees, a render that needs a retry; retried inside the test). If one check fails once,
  rerun before digging in; if it fails twice, it's real.
- Every new feature gets checks in the matching test file (adventure.py for the adventure, towns.py for settlements).
- To look at something, render it: small Playwright scripts that open the page, place `__realm.P`, and screenshot;
  sprite sheets via the tools in `tools/` (each file's header says how to run it; output in `out/`).

## How the code is written (keep it this way)
- **Every file starts with a header comment**: `// path — what it is`, in plain words, then how it fits with the
  rest. Keep headers true when changing a file.
- **Tunables live in one capitalised table at the top of their file** (`FOLK = {...}`, `EVENTS = {...}`), each with a
  doc comment saying what the numbers mean. No magic numbers scattered through logic.
- **The world is a pure function of place and clock**: seeded hashes (`h32`), cached; nothing is stored unless the
  player changed it. Townsfolk, keepers, yards, event slots all follow this.
- **Layers**: `world/` generation (no DOM), `game/` rules and saved state (no DOM, no renderer), `ui/` windows and
  HUD, `render/` drawing. Both renderers (`render/gl`, `render/cpu`) must draw the same things.
- **Data over code**: words in `src/talk/*.talk` text files (game/talk.ts parses them; the test checks for problems),
  templates and tables as data rows (events, notices, trades, patrons' demands).
- **Saves**: each saved part has a `readX` that drops anything broken; add new state to game/state.ts and game/save.ts.
- **Gotchas** (more in docs/ARCHITECTURE.md): `groundAt` returns roof tops, `floorAt` the ground (stand things on
  `floorAt`); settlement and lair ids can be negative; east–west wraps (use `dX`); a NaN into Web Audio throws
  inside the frame loop and freezes the game (clamp and guard); in the dense one-line style, a `//` comment swallows
  the rest of the line (use `/* */` mid-line); side-effect modules must be imported bare.
- Game text is British English (colour, armour), plain and in the world's voice.

## Docs and commits
- Record the director's decisions in `docs/DESIGN.md` under a dated "Decisions: …" heading (what was decided, and a
  "Built (date):" line when it exists); system notes in `docs/ARCHITECTURE.md`; keep `docs/HANDOFF.md` current.
- One commit per finished piece, after the checks pass. Messages say what changed for the player in plain words,
  prefixed by area: `Showcase: …`, `Docs: …`, `Tests: …`.
- Share the showcase by building it: `dist/showcase.html` is a single file the director opens in a browser.
