# ADR 0129: One game at a time

Date: 2026-12-26 · Status: accepted

## Context

Chris reported chaos in the boss test. The logs of his fights overlap: #1506 ran from 00:54:59 to 00:56:31, #1507 from 00:55:47 to
00:56:37. The game was open twice. The Gamepad API gives a controller's state to every page on the screen, focused or not, so
one stick moved two heroes, two songs played over each other and the graphics card did everything twice. Both windows also
share the storage, so two runs in the same slot would overwrite each other.

## Decision

`js/onegame.js`: windows of the game find each other over a `BroadcastChannel`.

- A window that starts, or comes back to the front, asks for others. A visible game keeps its place; a hidden one gives it up,
  so an old background tab never stands in the way.
- The window without the place saves once, then stands still behind a panel: no input, no sound, no saving.
- A click or Enter in that window takes the place. Not the controller: both windows would hear it. Taking the place reloads
  the page, because the other window may have played the save further.

Looking at `document.hasFocus()` was rejected: the game sits in a frame, and with a controller in the hand the frame often has no
focus.

## Consequences

- In a Depth Trial or boss test, the attempt in the window that gave up its place is lost.
- `saveNow` does nothing while `gameAway()`.
- Browsers without `BroadcastChannel` play on as before.
- Test: `tools/regress/one-game.mjs`.
