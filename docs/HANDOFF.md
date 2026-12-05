# Handoff: where things stand (2026-12-05)

Written when the work moved from a chat session (a cloud workspace) to Claude Code. Keep it current: what's built,
what's next, what's known to be shaky.

## State
- Branch `main` at "Showcase: a journal…" (2026-12-05). `bash tests/checks.sh` all green at that commit (one
  adventure run in six had a single failed check that didn't come back; the script now prints FAIL lines).
- The game build (`dist/index.html`) is unchanged by everything since the adventure began: all of it is in the
  showcase (`dist/showcase.html`), behind `__SHOWCASE__` / `__ADVENTURE__` / `__CITIES__`.
- The last published showcase (a claude.ai page, the director's to open): https://claude.ai/artifact/PsWR3tBwCccftCcZyRvbCL
- The brainstorm (random events, new places, camping, immersion; the director answered its questions):
  https://claude.ai/artifact/8Y7aVbYQMC1tsZWgM1PGib

## Built lately (newest first; docs/DESIGN.md has each in full)
- The director's morning notes (2026-12-05): a journal (J / Menu); the controller in windows (highlight kept, bumpers
  turn pages, X wears or eats); townsfolk off hedges and clutter (hedges gap before doors); journeys follow roads;
  map zoom on the triggers; events start out of sight, never right after a journey; the thief marked; chimney
  smoke higher, a hearth always going; props off roofs; every smithy and church staffed; the freeze (audio NaN) fixed.
- The event system: sixteen templates over towns, villages, roads and the wild (game/events.ts, src/talk/events.talk).
- Immersion quick wins: footsteps by ground, bells, hammer, babble, dogs, birds and night sounds, barks, smoke.
- The clutter pass (world/yards.ts); sorcery's second round (drain, dread, patrons' gifts and demands); places to
  talk (keepers, dialogue scripts, portraits, the babble voice); sorcery's effects (after pixel-vfx-codex, MIT).

## Next (the director's backlog, roughly in order; ask before starting a big one)
1. **New creatures**: the bear, a brawler (fists, not lethal), the Wardens who hunt sorcerers; deer, with **a bow
   and quiver** (ranged combat is its own piece of work: design it with the director first).
2. **Camping from the inventory**: use the bedroll in your pack (fire, sleep with some risk, cooking).
3. **Gentle needs**: tired, hungry, cold; told when they start, shown on the bars, none kills alone.
4. **New places** to spread about (roadhouse, wayside shrine, hermit's hut and more: the brainstorm doc).
5. **Lamps lit one by one at dusk** (needs a change to how window glass is marked).
6. Sorcery's later parts: the road back, the remnant, the sorcerer-king's hold; guilds.
7. **Biomes** (decided 2026-12-05, not scheduled): mundane ones common, fantastical ones rare, culture leans.
8. Offered, not asked for yet: the journal on the map too (it's first person only).
9. **The migration** of the showcase's game into the real game (docs/MIGRATION.md), when the director says.

## Known rough edges
- tests/adventure.py: rare flakes (retries built in for the first fight and the falls render). Rerun once.
- Puppet routes in the showcase cost a little more to make (hedges and clutter): about 200 ms for the city the first
  time it comes near (was about 160).
- Containers aren't saved; travellers can't be talked to; ships' first look takes a second (docs/MIGRATION.md).
