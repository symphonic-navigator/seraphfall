# 13. The Blade fights with sword or axe and a shield: Cleave and Shield Charge, no bow

Date: 2026-12-19 · Status: accepted

## Context

The Blade still carried the old shared kit: a sword or axe in the weapon hand, a bow as a sidearm on X and the
Mythic Burst every path once had on Y. After the Hunter got its own kit (ADR 0010), Chris wanted the Blade
decoupled from the bow completely: a shield, a shield skill and a multi-target arc attack. The Warrior should
carry a visible shield. A blocking mechanic is an idea for later and deliberately not part of this.

## Decision

- **Shield.** New off-hand kind `shield`, passive like the quiver and spellbook (`isPassive`). Its stat is
  `armor` (`SHIELD_ARMOR` × item level scale, about 40 % of a body armor of the same level), and its two sockets
  take gems that work like gems in body armor (life, mana, regeneration, speed, spell damage). The Blade starts
  with a *Battered Buckler*. The bow's slot is now always the main hand (`slotOf` no longer depends on the path).
- **Buttons:** A = the 3-hit combo (unchanged). X = **Cleave**: one heavy sweep, 110 % weapon damage, 250° arc,
  2.7 m reach, strong knock-back, 12 mana, 2.5 s cooldown; it breaks walls and crates like a finisher.
  Y = **Shield Charge**: a 4.6 m rush in 0.26 s with i-frames; every foe in the way takes 90 % weapon damage, is
  flung aside and stunned 1.2 s (named elites, keybearers, crowned guardians 0.5 s, the Archon never), 16 mana,
  6 s cooldown. A wall ends the rush. The stun reuses the trap's hold (`e.snareT`). No bow, no Burst.
- **Look:** a round red shield with an iron rim and a gold boss on the left forearm, swung to the front during
  the charge; Cleave twists the body through the sweep. The weapon-models work replaces the procedural shield
  with a generated model and keeps `model.shield`.
- **Balance** (simulator, 300 runs each, same seed): before Blade novice 3 % / average 73 % / expert 99 % reach
  the Archon; with the kit 38 / 88 / 99 % (Hunter 35 / 85 / 99, Mystic 24 / 86 / 99). A first pass with 8 shield
  armor per step and a stronger Cleave reached 50 / 92 / 100 and was tuned down. Archon damage race unchanged
  (sheet DPS ~615). The simulator casts Cleave when two foes are engaged and opens with the charge on a fresh
  foe, ranged first (it then counts as pinned next to the hero for 3 s).
- **Old saves:** a Blade saved with a bow gets a fresh shield of the bow's item level; the bow goes into the bag.

## Consequences

Off-path Hunt jewelry no longer helps a Blade (it fed the bow sidearm). The Mythic Burst is now the Mystic's
alone; `spellDamage`'s off-path branch stays for safety but no path uses it. A later blocking mechanic would
build on the shield slot.
