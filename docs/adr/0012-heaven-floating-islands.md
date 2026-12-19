# 12. Heaven as floating islands

Date: 2026-12-19 · Status: accepted

## Context

Chris found heaven (depths 7–8) boring: marble rooms and corridors with walls read like an industrial hall,
not like the heavens. He approved (voice call, 2026-12-19) dropping the dungeon look there for floating marble
paths and islands over a sea of clouds, light bridges, slowly turning golden rings of celestial machinery and
rifts where the void breaks through, which fits the horror Archon (`archon` concept). The boss depth must keep
working (compact map, the Archon's sanctum with its eight pillars), and so must cleansing, the line-of-sight
darkness (ADR 0007), the backdrop (ADR 0004) and autosave (ADR 0008).

## Decision

- **Gameplay is untouched.** Generation keeps rooms, corridors, the WALL ring around all floor, doors, branches
  and the key route. `BIOMES.heaven.islands` only changes the shape and the look: halls are carved as round
  islands (`shapeOrganicRoom` with `HEAVEN.roomNoise`, less ragged than the forest); the Archon's sanctum stays
  square, since its arena hazards are placed in its rectangle. The walls become **invisible edges**: they still
  block movement, pathing, projectiles and sight, they are just not drawn.
- **Look** (`js/heaven.js`, called from `buildLevel`):
  - island floors are marble tiles, rim tiles are thick slabs with a gold trim; a jagged rock mass (one of three
    perturbed cones per depth) hangs beneath every island. Floor, rock and trim use the hall's region materials,
    so the existing per-hall cleansing recolours them.
  - corridors are **bridges of light**: translucent planes with a brightness wave running along the paths and
    glowing rails on their edges. Violet while corrupted, gold-white once cleansed.
  - in the sky (all `fog: false`, so neither the distance fog nor the fog of war darkens the sky): nested golden
    rings turning on different axes with studs of light (red eyes while corrupted), cloud banks drifting below,
    floating rocks with broken columns, and void rifts (black tears with violet rims and tumbling black shards).
    Rifts narrow as heaven is cleansed and tear open in the Archon's darkness. Some halls also have a rift in the
    floor (decor only) that seals when the hall is cleansed. One decor hook animates everything and follows
    `G._corrK`, `G._bossDark` and the Darkness omen (`G.skyDim`).
- **Backdrop** (mode 2): three parallax decks of cloud lit from a distant radiance, black void tears that
  narrow with cleansing. The old "wheels of light" moved out of the shader into real 3D rings.
- **Fog of war in the open sky:** tiles never seen would render black, which looks like holes against the
  bright clouds. On island depths the shader treats never-seen tiles as a hazy memory (`uVisNever` 0.8) and
  remembered tiles are brighter (`uVisMem` 0.6 instead of 0.3). Sight itself is unchanged.
- **Cost:** no new assets (procedural geometry, a canvas cloud texture, the existing heaven textures). Rings use
  one instanced mesh per gimbal for their studs; about 100 extra draw calls per heaven depth.

## Consequences

- Saved runs on depths 7–8 made by an older build rebuild that depth fresh (signature mismatch, ADR 0008).
- Crumbling walls of secret rooms still render as marble blocks; on the islands they read as sealed blocks at the
  end of a bridge. A dedicated look (a veil of light?) is a possible follow-up.
- Islands follow the tile grid, so their rims are stepped. Smoothing them would need a mesh per island.
