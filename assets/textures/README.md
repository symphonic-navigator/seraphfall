# Floor and wall textures

Hand-painted, stylized PBR tiles for the three biomes (target look: Immortals Fenyx Rising). Two variants per surface; the one the game uses is set in `BIOMES.<biome>.tex` in `js/data.js`.

| Biome | Floor A | Floor B | Wall A | Wall B | In game |
|---|---|---|---|---|---|
| `cellar` | sandstone slabs | slabs with corner stones | stone blocks | rubble + red brick | floor A, wall A |
| `hell` | basalt, bright lava seams | red tiles, ember cracks | dark volcanic blocks | basalt, molten joints | floor A, wall A |
| `forest` | moss, leaves, roots | – | bark of giant trees (trunks) | undergrowth (hedge walls; also `cap_a`) | floor A, wall B |
| `roots` | earth, pebbles, bones | – | earth woven with roots (also `cap_a`) | – | floor A, wall A |
| `heaven` | white marble, gold inlay | ivory flagstones | white ashlar, gold trim | weathered limestone | floor A, wall B |

Each surface has `<kind>_<variant>.jpg` (colour, sRGB, 1024²) and `<kind>_<variant>_n.jpg` (tangent-space normal map derived from luminance).

## Props and decor (one variant each)

| File | Used for | Mapping |
|---|---|---|
| `<biome>/cap_a` | wall tops; cellar pillar tops; heaven gold trim (grey, tinted violet → gold by corruption/cleansing) | world UV |
| `cellar/pillar_a` | square cellar pillars | world UV |
| `hell/pillar_a` | basalt columns and their spikes | mesh UV |
| `heaven/pillar_a` | fluted marble columns | mesh UV |
| `props/crate_a`, `props/barrel_a` | cellar crates (one face per side) and barrels | mesh UV |
| `town/stone_a`, `town/altar_a`, `town/bark_a` | fountain, Altar of Sacrifice, tree trunks, campfire logs and torch sticks | world / mesh UV |
| `town/leaves_a` | fir tree foliage (three tints) | mesh UV |

Stairs reuse the biome's `cap_a` (heaven: `floor_a`).

Props use `texMat(set, kind, opts)` from `js/textures.js`: a cached textured toon material with a flat-colour fallback. Generated 2026-12-18, 12 images = 9 credits.

## How they are used

- `js/textures.js` maps them in **world space** (top faces XZ, side faces horizontal axis + height), one repeat per 4×4 world units, so a floor slab is about one tile and the pattern runs seamlessly across instanced tiles and walls.
- Cellar and hell multiply the texture with a near-white tint (corridors slightly darker). Heaven keeps its palette as the tint, so the violet corruption and the golden cleansing still recolour the marble.
- If a texture fails to load, the material falls back to the old flat biome colour.
- URL overrides: `?tex=a`, `?tex=b` (all surfaces to that variant), `?tex=off` (old flat look).

## Provenance and pipeline

1. Generated with Higgsfield, model `nano_banana_3` (`auto`), 2048², 0.75 credits each, 12 images = **9 credits** (2026-12-18). Prompt pattern: *"Seamless tileable game texture, perfectly flat top-down orthographic view (floors) / flat frontal elevation (walls), even diffuse lighting, … hand-painted stylized PBR texture, painterly, … fills the whole frame edge to edge, no border, no text."*
2. `uv run tools/textures/process.py <raw_dir> assets/textures` blends the wrap seams, downsizes to 1024² and writes the normal maps. Raw files are named `<biome>_<floor|wall>_<variant>.png`.

Forest and root-hollow tiles: 5 more Higgsfield `nano_banana_3` 2K renders (2026-12-19, 3.75 credits); `forest/wall_b` and `roots/cap_a` are copies (undergrowth, root wall).

## Variants per depth (Chris, 2026-12-19)

| Depth | Floor | Wall | Glow |
|---|---|---|---|
| 3 The Cellars | A | A | – |
| 4 The Smouldering Cellars | B | A | – |
| 5 The Burning Deep | A | A | yes |
| 6 The Threshold of Light | A | A | yes |
| 7–8 The Shattered Heavens | B | B | – |

Set in `BIOMES.*.tex` and `BLEED_BIOMES[4].tex` in `js/data.js`; depth 6 is plain hell (Chris, 2026-12-19: "hell should all look like depth 5").

## Burning glow (hell depths)

`tex.glow: true` loads `<kind>_<variant>_e.jpg`, an emissive mask of the lava seams made by `uv run tools/textures/glow_mask.py <texture.jpg>`. The shader in `js/textures.js` lets the glow swell in slow waves that roll across the room, with a finer ripple and an ember flicker on top. Strength and colour: `GLOW` in `js/textures.js` (`min`/`max` intensity, `speed`); raised to 0.7–2.4 on 2026-12-19 at Chris' request.
