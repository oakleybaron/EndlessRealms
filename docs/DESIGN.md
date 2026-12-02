# Design notes

Decisions made with the game director, newest last. Keep this file current; it is the source of truth when
the chat history is gone.

## Vision

A kingdom-building game in an endless pixel-art medieval world. You explore freely, choose a place to found a
settlement, build it up, and fund it with treasure from dungeons and quests. Immersion matters: small
surprising details, rich lighting, long view distance, an interactive world and believable NPCs.

## Decisions (2026-12-02)

- **Roles.** The director owns the game design; engineering owns the codebase and raises design questions
  before building. Ideas are talked through, with maintainability in mind, before code is written.
- **Godot port is likely later.** Architecture keeps rules, data, saves and world generation portable and
  isolates the renderer (see ARCHITECTURE.md).
- **Renderer: WebGL2 next**, replacing the CPU renderer once a side-by-side test page matches or beats the
  current look. WebGPU was considered; WebGL2 runs everywhere, its shader language is close to Godot's, and we
  don't need compute shaders yet. The renderer boundary keeps a later switch contained.
- **Look: HD-2D** — pixel textures and sprites with modern lighting (dynamic lights, glow, shallow depth of
  field for a miniature feel). Planned immersion features: day/night cycle (first), volumetric-looking clouds
  and light shafts, firelight from windows and hearths, water reflections, wind in trees and grass, chimney
  smoke, birds, ambient sound.
- **Settlements.** Start small. Players explore until they find a spot and plant a settlement there, which
  claims an area that grows with the settlement. Generated villages are **neighbours** for now; takeover and
  hostile neighbours may come later.
- **Building placement** happens from the map view on the world's one-unit grid, with four rotations.
  Placement flattens the footprint and clears trees, using the same code path as generated villages.
- **Roads:** a player setting chooses between drawing roads by hand and automatic connection. Both store
  roads the same way (a list of road squares).
- **Resources:** start simple (wood, stone, food, gold). Production depends on surrounding terrain.
  Production runs **only while the game is open** (no offline catch-up).
- **Economy** includes treasure brought back from dungeons and sold for gold.
- **Adventure:** start with abstract expeditions (send a party, auto-battle over real time, loot returns).
  First-person dungeon combat comes later; dungeon definitions are shared so the auto-battle can remain as
  an auto-resolve option.
- **No character stats or inventory yet**; revisit when first-person combat becomes playable.
- **NPCs (later):** believable daily routines and reactions to the player. This needs a world clock and an
  agent system in the game rules (homes, jobs, schedules, perception).
- **Platforms:** desktop browser first; phone is nice to have. Saves are local to the device, with
  export/import as a backup.

## Roadmap

0. Code cleanup into modules, TypeScript build, regression tests — **done**
1. WebGL2 renderer — **done**: default since 2026-12-02, 60 fps in both views on the director's phone
2. Save system and founding a settlement
3. Build mode with about five starter buildings (+ roads toggle)
4. Resources and production
5. Expeditions, loot and the market
6. Later: first-person dungeons and combat, neighbour relations, NPC routines, day/night and lighting

## Decisions (2026-12-02, later)

- WebGL2 is the default renderer; the software renderer stays as a fallback and as the pixel reference.
- Lesson: avoid sub-pixel geometry on the GPU. The map view runs its column march per pixel instead.

## Open questions

- How large is the first claim, and how does it grow?
- Which five starter buildings?
- Expedition length and risk: minutes or hours of real time? Can parties fail or die?
