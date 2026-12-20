# 0047: Roomier halls, wider corridors, faster feet

- Status: accepted (2026-12-20, Chris)

## Context

Playtesting a Ranger in the forest, Chris fought an elite wolf and could hardly lay the snare trap: halls
and trails were too cramped to kite, dodge and place traps. To raise the difficulty (more pressure, more foes)
the fights need room first. Halls were 7-13 x 7-12 tiles, corridors 2 tiles wide.

## Decision

`LAYOUT` in `js/dungeon.js` holds the sizes as tuning constants:

- **Halls ~25 % bigger, same number of halls.** `roomW` 8-14, `roomH` 8-14 (mean 11 x 11 instead of
  10 x 9.5). Applies to every biome: square cellar/hell halls, the forest's rounded clearings and heaven's
  islands (all are shaped inside the same rectangle). The Archon's sanctum (`sanctum` 17 x 15) is unchanged,
  its fight is tuned to it; the other halls of the boss depth grow like everywhere else.
- **Corridors 3 tiles wide** (`corridorW`), centred on the line between hall centres
  (`corridorSpan()`: 2 -> [0, 1], 3 -> [-1, 0, 1]). The forest's trail wobble widens beyond the outer lane.
  The exit hall may have up to `3 * corridorW` gate tiles (was 6).
- **Side chambers** (`BRANCHES.side`, `js/branches.js`) grow to 6-8 x 5-7 and get corridors as wide as the
  main ones. **Secret passages stay 2 tiles** (`BRANCHES.secret.corridorW`), they are meant to be hidden.
- **Pillars** only in halls at least `pillarMin` 10 wide and deep (was 9), so about as many halls have them.
- **Foes per hall unchanged**: the fights spread out instead of getting bigger. More foes is a separate knob.
- **Move speed +10 %** for the hero and every foe (`SCALING.move` 1.1 in `js/data.js`; Chris: bigger halls
  must not make the walk tedious). Dodge rolls, gap closers, the Archon and projectiles keep their speeds.
  It is a Lab knob like every `SCALING` number.

## Measured (`tools/regress/roomy-levels.mjs`, 40 seeds per depth)

| depths | floor per hall before | after |
| --- | --- | --- |
| forest 1-2 | 81-82 | 103-104 (+27 %) |
| cellar / hell 3-6 | 93-94 | 118-119 (+26 %) |
| heaven 7 | 82 | 104 (+26 %) |
| boss depth 8 (other halls) | 78 | 99 (+26 %) |

Every seed still generates (2-27 ms per depth, as before). Corridor tiles narrower than 3: 0 % (forest
5.7 %, short stubs along rounded rims), master 35-84 %. Foe counts per depth are the same as on master; draw
calls and light sources stay in the same range.

## Consequences

- Saved runs: the generator changed, so a saved depth's signature no longer matches; the hero keeps everything
  and that depth is built fresh (ADR 0008 behaviour).
- Enemy density per tile drops by about a fifth until foe counts are raised.
