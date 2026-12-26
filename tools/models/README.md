# Model tools

Everything here runs headless in the cloud environment (Blender 4.5 LTS with Rigify, `gltf-transform`, `ffmpeg`).

| Script | What it does |
|---|---|
| `pack.sh <in.glb> <name> [size]` | Shrinks a GLB for the game (base colour only, textures resized and JPEG, dedup, prune; UVs are kept on untextured parts) and writes `assets/models/<name>.glb` and `.json` (base64, for the artifact sandbox) |
| `fit_weapon.py` | Blender: squares a generated weapon up (principal axes), turns, scales and moves it into the gear frame from `weapons.json` (grip on the origin), or renders `views` of a mesh along three's axes. Then `pack.sh <fit.glb> gear_<name>` |
| `split_chest.py` | Blender: cuts a chest into base and lid, lid pivot on the hinge |
| `hollow_chest.py` | Blender: carves a split chest hollow (box into the base, barrel vault into the domed lid) so walls are ~4.5 cm planks, marks the cavity `chest_wood` (box-projected UVs, the game paints planks on it) and adds iron corner brackets (`chest_metal`). Chest pipeline: `split_chest.py` → `hollow_chest.py` → `pack.sh` |
| `rig.sh <tripo.glb> <rig.json> [size]` | The monster pipeline below in one go: rig, animate, pack, clip sheet |
| `rig_humanoid.py` | Blender + Rigify: fit, generate, weight, animate, export only the deform bones |
| `anims_humanoid.py` | The five clips, keyframed on Rigify's FK controls |
| `preview_clips.py` | Renders frames of every clip in a GLB (Blender workbench) |
| `rigs/<name>.json` | One file per monster: landmarks, rigid parts, notes |
| `landmarks_dump.py` + `landmarks_plot.py` | Blender: normalise a raw GLB exactly like the rig scripts and dump its vertices; uv: front/side/top scatter with a 10 cm grid, optionally with a rig file's bones drawn over it, to read and check joint positions |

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
- **Weight smoothing and hard parts** (forest batch): `"smooth": {"repeat": 3, "factor": 0.5}` blends every vertex's
  weights with its mesh neighbours after the rigid pass. It fixed the Pale Dryad, whose moss hair (rigid on the chest)
  is welded to tatters hanging from the forearms: without it those edges tore 1 m in the cast; with it 0.3 m. Rigid
  parts marked `"hard": true` (a held stick, antlers, a mushroom cap) are bound again after smoothing so they stay
  perfectly rigid; give a curved stick two capsules. Read joints off `landmarks_plot.py` and mesh slices (numpy on the
  dumped vertices), not the concept: Tripo meshes stand differently (stride, staggered feet).
- **Digitigrade legs** (Antlered Horror): shin = knee to the backward hock, foot = hock to the hoof, toe = hoof tip;
  the humanoid clips work unchanged.
- **Tripo sometimes detaches what is held:** the Demon's cleaver blade came out as a loose island behind the hip, so
  `rigs/demon_hell_fix_blade.py` moves it into the fist before rigging (run it on the raw GLB, then `rig.sh` on its
  output with `import_rotate_z: 0`). The Oracle's floating orb was dropped entirely; the game adds a glowing sphere on
  the hand bone instead (`orb` in `RIGS`).
- **`anim.attack`:** `"chop"` (default, overhead blow with the right hand) or `"cast"` (the left hand draws back over
  the shoulder and throws; the right hand with a staff lifts along). The release frame is the same frame 14.
- **Check with numbers, not only the sheet:** an edge-stretch script on the `.blend` (longest edge per clip frame
  against the rest pose) finds spikes the 7-frame sheet hides.

### Lessons from the third batch (brutes, ghosts, cherub, quadrupeds)

- **New `anim` options:** `"attack": "slam"` (both fists high, then a full-body slam down; brutes), `"style": "float"`
  (ghosts: legs trail, no steps, the game keeps the AI's hover bob for rigs with `float: true`) and `"arm_in"` (degrees
  the arms hang in from the T-pose in the base stance, default 24; gorilla-armed brutes need 2-10 or the arms sink
  into the thighs).
