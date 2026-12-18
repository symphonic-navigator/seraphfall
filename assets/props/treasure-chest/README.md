# Treasure Chest (test asset)

First Higgsfield 3D test for Seraphfall: a stylized, Fenyx-Rising-inspired chest (oak, gold bands with Greek meander, lion-head lock, gems, lion-paw feet).

| File | Source | Tris | Notes |
|---|---|---|---|
| `concept.jpg` | Higgsfield image (nano_banana_3, auto) | – | 1024px copy of the 2048px concept |
| `chest_tripo.glb` | Tripo H3.1 image-to-3D, PBR, detailed textures | ~14k | **Preferred.** Textures downscaled to 1024px (18 MB → 2 MB) |
| `chest_rodin.glb` | Hyper3D Rodin Gen-2.5 Medium, PBR, 20K tris | ~20k | Alternative, slightly softer meander detail |

Cost: concept 0.75 cr + Tripo 12 cr + Rodin 12.5 cr = 25.25 credits.

## Pipeline

1. Concept image: single object, 3/4 view from slightly above, plain light-grey background.
2. Image-to-3D: `tripo_h3_1_image_to_3d`, `face_limit` 15000, `texture_quality: detailed`, PBR on.
3. Downscale textures: `npx @gltf-transform/cli resize in.glb out.glb --width 1024 --height 1024`, then `dedup`.
4. In game: swap `MeshStandardMaterial` for `MeshToonMaterial` (keep the `map`), add an inverted-hull outline.

## Known limits

- Single mesh: the lid is not separate. Opening animation needs a Blender pass (split lid, set pivot at the hinge).

## Loading inside a claude.ai artifact

The artifact sandbox blocks `fetch()` of `data:`/`blob:` URLs and does not serve `.glb`. Ship the GLB base64-encoded inside a `.json` file, decode it to an `ArrayBuffer`, temporarily set `window.createImageBitmap = undefined` so `GLTFLoader` uses `<img>`-based `TextureLoader`, and call `loader.parse()`. See `tools/asset-viewer/index.html`.
