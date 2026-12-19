# 0016 Rigged heroes

Date: 2026-12-19. Status: accepted.

## Context

The six heroes (ADR 0003) were portraits on the hero screen and the same procedural primitive figure in the game. Chris
reviewed painted turnaround sheets of all six in three rounds (human in the loop, unlike the monsters of ADR 0006) and
approved them; then the heroes were to become real, animated 3D figures. The hero is the model on screen the whole run,
so it needs more clips than a monster: three combo blows, shooting a bow, aiming a crossbow or wand, the Mystic's spell
(Chris: the hand hurls the spell forward), a visible Nova gesture, healing, a run.

## Decision

- **Mesh:** Tripo H3.1 **multiview** (`tripo_h3_1_multiview_to_3d`, 12 credits) from three crops of the approved
  turnaround: front, the character's left side, back (in that order). A side view that faces image-right is mirrored
  first so it shows the left side. Floating props on the sheets (the Mystics' grimoire and sigils) are edited out of the
  sheet before (Nano Banana edit, 0.75 credits) or Tripo bakes them into the body. One mesh (the Witch) came out with a
  second face on the back of the head; the redo used all four views (front, left, back, right).
- **Weapon-free figures:** the swappable gear (sword, axe, wand, crossbow, bow, quiver, spellbook) stays the procedural
  gear (`makeHeroGear()` in `js/models.js`) and hangs on the hand bones, so every item still shows. The grip is measured
  in the pose that uses it (the sword in the idle stance, the bow at full draw). Quivers baked into a mesh
  (Archer, Ranger) replace the game's; the Mage and the Witch carry the spellbook as a floating grimoire at the shoulder.
- **Rig:** the monster pipeline (`tools/models/rig.sh`, Rigify basic human) with `"anims": "hero"` in the rig file, which
  picks `tools/models/anims_hero.py`: idle, run, slash1/2/3, shoot, aim, throw, nova, heal, hit, death.
- **Playback (`js/heroes.js`):** a small blend tree. Every action clip is also cut into an upper-body copy; acting while
  moving plays that copy over a legs-only run, acting while standing plays the whole clip, otherwise idle or run. Weights
  fade linearly so every bone's weights always sum to one. The combo blows are stretched so the blow lands when the game
  deals the hit (45 % of the swing). The dodge roll stays procedural (the body group spins, the rig runs).
- **Loading:** the six hero files stream in behind the title screen. A run that starts before its hero is loaded begins
  with the procedural hero and swaps to the rigged one when it arrives.

## Consequences

- About 14 MB of hero models (six times ~2.3 MB base64 JSON with 1024 px textures); only the picked one matters for play.
- The procedural hero stays as the fallback and for any hero id without a model.
- Hero looks stay feel-only: all six use the same clips and the same gear; nothing about the model changes the rules.
