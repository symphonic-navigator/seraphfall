# 0097: Secret walls cave in when the hero walks past

Date: 2026-12-23. Status: accepted (Chris asked for it).

## Context

A secret room is sealed by a crumbling wall that had to be hit three times. In play that meant searching for the
exact spot and shooting at it, which was fiddly rather than fun. Chris: walking past it, within about a metre,
should be enough.

## Decision

- `updateBranches()` in `js/branches.js` checks every frame whether the hero is within `BRANCHES.crackNear` (1 m,
  measured from the hero's body to the wall) of an unbroken crumbling wall, on the hall's side of it. If so, the
  wall caves in exactly as if it had been broken: rubble, sound, toast, chest, item and magic dust.
- Cracks, trickling dust and the companion's alert stay: they tell the player which wall to walk up to.
- Hits still work, so a wall can be opened from across the hall. Nothing was gained by taking that away.

## Consequences

- A secret room is found by exploring along the walls; no attack or aim is needed.
- The wall can also cave in during a fight, when the hero is pushed or rolls near it.
- Check: `node tools/regress/secret-walls.mjs`.
