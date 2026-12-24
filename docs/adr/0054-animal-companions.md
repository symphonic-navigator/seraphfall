# 0054: Animal companions that fetch gems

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
- **Never in combat.** Enemies don't see the pet, it takes no damage and deals none.
- **Out of the way in a fight** (Chris, 2026-12-20: he took the pet for a foe several times). While an awake foe is
  within `COMPANION.shy.range` (12 m) of the hero, the pet stops fetching, keeps `shy.back` behind the hero on the side
  away from the foes' centre (the owl flies higher) and fades to `shy.opacity` (0.3). `shy.calm` (1.5 s) after the
  last foe it fades back in and fetches again. Each pet clones its materials (also the shared outline) so it can fade
  on its own; they stay `transparent` and only `opacity`/`depthWrite` change, so no shader recompiles.
- **Errand to town** (Chris, 2026-12-20; since 2026-12-23 the items are sacrificed at once, see ADR 0099). One inventory button (`givePet`: `G` / RT) hands over everything in the bag
  that is not an upgrade (`bagUpgrades()`), not locked and not a gem (`errandItems()` in `js/inventory.js`). Gems stay
  out for now; Chris wants to think about gems a hero can never use first. When the game runs again the pet leaves in
  a puff and is gone for `COMPANION.errand.time` (60 s); the items go into `G.player.stash` at once (saved with the
  hero, so an autosave mid-trip loses nothing). The pet only carries: no dust, no selling. The stash shows up in the
  priest's Sacrifice tab (marked 🐾, included in "mark everything"), where an item can also be taken back into the bag.
  While it is away a line under the life, mana and XP bars counts down ("🐺 Wolf in town 0:42") over a shrinking
  bar; the inventory shows "Paused" under its window, since the countdown (and the whole world) stands still there.
  This clears the bag on deep Judgement runs without replacing the town trip, which Chris wants kept as a pacing beat.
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

- **Secret walls** (Chris, 2026-12-20, "das Pet könnte anschlagen"). When the hero is in the parent room of an
  unbroken crumbling wall (`map.cracks`, js/branches.js) or within `COMPANION.sniff.near` (7 m) of it, and there is no
  fight and no gem to fetch, the pet runs to the floor in front of the wall, faces it and plays `sniff.clip` with its
  voice (wolf tilt + yip, puma tilt + chirp, owl lands + swivel + hoot) and a glint, for `sniff.time` (2.6 s). The
  first time per wall a toast says "Wolf sniffs at the wall…". It reminds again after `sniff.again` (25 s) while the
  hero stays there. A soft hint on top of the dust trickle, not a map marker.
- **Errand closes the inventory** (Chris, 2026-12-20): pressing the errand button is almost always why the inventory
  was opened, so it closes at once and the pet leaves.

## Consequences

- Picking up gems needs less walking; loot pacing for gear is unchanged.
- `collectPickup(pk)` is now the one place where an item pickup enters the bag.
- `?pet=off` hides the pet, `__dbg.pet()` reports its state, `__dbg.run(path)` starts a fresh run with a path.
  `tools/regress/companion.mjs` checks all three pets fetch a gem and do a trick.
- Not done: names for the pets, a pet choice independent of the path, sending gems a hero can never use. Easy to add on top.
