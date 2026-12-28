# 0146: Load one step ahead, with a bar

Date: 2026-12-28. Status: accepted.

## Context

The first start fetched every prop and the forest's foes before the title (about 88 MB), and the other 34 MB right behind.
There was no sign of progress, and after 12 seconds the game started anyway: on a slow line the first depth stood
there in plain stand-in shapes, and because a missing prop also shifts the seeded dice, it was not even the same depth.
A public preview on itch.io will be opened by people who do not wait a minute for a game they do not know.

## Decision

`js/packs.js` knows what each place shows (`depthPack`, `townPack`, `heroPack`, `savePack`).

- **Before the title** only what the next step needs: the depth where the newest hero stands, or depth 1 with the heroes to
  pick from (about 27 MB). `#loading` shows *Now Loading* with a bar. `window.__load` (`share`, `ready`, `onchange`) reports
  the same to an intro, and the title waits for `window.__intro.finished` if there is one.
- **From then on one step ahead** (`ahead`): the pet, the town, the next depth. Files are fetched at any time, but
  turned into models only on the title, in the pause menu and other quiet screens, because that takes up to a tenth of
  a second each and would be felt in a fight. What is left is built under the black of the stairs or the portal.
- **Whoever builds a place asks first** (`whenReady`): the bar appears when the line is slower than the player. It counts bytes
  (`js/modelfile.js`), so it also moves within a file, and it never runs backwards.
- A file that fails is asked for twice. After 20 seconds without a single byte the game goes on with stand-ins.
- Test runs (`navigator.webdriver`) load every prop first, as before, because the console hooks jump to any depth.
  `?load=need` shows them what a player gets, `?load=all` is the old way.

## Consequences

- A new model belongs into a list in `js/packs.js`. If it is forgotten, `getModel` fetches it on first use, and
  `tools/regress/loading.mjs` names it.
- The Balancing Lab may show any foe, so opening it waits for everything once.
- The files are base64 JSON for the artifact's sake (ADR 0006); a build for itch.io could ship the plain `.glb` and save a quarter.
