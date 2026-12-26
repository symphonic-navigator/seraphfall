# ADR 0115: Good karma at the last boss, and Corvin's price in heaven

- Status: accepted (Chris, 2026-12-24)
- Amends ADR 0090 (the extra legendary of the last boss) and ADR 0021 (stakes)

## Context

Chris asked for legendaries to be rolled karmically: bad luck evened out, good luck never punished, nothing guaranteed,
no card counting, and the same average. Simulated with every elite and all four bosses slain, 19 % of players would end
a difficulty with a single legendary. A chance that rises with every elite barely changes that (17 %): with the bosses in
the run, elites give only about 0.55 legendaries per difficulty.

The same study found a loophole at Corvin's. Once Perfect gems are the best drop (Normal from depth 7, all of Nightmare
and Judgement) the gem from a Small offering sells for 38.8 dust on average, at a price of 40. A legendary (3 %) cost
about 40 dust net, against 800 to 950 before.

## Decision

1. **The last boss leans towards the unlucky.** Its extra legendary comes at 60 % for a hero who has found at most one
   on this difficulty, else at 20 % (`UNIQUE.legendary`: `last`, `lastLean`, `lean`). It replaces the flat 33 %.
2. **What counts:** legendaries dropped by elites and bosses, the last boss's own included
   (`G.run.uniques.legs`, per difficulty, in the save). Corvin's do not count: buying luck must not cost any.
3. **Still no second roll.** The draw at depth 1 keeps the roll (0 to 1) instead of the outcome. Older saves are
   converted so that their outcome stays the same under the old chance.
4. **Corvin's Small offering costs 70** instead of 40 once Perfect gems drop (`costPerfect`, `stakeCost`).

| All four slain, legendaries per difficulty | average | 1 | 2 | 3+ |
|---|---:|---:|---:|---:|
| Flat 33 % | 2.4 | 19 % | 39 % | 41 % |
| 20 % / 60 % | 2.4 | 11.5 % | 53 % | 36 % |

## Consequences

- The karma works since all four bosses are released (2026-12-26); before that nobody could fell the fourth.
- With the new price a legendary from the Small offering costs about 1,040 dust net in heaven.
- Test: `node tools/regress/boss-legendary.mjs`.
