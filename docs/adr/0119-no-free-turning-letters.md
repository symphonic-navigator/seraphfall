# ADR 0119: No letters that turn and scale freely; a test counts shared memory

Date: 2026-12-25 · Status: accepted

## Context

On 2026-12-24 and 2026-12-25 the picture froze in the middle of a run, on the second day the music stopped too. The
script went on. Measured on Chris' machine (Vivaldi 8.3, Chromium 156, Radeon 780M) during the freeze: the tab's
process held 1023 open files of 1024 allowed, 967 of them shared memory regions. Without a free slot Chromium gets no
more memory for graphics commands, picture or sound.

A log of the regions while he played shows what grew: only regions of 4096 bytes, only in play, about 21 a minute. Set
against the fight recorder they follow the critical hits: 207 new regions in eight fights with 256 crits.

A critical number bursts into ten stars (ADR 0060). They were letters (✦ ✧), moved by script with a new rotation and a
new scale in every frame. Headless with GPU compositing the same regions grow with exactly this effect:

| 24 s of crits | new regions |
|---|---|
| as it was | 10 to 20 |
| without the stars | 0 |
| stars as shapes (CSS clip-path) | 0 |
| letters on their own layer (`will-change`) | 0 |

The regions are never given back while the page lives. Why the browser keeps them is not known: a bare test page with
turning letters did not show the leak.

## Decision

- The stars are shapes, not letters: `.critshard` in index.html, a clip-path star on a soft glow. Same flight, same
  timing, nearly the same look.
- Rule for HUD effects: a letter whose rotation or scale changes by script in every frame needs `will-change:
  transform` (its own layer), or better, is no letter at all.
- `tools/regress/fd-leak.mjs` plays crits, damage numbers, the life ring and the upgrade floaters for 20 s each and
  counts the tab's shared memory regions in /proc. A new permanent HUD effect gets a line there. It must run with GPU
  compositing: with Playwright's default flags the leak does not show.

## Consequences

- The other effects in the test stay flat. What it does not play is not covered.
- A page can't read its own number of open files, so the recorder (ADR 0100) can't warn before the limit. Its `stall`
  report with `stood: picture` is the sign, but a window covered by another one can look the same.
