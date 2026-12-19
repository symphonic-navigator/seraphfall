# 0015 Generated hero gear

Date: 2026-12-19. Status: accepted.

## Context

The rigged heroes (ADR 0013, rigged heroes) still held the procedural primitive gear: a box for a blade, a torus for a
bow, a cylinder for a quiver. Chris asked for real models for the weapons the heroes carry, and for the Blade's new
shield (ADR 0013, Blade kit).

## Decision

- **One generated model per gear kind**: sword, axe, bow, crossbow, quiver, wand, spellbook, and two shields (the
  Warrior's plain iron-rimmed one, the Valkyrie's raven shield from her concept sheet; feel-only, ADR 0003). Concept image
  (Nano Banana, ~0.75 credits) → Tripo H3.1 image to 3D (`face_limit` 8000, standard texture, 9 credits each), styled
  after the weapons on the approved turnaround sheets.
- **Authored in the gear frame**: `tools/models/fit_weapon.py` squares the mesh up along its principal axes, turns it
  (`tools/models/weapons.json`), scales it to game size and puts the grip on the origin; `pack.sh` then shrinks it to
  `assets/models/gear_*.json`. `js/assets.js` keeps the frame of `gear_*` models (no re-centring), so the game just hangs
  them where the primitives were. The frame: the working end along +z (blade, head, tip), a bow's limbs along +y bulging
  to +z, quiver and spellbook upright, a shield's face along +z.
- **Primitives stay as the stand-in** until the models load (`makeHeroGear()` swaps them in when `ASSETS` is ready), and
  for the procedural hero. The wand keeps its glowing tip on the model.
- **Grips are measured in the pose that uses them.** The pose helper in `js/heroes.js` used to stop its action, which
  made three restore the rest pose before the grip was read; every grip was really measured in the rest pose. It now
  leaves the pose standing until the next one.
- **Drops** of these kinds show the same models, stood upright and centred (`GEAR_PICKUPS` in `js/entities.js`). The old
  pickup-only sword and bow models are gone.

## Consequences

- About 3 MB more models (nine at 512 px textures). About 88 Higgsfield credits for the set.
- A new gear kind needs a concept, a Tripo mesh, an entry in `weapons.json`, `GEAR_NAMES` and `GEAR_PICKUPS`.
