# 10. The Hunter fights with bow or crossbow, a passive quiver, Multishot and a snare trap

Date: 2026-12-19 · Status: accepted

## Context

The Hunter used to be a Blade with a stronger bow: a sword in the main hand, the bow in the off hand, plus the
Burst every path had. Chris wanted the Hunter to be its own thing and to fix the hand confusion (an archer
draws with the right hand, so the bow belongs in the weapon slot).

## Decision

- **Slots.** `main`/`off` keep their meaning (weapon hand / other hand). For the Hunter the bow is the main-hand
  weapon (`slotOf(kind, path)`, `bowSlot(path)` in data.js); for the Blade it stays the off-hand sidearm.
  The Hunter's off hand is a **quiver**: passive like the spellbook, `power` = +% bow damage, two sockets whose
  gems act like gems in the bow.
- **Crossbow** as the second Hunter weapon, mirroring axe vs sword: base 13, 0.72 speed (bow 10, 1.0): higher
  alpha strike, ~7 % less damage per second.
- **Buttons:** A shoots, X = **Multishot** (3 arrows at 55 %, 1.1 s cooldown; Resonance adds two), Y = **snare
  trap** (18 mana, 6 s cooldown, max 2 out; holds the first foe 2.8 s, elites/keybearers/guardians 1.1 s, Archon
  immune). No sword, no Burst.
- **Look:** the hero holds the bow in the left hand and draws with the right, as a right-handed archer does; the
  slot that holds it is the weapon (main) slot. Paper doll: Bow on the right, Quiver on the left. Quiver on the back.
- **Balance:** with Multishot and the trap the earlier damage buff (+100 %) overshot in the simulator (average
  Hunter 95 % reach the Archon). The path bonus is back to +30 %. Result: novice 35 %, average 85 %,
  expert 99 % (Blade 4 / 73 / 99, Mystic 24 / 86 / 99). The simulator models the trap as "the nearest free
  melee foe neither moves nor hits for the hold time" and Multishot as extra hits with fixed odds.
- **Old saves:** a Hunter saved with a blade gets the bow moved to the weapon hand, a fresh quiver, the blade in
  the bag.

## Consequences

Item code asks `slotOf` instead of `WEAPONS[kind].slot`; passive off-hands share `isPassive`.
