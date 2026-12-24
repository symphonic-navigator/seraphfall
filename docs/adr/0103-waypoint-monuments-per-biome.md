# 0103: A waypoint monument for each biome

Date: 2026-12-24. Status: accepted (Chris asked for proper models with a design per biome).

## Context

The waypoint pillars (ADR 0084) were built from a few primitives and only changed their stone colour per biome. They
stand beside generated fountains, chests and props, and looked like placeholders.

## Decision

- **Four models**, `assets/models/waypoint_<biome>`: forest = a mossy standing stone in the grip of living roots, cellar =
  a sandstone obelisk with a bronze ring, hell = an obsidian block with demon horns, skull and chains, heaven = a marble
  column with golden-edged wings. Depth 2 uses the forest one. They are tall and end in an **open ring**, so they can't be
  mistaken for the omen fountains, which are small pillars with a bowl.
- **Shape says where you are, light says what it is.** The same crystal floats in every ring, and the runes on the front
  share its colour: cyan awake, violet waiting for its elite, dark asleep. So one glance still reads the same everywhere.
- **Runes by colour:** the concepts paint the runes in a cyan nothing else on the model has. The material's shader finds
  them by that colour and lets them glow in the state's colour (`runeMat` in `js/waypoints.js`). No second texture. There is
  one material per texture and state, shared by all pillars.
- **Light:** an awake pillar takes a light from the pool (`waypoint` in `LIGHT.kinds`); a dormant one takes none
  (`lightMul` 0 is now skipped in `lighting.js`, so it can't push a torch out of the pool).
- **Pipeline:** concepts with ElevenLabs (gpt-image-2.5), meshes with Tripo H3.1 on Higgsfield (`face_limit` 20000,
  `orientation: align_image`), welded and simplified to 40 %, packed with `pack.sh` at 1024 px (the runes blur at 512).
  7,500-10,400 triangles, 400-560 KB each. Raw meshes and concepts are in the project files under `waypoints/`.
- Pillars face the camera. `LOOK` in `js/waypoints.js` holds each model's height, ring centre and turn. If a model fails to
  load, the old plain pillar stands in.

## Consequences

- Placement, waking, travel, map marks and saves are unchanged; the depth records still fit.
- About 2.5 MB more to load at the start (base64).
- A new biome needs a model, a `LOOK` entry and its name in `MODEL_NAMES`; cyan stays reserved for the runes.
