# Migration: the showcase's game into the real game (plan, 2026-12-04)

The director's call (2026-12-04): everything goes into the showcase first; the move into the real game
(`dist/index.html`) runs as one job, probably overnight. This is the plan for that job, kept current until it's done.

## What's behind the flags today

- `__ADVENTURE__` (4 files, 19 uses: main.ts, world/chunkgen.ts, render/people.ts, render/warm.ts …): the adventurer
  and everything round it: hero UI, fights, loot, lairs and their stamps in chunks, high points, markets, horses,
  journeys, travellers, the sights from afar.
- `__SHOWCASE__` (14 files, 45 uses): the showcase's look and world changes: the art rules (`render/artrules.ts`
  on by default), the sea's waves and swell reach, marshes (world/terrain.ts, world/chunkgen.ts), piers only to open
  water (world/plan.ts), trees of every age, the day and the clock (world/daytime.ts: the game is held at noon),
  the light by the hour (render/daylight.ts), weather (world/weather.ts), lairs' night ways (game/combat.ts),
  marsh ground (game/ground.ts); and the showcase's own UI (app/showcase.ts: views, Art rules, Time, Weather).
- `__CITIES__` (world/settlements.ts): walled cities, capitals, districts.

## Order

1. **World first** (changes every chunk, so every golden picture): `__CITIES__`, then the showcase's world changes
   (marshes, piers, tree ages, waves). Regenerate tests/reference/golden and golden-gl once, after the director has
   looked at the new pictures side by side (tests/sbs.py).
2. **Look:** the art rules on in the game (twice-drawn sprites, walls, roofs, trees), day and night, weather. The
   golden tests then need the clock and the sky held (noon, clear), as the showcase's views hold them.
3. **The adventure:** flip `__ADVENTURE__` in the game build. Decisions it needs from the director:
   - where a new game starts (in a village, on foot, with the wanderer's gear?), and whether the explorer's free
     flying and dropping in stay (the showcase keeps "Drop in" on the travel panel);
   - a map tap: travel (the adventure) vs the explorer's drop-in (today's game);
   - founding: the banner and build tools as they are, funded from the treasury your gold goes into.
4. **Saves:** version 2: old saves get a fresh hero and lore; the clock, travel, standing, high points looked from
   are already read safely (game/save.ts).
5. **Tests:** tests/adventure.py, water.py and towns.py run on dist/index.html as well; ui_smoke grows the adventure's
   HUD; motion stays.
6. **Phone performance:** the director's phone at 60 fps in both views (the quality tiers in main.ts step down if not).

## Known gaps to note, not block

Ships' first look takes about a second (ports are planned settlements); no pirates; fog, snow and storms; travellers
can't be talked to; wayside shrines and milestones; the nemesis; lairs refilling; containers aren't saved.
