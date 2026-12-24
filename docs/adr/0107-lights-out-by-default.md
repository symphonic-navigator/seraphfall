# 0107: Lights Out is the normal look, and an omen in heaven only

Date: 2026-12-24. Status: accepted (Chris asked for it). Changes ADR 0007 (torch lighting) and the omen pool.

## Context

Lights Out was one curse among many from depth 2 on: ambient light and sun nearly off, flames dimmed, sky black, the
hero's own light stronger and wider. Chris found the game far better whenever it was active and wanted it always on,
as the look of the game rather than an omen. Heaven is the exception: it is meant to shine, so losing that light still
says something there.

## Decision

- `BIOMES.forest`, `cellar` and `hell` carry `lightsOut: true`, so depths 1-6 on every difficulty are dark. Depth 1 is
  new to it: the omen never appeared there. The values (`DARK` in `js/modifiers.js`) are unchanged.
- The omen `darkness` belongs to heaven: `biome: 'heaven'`, `minL: 7`. As the Archon's depth has no omens, it can only
  appear on depth 7, on arrival or from the key.
- `omenFits(id, biome)` is the one test for whether an omen can hold in a biome. The arrival roll, the key, omens set by
  a trial, F7 or `?mods=`, and omens read from a save all go through it.
- The town is not affected. The Balancing Lab follows the biome of its arena.
- **Old saves:** a new depth is marked `levelBuild.dark`. A depth without the mark still draws from the old pool, so its
  other omens and its foes come out as before; a drawn Lights Out is then dropped outside heaven.
- `carryRun` (`js/save.js`) compares only the tuning values of a depth, not such marks. Otherwise every death on a
  marked depth would count as "the values changed" and roll its omens again.

## Consequences

- Lights Out only changed the light, so it was the mildest curse. Without it depths 2-6 draw a curse with teeth a
  little more often. Curses per depth are unchanged.
- Red floor warnings, loot beams and labels, the gate and the waypoint runes are unlit materials and stay readable.
- The dark is not balanced for: foes at the edge of the hero's light are harder to see than before.
- Check: `node tools/regress/lights-out.mjs [shot_dir]`.
