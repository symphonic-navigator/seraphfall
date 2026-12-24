# 0109: First steps for keyboard and mouse, two mouse buttons at once

Date: 2026-12-24. Status: accepted (Chris asked for Diablo-style keyboard controls; a friend will soon play on a laptop
without an introduction). Builds on ADR 0072.

## Context

The three presets of ADR 0072 were in the game, but playing as a newcomer with mouse and keyboard showed:

- **The right button was dead while the left one was held.** Pointer events report only the first button: a second one
  sends no `pointerdown`, and `pointerup` comes for the last release only. Holding the shot and pressing Multishot, the
  Hunter's basic rotation, did nothing.
- Nothing said how to walk. The skill bar named "LMB / RMB / MMB", the full key list hid in the pause menu, and the
  hero choice lost its heading and its key line on a laptop-sized window.
- After a click on the speaker button, Enter and Space pressed it again and switched the sound.
- On a trackpad there is no middle button (target lock), and J / K / L aimed at a cursor nobody was moving.

## Decision

- `js/input.js` reads the buttons from `mousedown` / `mouseup`; `pointermove` drops a button whose release was missed.
- **Holding the right button repeats Multishot** whenever it is ready and there is mana for it, like a held skill in
  Diablo. Mouse only: the pad keeps one Multishot per press.
- **First steps** (`js/kbintro.js`): on a new hero's first depth a list under the life bars names the keys, ticks each off
  once used and lets the player switch the preset with a click. It never pauses the game, never shows on a pad and
  leaves for good when done or closed (`seraphfall.kbIntro`).
- Mouse buttons are drawn as a small mouse with the button lit.
- **F holds the target lock in every preset**, beside the middle button. It stays "interact" too: that matters only in
  town and at waypoints, where there is nothing to lock.
- J / K / L use the aim assist in the mouse presets as well, and 1 / Space stop aiming at a cursor that has not moved
  for `MOUSE.idle` seconds.
- In the click preset a click on a crate, barrel or vase shoots it (not for the Blade, who walks there).
- The hero choice shrinks to fit stages up to 860 px high. A click can no longer take a level-up card in the first 0.7 s.

## Consequences

- Every pad binding is unchanged.
- Touch controls are not built. `Mouse` ignores touch, so a touch layer can write `In.move` / `In.aim` / `In.held` itself.
- Check: `node tools/regress/kb-newcomer.mjs`, and `controls.mjs` for ADR 0072.
