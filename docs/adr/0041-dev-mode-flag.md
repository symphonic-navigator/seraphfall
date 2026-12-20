# ADR 0041: Dev tools behind a `?dev=1` flag

- Status: accepted
- Date: 2026-12-20

## Context

The game is public (GitHub Pages, ADR 0040) and shared with players. Its debug menu (god mode, jump to any
depth, loot showcase, monster zoo, music player ...), the Balancing Lab on the title screen and the F3/F4 perf
keys were open to everyone. A player who stumbles into them can spoil their own fun. We still want them one
keystroke away while we develop, and we don't want to hide them from anyone curious enough to look.

## Decision

- `js/dev.js` exports `DEV`. `?dev=1` turns dev mode on and stores `seraphfall.dev = 1` in localStorage, so the
  flag is needed once per browser; `?dev=0` (or `off` / `false`) removes it. The page root gets the class `dev`.
- Typing `d`, `e`, `v` on the title screen toggles it as well (`initDevToggle`), for builds whose URL can't carry
  a query string, such as the Claude artifact. Only on the title screen, where those keys do nothing else.
- Without dev mode: F2 does nothing (and is not swallowed), the Pause menu's *Debug menu* row is hidden
  (`.devOnly`) and the cursor skips it, the title screen has no *Balancing Lab*, F3/F4 do nothing and a
  remembered FPS overlay stays off; the Compendium doesn't mention F3.
- URL test switches (`?lab`, `?fps`, `?mods`, `?nosave` ...) keep working without dev mode: nobody types them
  by accident, and tools (`tools/lab`, Playwright smoke tests) need no extra flag. Console hooks stay too.
- It is deliberately not a secret: no password, no obfuscation. The goal is only that people who want to play
  don't fall into the tools.

This is a convention for all our projects (Kumbu² `/SWE/Conventions`).

## Consequences

- Our own browsers need `?dev=1` once (including the Claude artifact and the public `/play/` site).
- New dev-only UI checks `DEV` (or uses the `devOnly` class); new dev keys go through `P.debug`-style guards.
