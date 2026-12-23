# 0098 The level curve stretched to depth 7

Date: 2026-12-23 · Status: accepted (replaces the XP table of ADR 0024)

## Context

Chris reached level 4 on depth 4. He wants it only around the end of depth 7, with the levels spread fairly evenly.
ADR 0024 planned level 4 for depth 5, but halls grew by a quarter since (ADR 0047) and depths hold more XP.

His fight logs show that repeated Unique boss fights were not the reason: the first time he reached level 4 on
depth 4 (fight #982) he had not beaten a single boss there. One Unique boss of depth 4 is worth 158 XP, about 5 %
of the depth.

Kill XP per depth, balance simulator on the live build (Hunter, thorough, 90 runs), checked against his logs:

| Depth | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| XP on the depth | 840 | 1,540 | 2,560 | 3,140 | 4,540 | 5,560 | 7,340 | 3,750 |
| Total at its end | 840 | 2,390 | 4,940 | 8,080 | 12,620 | 18,170 | 25,510 | 29,260 |

## Decision

`XP_TABLE = [0, 3300, 11000, 24000, 32500, 45500, 58500, 68500]`. Where the levels land in the simulator (Unique
bosses added by hand, one per boss depth):

| Level | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|
| Before | start of N D3 | end of N D3 | end of N D4 | N D5-6 | N D7-8 | NM D1-3 | NM D7 to J D3 |
| Now | N D3, a third in | N D5, two thirds in | N D7, 70 % in | NM D2-3 | NM D6 | around J D2 | J D5 |

That is a level every 2.3 depths on Normal and every 3.4 after it. Level 8 is back near the middle of Judgement,
where ADR 0024 wanted it.

- Trials and boss sets take the level a hero should have from `TRIAL.level`, which follows the new plan.
- Running saves keep the level they have; nothing is taken away. Their XP stays as it is, so the next level waits
  until the new curve has caught up.
- Foe values stay. Lab bot, 24 fights each, old level against new level: trash takes 0-10 % longer per kill, elites
  -3 to +5 %, wins within two fights of 24. Depth 5 costs one Vitality pick (25 life).

## Consequences

- The Archon on Normal meets a level-4 hero, not level 5.
- A hero who skips side chambers reaches level 4 on depth 8.
- The test sets for the bosses of depths 6 and 8 are now one or two levels lower than when those bosses were
  first simulated.
