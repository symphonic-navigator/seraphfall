# ADR 0058: Dungeon dressing: wall hangings, broken floors and walls, standing props, stronger flicker

- Status: accepted
- Date: 2026-12-20

## Context

Chris (2026-12-20): the walls of depths 3 and 4 (the cellars) are boring, above all in the longer corridors. He wanted
more life there: wall hangings in about three decal sets, a few things standing around (vases and the like, not so
many that you feel lost), broken floors and broken walls, and a clearly visible flicker of the lights.

## Decision

1. **`js/dressing.js`** dresses a depth at the end of `buildLevel` (cellars fully, hell lightly; `DRESS.biomes`).
   Forest, heaven, town, arena and the boss depth stay as they were. `?dress=off` builds the bare dungeon.
2. **Painted decals** (Higgsfield `nano_banana_3`, 18 takes, object on flat black) are cut out and packed by
   `tools/decals/make_decals.py` into five 1024 px webp atlases (`assets/decals/`); the uv table is generated
   (`js/decals_atlas.js`). One `InstancedMesh` per decal kind, alpha-tested toon material, so decals take light,
   shadows and the fog-of-war patch like the walls. Raw takes live in the project files (`dungeon-dressing/raw`).
3. **Three wall sets**, one theme per hall so a room reads as one place, corridors mix them: *banners* (banner,
   tapestry, pennant, mounted shield), *iron* (chains, skull niche, weapon rack, horned trophy), *shrine* (cobweb,
   saint's alcove, fresco, warding sigil). Hangings go only on tall walls whose face the camera sees (+z, and fewer on
   the slanted +x faces), at least 3 tiles apart and away from torches.
4. **Broken floors**: cracked slabs, caved-in holes, rubble, old bones, on the rims of halls and in corridors; the
   middle of a hall stays clean for the fight. Purely visual.
5. **Broken walls** are picked before the walls are instanced (`pickBrokenWalls`): a *breach* (hole decal) or a wall
   *collapsed* to a stump with its ragged brick layers standing above it, both with rubble. The grid is unchanged, so
   they block movement and sight like any wall; they deliberately look nothing like a secret room's crumbling wall
   (glowing crack lines, trickling dust; `js/branches.js`), which keeps that tell readable.
6. **Standing props** (Tripo H3.1, simplified to ~35 %, 256 px textures): amphora and urn (breakable, kind `vase`
   in `js/breakables.js`, clay sherds, own synth sounds `potHit`/`potBreak`), candelabra (a light source, kind
   `candle` in `LIGHT.kinds`), grain sacks, a weathered saint (once per depth). One to three per hall, against the rim.
7. **Corridor torches** every ~9 tiles of corridor wall in the cellars.
8. **Strong flicker**: biomes with `flicker` (the cellars, so depths 3 and 4) swing their flames harder and let each
   flame gutter now and then (a dip of up to half its light), and the light jitters more (`FLICKER` in
   `js/lighting.js`).
9. **Perf**: fire quads were never frustum culled (`frustumCulled = false`, because the shader moves the vertices),
   so every flame of a depth cost draw calls every frame. `QUAD` now carries a bounding sphere that covers the
   billboard; cellar draw calls dropped from ~340 to ~60 bare and ~110 with all the dressing (Playwright, same seed).

## Consequences

- Dressing draws from the depth's seeded stream inside `buildLevel`, so a seed builds the same dressing; vases are
  appended to `breakables` after crates and barrels, so saved crate states keep their indices for a given build.
- New decals: add the take to `SETS` in `make_decals.py`, run it, then size it in `DRESS.decals`.
- Costs: 23 images (~17 credits) + 5 Tripo models (60 credits).
