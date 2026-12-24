# ADR 0112: Graphics memory goes back, a lost graphics context stops the game

Date: 2026-12-24 · Status: accepted

## Context

On 2026-12-24 the screen went grey in the middle of a fight on depth 5 (Radeon 780M, 2 GB graphics memory, 3840x1600).
The browser had taken the WebGL context away, restored it and lost it again about once a second. Afterwards the minimap
and the life graph stayed white, and a hard reload killed the tab. The game ran on unseen, and the hero died.

- The kernel log is clean and the browser counts no crash of its GPU process.
- 87 % of the graphics memory was in use shortly after. The browser gives up a context when one allocation fails.
- We never gave memory back. Every foe that was seen left a bone texture and two life bar planes on the card, and every
  depth its tiles and models. Headless: 32 textures on a fresh depth, 339 after exploring, 346 on the next one, 658 after
  that. The crash report shows 593 textures and 632 geometries, an earlier session 1441 and 1537.

A full graphics memory is the likely cause, not a proven one: the loss was only reproduced artificially, and the leaked
objects are many but small (tens of MB in the headless count).

## Decision

1. `js/gpufree.js`: bone textures go when the corpse goes. A torn-down level is *retired* and, once the next one stands,
   *swept*: whatever the scene and the parked zones no longer use is disposed of. All life bars share one plane.
2. `js/gfxguard.js`: from the first frame after a loss the game stands still behind a panel. After 1.2 s with a stable
   picture it returns to the pause menu. Three losses within 12 s, or 8 s without a restore, save the run and reload the
   page, at most once in three minutes; after that a button offers it.
3. The GPU timers of the adaptive resolution are dropped with the context and asked for again.
4. Minimap, life graph and the map's floor plan are drawn by the CPU (`willReadFrequently`), so they do not depend on the GPU.
5. One crash report per loss and one for how it ended, with buffer size, canvas resizes and an estimate of texture memory.

## Alternatives

- **Dispose of everything at a depth change**: simpler, but uploads shared models again in the middle of the next fight.
- **Reload on every loss**: safe, but a single loss recovers in about a second without it.
- **Lower resolution or no antialiasing**: saves the most memory, costs picture quality; kept for when a loss comes back.

## Consequences

- Anything that takes a model out of the game for good calls `retire(obj)`. Keep `sweepLevel()` in `loadLevel`, and
  `initGfxGuard` and `gfxStep` in `main.js`.
- Freeing something still needed is harmless: three.js uploads it again.
- Test: `node tools/regress/graphics.mjs`.
