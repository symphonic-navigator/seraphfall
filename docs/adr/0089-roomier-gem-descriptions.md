# ADR 0089: Roomier gem descriptions

- Status: accepted
- Date: 2026-12-22
- Context: gem pouch pages (ADR 0050), jewellery sockets (ADR 0077), interface size (ADR 0080)

## Context

Chris (2026-12-21): the text that says what a gem does is still too cramped, and legendaries need even more room.
Measured with a resonant Hunter at 1080p: at 115 % interface size the description of a single legendary gem was
147 px taller than its box (237 px at 130 %), and the box doesn't show a scroll bar. The hidden part held the
comparison for the rings, often with the starred best socket. Every effect was written twice: once as a sentence,
once more per socket. Chris approved a before/after mockup: https://claude.ai/artifact/LxbenngFZd4aZ5gUEc5Te4

## Decision

1. **The tier strip III-VI stands beside the pyramid**, in space that was empty. The description box gains its height.
2. **Gear icons instead of slot names**, the same pictures as on the paper doll (`gearIcon`, `socketGroups`).
3. **Short stat labels** where space is tight: `short` in `GEM_STATS`, read through `statShort`. Item texts, toasts,
   the altar and the Compendium keep the full sentences.
4. **One table for a single gem** (`gemSheet`): gear, what the gem *gives*, and what changes *compared with* the gem
   in each socket *now*. The right side only names stats the old gem has; all else is pure gain and stands on the
   left. Sockets with the same gem share a line, ★ marks the best one. While the hero isn't resonant the amulet and
   ring rows stay and say "opens at Resonance 3/3".
5. Letters keep their size. From 120 % interface size the pouch cells are 40 px instead of 44, and a text still too
   tall for its box gets closer lines (`fitDetail`, `.tight`).
6. Dropped from the box: "Mother Wenna fuses 3" (the golden frame says it) and "each at 71 % strength".

## Consequences

- A new gem stat needs a `short` label if its `label` is a sentence.
- Check: `node tools/regress/gem-sheet.mjs` opens every colour, pair and tier for all three paths, resonant or not,
  locked or not, at 100, 115 and 130 %, and fails if one doesn't fit.
