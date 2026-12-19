# 0008: Autosave rebuilds depths from a seed and replays the changes

Date: 2026-12-19
Status: accepted (slots and Continue: see 0018)

## Context

Chris plays the build published as the Seraphfall artifact while other threads publish new versions. Every new
version reloads the artifact page, and the run was lost. The reload can't be prevented from inside the game, so
the run has to survive it: the player should land exactly where they were, without the title or hero screen.

A depth holds a lot of live state: a 128 x 128 tile grid, rooms, three.js meshes, enemies with AI state,
pickups, chests, doors, breakables, secret walls, the town portal and the town itself. Serialising all of it
(or the scene graph) would tie the save to every internal detail of every module, and any new build would break
old saves.

## Decision

- Each depth is generated from a 32-bit seed. While `loadLevel` builds a depth, `Math.random` is swapped for a
  seeded generator (`seedRandom`/`unseedRandom` in `js/save.js`). Generation, mesh building, spawning, patrols,
  omen props and the boss each get their own derived stream (`seed + n`), so a step that draws a different
  number of values can't shift the next one.
- three.js also draws from `Math.random` (a UUID for every new geometry, material and texture) and how often
  depends on what is already cached, so a fresh page and a page that has been playing would drift apart. Calls
  whose stack comes from the three.js module get real randomness and leave the seeded stream untouched.
- After a depth is built, `tagLevel` numbers its enemies (`e.sid`) and records a signature: grid hash, enemy
  types, room, chest and crate counts.
- The save (`localStorage['seraphfall.run']`, JSON, `v: 1`) holds the hero (path, hero, level, XP, picks,
  life, mana, gear, bag), the run counters, the tier, the depth, its seed and signature, and the depth's
  changes: explored map (base64), room flags, the living enemies by `sid` with life and spot, chests, loot on
  the floor, the gate, smashed crates, broken secret walls, the town portal and whether the hero was in town.
- On load the depth is rebuilt from the seed. If the signature matches, the changes are replayed onto it. If not
  (a newer build generates differently), the hero keeps everything they carry and starts that depth fresh at
  its entrance; the named-elite counters are adjusted to the new depth.
- The game resumes in the pause menu, so nothing gets a free hit while the page reloads.
- Saves are written every 2 s of wall-clock time while playing or in a menu, on every new depth, after every
  zone change and on `pagehide`/`visibilitychange`. Death, victory and abandoning the run delete it.
- Format changes bump `SAVE.version` and add a step to `MIGRATE`. A save that can't be migrated or restored is
  dropped and the title screen shows as before.

## Consequences

- Saves stay small (about 25 KB) and survive most new builds; builds that change generation or spawning lose
  only the state of the current depth, never the character.
- The Archon fight isn't saved: reloading on the boss depth restarts the fight (the rest of the depth is kept).
- Hunters, summons and other enemies spawned after the depth was built aren't saved; projectiles, telegraphs and
  particles aren't either.
- Code that runs while a depth is built must keep using `Math.random` (or the helpers in `data.js`) so the seed
  covers it. Code that draws a value-dependent number of random numbers during the build only shifts its own
  step's stream.
- `?nosave` turns the autosave off for testing.
