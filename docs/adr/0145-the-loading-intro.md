# 0145: The loading intro

Date: 2026-12-28. Status: accepted.

## Context

The game opened on a line of text and a bar. Chris wanted a staged start like in the old cinema: "Tidesson Communications presents" bursts, SERAPHFALL appears letter by letter and bursts too, then the title screen. 15 to 20 seconds, skippable; a loading bar only if it is skipped while the game still loads. He picked the music, "Iron Fanfare", out of three pieces shown with the animation.

## Decision

- **`js/intro.js` stands alone.** It imports nothing and runs before `main.js`, over `#loading`. The two meet in `window.__intro` (`finished`, `songAt`, `rise`, `sound`, `end()`): `main.js` waits for `finished` before it opens the title. The loader and its bar (ADR 0146) know nothing of the film: when it goes, they are what is left.
- **The music is the clock.** `draw(t)` is a pure function of the time in the song, without state between frames. Loading may drop frames, but the letters still land on the drums, and a test can draw any moment.
- **It lets go at the last burst, not at its end.** `finished` resolves there, the canvas turns transparent, and the title stands behind the flash while the splinters still fly. The title song waits until the last blow has rung out (`songAfter` in `js/audio.js`).
- **One press first.** Browsers allow no sound before a key, click or tap, so the film waits on "Click or press any key" (in a frame, keys only arrive after a click). Where sound is already allowed, or switched off in the game, it starts by itself. A controller button does not count for the browser: the first one is answered with a line that says so, the second starts the film silently.
- **The press that skips belongs to the film.** It is kept from the menus behind, and a held controller button must be let go before the title opens. Otherwise it would choose "Continue".
- **It never stands in the way.** No intro on a reload in a run, a trial or the Lab, with `?intro=off`, or in automated browsers (tests ask for it with `?intro=on`). A missing file, a line too slow for its 0.7 MB within 7 seconds, or a start that fails ends it, and the loading screen shows.
- **Fewer flashes for those who ask.** With "reduce motion" set in the system, both flashes are a third as bright and the camera stands still.

## Consequences

- Three files: `js/intro.js`, `assets/intro.webp` (all lettering in one sheet), `music/intro.mp3`. The artifact is then at 511 of its 512 files: the next new file needs an old one joined.
- The times in `CUES` belong to this recording. Another piece needs its own.
- Test: `tools/regress/intro.mjs`.
