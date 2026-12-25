# ADR 0060: Critical hits, and amethyst becomes the crit gem

- Status: accepted
- Date: 2026-12-20
- Supersedes: the amethyst part of ADR 0052 (damage against elites and bosses)
- Context: gem stats (PR #51), dead gems (ADR 0019), gear and gem simulator (ADR 0051), hit feel (juice.js)

## Context

Seraphfall had no critical hits. Amethyst had just been made the "boss hunter" gem (ADR 0052: +8 % per tier
damage against elites and bosses only), which made it a niche stat that does nothing for most of a run.

Chris (2026-12-20, voice): add critical hits with a 5 % base chance ("a natural 20 on a d20") and a modest 1.15x
base multiplier that amethysts raise. A crit must show an extra-big, flashy number that rises and then bursts.
Refinement a minute later: amethyst in a weapon or anything on the weapon side (shield, spellbook, quiver) raises
the **multiplier**, amethyst in body armor raises the **chance**. And: no gem damage is limited to some foes any
more (ruby never was; the elite-only amethyst bonus goes).

## Decision

1. **`PLAYER.crit = { chance: 0.05, mul: 1.15 }`** (Lab knobs). `computeStats` starts `s.critChance` and
   `s.critMul` from it.
2. **Every hero hit and spell rolls a crit** in `damageEnemy`, unless the hit is `noMod` (lava, omen blasts). A
   crit multiplies the damage by `s.critMul`. The mythic share of a weapon hit (`hitEnemy`) passes the main hit's
   roll (`o.crit`), so one blow never crits half. The combat log marks crits (`crit: true`).
3. **Amethyst** (`GEM_SPEC.amethyst`): weapon/quiver `w`, spellbook `b` and shield `s`: `critDmg` +20 % per tier
   (added to the multiplier); body armor `a`: `critChance` +2 points per tier. All sockets add up, no compounding.
   A new socket kind `'s'` (shield) exists for this; colours without their own `s` work in a shield as in armor
   (`gemSpec(c, k)`), so nothing else changes for the shield. The old amethyst armor (spell damage) and spellbook
   (spell area) effects are gone, and amethyst is no longer a dead gem in Blade or Hunter armor.
4. **`eliteDmg` is removed** (stat, `damageEnemy` branch, gear simulator target "Elite or boss").
5. **The crit number** (`critNum` in ui.js, timings in `CRIT_NUM`): 40 px gold (mythic: violet) with an orange
   glow and a `!`, slams in at 2.4x scale, shoots up and slows, throbs and swells, then at 0.68 s bursts: it blows up
   to ~2.7x with blur and fade while ten star shards (shapes, not letters: ADR 0119) fly out in screen space. On the foe a golden star burst
   and a flare (`critHitFx`), and the hit counts as a big hit for `impactFx` (hit-stop, ring).
6. **Gear simulator**: crits count as their average, `1 + min(1, chance) x (mul - 1)`, on every hit and spell. The
   sheet shows chance, multiplier, average, and the alpha strike plain and as a crit. The inventory stat panel
   shows "Critical hit 5% x 1.15 damage". The Compendium's Gems chapter has a Critical hits section and a shield
   column.

## Numbers (gear simulator, L4, depth-5 gear, all six sockets tier III)

| Path | no gems | all ruby | all amethyst (23 % x 2.95) |
|---|---|---|---|
| Blade | 347 | 396 (+ life from armor/shield) | 498 |
| Hunter | 147 | 204 (+93 % effective life) | 211 |
| Mystic | 173 | 218 | 249 |

One amethyst alone adds little (Hunter: +3 % in the bow, +2 % with three in armor at tier III); both halves
together multiply. Full amethyst trades the armor's life for slightly more damage than full ruby, with much higher
spikes (Hunter crit arrow 165 vs 56). At tier IV (depth 8) the gap grows (Hunter 368 vs 341), as multiplicative
stats do. Blade gains most because its shield ruby gives life, not damage.

## Consequences

- Crits are random. Lab fights stay deterministic (seeded `Math.random`), but every hit now draws one more number,
  so old seeds play out differently than before this change.
- A crit chance above 100 % is wasted (the sim caps it); not reachable with tier VI gems (5 + 3 x 12 = 41 %).
- Open: crit sound (none yet), crit sources besides amethyst (affixes, level-up picks), whether the Blade's
  combo finisher or the Hunter's Fury should crit more.
