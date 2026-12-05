# Endless Realm

An endless, procedurally generated pixel-art medieval world you can fly over and explore on foot —
the prototype of a kingdom-building game. See `docs/DESIGN.md` for the plan and `docs/ARCHITECTURE.md`
for how the code is organised.

## Build

```
npm install
npm run build        # → dist/index.html, a single self-contained page
npm run build:dev    # same, unminified
npm run check        # TypeScript + lint
```

Open `dist/index.html` in a browser. `#seed=1234` in the URL picks a different world.

`node build.mjs --showcase` builds `dist/showcase.html`: a fixed world with named views, where new work (the
adventure, sorcery, events, the art rules) lives until it's approved for the game. Working on this with Claude
Code: `CLAUDE.md` is the working agreement, `docs/HANDOFF.md` where things stand, `bash tests/checks.sh` the checks.

## Test

Needs Python 3 with Playwright and a Chrome binary (`CHROME=/path/to/chrome`, default `/usr/bin/google-chrome`).

```
npm test             # build, then compare against tests/reference
npm run test:update  # accept intentional visual or movement changes (review tests/out first)
npm run perf         # frame times for the map and first-person views
```

The suite checks:
- **World fingerprints** — hashes of generated chunks and heights; must never change by accident, because
  saves will point at exact grid squares.
- **Frozen frames** — nine map and first-person views rendered at a fixed time, compared pixel by pixel.
- **Movement** — the player and map camera driven with fixed time steps; positions must match exactly.
- **UI smoke** — drop in, walk, fly, back to the map, zoom and view buttons.
