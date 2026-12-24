# ADR 0064: Full-screen map on D-pad down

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
3. **Isometric and fixed, like Diablo** (Chris, second round the same evening). The map is drawn in the game
   camera's angle: `isoBasis()` takes the screen directions of world x and z from the orthographic camera's world
   matrix, so halls and corridors on the map run the same way as in the 3D view. It does **not scroll**: our levels
   have a bounded size, so the frame is the bounding box of the level's open ground (`levelBox`, revealed or not;
   the size is no secret, only what lies inside), fitted to the screen once per level (`isoFit`). The hero's arrow
   moves on a still map. (A first version was hero-centred and top-down; Chris preferred Diablo's fixed iso map.)
4. **Only what the fog of war revealed** (`G.revealed`, the minimap's rule) is drawn: floors (cleared halls
   brighter), wall outlines, lava, closed doors. Secret walls are not marked.
   **Frayed openings:** where revealed open ground borders open ground nobody has seen yet, ragged tongues of floor
   reach into the unknown and fade (`BIGMAP.fray`), so the player sees at a glance where a passage still leads on.
   The legend calls it "Unexplored". Walls get a solid line; frontiers never do.
5. **Points of interest:** way down (boss gate in violet), way up, the town portal and the player's own portal,
   unopened chests, the key, items on the ground, Uber Elites (gold crown, keybearer with a key), named elites,
   guardians, foes, the boss, the companion; in town the portal, fountain and the three NPCs with their names.
   A legend above the skill bar lists only the kinds on screen, so the player always knows what a mark means
   (never withhold information).
6. **Cheap:** the floor plan is cached in an offscreen canvas (6 px per tile, sheared into the iso view with one
   canvas transform) and rebuilt every 0.25 s while open;
   markers are drawn every frame. Closed, it costs one class toggle per frame.
7. The minimap fades out while the big map is open (`body.bigmap-open #mini`).
8. **Opacity is the player's (amendment 2026-12-21):** at full strength the map covered too much of the screen
   while hunting the last foes of a depth (Chris). The whole overlay canvas gets a CSS opacity, default 65 %
   (about a third lighter than before), and the pause menu has a *Map opacity* row (25-100 % in 5 % steps,
   left/right or click a side; confirm steps up and wraps). Kept in `localStorage` `seraphfall.map`
   (`MAP_PREFS`, `setMapOpacity`, `BIGMAP.opacity`).
9. **Fights hide it (amendment 2026-12-24):** Chris wants the open map out of the way in combat. It uses the fight
   signal of the level-up choice (`G.inCombat`: an alerted foe within 16 m, a fresh hit, the Archon; ADR 0075).
   The map fades out in 0.15 s, the minimap takes over, and the map returns after `BIGMAP.calm` (1.5 s) of quiet, so
   it does not flicker between packs. It stays "open" meanwhile: the Map slot in the skill bar gets a dashed gold
   border (`G.bigmapHeld`). The map button during a fight shows the map for the rest of that fight, because an
   alerted foe the hero cannot reach must not lock the player out of the map; one more press closes it for good.

## Consequences

- Tuning lives in `BIGMAP` (`js/bigmap.js`); `node tools/regress/bigmap.mjs [shot_dir]` checks the toggles (a faked
  gamepad presses D-pad down), the drawing, that the game keeps running, that the whole level fits the screen in
  the iso angle, that frontiers fray, and that the map does not scroll when the hero moves.
- On a 128-tile level the map runs at about 5 px per tile on a 720p screen; fine for orientation, not for detail.
