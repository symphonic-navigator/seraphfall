# 0072: Keyboard + mouse like Diablo, with WASD and click-to-move presets

Date: 2026-12-21. Status: accepted (Chris asked for it on a voice call, after the controls audit).

## Context

The controls audit (artifact "Seraphfall controls audit") found the gamepad close to Diablo IV, but the keyboard
put every action on letter keys (J / K / L, F, H) and the mouse did nothing in play. Chris wants both styles that
Path of Exile 2 offers, WASD and point-and-click, with Diablo's key layout. The audit also found four bugs:
the town prompt showed the confirm glyph (Enter) but only J worked, right click in the bag dropped the item
(Diablo equips), the Blade needed one tap per swing while Hunter and Mystic hold, and RT was an undocumented alias.

## Decision

- **Three presets** (`CONTROLS.preset` in `js/input.js`, saved as `seraphfall.controls`), picked under
  *Pause → Controls* or cycled with F9:
  - `wasd` (default): WASD moves, the cursor aims, LMB primary, RMB core, 1 signature, Q heal, Space dodge,
    T portal, MMB lock, Tab / M map, I / C inventory, F interact.
  - `click`: as `wasd`, plus a left click on the floor walks there (path from `findPath` when the line is blocked),
    on a foe attacks it (the Blade walks into reach first), on an NPC walks there and talks. Shift + click attacks
    in place. Any WASD input cancels the walk.
  - `keys`: the old keyboard-only layout (J / K / L, F lock, Shift dodge, Tab map).
- **Mouse in the world** lives in `js/mouse.js`: cursor raycast to the floor, screen-space hover pick
  (`G.hover`, white ring), aim at the hovered foe or the cursor for a short time after a skill, gold goal ring.
  The middle button pins the hovered foe through `pickTarget` (`js/lock.js`).
- **Interact** is its own action (`In.pressed.interact`: pad A, F, Enter, J) with its own glyph, so the town
  prompt and the key that works always agree.
- **Right click in the inventory** does the main action (equip / socket), like Diablo; dropping stays on X and
  the hint.
- **Blade holds**: a held attack keeps the sword combo going, like the bow and the wand.
- Mute moved to Ctrl + M so M can open the map. Tab no longer opens the inventory.
- Key hints (`GLYPHS` in `js/ui.js`) have three sets (pad, kb, keys) and follow the preset; the pause menu shows
  a controls legend for the active preset next to the options.

## Consequences

- Pause rows shifted: Controls sits after the screen shake (and map opacity) row; code that indexes the rows
  (`pauseStep`, `disarmAbandon`, trial rows) moved with it.
- Pad bindings are unchanged.
- Check: `node tools/regress/controls.mjs` (17 checks: glyphs, hold fire, cursor aim, RMB, trap, map, mute,
  hover target, right-click equip, click-to-move, Shift + click, keys preset, Blade hold combo, town prompt).
