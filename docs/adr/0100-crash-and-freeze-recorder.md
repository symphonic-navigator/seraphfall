# ADR 0100: Crash and freeze recorder

- Status: accepted
- Date: 2026-12-23
- Context: fight recorder (ADR 0048), dev mode (ADR 0041), autosave (ADR 0008)

## Context

The game froze for Chris in the middle of a fight on depth 5 (Brood and The Horde, 2026-12-23, 22:57). The fight
recorder saves a fight when it ends, so the one that froze left nothing, and after a reload the console was gone too.
Headless runs of the same build with the same hero (over 1,000 kills in packs and halls) did not freeze and showed no
exception and no NaN, so **the cause of that freeze is not known**. What we lacked was evidence.

Reading the code turned up two loops that can run forever if a number is broken, though nothing shows they did:
`findPath` with a NaN target (the walk back from the target never meets the start), and `angDiff` with an infinite or
huge angle.

## Decision

1. `js/blackbox.js` notes what stops the picture:
   - **Exceptions.** A frame runs in three guarded parts (`mode`, `visuals`, `draw`). An exception in one is noted with
     its stack and the others still run, so one broken step no longer freezes the screen. Before, any exception in play
     skipped the drawing of that frame, every frame.
   - **Endless loops.** Code can't report its own hang. So each step of a frame writes its name to localStorage before
     it starts and the frame ends with `idle`; once a second a small snapshot follows (seed, hero, foes within 16 m,
     counts, heap, GPU objects). A start that finds a step name other than `idle` reports a hang in that step. `idle`
     without a proper close is reported as `gone` (the tab died).
   - **A lost graphics context**, by its event.
   - **A stall that ends by itself** (added 2026-12-24). The first frame after a gap of more than 1.5 s in view reports
     `stall` with its length and what stood still: `step` (our own code, by name), `main thread` (something else blocked
     the page) or `picture` (the page was alive, but the browser asked for no frame: graphics process, driver or
     desktop). A timer beside the frames tells the last two apart, and the browser's long tasks are attached. Time in a
     hidden tab does not count. Occasion: fight #1345 stood still for up to 54 s while our script time stayed at 11 ms
     per frame, and nothing had noted it.
2. Reports stay in localStorage (`seraphfall.crashes`, 20 at most, `window.__crashes()`). In dev mode they also go to
   the artifact's database: collection `fightlogs`, `kind: 'crash'`, without a fight number.
3. Step names and snapshots are written in dev mode only: about 0.1 ms per frame, measured headless. Errors are always noted.
4. `findPath` refuses anything that is not a tile, and `angDiff` folds angles without a loop.

## Alternatives

- **A worker as watchdog**: sees a hang live, but can't see where the main thread is either, and needs the same step names.
- **An iteration limit in every loop**: gives a stack, but touches dozens of loops and only helps in those.

## Consequences

- Whoever edits `main.js` keeps `initBlackbox`, the three `guarded` parts, the `mark(...)` calls and `endFrame`. A new
  heavy step in `updatePlay` gets its own `mark`.
- After an exception the game goes on with a half-finished step. That can look odd, but it can be played and saved, and
  dev mode shows a toast.
- Read reports: `db_query(slug, "fightlogs", where: {kind: "crash"})`.
- Tests: `node tools/regress/blackbox.mjs`, `node tools/regress/stall.mjs`.
