# ADR 0057: Only the Hunter is playable outside dev mode

- Status: accepted
- Date: 2026-12-20

## Context

The game is far too easy again (Chris, depth 3: mowing through everything, one heal needed). We decided to tune
the whole game against one reference class first, the Hunter, and to fit the Blade and the Mystic to it later,
taking as much time as it needs. Until then the other two paths are unbalanced, and players who try the game
should not judge it by them.

## Decision

- `RELEASED_PATHS` in `js/data.js` lists the paths players may pick; today only `bow` (Archer and Ranger).
  `pathOpen(path)` / `heroOpen(hero)` in `js/ui.js` answer "playable?": dev mode (ADR 0041) opens every path.
- Hero screen: the Blade and Mystic cards stay visible but greyed out with a *Work in progress, not yet balanced*
  stamp. Arrow keys skip their heroes, clicks on them do nothing, and the cursor starts on the first released
  hero. `startRun` refuses a locked path as a last guard.
- Saved runs of a locked path are kept, never deleted. Outside dev mode the title's *Continue* skips them (it
  offers the newest playable run), the slot screen marks them *Work in progress* and won't resume them, and a
  reload never resumes one (`resumeRun` returns false and the title opens). They can still be abandoned. In dev
  mode they resume as before.
- The Balancing Lab and the debug menu are dev-only already, so they keep offering all six heroes.

## Consequences

- Releasing a path later is one line: add it to `RELEASED_PATHS`.
- Players see what is coming without being able to play it half-finished.
