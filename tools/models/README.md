# Model tools

Everything here runs headless in the cloud environment (Blender 4.5 LTS with Rigify, `gltf-transform`, `ffmpeg`).

| Script | What it does |
|---|---|
| `pack.sh <in.glb> <name> [size]` | Shrinks a GLB for the game (base colour only, textures resized and JPEG, dedup, prune; UVs are kept on untextured parts) and writes `assets/models/<name>.glb` and `.json` (base64, for the artifact sandbox) |
| `split_chest.py` | Blender: cuts a chest into base and lid, lid pivot on the hinge |
| `hollow_chest.py` | Blender: carves a split chest hollow (box into the base, barrel vault into the domed lid) so walls are ~4.5 cm planks, marks the cavity `chest_wood` (box-projected UVs, the game paints planks on it) and adds iron corner brackets (`chest_metal`). Chest pipeline: `split_chest.py` → `hollow_chest.py` → `pack.sh` |
| `rig.sh <tripo.glb> <rig.json> [size]` | The monster pipeline below in one go: rig, animate, pack, clip sheet |
| `rig_humanoid.py` | Blender + Rigify: fit, generate, weight, animate, export only the deform bones |
| `anims_humanoid.py` | The five clips, keyframed on Rigify's FK controls |
| `preview_clips.py` | Renders frames of every clip in a GLB (Blender workbench) |
| `rigs/<name>.json` | One file per monster: landmarks, rigid parts, notes |

## Monster pipeline (generated model to animated enemy)

Decided in `docs/adr/0006-rigged-monsters.md`. The Skeleton (`rigs/skeleton_cellar.json`) is the reference.

1. **Concept** (Higgsfield `generate_image`, model `auto`, about 0.75 credits each, make two): one full-body figure,
   **symmetric A-pose** (arms 45° down and away from the body, legs a little apart), straight front view, flat light
   grey background, soft even light, painted stylized PBR look. Thicker limbs than you think, so it reads from the iso
   camera. A held weapon is fine, keep it clear of the legs.
2. **Mesh** (Higgsfield `generate_3d`, `tripo_h3_1_image_to_3d`, 12 credits): `face_limit` 20000,
   `texture_quality: detailed`, PBR on. Render it from four sides once (`preview_clips.py` on the raw GLB renders front, right,
   back and left) to see which way it faces; set `import_rotate_z` so it faces -Y.
3. **Landmarks** (`rigs/<name>.json`): the only hand work. After the import the model is `height` metres tall, feet on
   z=0, facing -Y, its left side +X. Give head and tail of the Rigify basic-human metarig bones for the left side
   (`null` head = joint with the parent); the right side is mirrored. Read the joint positions off the concept image
   (pixels / figure height × `height`) and check them against mesh slices. `recentre_y` moves the body onto y=0 when a
   weapon or cape skews the bounding box.
4. **Rigid parts**: anything that must not bend (a sword, a shield) is bound 100 % to one bone: every vertex within
   `radius` of the segment `a`-`b` (rig coordinates).
5. **Run** `tools/models/rig.sh <tripo.glb> tools/models/rigs/<name>.json` (a few seconds). It prints how many vertices
   got rigid weights and how many orphans it fixed, and writes a clip sheet to `/tmp/rig-<name>/sheet.png` and the
   Blender file to `/tmp/rig-<name>/<name>.blend` for hand-tuning.
6. **Look at the sheet.** Stretched sheets of polygons mean wrong weights; fix the landmarks or the rigid parts.
7. **In the game**: add the rig to `RIGS` in `js/rigged.js` (height, blow time, walk speed, crown on the head bone) and
   map it in `RIGGED_SKINS` (biome, archetype). Check it with `__dbg.skeleton(true)`-style spawns.

### How the rigging works (and why)

- **Rigify basic human**, generated as usual, then the DEF bones' B-Bone segments are set to 1 (glTF has no bendy
  bones). Clips drive the **FK** controls; the export keeps only the `DEF-` bones and samples every frame, so the
  game never sees Rigify's control or mechanism bones.
- **Weights through a proxy.** Tripo meshes are hundreds of welded-but-loose islands with thin parts; Blender's bone
  heat weighting fails on them. The script voxel-remeshes a copy (closed, one piece), solves heat weights on that
  **at 10× scale** (at metre scale the solver fails, too), and transfers the weights to the real mesh by nearest
  face. Vertices the transfer misses copy their nearest weighted neighbour (an unweighted vertex stays behind in the
  bind pose and becomes a spike). At most 4 bones per vertex.
- **Clips are code** (`anims_humanoid.py`): poses as rotations about the shared armature axes, converted to each
  control's rest frame, so the same clips fit every monster of this body plan. Tune a monster's character through
  `anim` in its rig file (for now `hunch`); a body plan that is not a biped gets its own anims file.
- Clip contract with the game: `idle` (loop, 2 s), `walk` (loop, 1 s = two steps), `attack` (blow on frame 14 at
  30 fps), `hit` (0.4 s), `death` (ends lying on the floor). `js/rigged.js` stretches the attack so the blow lands
  when the enemy's windup ends, and the walk with the actual ground speed.

### Cost of one monster

About 13.5 Higgsfield credits (two concepts 1.5, one Tripo mesh 12). The Skeleton cost exactly that.
