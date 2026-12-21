# ADR 0082: Waypoint pillars for fast travel inside a depth

- Status: accepted
- Date: 2026-12-21

## Context

The depths are large (128 x 128 tiles, roomy halls since ADR 0047). In a playtest Chris found the exit gate, then
had to walk back across half the depth (to the keybearer, or to loot he had left behind). Path of Exile 2 solves
this with waypoints inside a level. Chris' design (2026-12-21, voice call):

- a pillar at the **exit gate**, woken by coming near it;
- a pillar where the **keybearer** is, woken by coming near it;
- up to **three** pillars at ordinary named elites, spread as well as possible over the depth, each woken by
  **killing that elite**;
- a pillar is recorded on the map once the hero has been near it, the travel list shows every awake pillar;
- travel opens by **standing close and not being in combat**, with no use button for the pillar itself.

## Decision

1. **Placement** (`placeWaypoints` in `js/waypoints.js`), called from `loadLevel` once the foes stand:
   - *Exit gate:* a breadth-first walk out from the gate tiles of the stairs hall (never into the hall) takes the
     nearest spot at least 2 tiles from the gate, rooms before corridors. So the pillar stands in front of the
     sealed gate, where the hero first meets it, not among the crowned guardians.
   - *Keybearer:* in the key room, two tiles behind its centre (away from the camera so it never hides the fight).
   - *Elites:* farthest-point sampling over the rooms of the optional named elites (`countsAsElite`, so no Uber
     Elites), measured to the depth's entrance and every pillar placed so far. A pillar is only added while it is
     at least `WAYPOINT.apart` (14) tiles from all of those, so a small depth may get fewer than three.
   - A pillar stands only on a tile with open floor on all eight sides and two tiles of floor in front, so it never
     closes a passage; its tile goes into `map.blockSet` (walkable and pathfinding respect it, the save signature
     does not include it).
   - Placement draws no random numbers: it reads the seeded level and its elites, so a saved run and a depth record
     rebuild the same pillars without changing the seeded streams.
2. **States** per pillar: 0 unseen, 1 seen, 2 awake. Within `WAYPOINT.notice` (6 m) the exit and keybearer pillars
   wake; an elite pillar turns *seen* (dormant, violet glow, a toast names the elite to slay). An elite pillar wakes
   as soon as its elite is dead, wherever the hero is.
3. **Travel list:** standing within `WAYPOINT.use` (1.75 m) of an awake pillar opens the list by itself. While a
   fight is on (`inCombat()` in main.js, the same signal as the level-up calm of ADR 0075) the list says that the
   waypoint stays silent until the fight is over, instead of hiding: the player is never left guessing. Out of
   combat: D-pad left/right (←/→) pick, A / F / Enter (or a click on an entry) travels. D-pad left/right were free in
   play. The press that travels does not also attack. With no other awake pillar the list says how the others wake.
4. **Travel** is a 650 ms fade (like the town portal), the hero reappears 1.3 m in front of the target pillar, the
   pet catches up on its own (it already jumps back when the hero moves more than 4 m at once). It is free.
5. **Full-screen map** (ADR 0064): awake pillars in cyan with their names, dormant ones in grey (once seen or once
   their tile is revealed), legend rows *Waypoint* and *Dormant waypoint*; while the travel list is open, the picked
   destination pulses, so the names in the list find their place on the map.
6. **Save:** the pillars live on the map object, so the town stash keeps them; `depthChanges` stores their states
   as a digit string (`pillars`), `restoreDepth` puts them back. Old saves without it start unseen; their elite
   pillars wake again by themselves because their elites are gone.

## Consequences

- Backtracking for the key or forgotten loot costs a few seconds instead of a long walk; the exit and keybearer
  pillars alone cover the most common case.
- The elite pillars give the optional named elites one more reason to be hunted.
- Tuning lives in `WAYPOINT` (`js/waypoints.js`). Regression: `node tools/regress/waypoints.mjs`.
