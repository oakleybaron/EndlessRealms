# Architecture

Endless Realm is built so that a future port to Godot is mostly a translation. The code is split into
parts that **port almost line for line** and parts that are **rebuilt on purpose** in an engine.

```
src/
  core/        math, seeded noise, colour helpers                         ← ports as-is
  world/       deterministic world generation, chunk layout, streaming    ← ports as-is (stream.ts excepted)
  game/        game rules: player movement, ships (more to come)          ← ports as-is (target)
  render/cpu/  current software renderer (map view + first person)        ← rebuilt (WebGL2 next, Godot later)
  input/       keyboard, mouse, touch                                     ← rebuilt as Godot input
  ui/          HUD: hints, toasts, buttons                                ← rebuilt as Godot scenes
  app/         seed, mode switching, shared clock                         ← glue
  main.ts      boot and frame loop
web/index.html page shell (CSS, buttons); the build injects the bundle at /*__BUNDLE__*/
```

## Rules

1. **core/ and world/ never touch the browser** (no DOM, no canvas, no `Math.random`). They run in workers
   and must produce bit-identical results for the same seed. `tests/golden` checks this with fingerprints.
2. **The world is a pure function of the seed.** Anything the player changes will be stored as a separate
   list of changes (planned: building records on whole-number grid squares) and re-applied inside chunk
   generation, so both views and a future port read one source of truth.
3. **Renderers only read** world and game state. The one exception: views ask the streamer for missing
   chunks (`queue`, `focus` in `world/stream.ts`). That's a request, not a change of state.
4. **Game rules** will take commands (place building, send expedition) and emit events, advancing on a fixed
   tick (~10 Hz), so they map onto Godot's fixed-rate update. Not there yet — see *Known debt*.
5. **Data over code** for anything a designer tunes: building, resource, dungeon and loot definitions will
   live in JSON-like tables, which Godot reads natively.
6. **TypeScript** for everything that ports (core, world, and new game rules). The CPU renderer, input and UI
   stay JavaScript modules for now because they are being replaced; new code in those folders can be TS.

## Data

`world/chunk.ts` documents the chunk format: per-cell arrays (heights, colours, water flags) and flat record
arrays with fixed strides for trees (7), buildings (11) and hedges (4). Chunks are 64×64 one-unit cells and
are keyed by `ck(cx, cy)`.

## Threads

`world/worker.ts` is bundled separately and inlined into the page as a string (see `build.mjs`). Each worker
receives `{seed}` first, then `{cx, cy}` requests, and transfers the chunk's arrays back. If workers fail,
`world/stream.ts` falls back to generating on the main thread.

## Known debt (fix when the area is next touched)

- `game/player.js` reads `keys` from input and owns the first-person camera `cam`; split into
  input → intent → player rules → camera when the game-rules layer is built (step 1).
- `game/ships.js` uses `Math.random` and the render clock; give it a seeded RNG and the fixed tick.
- The map camera `MC` lives in `render/cpu/map.js` but input and modes use it; move it to app or game state
  with the WebGL2 renderer.
- A few unused variables in `render/cpu/fpv.js` and `models.js` (lint warnings); they go away with the renderer.

## Porting to Godot (sketch)

| Here | Godot |
|---|---|
| core/, world/ (TS) | GDScript or C# classes; verify with the same fingerprints as `tests/golden.py` |
| world/stream.ts + worker | `WorkerThreadPool` jobs filling chunk resources |
| render/* | Low-res `SubViewport` + 3D chunk meshes + shaders (pixel look, HD-2D lighting) |
| input/, ui/ | Input map + Control scenes |
| saves (planned JSON) | Same files, read with `JSON` |
