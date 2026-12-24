# ADR 0106: The secret ending needs the old ones too

- Status: accepted
- Date: 2026-12-24

## Context

A thorough win (every named elite of the run slain) earned the Archon's secret last words, and on Judgement the
Apotheosis. With the Unique bosses (ADR 0088) the hardest optional fights of the game did not matter for it. Chris wants
all four of them (depths 2, 4, 6 and 8) as an additional condition: only the tough get the secret ending.

## Decision

1. **Secret ending = thorough + every old one met on this difficulty slain.** `earnedSecretEnding()` in `js/entities.js`,
   fixed as `boss.secret` when the Archon wakes. It opens the last words (every difficulty) and the Apotheosis with its
   achievement (Judgement).
2. **Thoroughness itself stays as it was**: named elites only. It still opens the top level, makes the Archon stronger and
   pays the relic.
3. **What counts is what the run was built with** (`G.run.uniques.seen`), not a fixed four. While only depths 2 and 4 are
   released, two bosses are asked for; releasing 6 and 8 raises it to four without a code change. A run that passed a
   depth before its bosses were released is not locked out. Each difficulty counts for itself.
4. **The player is told, the content is not.** With all elites slain but an old one alive, the Archon's opening line and
   the win screen say that something old still breathes. The compendium says that the Archon tells some things only to
   those who left no elite and no old one standing. The end screens and the compendium count "Old ones slain: 1 of 2".
   What the ending is stays secret.

## Consequences

- An old one that was skipped can still be slain: its depth keeps it, also when it is rebuilt (ADR 0012), until the
  Archon wakes.
- Debug menu: *Slay all old ones* beside *Slay all elites* shows the ending without the fights.
- Regression: `node tools/regress/secret-ending.mjs [shot_dir] [part]`.
