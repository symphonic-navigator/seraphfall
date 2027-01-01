# ADR 0153: Tithe-Taker and Concord hit harder on Nightmare

- Status: accepted (Chris, 2027-01-01)
- Changes the Nightmare values of ADR 0151, point 4

## Context

On 2027-01-01 Chris played every value raised in ADR 0151 three times, and the final fight, in the boss test (planned hero,
scarce mana, no omens). The goal is about every second fight won and no blow above half the life.

| Fight | Won | Lowest life | Hardest blow |
|---|---|---|---|
| Tithe-Taker, Nightmare (damage x1.2) | 3 of 3 | 65, 37, 39 % | 24 % |
| Concord, Nightmare (x1.35) | 3 of 3 | 42, 51, 48 % | 41 % |
| Old Mattock, Judgement (x1.45) | 2 of 3 | 20, 46 % in the wins | 47 % |
| Concord, Judgement (x1.35) | 3 of 3 | 35, 15, 11 % | 41 % |
| Archon and Seraphfall, Nightmare | 2 of 3 | 27, 32 % in the wins | 33 % |
| Archon and Seraphfall, Judgement | 2 of 3 | 25, 44 % in the wins | 39 % |

## Decision

1. **Nightmare:** damage x1.5 instead of x1.2 for the Tithe-Taker, x1.6 instead of x1.35 for Concord (`UNIQUE.single`).
   Life unchanged, the length is fine.
2. **Judgement and the final fight stay.** Concord was won three times there, but twice with almost no life left. Chris on
   the final fight: it should fit on both difficulties.

## Consequences

- Average bot on Nightmare with the planned hero, 12 fights each: Tithe-Taker 62 s, hardest blow 28 % of life; Concord 60 s,
  49 %. She takes about 5.8 % of life per second from Chris then, as she already does on Judgement.
- Concord's and Old Mattock's damage is at its limit: more would push a single blow past half the life.
- The new values have not been played yet.
