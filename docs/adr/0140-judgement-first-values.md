# ADR 0140: First values for Judgement

- Status: proposed, live since 2026-12-27; Chris asked for a tuning "on suspicion" and plays it next
- Continues ADR 0131 and 0139

## Context

Judgement had no tuning, so its foes were weaker than Nightmare's. Chris played and approved Nightmare on 2026-12-27.

## Decision

- **Anchor:** the fights of Nightmare depth 8. Same method as ADR 0131 (`tools/curve/nightmare.mjs --judgement`): life of the
  foes follows the damage per second of an average hero per depth, their damage follows its effective life.
- **The hero:** no legendaries, tier V in every socket at the start, tier VI from depth 3 on (`gemset_nm.py --tier 2`, drops
  from the balance simulator). It is offered as "Planned hero" in the Depth Trials.

| Depth | Level | Item level | Tier VI sockets of 9 | DPS | Effective life |
| --- | --- | --- | --- | --- | --- |
| Nightmare 8 | 6 | 15 | 0 | 1055 | 630 |
| 1 | 7 | 16 | 0 | 1318 | 715 |
| 2 | 7 | 17 | 0 | 1425 | 732 |
| 3 | 7 | 18 | 1 | 1529 | 754 |
| 4 | 8 | 19 | 2 | 1723 | 811 |
| 5 | 8 | 20 | 4 | 1891 | 834 |
| 6 | 8 | 21 | 6 | 2134 | 857 |
| 7 | 8 | 22 | 8 | 2335 | 918 |
| 8 | 8 | 23 | 9 | 2509 | 936 |

- **Danger:** elites hit 5 % harder than the formula says, crowds 26 %, because crowds that die faster hurt less.
- **Packs:** 1.30 to 1.35. With the difficulty's own 40 % more foes that is about as many as on Nightmare.
- **The Archon** (`ARCHON_TUNE`): 2.92 times life, 2.8 times damage. The bot loses as much of its life per second as on
  Nightmare.
- The Unique bosses keep their own Judgement values (`js/uniques.js`).

## Consequences

Lab bot, 12 fights each:

| Depth | Trash s/kill | Named elites s | Uber Elites s (won) | Shade Uber Elites s |
| --- | --- | --- | --- | --- |
| Nightmare 8 | 0.76 | 15.7 | 25.6 (11) | 27.6 |
| 1 | 0.89 | 13.8 | 24.7 (10) | 36.2 |
| 2 | 0.81 | 14.2 | 22.9 (10) | 33.6 |
| 3 | 0.78 | 15.7 | 27.5 (10) | 30.6 |
| 4 | 0.75 | 13.7 | 25.8 (10) | 31.3 |
| 5 | 0.74 | 11.9 | 24.8 (9) | 29.7 |
| 6 | 0.75 | 13.5 | 24.8 (10) | 30.6 |
| 7 | 0.67 | 15.0 | 24.5 (11) | 32.9 |
| 8 | 0.61 | 17.0 | 26.5 (7) | 31.4 |

Nobody has played these values. The hero is the weakest assumption: the level curve and the gem prices are calculated, not
taken from a run.
