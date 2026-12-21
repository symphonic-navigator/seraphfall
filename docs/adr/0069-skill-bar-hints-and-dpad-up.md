# 0069: Skill bar hints and one meaning for D-pad up

Date: 2026-12-21 · Status: accepted (Chris)

## Context

Chris sometimes forgets to throw the Hunter's snare trap at elites, where it pays most (hold + Exposed bonus, ADR 0045).
The full-screen map (D-pad down, ADR 0064) and the quick upgrade (D-pad up, ADR 0062) had no slot on the skill bar, so
players could not see they exist. And "upgrade" lived on two buttons: LT in the inventory, D-pad up in play.
Chris' principle: never withhold what the player can do, and keep controller semantics the same everywhere
(he named No Man's Sky as the bad example).

## Decision

- **Trap hint:** for the Hunter, the trap slot blinks amber (`.sk.hint`) while a named elite or Uber Elite (`e.named`)
  is awake (`e.active`) within `TRAP.hintRange` (16 m), the trap is off cooldown and mana suffices. `trapHint(p)` in
  `js/ui.js`; never in town.
- **Map slot** (`#skMap`, ▼ / N) lights while the map is open.
- **Upgrade slot** (`#skUpg`, ▲ / U) is dim until `G.upgradesN > 0`, then glows gold with a `+N` badge.
- **D-pad up = Upgrade all in the inventory**, as it is the quick upgrade in play. LT keeps working; the glyph shown
  for Upgrade all on the pad is now ▲. In the inventory D-pad up no longer moves the focus (stick and arrow keys
  still do, like D-pad left/right flipping gem pouch pages). An empty D-pad up press does not close the bag
  (LT/U still do), so an old navigation habit can't shut it.

## Consequences

Nine slots on the bar (about 650 px wide at 1280). Regression: `node tools/regress/hud-hints.mjs`.
