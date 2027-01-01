# 0154: A story film before a difficulty

Date: 2027-01-01. Status: accepted.

## Context

Chris wants the story told by the three townspeople, one narrated film before each difficulty: Mother Wenna before Normal, Corvin before Nightmare, Father Aldric before Judgement. The first one is done and approved ("genau so bitte"): 52 seconds, pencil drawings that turn into fire, with her voice and two pieces of music.

## Decision

- **A plain video file per tier**, `assets/story/normal.mp4` (H.264, 1280x720, 22 MB), played by `js/story.js` in a `<video>` over the whole window. `FILMS` maps a tier to its file; a tier without one starts straight away. The film is served exactly as Chris approved it, not encoded again.
- **It plays when a new hero starts on Normal**, for every new hero, not on Continue, Depth Trials or the boss test. It starts to load on the hero screen, and the first depth loads behind it, so it costs hardly any waiting. The depth is built after the film, behind its black last picture.
- **The first press asks, the second skips.** The loading intro goes at any press, but here a slip would cost the story. Escape skips at once. The skipping press never reaches the game.
- **It never stands in the way.** An error, or 8 seconds without a new picture, and the run begins without it. Where the browser allows no sound yet (a run started by controller alone), it plays silently and the first key or click switches the sound on.
- **Loudness** follows the louder of the two volume sliders, since voice and music share one track; mute silences it. It stands still in a hidden tab or while another window has the game.
- Automated browsers see it only with `?story=on`; `?story=off` turns it off for anyone.

## Consequences

- Two new files, 500 of the artifact's 512.
- Nightmare needs a second hook: heroes get there by ascending (`ascendNow` in `js/main.js`), not through `startRun`.
- Test: `tools/regress/story.mjs`.
