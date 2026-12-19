# 0012: Stairs up and down, kept and forgotten depths

Date: 2026-12-19
Status: accepted

## Context

Depths were one-way: the exit was a black square on the floor with a few steps drawn into it ("the hole in the
floor"), and nothing led back up. Chris wanted real stairs, and the choice to walk back up. He also didn't want
walking back up to become a way to farm the upper depths.

## Decision

- **Stairs as level geometry** (`js/stairs.js`). A staircase takes 2 x 3 tiles and always runs along -z, away from
  the camera, so its steps are visible. `placeStairs` finds a spot near the room's centre (all plain floor of that
  room, with a ring of floor around it if possible) without randomness, so a depth rebuilt from its seed puts them
  in the same place. The near row is the walkable entry; the two rows behind it go into `map.blockSet`, which
  `walkable`, `computeFlow` and `findPath` respect. Shots and sight (`passable`, `lineClear`) pass over them.
  `blockSet` is not part of the grid, so the save signature of existing depths did not change.
- **Down** (exit hall, not on the boss depth; heaven and depth 6 keep their portal): the floor tiles under the
  flight are left out and the steps drop into a walled pit with stacked black veils, so the lowest steps sink into
  darkness. A kerb and two accent-lit posts frame it; an iron grate lies on it while the crowned guardians live
  and drops into the pit once they are dead. Biome dressing that would lie on a staircase is removed.
- **Up** (start room of every depth from 2 on): a flight between stepped low walls to a landing and a dark
  archway. The hero arrives at its foot when coming down.
- **Walking the stairs**: stepping onto the entry row (after first stepping away from the stairs you arrived by)
  starts a short walk down or up the steps while the screen fades.
- **Kept depths**: leaving a depth stores a record (`depthRecord` in `js/save.js`: seed, signature, the same
  change list the autosave uses, omens, town portal) in `G.depths`. Walking back rebuilds the depth from its seed
  and replays the record (`restoreDepth`), and the hero arrives at its stairs down. The records are part of the
  autosave (`depths`), so they survive a reload. Named elites are only counted once per depth.
- **Forgotten depths** (Chris): taking the stairs down to depth D forgets every depth at D-2 or above it. Walking
  back to a forgotten depth builds it afresh from a new seed, with its exit hall cleared and its gate open (the
  hero came up from behind the guardians). Such a depth is marked `reset` until it is forgotten again, and its loot
  is capped by `LOOT_CAP` (data.js): the usual amount, but no item above the depth's own item level (no +1 from
  elites and secret rooms), stat rolls below the top-roll mark, gems one tier below the depth's best, and the
  bad-luck forge stays at the depth's level.

## Consequences

- Backtracking is safe and cheap: a depth is a seed plus a small change list, not a parked scene graph.
- A forgotten depth's new named elites don't raise the run's elite total, so the level-4 gate counts the elites
  of each depth's first visit.
- Any new depth feature that changes during play must go into `depthChanges` (save.js), or it resets when the
  hero walks back.
