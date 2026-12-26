# ADR 0135: Nightmare looks and sounds like one

- Status: accepted
- Date: 2026-12-26

## Context

Nightmare had its own numbers (ADR 0131) but looked like Normal. Chris (2026-12-26) wanted effects of its own: a
vignette in fights and light fog that drifts in now and then. From a list of six further ideas he took three: the
world without colour outside fights, whispers and footsteps in the headphones, and statues and eyes in the dark.
Judgement will get a look of its own later and has none of this.

## Decision

`js/nightmare.js` holds all of it, with one table (`NIGHTMARE`). Looks and sounds only: no rule of the game changes.

1. **The world breathes.** Outside a fight the picture loses 88 % of its colour within about 4 s; in a fight the
   colours return in under a second. While a fight lasts the edges close, cold and dark, and open again after it.
   "Fight" is the existing signal `G.inCombat` (ADR 0075). For the vignette alone that was too wide: it also counts
   foes that are awake behind a wall or still on their way, so the edges closed with nobody in sight (Chris, the same
   evening: the vignette belongs to combat only). They now need an awake foe in sight within 11 m, or a blow given or
   taken within 3 s while one is around (`clash`). The vignette is blue-black and slow, so it can't be taken
   for the red pulse of low life (ADR 0104), which lies above it in the HUD.
2. **Red and fire are spared.** The grade (`js/grade.js`) leaves clearly red pixels and bright, saturated ones alone.
   So ground warnings stay red up to the very edge, and in a grey world only blood, flames, loot and magic glow. It is
   written into the pass that already brings the picture to the canvas (`js/fsr.js`) and into the sky around the stage
   (`js/backdrop.js`): no extra pass.
3. **Fog** lies ankle-deep in three thin layers, comes every 35-80 s for 25-45 s, takes light from the hero and the
   nearest flames, and melts away at walls. It is drawn before every other transparent thing, so warnings lie on top.
   In a fight it thins to 40 %.
4. **Eyes** open only on tiles out of sight, one to three pairs, blink once and shut when the hero comes near or a
   fight begins. None in bright heaven, where there is no dark.
5. **Statues:** 3-6 praying monks per depth stand against walls. Once the hero has come by and faces away, the head
   turns after them; look at it and it holds still. The turn is done in the vertex shader. They block nothing, can't
   be smashed and use a dice of their own (from the level seed), so a depth on Nightmare is the one its seed describes
   and old saves keep theirs.
6. **Sounds** (ElevenLabs; 19 MP3 files joined into `sfx/nightmare.mp3`, cut apart again by `DREAD_BYTES`) are placed around the head with an HRTF panner: eight whispers at one ear
   or wandering to the other, and footsteps behind a walking hero that take one more when they stop. Never in a
   fight, never over another voice; the music dips to half under a whisper.
7. **It rests** in town, in the Lab and in the Archon's fight, whose staging (ADR 0120) is its own.
8. `prefers-reduced-motion` stops the gentle swelling of the effects.

## Consequences

- `?nightmare=auto|on|off` and the debug-menu row "Nightmare effects" show them on any difficulty, or never.
- New things that must stay readable in the grey have to be red, or bright and saturated.
- main.js publishers keep `initNightmare(scene)` and `updateNightmare(dt)` (first in `stepVisuals`).
- `duckMusic(sec, to)` can now dip the music part of the way.
- One artifact version holds at most 512 files and the game is close to it (496): join small new files.
- Test: `node tools/regress/nightmare.mjs`.
