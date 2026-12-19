# ADR 0015: An exit arrow on the rim of the minimap

- Status: accepted
- Date: 2026-12-19

## Context

The depths are 128 × 128 tiles, but the minimap shows a window of 72 × 72 tiles around the hero. Players who found the
exit hall early (before the key) lost it again: its marker scrolled out of the window, and the guiding wisp
(ADR 0008) only shows the way every 30 seconds and leads to the Keybearer first. Chris asked for help finding the way
back, explicitly not a compass rose.

## Decision

1. **Only what you have seen.** The arrow appears once the exit hall is revealed on the minimap (the same condition
   that already draws its marker). No arrow before that, none in town.
2. **Only when it is off the map.** While the stairs marker lies inside the visible window (with a 9 px margin), the
   marker itself is enough and no arrow is drawn.
3. **Bird's line, not the path.** The arrow sits where the line from the hero towards the exit meets the inset rim of
   the minimap and points along it. Finding the real way stays the wisp's job; the arrow only answers "where was it".
4. **Same colour as the marker** (cyan, violet on the boss depth), black outline, a gentle alpha pulse so it reads as
   a pointer and not as a map feature.
5. A second arrow towards the nearest unexplored area was considered and left out: the reveal radius is 7 tiles, so
   that frontier is almost always already visible on the minimap as the edge of the drawn area.

## Consequences

- `rimArrowPos()` in `js/ui.js` is pure geometry and exported, so it can be tested without a canvas. Tuning lives in
  `MM_ARROW` (`inset`, `size`).
- No new state, nothing in the autosave: the arrow follows `G.revealed` and the map's stairs.
