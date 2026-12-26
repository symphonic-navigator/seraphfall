# ADR 0124: The hall plays along, and the song gets the last word

Date: 2026-12-25 · Status: accepted

## Context

Chris saw the staged fight (ADR 0120, 0122, 0123) and asked for three things: the pillars looked like foreign bodies and should be
marble columns that take part in the staging; the moment the song breaks loose needs a screen flash and pyrotechnics all
around the field, the way an industrial metal show does it; and the end came too quickly: fade out, let the song play to
its end, roll credits.

## Decision

**Marble columns (`makePillar` in js/dungeon.js).** Four models instead of a cylinder and two boxes: fluted, mended with
gold, twisted with feathers, and a rarer discoloured one that has wept soot. The tile decides which one stands there, so a
depth looks the same after a reload. They stand in all of heaven; the old shape is only the fallback. Their footprint and the
tile they block are unchanged, so they give the same cover from the Gaze.

**The stage (js/pyro.js).** Every column carries a bowl, and the bowls follow the story: the three flames of the change
light them step by step, they go out with the light, burn red with the song and gold again when the Archon stands there once
more. Around the hall stand 24 flame jets, placed along the real rim of the floor. At the drop the picture flashes white
once and everything fires; from then on they follow a score of four bars (full salvo, a wave around the hall, left against
right, a double wave). Below 15 % life every bar is a full salvo. The jets between the fight and the camera stay low, the ones
behind it are 9.5 m high, and none of them stands on the floor or hurts: a red mark is still the only thing to run from.

**The credits (js/credits.js).** Mode `credits`, between the end of his death scene and the win screen, also in Depth
Trials. The picture goes dark, the song starts again in its breath of silence at 46.75 s, the title lands on the drop, the
names roll, and the studio's name waits for the last blow at 83.25 s. The scene reads its time from the song. The win is
booked before the credits start, so closing the tab costs nothing, and the time of the run doesn't count them. One press skips.

## Consequences

- **`music/bossdark.mp3` is never edited, trimmed or encoded again.** Chris wants this song kept exactly as it is. Everything
  works around the file; `archon-finale.mjs` compares its checksum. `songPart(..., { once: true })` plays to the end of a file.
- All jets are one instanced mesh and one draw call; `warmPyro` compiles its shader while depth 8 loads.
- One flash, never a strobe.
- The credits move one element on its own layer (ADR 0119). `?opening=off` and the Lab have no credits.
- If a server can't jump into the song, act 3 counts its beats itself (`beatNow`).
- Test: `tools/regress/archon-finale.mjs`.
