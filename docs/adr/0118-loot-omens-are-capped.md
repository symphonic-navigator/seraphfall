# ADR 0118: Loot omens are capped together

- Status: accepted
- Date: 2026-12-24

## Context

The run log (ADR 0101) of the first full playthrough showed one outlier. Depth 7 had Ironhide (loot x1.6) and Treasure
Hoard (x2.5) at once, and the two multiplied to x4. Foes dropped an item on 36 % of kills instead of 9 %, and the depth
brought in 44 % of the dust of the whole run. All other depths followed a smooth curve.

## Decision

The omens' item multiplier is capped at `OMEN_LOOT_CAP` = 2.5, the value of Treasure Hoard alone. Chris chose the cap
over leaving the rare jackpot in. Each omen on its own is unchanged. The cap also holds when the Hoard comes from an
omen fountain or the key.

## Consequences

- Ironhide next to Treasure Hoard is only harder, so the text of the Hoard says that other omens add no loot on top.
- A new loot omen is covered by the cap without further work.
- Chests, elites and bosses do not use this multiplier and are not affected.
