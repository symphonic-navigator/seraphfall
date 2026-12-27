# 0142: A start that fails says so, and no fault costs a hero

Date: 2026-12-28. Status: accepted.

## Context

A walk through the whole game as a new player, ahead of a preview release, found three starts that ended in
"Loading Seraphfall…" for ever, without a word:

- **three.js came from jsDelivr.** The CDN now and then answers without its CORS header, and the browser then refuses the module.
  It happened during the walk itself, for some minutes.
- **No WebGL** (hardware acceleration off, an old driver).
- **Storage blocked** (all cookies refused, some embedded pages): the browser throws on the mere mention of `localStorage`.

And two ways to lose a hero: a run that could not be restored was deleted from its slot, so one bug in a new build would
have wiped every player's hero on their next visit; and a run written by a newer version counted as an empty slot, which
*New hero* then wrote over.

## Decision

- three.js 0.160 and the three addons we use lie in `js/vendor/three/`, as on npm, with the licence. One line
  differs: `GLTFLoader.js` carries no AVIF test picture, because one file the artifact's host can't review closes the whole
  version to people outside.
- A plain script right after `#loading` in `index.html` catches errors until the first screen stands: it names the cause (no
  WebGL, a file that did not arrive, anything else) and offers *Try again*. It is no module, so it runs when modules fail.
- The same script puts an in-memory stand-in in place of a blocked `localStorage` or `sessionStorage`. The game plays as
  usual, and `save.js` says once that the hero lasts only as long as the page. It says the same when the storage is full.
- A run that can't be restored stays in its slot. A run that can't be read is listed as *Unreadable run* and only the
  player can abandon it.

## Consequences

- Five more files in the build (the artifact holds 512 at most). A new three.js version means new files in that folder.
- The file name must keep the form `three*.js`: `save.js` tells three.js' own random numbers by it (`fromThree`).
- The web fonts still come from Google Fonts; without them the game falls back to system fonts.
- Test: `node tools/regress/start-faults.mjs`.
