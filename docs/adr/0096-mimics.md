# 0096: Mimics and the Nasty Surprise omen

Date: 2026-12-23. Status: accepted (Chris asked for both).

## Context

Chests were always safe. Chris wanted small extra elements that make a run less predictable: from depth 2 on about
10 % of the chests are monsters, about as strong as an elite, and they drop what the chest would have dropped. Soon
after he added an omen, *Nasty Surprise*, whose text must not name mimics, only hint at a bad surprise.
Look, reveal, tell and moves were left to us.

## Decision

- `spawnChest()` rolls `rollMimic()` (`js/mimic.js`): `MIMIC.chance` 10 %, `MIMIC.nasty` 40 % under Nasty Surprise,
  from `MIMIC.minLevel` 2. All chests count: halls, side chambers, secret rooms. Never in the Lab.
- **Disguise:** the mimic is the biome's own chest model with teeth, tongue, eyes and feet hidden inside, so it
  cannot be told apart at rest. It costs no new model and fits every biome.
- **A tell, because we never withhold information:** every 3.5-7 s, with the hero near, the lid lifts a crack, eyes
  glow inside and it creaks. On the maps it is a chest until it wakes.
- **Two ways to wake it:** touch it and it bites (red circle, 0.65 s to roll out). Shoot or strike it first and it is
  stunned for 1.5 s instead, the reward for looking closely.
- **Strength:** the depth's warrior with a named elite's multipliers (`ELITES.hpMul`, `dmgMul`, `xpMul`), and its own
  four moves instead of affixes: bite, tongue lash (drags the hero in, a roll tears free, a miss leaves it open),
  pouncing slam, cursed coins. All are red marks run through `e.gap` (pressure.js), so rolls, traps, stuns, broken
  wind-ups and Fury work. It counts as tough (`e.elite`) but not as a named elite: the elite counter, the
  thoroughness gate and the legendary roll ignore it.
- **Loot:** `chestLoot()`, shared with the real chest, instead of the normal kill drops.
- **Saves:** the chest entry carries the mimic flag and its share of life. A save made mid-fight restores it in
  disguise at that spot, as wounded as it was. Chests from older saves stay chests.
- **Old seeds:** omens are rolled from the depth's seed, and a longer pool would change the rolls (The Horde changes
  the foes) and make saved depths start over. Depths built since this change carry `levelBuild.nasty`; without it the
  roll uses the old pool.

## Consequences

- Measured on depth 3 against a hero who stands still: life and hit equal a named elite warrior's (605 life, 37 per
  hit), damage per second 19 against 21. Depth tuning and Trials scale it with the elite multipliers.
- Trials include mimics, so two runs of the same trial can differ by one.
- Shooting every chest first is a safe habit. That is fine: it costs time and the player has understood the rule.
