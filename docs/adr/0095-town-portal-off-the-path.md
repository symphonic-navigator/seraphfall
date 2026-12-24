# 0095: The town portal stands off the path

Date: 2026-12-23 · Status: accepted

## Context

ADR 0025 put the portal in the middle of the plaza and the arrival spot 2.4 units south of it. The townsfolk are all in
the north and east, so the first thing a player does is push the stick up, straight back into the portal. This happened
to Chris several times.

## Decision

- The hero arrives in the middle of the plaza (`SPOTS.arrival`, 33/32), where the portal used to be. The townsfolk
  already face that spot.
- The portal moves south-west of it (`SPOTS.portal`, 31/35), 3.6 units away. The straight ways from the arrival spot to
  the fountain and the three townsfolk, and between them, all stay clear of its trigger radius (0.75).
- The campfire and everything else stay in place. The return trigger itself is unchanged.

## Consequences

- `tools/regress/town-portal.mjs` walks the hero up from the arrival spot and checks every way against the trigger, so
  a later layout change can't put the portal back in the path.
- Saves are not affected: they store only that the hero was in town, not where.
