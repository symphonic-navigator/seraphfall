# ADR 0138: The bosses of Nightmare depth 2 after Chris' first fights

- Status: values set on 2026-12-27, waiting for Chris' replay
- Continues ADR 0088 and 0130

## Context

Chris fought the three bosses of Nightmare depth 2 in the boss test with the *Planned hero* (270 life): 11 fights, 11 won.
The goal is a fight won about every second time.

| Boss | Fights | Time | Life taken per second | Lowest life |
|---|---:|---:|---:|---:|
| Old Mattock | 4 | 82-92 s | 3.7-4.5 % | 60, 44, 36, 18 % |
| The Rootwife | 4 | 84-92 s | 4.8-7.5 % | 20, 15, 11, 9 % |
| The Moth Bride | 3 | 58-85 s | 3.8-5.9 % | 46, 26, 19 % |

## Decision

- `UNIQUE.single` holds factors for single bosses per difficulty, on top of the ones per depth.
- **Old Mattock:** damage x1.25, life x0.85. He took the longest and was the least dangerous.
- **The Moth Bride:** damage x1.15, life as it was.
- **The Rootwife:** unchanged. She brought him below 21 % in every fight, so she is the measure for the other two.

The damage factors come from replaying his fights with every blow stronger and the same healing: at x1.25 three of Mattock's four
fights are lost, at x1.15 two of the Moth Bride's three. That is pessimistic, since he had mana left for more heals, and
Mattock now falls sooner. The hardest blow is about 42 % of his life.

## Consequences

- Normal and Judgement stay as they are.
- Test: `node tools/regress/uniques.mjs [shots] 1` and `10`.
