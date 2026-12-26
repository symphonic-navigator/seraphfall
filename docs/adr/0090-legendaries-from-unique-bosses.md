# ADR 0090: Legendary gems come from the Unique bosses

- Status: accepted (Chris, 2026-12-22); live for players since 2026-12-26, when all four depths were released
- Amended by ADR 0115: the extra one from the last boss is 20 % or 60 %, not a flat 33 %; only its roll is kept in the save
- Replaces the loot rule of ADR 0088 (10 % legendary, 33 % top gem) and, with the bosses in the run, the rates of ADR 0065

## Context

The optional bosses should be the place where legendary gems are won. A flat chance per boss spreads far too widely:
some runs would see none, others four. Chris wants one or two per difficulty, never none and never three by plain luck.
A fixed number has a flaw of its own: whoever counts what has dropped knows whether the last boss is still worth the
fight ("card counting in blackjack").

## Decision

1. **Drawn, not rolled.** When a difficulty starts, `drawLegendaries` picks which of its four bosses (depths 2, 4, 6, 8)
   carry a legendary gem: one or two of them, even odds, every boss equally likely. The player is not told which.
2. **The others drop a sure normal gem of the best tier:** what the altar gives at the deepest depth reached, or the
   best tier the depth can drop if that is higher. On Normal that is up to Seraphic, on Nightmare Halcyonic, on
   Judgement Empyrean.
3. **One more from the last.** Whoever fells all four of a difficulty has a 33 % chance of one more legendary from the
   last one, on top of what it carries. The order does not matter.
4. **No second roll.** All of it, the extra one included, is drawn at depth 1 and kept in the save
   (`G.run.uniques.loot`), so it is in every checkpoint: dying, reloading or restarting a depth changes nothing.
5. **A boss pays once per depth and difficulty.** So a reset depth (ADR 0012) pays too: there is nothing to farm, and a
   boss skipped at first must still be able to give what it carries. Bosses put down with F7 carry no legendary.
6. **Elites give fewer, but only with the bosses in the run:** `ELITES.legendaryWithBosses`, named 0.5 % instead of 2 %,
   Uber Elites 2 % instead of 9 %. `eliteLegendaryChance` switches with `uniqueDrawOn()`, that is on release, or in dev
   mode with *One drawn boss* on, which plays the finished game.

| Legendaries per difficulty (average) | Before | With the bosses |
|---|---:|---:|
| Named elites (~50) | 1.0 | 0.25 |
| Uber Elites (16) | 1.4 | 0.3 |
| Bosses, all four slain | - | 1.5 + 0.33 |
| **Sum** | **2.4** | **2.4** |

Corvin's gamble stays as it is and comes on top.

## Consequences

- A hero who skips the bosses finds about 0.6 legendaries per difficulty: optional, but worth it.
- The draws happen while a depth is built, when `Math.random` is the depth's seeded stream. They use dice of their own
  (`crypto`); otherwise a reload, which does not draw again, would build a different depth. This also fixes the draw of
  the bosses themselves, which had that flaw.
- The compendium explains the rule, and shows the elite rates in force, as soon as the bosses are in the run.
- F7, section *Unique boss*, can show the hidden draw.
- Test: `node tools/regress/boss-legendary.mjs`.