- **Voxel size, again:** Ghoul Brute failed at 0.011/0.014/0.018 and worked at 0.016; Wraith failed at 0.011-0.018
  and worked at 0.020; Void Angel worked only at 0.0155, 0.025-0.0275 and 0.030; Cherub needs 0.007-0.009. On
  cloth-heavy meshes try the coarser 0.02-0.025 early.
- **Ghost sleeves:** wide sleeves that join the robe tear when pinned to the upper arm; pin them (and the flanks under
  them) to the chest (`DEF-spine.002`) instead.
- **Loose tatters pick odd bones:** with a fine proxy a hem tatter took its weight from the toe bone under it. The
  edge-stretch check (`quad_check.py` works on any rigged `.blend`) catches this; the sheet barely shows it.
- **Tripo drops glowing extras:** the Void Angel's halo was lost; the game adds it (`halo` in `RIGS`, like `orb`).
- **Tall models:** `preview_clips.py` crops models over ~2.3 m and wide death poses; that is the camera, not the rig.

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
- **Townsfolk (`npc_*`):** the same pipeline with `"anim": {"rest": true}`: a calm breathing idle that leaves the
  arms in their A-pose (bending them stretched held props such as the priest's bowl or the wise woman's staff). Props
  stay rigid through `rigid` capsules on a spine bone. The models were built with `tripo_h3_1_multiview_to_3d` from
  front/side/back crops of the approved character sheets; check them with `quad_check.py` (idle stretch under 2 cm).
- Clip contract with the game: `idle` (loop, 2 s), `walk` (loop, 1 s = two steps), `attack` (blow on frame 14 at
  30 fps), `hit` (0.4 s), `death` (ends lying on the floor). `js/rigged.js` stretches the attack so the blow lands
  when the enemy's windup ends, and the walk with the actual ground speed.

### Cost of one monster

About 13.5 Higgsfield credits (two concepts 1.5, one Tripo mesh 12). The Skeleton cost exactly that, and so did each of
the five monsters of the second batch (67.5 credits in all).

## Quadrupeds (rats, hounds)

`rig_q.sh <tripo.glb> <rig.json> [size]` is `rig.sh` for four-legged monsters (`rig_quadruped.py` + `anims_quadruped.py`);
same outputs (`assets/models/<name>.glb/.json`, `/tmp/rig-<name>/sheet.png` and `.blend`). The sheet comes from
`preview_quad.py`, which fits the camera to the animal and looks from the front-left side; `quad_check.py` (any rigged
`.blend`, bipeds too) prints per clip the worst edge growth in metres and ratio, the bones on that edge, and the lowest
point of the mesh (below 0 = through the floor). References: `rigs/rat_cellar.json`, `rigs/hound_hell.json`.

- **No Rigify:** a plain armature built from the rig file. Bones (left side; `.R` mirrored unless given, `null` head =
  joint with the parent): `spine` (root, at the pelvis, pointing forward) > `spine.001` > `spine.002` > `neck` > `head`
  (skull base to nose) > `jaw` (hinge to chin), `head_top` (non-deforming, on the skull pointing up: the crown's mount,
  its local Y is up in the GLB), `tail`, `tail.001`, ... (any number), `thigh` > `shin` > `foot` > `toe` (hip joint, knee,
  hock, ball, toe tip), `upper_arm` > `forearm` > `hand` > `f_toe` (shoulder joint, elbow, wrist, knuckle, tip). All bones
  are exported.
- **Rig file:** like the bipeds (`import_rotate_z`, `height` or `length` = y extent, `recentre_x/y`, `voxel`, `rigid`), plus
  `limb_radius` (default 0.3 x pelvis height: leg bones lose their weights beyond it, faded, to the spine), `leak` (0.15),
  `smooth` (4 Laplacian passes over the final weights) and `anim`: `stride` (paw travel in a stance, m), `duty` (stance
  share of the cycle, 0.4 = a fast trot with a short flight), `lift` (swing height, m), `crouch` (attack scale), `jaw`
  (bite opening, degrees).
