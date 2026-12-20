# 0045: Animal companions that fetch gems

Date: 2026-12-20. Status: accepted (Chris asked for it on a voice call).

## Context

Chris wanted every class to have an animal companion: a wolf for the Hunter, a cat-like creature such as a puma for
the Blade, a bird for the Mystic. The companion follows the hero everywhere and picks up gems for them by walking or
flying over them. It gets no inventory of its own and collects nothing but gems. When the hero stands still the
animal should do small, endearing idle things. Models, rigging and animation were part of the ask.

## Decision

- **One pet per path**, look only, no stats: `PETS` in `js/companion.js` (`bow` wolf, `sword` puma, `magic` owl).
  It is created for the current player, lives in the scene (not the level group), so it survives depth and town
  changes; a hero jump of more than 4 m (stairs, portal, resume) puts it next to the hero at once.
- **Gems only, into the pouch.** A gem pickup that has landed, is not a gem the hero dropped (`armed === false`) and
  lies within `COMPANION.fetchRange` (9 m) of the hero is fetched; touching it calls `collectPickup()` in
  `js/entities.js`, the same code the hero's own pickup runs (toast, `bagAdd`, sounds). Gear is never touched, so the
  bag cannot fill up behind the player's back. Gems already go to the unlimited pouch (ADR 0031), so no capacity
  rule is needed.
- **Never in combat.** Enemies don't see the pet, it takes no damage and deals none. It keeps fetching during fights;
  that is the point.
- **Movement:** walkers go straight when the way is clear, otherwise along `findPath` to the gem (paths over 18 tiles
  are skipped) or down the hero's flow field when following. A gem it can't reach within 7 s is left. If it is more
  than 15 m away or makes no progress for 2.5 s it blinks back beside the hero in a puff. The owl flies over walls.
- **Idle tricks:** after the hero stands still for 1.2 s the pet walks to a spot beside them, faces them and picks a
  rest loop (`sit`/`lie`, the owl perches) and every 3.5-7 s a trick (wolf: tilt, wag, play bow, stretch, howl;
  puma: groom, stretch, tilt, play bow; owl: head swivel, tilt, preen, ruffle, hop), with a soft sound now and then
  (ElevenLabs Sound Effects v3: `petHowl`, `petYip`, `petPurr`, `petChirp`, `petHoot`).
- **Assets:** Seedream concepts, Tripo H3.1 meshes, rigged in Blender: the wolf and puma with the existing
  quadruped rig and new companion clips, the owl with a new bird armature (`"skeleton": "bird"`) and `anims_bird.py`,
  whose wing fold shrinks forearm and hand. See `tools/models/README.md`.

## Consequences

- Picking up gems needs less walking; loot pacing for gear is unchanged.
- `collectPickup(pk)` is now the one place where an item pickup enters the bag.
- `?pet=off` hides the pet, `__dbg.pet()` reports its state, `__dbg.run(path)` starts a fresh run with a path.
  `tools/regress/companion.mjs` checks all three pets fetch a gem and do a trick.
- Not done: names for the pets, a pet choice independent of the path, pets reacting to combat. Easy to add on top.
