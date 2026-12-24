# ADR 0111: The townsfolk greet you, and the parrot answers

- Status: accepted
- Date: 2026-12-24
- Context: town and its three townsfolk (ADR 0025), hero barks (ADR 0108)

## Context

Chris wants the townsfolk to say something when you walk up to them, as in Diablo, in the vulgar and funny tone of the
hero barks. He picked the voices from fourteen candidates: Father Aldric is an Upper Austrian parish priest, Mother
Wenna a nan from the Welsh valleys, Corvin Saltgrave a French corsair, and his parrot Ha'penny a macaw.

## Decision

1. **Five greetings and two farewells each**, in `TALK` in `js/towntalk.js`. Clips are `sfx/town/<voice>_<n>.mp3`. A new
   line is a clip and a table entry.
2. **Ha'penny has the last word:** each line of Corvin's has one answer, 60 ms after he ends. Both are scheduled
   together on the audio clock, so a slow frame can't tear them apart.
3. **A greeting on opening the window**, unless that person spoke less than 45 s ago. Comparing two windows stays quiet.
4. **A farewell now and then:** 40 % of the time, and only if the window was open for 5 s or more and nobody is speaking.
5. **Never two voices at once.** Turning to someone else fades the first one out. A greeting waits up to 6 s for the hero
   or the Archon to finish. Closing the window lets a greeting run on.
6. **No repeats:** each line is heard once before any returns, and never twice in a row. This memory lasts until the page
   is reloaded; it is not worth a place in the save.
7. The voices share the hero barks' loudness, the Effects volume and the mute switch.

## Consequences

- The 28 clips (1.4 MB) load on arriving in the town, not at the start of the game.
- Hooks to keep in town.js: `loadTownTalk` in `buildTown`, `greet` in `openNpc`, `farewell` in `closeAltar`. A window
  opened without a townsperson (`openAltar` directly) stays silent.
- Check: `node tools/regress/town-talk.mjs`.
