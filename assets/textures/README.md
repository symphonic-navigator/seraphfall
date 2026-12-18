# Floor and wall textures

Hand-painted, stylized PBR tiles for the three biomes (target look: Immortals Fenyx Rising). Two variants per surface; the one the game uses is set in `BIOMES.<biome>.tex` in `js/data.js`.

| Biome | Floor A | Floor B | Wall A | Wall B | In game |
|---|---|---|---|---|---|
| `cellar` | sandstone slabs | slabs with corner stones | stone blocks | rubble + red brick | floor A, wall A |
| `hell` | basalt, bright lava seams | red tiles, ember cracks | dark volcanic blocks | basalt, molten joints | floor A, wall A |
| `heaven` | white marble, gold inlay | ivory flagstones | white ashlar, gold trim | weathered limestone | floor A, wall B |

Each surface has `<kind>_<variant>.jpg` (colour, sRGB, 1024²) and `<kind>_<variant>_n.jpg` (tangent-space normal map derived from luminance).

## How they are used

- `js/textures.js` maps them in **world space** (top faces XZ, side faces horizontal axis + height), one repeat per 4×4 world units, so a floor slab is about one tile and the pattern runs seamlessly across instanced tiles and walls.
- Cellar and hell multiply the texture with a near-white tint (corridors slightly darker). Heaven keeps its palette as the tint, so the violet corruption and the golden cleansing still recolour the marble.
- If a texture fails to load, the material falls back to the old flat biome colour.
- URL overrides: `?tex=a`, `?tex=b` (all surfaces to that variant), `?tex=off` (old flat look).

## Provenance and pipeline

1. Generated with Higgsfield, model `nano_banana_3` (`auto`), 2048², 0.75 credits each, 12 images = **9 credits** (2026-12-18). Prompt pattern: *"Seamless tileable game texture, perfectly flat top-down orthographic view (floors) / flat frontal elevation (walls), even diffuse lighting, … hand-painted stylized PBR texture, painterly, … fills the whole frame edge to edge, no border, no text."*
2. `uv run tools/textures/process.py <raw_dir> assets/textures` blends the wrap seams, downsizes to 1024² and writes the normal maps. Raw files are named `<biome>_<floor|wall>_<variant>.png`.
