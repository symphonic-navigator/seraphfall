# 0031: Heal call flash on the life bar and life arc

Date: 2026-12-19 · Status: accepted

## Context

Chris wanted the game to nudge the player to heal: when life is below 75 % and the heal can be used, the health bar
should flash, and below 50 % it should flash faster and more urgently. The HUD already has a red low-life pulse below
a third of life (life arc + screen-edge vignette); the new cue must read differently.

## Decision

- `healCall(p)` in `js/ui.js` returns `''`, `'healcall'` or `'healcall urgent'`. The heal counts as ready when
  `p.healCd <= 0` and `p.mana >= stats.healCost` (the same check the heal button uses). Thresholds live in `RING`:
  `healHint: 0.75`, `healUrgent: 0.5`.
- The top-left life bar (`.bar.hp`) gets the classes; its border and outer glow flash green (1.1 s cycle, urgent
  0.45 s with a brighter glow and a brightness lift). The fill itself stays red, so the life reading is never hidden.
- The hero ring gets the same classes; the life arc's dark track (rim) flashes green, the fill keeps its own colour.
  Below a third of life the fill keeps the red low-life pulse and the rim flashes green on top, so "you are dying"
  (red) and "your heal is ready" (green) both show.

## Consequences

- Green is the colour of healing everywhere else (heal numbers, heal FX), so the cue explains itself.
- No cue while the heal is on cooldown or mana is short; the skill slot's own cooldown sweep covers that.
- Presentation only, no balance values touched.
