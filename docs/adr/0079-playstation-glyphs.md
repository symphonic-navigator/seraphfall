# 0079: PlayStation glyphs by pad id

Date: 2026-12-21. Status: accepted (Chris tests a PS5 DualSense and asked for it).

## Context

All pad hints showed Xbox names (A, X, Y, B, LB, RT, View, Menu). On a DualSense the buttons sit in the same
places (the browser's "standard" mapping), but they carry ✕ ○ □ △ and L1 / R1 / L2 / R2.

## Decision

- `isPlayStationPad(id)` in `js/input.js` knows Sony pads by name or USB vendor id `054c` (Chrome: "DualSense
  Wireless Controller (... Vendor: 054c ...)", Firefox: "054c-0ce6-Wireless Controller"; DualShock 4 the same way).
- The pad that was used last decides `In.padType` ('ps' or 'xbox'); a change bumps `In.glyphRev`, so every glyph
  redraws. No manual switch.
- `GLYPHS.ps` in `js/ui.js`: ✕ attack, □ X skill, △ Y skill, ○ dodge, L1 heal, R1 portal, L2 lock, R2, Create,
  Options. `body[data-pad=ps]` gives the face buttons dark caps with the symbol in its Sony colour.
- Bindings do not change: button 0 is Cross on a DualSense and A on an Xbox pad.

## Consequences

- Hard-coded text that names Xbox buttons should name both (the compendium's RT note does).
- Check: `node tools/regress/ps-glyphs.mjs` (fake pads through `navigator.getGamepads`).
