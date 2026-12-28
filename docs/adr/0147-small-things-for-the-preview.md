# 0147: Small things for the public preview

Date: 2026-12-28. Status: accepted.

## Context

The preview goes to itch.io (free, all eight depths on Normal with the Hunter, feedback in the comments there). A walk
through the game as a stranger found small gaps: no version on the title, settings only inside a run, first steps for
keyboard and mouse only, nothing that says how a gem gets into a socket, an elite counter with two unexplained pairs of
numbers, help for paths nobody can play yet, heroes who swear without a warning, and fonts fetched from Google.

## Decision

- **Title:** a line with version, date and *Strong language and blood* (`PREVIEW` in `js/data.js`). With
  `PREVIEW.feedback` set, the menu offers *Feedback*. In a small window or on a phone the menu is one line per entry, so
  it stays below the logo.
- **Settings on the title** are the pause menu itself, in the mode `settings`, without the rows that need a run. One menu,
  one set of rows; a new setting appears in both places.
- **Hero's voice** (on by default, `seraphfall.heroVoice`) silences all spoken lines of the hero. There is no "clean"
  version: nearly every line lives from its tone.
- **First steps** show on the gamepad too, with its own signs. Touch keeps going without: its buttons carry their names.
- **The first gem** that would help the hero opens a small panel saying how to socket it, once per browser. Gems stay
  a choice of the player (nothing is socketed automatically).
- **Elite counter:** `1/3 here, 5/7 in all`; one pair while both are the same, the depth's alone on a phone.
- **Pause help** names only the skills of the path in play.
- **Hero choice** opens with what separates Archer and Ranger. Resonance is explained by the cards and the Compendium.
- **Fonts** are handed to the page as bytes by one plain script, `js/fonts.js`, packed from `tools/fonts/`. That
  works under every content policy, no visitor's address reaches a font server, and it costs one file, not five: the
  artifact holds at most 512 files.

## Consequences

- The pause menu has 15 rows; the row numbers after *Joystick size* moved by one (`js/main.js`).
- Raise `PREVIEW.version` and `PREVIEW.date` with every public build.
- The victory text no longer calls the second form *Archon Unbound*. Its final wording comes with the story.
- Test: `tools/regress/preview.mjs`.
