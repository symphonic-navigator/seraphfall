# ADR 0044: Kill streaks (massacres) pay a little magic dust

- Status: accepted
- Date: 2026-12-20
- Context: magic dust economy (town altars, ADR 0021/0025), crates and secret rooms as small dust sources

## Context

Chris (2026-12-20, voice): when you kill a lot of foes in a row the game should notice it, like the massacre
streaks of Diablo 3/4, and give a small reward in magic dust. The game is already too easy, so the reward must stay
small and must not change the power curve.

## Decision

1. **A streak is a chain of kills, each within `MASSACRE.window` (2.2 s) of the last** (`js/massacre.js`).
   `killEnemy` calls `noteKill(e)`; `updateMassacre(dt)` runs in the play loop on game time, so pauses and the
   level-up screen freeze the timer.
2. **HUD:** from 5 kills a counter shows at the top centre with a draining timer bar; at 10 kills it turns gold and
   gets a name (Massacre 10+, Slaughter 20+, Carnage 35+, Annihilation 50+), with a pop and a chime on each new name.
3. **Reward when the streak ends:** `round(0.4 × kills × depth × tier bonus)` dust (bonus 1 / 1.15 / 1.3 / 1.5),
   credited at once with a floating `+✦ n`, a toast and the dust chime. Examples: 10 kills on depth 1 = 4 dust,
   15 kills on depth 3 = 18, 30 kills on depth 6 = 83. A Small offering costs 40, so this is a tip, not income.
   Streaks under 10 kills pay nothing. Leaving the depth (stairs, portal) pays an earned streak first; a new run
   drops it; dying forfeits it.
4. **Exclusions:** no streaks in town or the Balancing Lab; the Archon and the foes he summons (`e.summoned`) don't
   count, so his adds can't be farmed.
5. `G.run.bestStreak` records the longest paid streak of the run (not shown yet; room for the recap/win screen).

## Consequences

- Fast area clearing (Hunter rush, Mystic novas) is rewarded slightly more than slow single-target play; the dust
  amounts are small enough not to matter for balance. Tuning lives in `MASSACRE`; it is not an experiment knob yet.
- The Compendium (Loot chapter) renders the rule from `MASSACRE`.
