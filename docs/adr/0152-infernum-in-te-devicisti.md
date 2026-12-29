# ADR 0152: Infernum in te devicisti, the hardest achievement

- Status: accepted (Chris, 2026-12-29)
- Builds on ADR 0066 (achievements), 0086 (Hardcore), 0134 (front to back), 0151 (four Unique bosses)

## Context

Chris wants one achievement above all others, to motivate players to really fight through everything: all three
difficulties, each to its maximal end (all bosses, all elites), on Hardcore. Its Latin name answers the game's motto
*Libera te tutemet ex inferis*: "You have vanquished the inferno within you".

## Decision

1. **One hero, one life.** The three difficulties are cleared by the same Hardcore hero, ascending from one to the next
   (ADR 0134). Three different Hardcore heroes don't add up.
2. **To the full** means, on each difficulty: every named elite slain (`boss.thorough`), all four old ones slain, then
   the Archon. All four are asked for by depth, not only those met as in ADR 0106.
3. **The record lies in the run**, `G.run.full` = ids of the difficulties cleared to the full. `achWin` writes it before the
   winner is kept, `ascendedRun` carries it on, and the save holds it like the rest of the run. A win with a debug cheat, in
   the Lab or in a Depth Trial is not recorded.
4. **The player is told where they stand.** The win screen of a Hardcore hero says "1 of 3", or that the road has closed
   because something was left standing. The achievements page shows the living hero who is furthest on the road.
5. It stands alone at the end of the list, in its own group. 92 achievements.

## Consequences

- A Hardcore hero who won Normal or Nightmare before this version has no record of it and can't earn it: the count of
  slain elites was not kept across the ascent.
- Regression: `node tools/regress/achievements.mjs [shot_dir]`.
