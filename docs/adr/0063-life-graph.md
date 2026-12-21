# ADR 0063: Life graph for balancing (F8)

- Status: accepted
- Date: 2026-12-20

## Context

Chris tunes every depth by playing it (Depth Trials, ADR 0059). The life bar only shows the present; whether a
fight was crisp or a near-AFK stroll is a question of how life moved over time: how deep it fell, how fast it came
back, how big the spikes were. The fight recorder (ADR 0048) has the data, but only after the fight and only for us.
Chris asked for a graph he can see while he plays, bottom right, with the ups and downs and the minimum.

## Decision

- `js/hpgraph.js`, dev mode only (ADR 0041). `F8` or the debug menu row *Life graph* toggles it; the choice and
  the time window are remembered in localStorage (`seraphfall.hpgraph`).
- It runs on its own animation frame and only reads `G.player`; the game loop needs no hook. Time advances only
  while `G.mode === 'play'`, so menus and pauses leave no flat stretches and no fake hits.
- History is kept in 0.1 s buckets with low, high and last life, so a hit healed back within a step still shows
  (as a whisker and in the minimum). Ten minutes are kept; the chart shows 15 s, 30 s, 1, 2 or 5 min.
- Curve in percent of max life of the moment (level-ups don't distort it): red where it falls, green where it
  rises. Minimum as a dashed line with a dot.
- Numbers for the window: now, min (+ when), max, biggest drop (from a running peak to a later low), biggest rise.
  Since reset: play time, lowest life, taken and gained (total, per second), biggest single hit, deaths. A debug
  revive is not counted as healing.
- A new hero object or a new Depth Trial (start or replay) resets it; the *Reset* button does it by hand.
- `window.__hpgraph` (`stats`, `reset`, `show`, `step`); `tools/regress/hpgraph.mjs` checks the statistics in
  plain Node.

## Consequences

- Balancing passes get a live read of pressure without opening a log. Other bars (mana, foes' life) could reuse
  the same module later if needed.
- Takes the bottom-right corner above the inventory hint while open; it is a dev overlay, so that's fine.
