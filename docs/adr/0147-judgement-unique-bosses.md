# ADR 0147: The Unique bosses on Judgement

- Status: first values, live since 2026-12-28 (Vienna); waiting for Chris' play test
- Since ADR 0151 only Old Mattock, the Tithe-Taker, Concord and the Recording Angel are left
- Continues ADR 0088, 0138 and 0140 (was numbered 0141, a number that ADR "Judgement looks and sounds like one" also had)

## Context

The bosses' Judgement values were older than Judgement's tuning (ADR 0140). For its new "Planned hero" the bosses of depth 2
lasted almost twice as long as on Nightmare, those of depth 4 were too weak.

## Decision

- **Anchor:** the same boss on Nightmare. Life follows the hero's damage per second, damage follows its effective life, both
  as Judgement's planned hero against Nightmare's on the same depth.

| Depth | DPS | Effective life | Life factor (before) | Damage factor (before) |
|---|---|---|---:|---:|
| 2 | 491 to 1425 | 464 to 732 | 3.6 (5.2) | 1.67 (1.64) |
| 4 | 650 to 1723 | 523 to 811 | 2.27 (2.05) | 1.4 (1.25) |
| 6 | 839 to 2134 | 590 to 857 | 1.2 (1.6) | 1.01 (1.0) |
| 8 | 1055 to 2509 | 630 to 936 | 1.15 (1.15) | 1.03 (0.95) |

- The formula alone made the fights about 14 % too long, so the life factors are that much lower.
- Old Mattock and the Moth Bride keep their Nightmare adjustments (`UNIQUE.single`).

## Consequences

Average bot, 12 fights each with the planned hero, seconds and hardest blow in share of life (it wins all of them):

| Boss | Nightmare | Judgement |
|---|---|---|
| Old Mattock | 44, 40 % | 44, 40 % |
| The Rootwife | 56, 36 % | 52, 36 % |
| The Moth Bride | 50, 41 % | 52, 42 % |
| Bell-founder | 70, 29 % | 70, 29 % |
| Abbot | 61, 35 % | 58, 35 % |
| Tithe-taker | 57, 19 % | 56, 17 % |
| Concord | 63, 31 % | 58, 28 % |
| Warden | 51, 28 % | 53, 28 % |
| Pilgrim | 101, 39 % | 90, 39 % |
| Recording Angel | 54, 31 % | 54, 39 % |
| Nurse | 49, 46 % | 50, 46 % |
| Herald | 55, 34 % | 55, 29 % |

- Compare columns, not seconds: Chris took about twice as long as the bot on Nightmare depth 2.
- Of the Nightmare bosses only those of depth 2 are approved in the boss test. If depths 4 to 8 change there, Judgement follows.
- Reproduce: `node tools/curve/uniques.mjs --tier 2 --gear planned`.
- Every boss can be fought on Judgement: in the boss test, in a trial of depth 2, 4, 6 or 8, and in a normal run.
  Test: `node tools/regress/judgement-bosses.mjs`.
