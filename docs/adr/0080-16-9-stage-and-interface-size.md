# ADR 0080: 16:9 stage and interface size

- Status: accepted
- Date: 2026-12-21

## Context

The canvas filled the whole window and the orthographic camera kept a fixed height (16 m) while its width followed
the window's aspect. A 21:9 monitor therefore saw far more of the depth to the sides than a 16:10 laptop, and a
portrait window saw a different slice again. Chris wants every player to see the same thing: the view is part of
the game's balance (how early you spot a pack, how far a ranged hero can aim). He also asked for a setting that
makes the interface bigger or smaller: 100 % is today's layout, players like him play at 110 to 115 %, and it
should go up to at least 130 %.

## Decision

1. **The body is the stage.** `index.html` sizes `body` as the largest 16:9 box that fits the window
   (`min(100vw, 100vh * 16/9)` by `min(100vh, 100vw * 9/16)`), centred, with `html` black around it (letterbox or
   pillarbox). The body has `contain: layout` and `container-type: size`, so every `position: fixed` layer
   inside it (HUD, screens, overlays, layers that scripts append to the body later) is placed relative to the stage,
   not the window. CSS `vw`/`vh` became `cqw`/`cqh` (stage units).
2a. **The backdrop fills the window** (Chris, same day: black bars looked bolted on, on his 21:9 screen). Only the
   3D canvas reaches past the stage to the window's edges. `renderFrame()` in `js/backdrop.js` draws three passes:
   the biome backdrop over the whole window (its shader gets the window's extent in world units, so it lines up
   with the stage), the level with the 16:9 camera into the stage (viewport + scissor, no background), then the
   backdrop again over a `BACKDROP.edgeFade` (56 px) band inside each cut edge, fading inward, so the playfield
   melts into the sky instead of ending at a hard line. No world geometry is drawn outside the stage, so the view
   stays the same for everyone. `BACKDROP.outerDim` can darken the margins (0 = seamless). Mouse picking uses the
   stage rect (the body), not the canvas rect.
2. **Camera aspect is always 16:9**, so the world slice is identical everywhere; only its pixel size changes.
3. **Screen-pixel code asks the stage.** `js/view.js` exports `stageW()`/`stageH()` (the body's client size);
   every former `innerWidth`/`innerHeight` (renderer size, backdrop target, damage numbers, life ring, loot labels,
   gain floaters, full-screen map) uses them. Mouse code already worked through the canvas rect.
4. **Interface size** (`VIEW.ui` in `js/view.js`: 80-130 %, 5 % steps, default 100 %) is a pause-menu row between
   *Map opacity* and *Controls*, remembered in `localStorage` `seraphfall.ui`. It sets the CSS variable `--ui`, and
   the screen-anchored HUD (bars, level, omens, boss bar, minimap, skill bar, prompts, toasts, banners, streak)
   and every `.screen` menu get `zoom: var(--ui)`. World-anchored layers are placed by script in pixels and are
   not zoomed (zoom would scale their positions too): the life ring multiplies its own scale (it grows around the
   hero), loot labels scale their font, damage numbers keep their size.
5. Pause rows got named constants (`ROW_DEBUG`, `ROW_SAVE`, `ROW_ABANDON`) so the next inserted row does not mean
   renumbering by hand.

## Consequences

- Wider and taller windows show the backdrop around the playfield; nobody gets a wider view of the level by owning a wider monitor. The backdrop render target is window-sized, a little more fill on ultrawide screens.
- The HUD stays in CSS pixels: on a 4K stage it is as small as it was before; the interface size is the answer.
- New full-window layers need nothing special as long as they live in the body. New code must not read
  `innerWidth`/`innerHeight` for placement; use `stageW()`/`stageH()`.
- CSS `zoom` is standard in Chromium and in Firefox 126+.
- `tools/regress/stage.mjs` checks five window shapes, the camera width, the ring on the hero, the menu row,
  the 130 % inventory on a full HD stage and the reload.
