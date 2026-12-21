# 0070: Wider pickup reach with a soft magnet

Date: 2026-12-21. Status: accepted (Chris asked for it on a voice call).

## Context

Chris found that picking up loot meant walking around a lot: gear, gems and the key were only taken when the hero
stood within 0.95 m of them, and drops scatter up to 0.7 m from where they fell. Only life and mana orbs drifted
towards the hero (from 3.2 m). In a fast ARPG, chasing every drop by a step or two breaks the flow of a fight.

## Decision

- **Magnet + grab.** `PICKUP` in `js/entities.js`: gear, gems and keys that have landed and lie within
  `magnet` (2.8 m) glide to the hero, slow at the edge and quick close in, and are taken at `grab` (1.3 m).
  Orbs keep their own reach (`orbMagnet` 3.4 m, `orbGrab` 0.9 m) and start drifting while still in the air.
- **Never through walls.** A glide step that would leave walkable ground is skipped, so loot behind a wall stays
  where it is.
- **Full bag.** When the bag is full, gear does not glide in and is only taken at the old 0.95 m, so a full bag
  doesn't make items stick to the hero. Gems still come (the pouch has no limit).
- **Dropped items** (`armed === false`) only re-arm once the hero is past `rearm` (3.4 m, was 1.8 m), beyond the
  magnet, so an item you drop does not fly straight back.

## Consequences

Loot is collected by walking past it instead of onto it. The companion still fetches gems from farther away (9 m).
If the reach feels too greedy (picking up gear you wanted to leave), lower `magnet`; dropping with X stays the way to
leave something behind.
