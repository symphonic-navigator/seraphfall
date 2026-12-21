# ADR 0052: Amethyst becomes the boss hunter's gem, topaz armor split and cut

- Status: accepted; the amethyst part is superseded by ADR 0060 (critical hits)
- Date: 2026-12-20
- Context: gear and gem simulator (ADR 0051), gem comparison (PR #51), dead gems (ADR 0019), trap exposes elites (ADR 0045)

## Context

The gem study of the gear simulator (ADR 0051, depth 5 gear, tier III Perfect) showed two outliers:

- **Amethyst in the weapon beat ruby for every path.** It added 15 % per tier of every weapon hit as separate
  mythic damage. Ruby's weapon damage is added to a multiplier that is already large (path bonus, quiver, rings),
  so it is diluted; the amethyst share was not. One Perfect amethyst: Blade +45 % DPS against +14 % for a ruby;
  Hunter with two in the quiver +90 % against +26 %; even the Mystic's wand gained +34 % from it.
- **Topaz in armor was far too strong.** Each gem cut the roll cooldown by 10 % per tier and raised move speed by
  4 % per tier, both multiplied per socket. Three Perfect topazes: rolls about three times as often (+196 %) and
  +40.6 % speed; with the Blade's shield (five sockets) six times as often.

Chris (2026-12-20, voice): amethyst should get a niche tied to the gem, not to the damage type: more damage against
elites and bosses for any path, so ruby stays the better pick against packs (boss hunter against clear speed).
Topaz must come down, but split: "nerf the dodge roll improvement clearly, the move speed only gently, because the
boost feels good". The Mystic's damage against packs stays as it is.

## Decision

1. **Amethyst in a weapon or quiver: `eliteDmg` 8 % per tier**, "+X % damage to elites and bosses". All amethyst
   weapon gems add to one sum (`s.eliteDmg`); `damageEnemy` multiplies every hit and spell of the hero by
   `1 + eliteDmg` when the target is a boss, a named elite, a keybearer or a crowned guardian (the same "tough"
   set the trap and the charge use). It stacks with the trap's exposed bonus. Lava burns and omen blasts
   (`noMod`) don't get it. Against packs it does nothing. Armor (spell damage) and spellbook (spell area)
   amethyst effects are unchanged.
2. **The mythic gem stat is gone.** No gem gives "of hits as bonus mythic damage" any more; the `s.mythic` path
   in `hitEnemy` stays (0) for later use. Shades are now answered with spells; the Spellwarded affix text no longer
   names mythic bonus damage.
3. **Topaz in armor (and the Blade's shield):** `rollRec` 4.5 % per tier (dodge roll recovery) and `move` 3.5 %
   per tier. Both **add up** over all sockets instead of multiplying: the roll cooldown is divided by
   `1 + sum rollRec`, speed is multiplied by `1 + sum move` (applied after all gear, before omens). Topaz in the
   weapon (attack speed) and spellbook (mana regen) is unchanged.
4. **Gear simulator:** new target "Elite or boss (neutral)" (`SIM_TARGETS.elite`), the sheet shows the elite bonus;
   `tools/regress/gearsim.mjs` prints the gem study against packs and against elites and checks the new roles.
   The Lab's typical Mystic gear socketed an amethyst in the wand; it now takes a sapphire (the best wand gem
   before and after).

## Numbers (gear simulator, depth 5 gear, level 4, tier III Perfect, gain over an empty socket group)

| Path, group | Gem | DPS before | DPS after vs packs | DPS after vs elites/bosses |
|---|---|---|---|---|
| Blade weapon ×1 | amethyst | +45 % | 0 | +24 % |
| Blade weapon ×1 | ruby | +14.4 % | +14.4 % | +14.4 % |
| Hunter quiver ×2 | amethyst | +90 % | 0 | +48 % |
| Hunter quiver ×2 | ruby | +25.7 % | +25.7 % | +25.7 % |
| Mystic wand ×1 | amethyst | +33.8 % | 0 | +24 % |
| Mystic wand ×1 | sapphire | +60 % | +60 % | +60 % |

| Topaz | Rolls more often before → after | Speed before → after |
|---|---|---|
| Armor ×3 | +196 % → +40 % | +40.6 % → +31.5 % |
| Blade shield ×2 | +105 % → +27 % | +25.4 % → +20.9 % |

Lab fights (bot, 10 seeds, level 3, depth 4 gear, Perfect gems, three topazes in armor), time to win in seconds,
amethyst against ruby in the weapon (and the Hunter's quiver), after the change:

| Path | Two elites | Depth 5 gauntlet | Volatile horde |
|---|---|---|---|
| Blade | 13.2 vs 13.7 | 11.8 vs 10.9 | 5.5 vs 5.0 |
| Hunter | 19.1 vs 21.2 | 10.8 vs 8.7 | 7.5 vs 5.4 |

## Consequences

- Weapon gems are now a real choice: ruby for clear speed, amethyst for elites and bosses, topaz for attack speed.
  The numbers live in `GEM_SPEC` / `GEM_STATS`, so Lab experiments can tune them (`GEM_SPEC.amethyst.w.eliteDmg`,
  `GEM_SPEC.topaz.a.rollRec`, `GEM_SPEC.topaz.a.move`).
- Experiments saved with the old knob ids (`GEM_SPEC.amethyst.w.mythic`, `GEM_SPEC.topaz.a.dodgeCd`) no longer
  find their knob.
- Sockets that held amethysts lose their pack damage; players who used them for clearing will want rubies.
