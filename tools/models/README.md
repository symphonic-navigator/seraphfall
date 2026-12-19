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

### Lessons from the second batch (Bone Mage, Demon, Imp, Seraph, Oracle)

Five monsters were rigged in parallel, one agent each. What came up:

- **Asymmetric meshes:** the left-side landmarks are mirrored, but a `.R` entry listed after its `.L` entry overrides
  the mirror. Give every `.R` bone explicitly when the body stands off-centre (a staff or an orb skews the bounding
  box) or one foot is ahead of the other. The spine then runs at the body's real x.
- **Voxel size is fragile:** heat weighting fails outright ("0 of N verts weighted") at some voxel sizes and works at
  neighbouring ones (Bone Mage: fails at 0.010/0.012/0.013/0.015/0.016, works at 0.011/0.014/0.018). If the proxy line
  says 0 weighted, try the next size. Over 60k proxy polygons the mesh is decimated, which can also break it.
- **Cloth needs pinning:** heat weights inside capes, robes and wide sleeves go chaotic (cloth follows the nearest
  hand). Pin cloth with many small rigid capsules on `DEF-spine` / the chest bones that stay ~0.1 m clear of limb
  bones; leave cloth between the legs to the heat weights, or the knees punch through it. Sleeve tips go rigid on the
  upper arm's second segment (`DEF-upper_arm.L.001`).
- **Wings, halos, mitres, ears:** rigid on the chest (`DEF-spine.003`) or head (`DEF-spine.006`); wings took 24
  capsules, one per side every 15 cm.
- **Tripo sometimes detaches what is held:** the Demon's cleaver blade came out as a loose island behind the hip, so
  `rigs/demon_hell_fix_blade.py` moves it into the fist before rigging (run it on the raw GLB, then `rig.sh` on its
  output with `import_rotate_z: 0`). The Oracle's floating orb was dropped entirely; the game adds a glowing sphere on
  the hand bone instead (`orb` in `RIGS`).
- **`anim.attack`:** `"chop"` (default, overhead blow with the right hand) or `"cast"` (the left hand draws back over
  the shoulder and throws; the right hand with a staff lifts along). The release frame is the same frame 14.
- **Check with numbers, not only the sheet:** an edge-stretch script on the `.blend` (longest edge per clip frame
  against the rest pose) finds spikes the 7-frame sheet hides.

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

About 13.5 Higgsfield credits (two concepts 1.5, one Tripo mesh 12). The Skeleton cost exactly that, and so did each of
the five monsters of the second batch (67.5 credits in all).
