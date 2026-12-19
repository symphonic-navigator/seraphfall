# ADR 0008: A guiding wisp instead of a quest arrow

- Status: accepted
- Date: 2026-12-19

## Context

The depths are 128 × 128 tile mazes with up to 26 rooms, and since the torch lighting (ADR 0007) most of a level lies
in darkness. Players lost track of where the Keybearer was, and later of where the sealed gate and the stairs were.
Chris asked for a wisp, as some games have, that shows the way now and then (about every 30 seconds) without
becoming a permanent compass.

## Decision

1. **The objective is derived, not stored** (`wispObjective()` in `js/wisp.js`): the living Keybearer, else the key on
   the floor, else (key held) the nearest gate tile, else the stairs. No new state in `G`; town and the Archon's arena
   have no objective.
2. **It follows the real way, not the bird's line.** A BFS on the tile grid from the hero's tile (closed gates count as
   open once the key is held, so the gate is reachable), string-pulled into straight legs that a slim body fits
   along, densified and smoothed with a centripetal Catmull-Rom curve. Corners are rounded, walls are never crossed
   (`__dbg.wisp().wallHits` checks this).
3. **It leads, it doesn't teleport.** It swells up behind the hero's shoulder, drifts at 5.2 tiles/s for at most
   20 tiles of the route, waits when the hero is more than 8 tiles behind, circles the goal if it reaches it and fades.
   One appearance lasts 16 s at most.
4. **Cadence:** first one 7 s after arriving, then every 30 s; 2.5 s after the objective changes (key dropped, key
   taken, gate opened), the current wisp fades and a fresh one comes. It holds back while enemies within 10 tiles hunt
   the hero, and doesn't bother when the goal is less than 7 tiles of path away.
5. **Light without recompiles:** the wisp owns one point light that is added once at start-up and only changes its
   intensity, so the light count never changes (same reasoning as the torch pool). Its sprites use `fog: false`, so the
   line-of-sight darkness patch leaves them alone: the wisp is seen flitting into unexplored halls, its light shows
   the floor around it.

## Consequences

- One more unshadowed point light in every program (cheap compared with the three shadowed ones).
- `?wisp=off` disables it; tuning lives in `WISP`. The debug menu and `__dbg.wisp(true)` call it on demand.
- If a later objective type appears (e.g. side quests), it only needs a branch in `wispObjective()`.
