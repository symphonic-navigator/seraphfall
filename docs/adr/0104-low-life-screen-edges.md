# 0104: The screen edges pulse red below 25 % life

Date: 2026-12-24 · Status: accepted

## Context

Chris wants the screen to blink red when life drops below 25 %. A faint edge glow already existed below a third of
life, on the same threshold as the ring's life arc, but it was too weak to notice in a fight.

## Decision

- The old glow is replaced by `#lowLife`: a deep crimson pulse along the screen edges (0.9 s cycle, about 1.1 Hz, well
  below the 3 Hz limit for flashing light), faded in and out over 0.3 s.
- Threshold `RING.edgeHp: 0.25` in `js/ui.js`. The ring's life arc keeps its earlier warning at `RING.lowHp` (a third),
  so the warning now comes in two steps.
- **Edges only.** Red shapes on the ground are what the player dodges by. The glow fades out before the playfield, has
  no hard outline, and is darker than the warnings. It sits in the HUD layer, below the HUD's own text and bars.
- Off once the hero is dead. With `prefers-reduced-motion` the edges glow steadily instead of pulsing.

## Consequences

- CSS animates opacity only. No balance values touched.
- Replaces the shared threshold mentioned in ADR 0032; the green heal call is unchanged and shows on top.
