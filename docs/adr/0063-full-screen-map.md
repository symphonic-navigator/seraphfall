# ADR 0063: Full-screen map on D-pad down

- Status: accepted
- Date: 2026-12-20

## Context

The depths are 128 x 128 tiles, and the minimap in the corner only shows a 72-tile window (ADR 0015). Chris wanted
what Diablo does on console: press D-pad down and the map of the whole level lies over the screen, half transparent,
with the points of interest marked. In play, the D-pad was free (it only pages and navigates in menus).

## Decision

1. **D-pad down toggles the map in play** (keyboard `N`; `M` stays mute). `In.pressed.map` in `js/input.js`,
   toggled in `updatePlay`. The map stays open across depths until toggled off. Pause, inventory, death and the
   Lab hide it; back in play it shows again.
2. **The game keeps running** under it, like Diablo: the hero can walk and fight with the map open. It is an
   overlay, not a menu.
3. **Hero-centred and axis-aligned.** The hero's arrow sits in the middle of the screen, on top of the hero in the
   3D view, and the map is not rotated: up on the stick is up on the map (the stick follows the grid, see input.js).
   The zoom fits everything explored around the hero (`fitBox`), but never further out than `BIGMAP.maxTall` tiles
   over the screen height or closer in than `maxScale` px per tile. What lies beyond scrolls off the edge, and the way
   down then gets a pulsing rim arrow (same geometry as the minimap's, `rimArrowPos`).
4. **Only what the fog of war revealed** (`G.revealed`, the minimap's rule) is drawn: floors (cleared halls
   brighter), wall outlines, lava, closed doors. Secret walls are not marked.
5. **Points of interest:** way down (boss gate in violet), way up, the town portal and the player's own portal,
   unopened chests, the key, items on the ground, Uber Elites (gold crown, keybearer with a key), named elites,
   guardians, foes, the boss, the companion; in town the portal, fountain and the three NPCs with their names.
   A legend above the skill bar lists only the kinds on screen, so the player always knows what a mark means
   (never withhold information).
6. **Cheap:** the floor plan is cached in an offscreen canvas (4 px per tile) and rebuilt every 0.25 s while open;
   markers are drawn every frame. Closed, it costs one class toggle per frame.
7. The minimap fades out while the big map is open (`body.bigmap-open #mini`).

## Consequences

- Tuning lives in `BIGMAP` (`js/bigmap.js`); `node tools/regress/bigmap.mjs [shot_dir]` checks the toggles (a faked
  gamepad presses D-pad down), the drawing, that the game keeps running, and the fit geometry.
- Chris has a follow-up idea for the map that he will bring once he has played with it.
