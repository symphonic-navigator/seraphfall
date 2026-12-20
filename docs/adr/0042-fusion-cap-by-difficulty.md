# 0042: Gem fusion cap by difficulty, capped stacks stay visible

- Status: accepted (2026-12-20, Chris' playtest)
- Amends: 0019 (gem stacks and fusion), 0025 (town NPCs)

## Context

After ascending to Nightmare the run restarts at depth 1, so `G.deepest` was 2 while the bag held stacks of
Perfect (III) gems from the Normal run and from Nightmare drops (which come at item level depth + 8). The
fusion cap `altarGemCap(G.deepest)` read the raw depth and said Flawless, and the Fuse tab filtered every
stack above the cap away and then claimed "No gem you carry comes in a stack of 3". Chris had 6 Perfect
rubies and saw that message.

## Decision

- **Fusion cap per difficulty** (Chris): on Nightmare Mother Wenna fuses up to Halcyonic (V), on Judgement up
  to Empyrean (VI), at any depth (`DIFFICULTIES[].fuseTo`, `fuseCap`). Normal keeps the depth cap of ADR 0019.
  The new steps cost `TOWN.fuse[4] = 900` and `TOWN.fuse[5] = 2400` dust.
- **Altar cap by item level**: `altarGemCap` and Corvin's gamble use `gemTopFor(deepest) = dropTierFor(lootLevel(deepest))`,
  the best tier the dungeon really drops there on the current difficulty. Normal is unchanged.
- **Capped stacks stay visible**: every stack of 3+ shows in the Fuse tab; one above the cap is greyed with the
  real reason and the depth that unlocks it (`fuseCapReason`, `fuseDepthFor`). The "no stack of 3" text only
  shows when there really is none.

## Consequences

- Fusion becomes the main way to Halcyonic/Empyrean gems on the harder tiers, next to rare drops and refining.
  The 900/2400 prices are a first guess and live in `TOWN.fuse`.
- Regression check: `tools/regress/fuse-cap.mjs`.
