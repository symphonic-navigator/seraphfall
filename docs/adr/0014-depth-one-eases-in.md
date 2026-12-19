# 14. Depth 1 eases in, and the forest stops hiding the fight

Date: 2026-12-19 · Status: accepted · Amends ADR 0009 (threat shift) and ADR 0011 (forest)

## Context

Chris died more often on depth 1 (the Moonless Wood) than when he jumped a fresh level-1 hero straight to depth 3.
Three things added up:

1. **Depth 1 was the deadliest depth by design.** ADR 0009 put foes two depths above the real one, and the
   simulator already called depth 1 "the wall". Per depth (deaths among heroes who reach it), average runs:
   Blade 19 % on depth 1 vs 5 % on depths 2 and 3, Hunter 17 % vs 2 % / 0 %, Mystic 6 % vs 1 %.
   A fresh hero with starter gear meets threat 3; from depth 2 on, levels and loot have caught up.
2. **The forest hid the fight.** The tree cutaway opened only 3.2 m around the hero. Sporecallers (keep 5.5 m)
   and Pale Dryads (7.5 m) stood under the canopies, so their shots and wind-ups came out of the dark. The
   cellars have no canopies, so depth 3 read far better. The simulator can't see this; it shows in play.
3. **Hunting packs never spawned in the real game** (any depth) since the threat shift: a local `T = threat(L)`
   shadowed the tile enum `T`, so `T.FLOOR` was undefined and no spot ever qualified. The simulator models packs
   on its own timer, so its numbers assumed them all along.

With the simulator's `--start 3` (new, mimics the debug jump) a fresh hero does die more on depth 3 than on depth
1, so the numbers alone do not explain Chris' runs; the readability of the forest does.

## Decision

- `threat(L)` reads `THREAT_RAMP[L]` first: depth 1 fights at **threat 2.25** (between the old depths 2 and 3);
  depth 2 on keeps `L + THREAT_SHIFT`. Fractional threats work: every reader scales or floors it.
- The forest cutaway radius is **9 m** (`FOREST_CUT_R`, js/forest.js): canopies open over the whole fight,
  with the dithered edge further out, and the wood still frames the screen.
- `updateHunters` names the threat `th`; hunting packs spawn again.

## Consequences

Simulator, 300 runs per batch, deaths per depth among heroes who reach it (D1 / D2 / D3), before → after:

| | before | after |
|---|---|---|
| Blade average | 19.0 / 4.9 / 5.2 | 5.3 / 7.0 / 4.2 |
| Hunter average | 16.7 / 1.6 / 0.0 | 3.3 / 1.4 / 0.0 |
| Mystic average | 6.0 / 1.4 / 1.4 | 1.0 / 3.0 / 1.7 |
| Blade novice | 71 / 32 / 34 | 28 / 40 / 26 |

Runs reaching the Archon (average): Blade 65 → 76 %, Hunter 81 → 93 %, Mystic 85 → 86 %. Depth 1 is no longer
the wall; the Hunter novice still finds it hardest (44 %), its known weak start. Restoring hunting packs makes the
real game harder everywhere than it felt before, matching what the simulator always assumed.
