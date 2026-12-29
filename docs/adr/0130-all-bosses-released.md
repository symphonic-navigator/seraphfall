# ADR 0130: All twelve bosses are in the game, and their achievements

- Status: accepted (Chris, 2026-12-26)
- Changed by ADR 0151: four bosses, 91 achievements
- Completes ADR 0088 (Unique bosses); extends ADR 0066 and 0086 (achievements)

## Context

Depths 2 and 4 had their optional bosses for players since 2026-12-22 and 2026-12-23. Chris play tested and approved
those of depths 6 and 8 on 2026-12-25. The achievements had waited for all four depths.

## Decision

1. `UNIQUE.released` is `[2, 4, 6, 8]`. Three things start on their own with the full set: the lower legendary rates of
   named elites and Uber Elites (0.5 % and 2 %, ADR 0090), the extra legendary of the last boss (ADR 0115) and the
   compendium's lines about both.
2. **15 achievements and 3 Hardcore twins** (99 in total): one per boss, and one per difficulty for felling all four in one
   run. No Hardcore twin per boss: it would take three full Hardcore difficulties to meet them all.
3. The screen names every boss and its depth, slain or not: we never withhold information from the player.
4. `scanBosses` reads the slain ones from the run (`G.run.uniques.dead`) once a second instead of hooking the kill, so a
   run in progress is credited for the bosses it felled before this version.
5. **Nightmare, start values:** boss life on depth 2 from x4.2 to x2.6, on depth 6 from x1.28 to x1.0. The average bot in
   the average gear of a hero arriving there needed 89 and 84 s (six fights per boss; Pilgrim 111 s, 2 of 6 won) against
   64 and 52 s on depths 4 and 8. The new factors aim at about 55 and 65 s; they are scaled from those times, not
   measured again. Damage stays. Chris has not played them yet.

## Consequences

- A depth built before the release keeps its layout without a boss until it is built anew, as with depths 2 and 4. All
  four of a difficulty may therefore be out of reach in such a run.
- Bosses placed with `F7`, the boss test and the Balancing Lab earn nothing.
- Test: `node tools/regress/achievements.mjs`, `uniques.mjs`, `boss-legendary.mjs`, `elite-legendary.mjs`.

## Addition: bosses in the Depth Trials (2026-12-26)

Chris played Nightmare depths 2 and 3 as Depth Trials and missed the bosses. Normal runs had them on every difficulty, but
`uniqueToBuild` left every trial out. Now a trial holds the boss of its depth too: a trial should be the depth as it is played.

- The boss follows from the layout's seed, so replaying a layout stays the same fight. The setup can also pick one or none.
- `trials` results carry `unique` and `uniqueSlain`. Times and damage taken of depths 2, 4, 6 and 8 from before this change
  are without a boss, so they do not compare directly.
- The scaling test (ADR 0116) stays without bosses.
- The boss test runs on the difficulty picked in the setup, no longer on Normal only. Without a kept hero or the
  reference set (Normal only) it picks the *Planned hero*.