- **Weights** as for bipeds (voxel proxy, heat at 10x, transfer), plus: small loose proxy blobs (whiskers, spike tips)
  are deleted before the heat solve (the rat's whiskers otherwise went to a front toe); weights of bones far from a
  vertex compared to its nearest bone are dropped; jaw and first tail bone fade out behind their root (the jaw must not
  pull the throat, the tail not the hips); leg weights are capped at `limb_radius`.
- **Clips** (same contract): `idle` 60 frames (breathing, a look around, a sniffing burst, tail sway), `walk` 30 frames =
  one trot cycle (FL+HR, FR+HL; ground speed = stride / duty per second), `attack` 30 (crouch back, spring, jaw open,
  snaps shut on frame 14, a head shake, back), `hit` 13, `death` 36 (legs give way, rolls onto its left flank; the final
  pose is dropped exactly onto the floor). Paws are placed by a two-bone IK each frame (knee bent as in the rest pose),
  so stance feet stay planted; a paw target blends between the floor and the body (death). Key poses are flat dicts
  of numbers (see `make()` in `anims_quadruped.py`).
- **Landmarks:** render the raw mesh from four sides, then read joints off a side and a top view with a metre grid, and
  check the paws with z-slices of the mesh (the lowest 10 cm, split by side and front/back, give paw and wrist/hock).

## Companions (wolf, puma, owl)

Decided in `docs/adr/0054-animal-companions.md`. Rig files `rigs/companion_*.json`, same pipeline as the monsters
(Seedream concept, `tripo_h3_1_image_to_3d`, about 13.5 credits each). The three-quarter concepts came out of Tripo
standing diagonally: find `import_rotate_z` from the principal axis of the body in a top view (the head is the end
with the higher top).

- **Wolf and puma:** `rig_q.sh`, plus `"companion": true` in `anim`, which adds the pet clips in
  `anims_quadruped.py` (`companion_clips`): `sit` and `lie` (loops), `tilt`, `wag` (loop), `bow` (play bow),
  `stretch` (with a yawn), and with `"howl": true` / `"groom": true` the wolf's howl and the cat's paw grooming, both
  from the sitting pose. Sitting needs the hind hocks on the floor: a paw option `low` lets a target sink below its
  standing height. `anim.sit` (`bz`, `pitch`, `tail`, ...) and `lie_z` tune the poses per animal.
- **Owl:** `rig_quadruped.py` with `"skeleton": "bird"` builds a small bird armature (`spine` up the body,
  `spine.001` chest, `head`, `head_top`, `tail`, `upper_arm` > `forearm` > `hand` along each wing's leading edge,
  `thigh` > `foot`) and keys `anims_bird.py`: `fly` (16-frame flap), `glide`, `idle` (perched), `hop`, `swivel` (the
  owl's 150° head turn), `tilt`, `preen`, `ruffle`. The mesh has its wings spread; the clips fold them by turning the
  upper arm down along the flank and **shrinking** forearm and hand (`anim.fold`), which tucks the flight feathers in
  instead of crumpling them through the body. A large `limb_radius` keeps the trailing feathers on the wing bones.
  Run it like `rig_q.sh` does (blender, then `pack.sh`); `preview_quad.py` renders every clip.

## Heroes (the six player figures)

Decided in `docs/adr/0016-rigged-heroes.md`. Reference: `rigs/hero_warrior.json`.

1. **Mesh** from the approved turnaround sheet: crop front, the character's left side and back, each figure centred on a
   square of the sheet's grey (mirror a side view that faces image-right). Edit floating props out of the sheet first.
   `generate_3d` with `tripo_h3_1_multiview_to_3d` (12 credits), medias in the order front, left, back (optionally right),
   `face_limit` 30000, `texture_quality: detailed`, PBR on. Check all four sides with `preview_clips.py`: one Witch mesh had a
   second face on the back of the head (fixed by passing all four views).
2. **Rig file** as for monsters plus `"anims": "hero"` (picks `anims_hero.py`). Pin the torso flanks under the arms to
   `DEF-spine.002`; the hero clips raise the arms much higher than the monsters' and the armpits tear otherwise.
3. **Check** with `quad_check.py`, then in the running game: `node tools/models/hero_poses.cjs <hero> <dir> [wand]` (an http
   server on port 8123) renders 18 frozen close-ups with the gear on the hands.
4. **In the game:** `HERO_RIGS` in `js/heroes.js` (file, game height, run speed, `quiverBaked`, `floatingTome`).

Hero clips (`anims_hero.py`, 30 fps): `idle` 60 loop, `run` 20 loop (two strides), `slash1` / `slash2` 15 (blow frame 7),
`slash3` 18 (blow frame 8), `shoot` 14 (release 4-5), `aim` 12, `throw` 16 (hurl frame 6), `nova` 20 (burst frame 7),
`heal` 20, `hit` 12, `death` 36. The game also plays an upper-body copy of every action over a legs-only run.

Lessons from the six heroes:

- **Facing is not fixed:** five raw meshes faced +X (`import_rotate_z: -90`), the Mage faced -X (`90`). Check the plot.
- **Long coats:** heat weights hand the coat skirt to the hand bones (the hands hang beside it). The Mage's skirt is pinned with
  rings of capsules on the thighs (upper and lower skirt), centre strips on `DEF-spine`, and `smooth` repeat 8.
- **Welded props:** the Ranger's knives are welded to her thighs, so they go rigid on the thigh bones (on the spine they tore
  0.5 m). The Archer's sword hangs free and goes on `DEF-pelvis.L`. Capes need a capsule every 6 cm down the back (Valkyrie: 16).
- **Voxel sizes that worked:** Warrior, Valkyrie, Ranger, Mage 0.014; Archer 0.012; Witch 0.02.

## Hero gear (weapons, off hands, shields)

Decided in `docs/adr/0017-generated-hero-gear.md`.

1. **Concept** (`generate_image`, model `auto`, ~0.75 credits): one object, whole, slight three-quarter view, flat light
   grey background, soft even light, stylized hand-painted PBR, no hands. Take the look from the weapons on the hero sheets.
2. **Mesh** (`generate_3d`, `tripo_h3_1_image_to_3d`, `face_limit` 8000, `texture_quality: standard`, PBR, 9 credits).
3. **Fit**: add the item to `weapons.json` (`rot` euler or `m` matrix after the principal-axes square-up, `size` in game
   units, `grip` as fractions of the bounding box), run `blender -b -P tools/models/fit_weapon.py -- fit <raw.glb>
   <fit.glb> <name>`, check with `-- views <fit.glb> <dir>` (from +X the image's right is -Z; from +Y the image's up is -Z).
4. `pack.sh <fit.glb> gear_<name> 512`, add the name to `GEAR_NAMES` (`js/assets.js`) and, for a drop, `GEAR_PICKUPS`
   (`js/entities.js`).
5. **Check** on the heroes: `node tools/models/hero_poses.cjs <hero> <dir> <main kind> <off kind>`; `SHOTS='[["shoot",0.14,0]]'`
   renders only the poses you name.

## The Fallen Archon (the boss)

Decided in `docs/adr/0055-rigged-fallen-archon.md`. Four generated meshes (two concepts each, then Tripo; 49.5 credits):

| Mesh | Rig file / script | What |
|---|---|---|
| robed body | `rigs/archon.json`, `anims_archon.py` | forms 1-2; float style, cast attack, plus `hymn` (arms wide, loop) and `ascend` (the death, held) |
| Seraphfall | `rigs/seraphfall.json`, `anims_seraphfall.py` | form 3: the body under the robe, rigged upright and tipped into a four-limbed crawl; same five clips, all crawling |
| wings | `archon_parts.py wings` | cut at x=0 into `wing.L` / `wing.R` with pivots on the root, plus `eye.*` empties on the front-facing feathers |
| mask | `archon_parts.py mask` | cut at x=0 into `mask.L` / `mask.R` (it cracks down the middle) |

```sh
tools/models/rig.sh <body.glb> tools/models/rigs/archon.json 1024
tools/models/rig.sh <crawler.glb> tools/models/rigs/seraphfall.json 1024
blender -b -P tools/models/archon_parts.py -- wings <wings.glb> /tmp/wings.glb && tools/models/pack.sh /tmp/wings.glb archon_wings 1024
blender -b -P tools/models/archon_parts.py -- mask <mask.glb> /tmp/mask.glb && tools/models/pack.sh /tmp/mask.glb archon_mask 512
```

- Parts are written in the rig's metre frame (height 2.0, facing -Y), so the game hangs them on a bone where they sit
  in the rest pose (`Object3D.attach`). Change a rig's landmarks or height and check the parts' anchors in
  `archon_parts.py` (`WINGS.root`, `MASK.centre`) and `makeRiggedArchon()` (halo, chest doors, maw).
- **`strip_far`** (new in `rig_humanoid.py`, any rig file): bones matching a pattern lose their weight on vertices farther
  than `radius` from the bone. The robe hem had picked up hand weights through the smoothing and stretched 0.7 m spikes
  in the cast; `{"bones": "DEF-(upper_arm|forearm|hand|f_)", "radius": 0.17}` took the worst stretch to 0.23 m (armpit cloth).
- **Crawl poses** (`anims_seraphfall.py`): written for the upright body, then everything is tipped forward by `torso` X 68
  and dropped 0.64 m. Thigh `Y -70` puts the legs straight out to the sides, shin `X -100` brings the feet down (a plus
  bends them up into the air), thigh `Z` swings a leg fore and aft (left forward is -Z), upper arm `X` reaches.
- Voxel for the crawler: 0.016 or 0.018 (0.012, 0.014 and 0.02 weight nothing).
- **Envelope weights** (the Unique bosses, `rigs/unique_*.json`): `"envelope": {"torso": .3, "arm": .09, ...}` replaces
  bone heat with weights from distance over radius per bone. Robes, wings and wax follow the trunk without a single
  hand-placed capsule, and nothing leaks from an arm into a sleeve or wing beside it. `"body": "DEF-spine.003"` keeps a
  bell or breastplate stiff. Use it for anything mostly made of cloth or armour; the radii are half the limb's width.
- **Rigid boxes:** a rigid part may be `"box": [min, max]` instead of a capsule, and `"move": [x, y, z]` shifts it first
  (the Sexton's shovel stood beside his fist and now sits in it).

## A prop without bones: the chained debtor

`unique_debtor` (the Tithe-Taker's prisoners, ADR 0088): picture from ElevenLabs (`rigs/unique_debtor_concept.jpg`), mesh
from Higgsfield. Tripo H3.1 timed out twice that evening, so `trellis_2_image_to_3d` (9.5 credits) and
`hyper3d_rodin_v2_5_fast_image_to_3d` with `20K Triangle` (3 credits) were compared: Rodin was the cleaner one, with a real
back. Rodin's fast tier puts the colour into the **emissive** slot over a black base; move `emissiveTexture` to
`baseColorTexture` in the GLB before `pack.sh ... unique_debtor 1024`, or the game shows a black figure. It looks along +Z
and is fetched with `loadModel()` (`js/assets.js`) only when its boss is about to appear.

## Static props in bulk (ADR 0127)

One picture per prop (single object, plain grey background, three-quarter view from above, no ground), Tripo mesh, then
`pack.sh raw.glb <name> 512`. Models come out facing **+X**, scaled to largest side 1 and standing on y = 0, so
`getModel(name, size)` takes the largest side in metres. Read heights (where a flame or lantern hangs) in the browser, not
from the packed file: its vertices are quantised. A prop that shines gets a line in `GLOWS` (`js/assets.js`), which turns
the bright pixels of its own texture into light.
