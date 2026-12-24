# ADR 0055: The Fallen Archon is a rigged model with parts on bones

- Status: accepted
- Date: 2026-12-19

## Context

After a full run Chris noticed that the final boss was the only character still built from primitives (cones,
capsules and spheres in `js/archon.js`): every monster (ADR 0006), hero (0016) and hero weapon (0017) is a generated,
rigged model by now. The Archon's fight leans on its body changing: the porcelain mask cracks open in phase 2, the
ribcage opens on a choir of faces, every eye in the wings opens and follows the player, and in the Seraphfall it tears
off its wings and crawls. One rigged mesh cannot crack or lose its wings, and a robed body cannot crawl like the
concept (`archon-concept/phase3-seraphfall.png`).

## Decision

1. **Two rigged bodies**, both Tripo meshes on the Rigify basic-human rig (ADR 0006 pipeline): the robed Archon for
   forms 1-2 and the emaciated **Seraphfall** under the robe for form 3. They share the game height (3.3 before the
   boss's 1.4 scale), so the second reads as the same creature with everything torn away. The fall swaps them.
2. **Wings and mask are separate meshes** (`tools/models/archon_parts.py`), cut in halves at x=0 and written in the
   rig's metre frame. The game hangs them on the chest and head bones where they sit in the rest pose. The mask halves
   part sideways for the crack; the wing halves beat on their own pivots and are thrown off in the Seraphfall.
3. **The animated details stay procedural** and ride the bones: wing eyes (placed on anchors `archon_parts.py` finds on
   the front-facing feathers; hidden while shut, since the wing texture already paints closed eyes), finger halo, rib
   doors with the choir (only drawn while open), the maw behind the mask.
4. **Clips**: the robed body gets the standard five plus `hymn` (arms thrown wide; the Hymn, the spiral and the
   scream of the transformation) and `ascend` (the death: it straightens and opens its arms while the game lifts
   it and dissolves it in gold). The crawler's five clips are a four-limbed crawl, the upright rig tipped forward
   (`anims_seraphfall.py`). `animateArchon()` picks the clip from the boss's pattern and ground speed; no AI or
   balance change.
5. **Fallback**: until both rigs and both parts are loaded, `makeArchonModel()` returns the primitive model as before.

## Consequences

- About 49.5 Higgsfield credits: ten concepts (7.5, one an edit that removed a second pair of arms), two Tripo meshes at 20k faces (24) and two at 8k (18).
- `rig_humanoid.py` gained `strip_far` (cap a bone's reach), which any rig file can use against weight leaks.
- Moving a landmark or the rig height means re-checking the part anchors (`WINGS.root`, `MASK.centre`, the halo and
  chest positions in `makeRiggedArchon()`).
- The death clip of the crawler is unused for now (the death swaps back to the robed body); it is there for the
  clip contract.
## Amendment (2026-12-24): late models

The Archon is built when depth 8 loads. If its bodies or wings/mask were still loading then (a fast descent, a resumed save), the procedural stand-in stayed for the whole fight. Now `updateBoss` swaps in the rigged model as soon as `archonRigReady()` is true, as long as the fight hasn't begun, and resuming a save waits for the wings and mask too.
