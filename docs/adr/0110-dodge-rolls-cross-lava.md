# 0110: Dodge rolls cross lava

Date: 2026-12-24. Status: accepted (Chris asked for it after a death on a playtest).

## Context

Lava (ADR 0043) blocked the hero like a wall. In a fight that turned a decorative pool into a dead end: the dodge
roll, the one move meant to get the hero out, stopped at the bank and the hero died there.

## Decision

- **A roll may pass over lava when it ends on floor.** At the start of a roll `rollOverLava` (`js/dungeon.js`) follows
  the whole roll as if lava were floor. If the spot at its end is walkable, the hero rolls there, exactly as far as
  without the lava. If it would end in lava, the roll behaves as before and stops or slides at the bank.
- **Only lava opens up.** Walls, pillars, the closed gate and the flight of stairs block as before.
- **Never standing in lava.** The path is fixed when the roll starts and followed by time, so the hero lands on the far
  bank at any frame rate, and a knockback on the way can't drop them in. If the body would still hang over the edge,
  the landing shifts by less than half a metre. An autosave during the crossing stores the landing spot.
- Walking, Shield Charge and foes are unchanged.

## Consequences

The Hunter rolls about 5.8 m and crosses nearly everything; Blade and Mystic roll about 3.9 m and need a narrower
spot. Lava is now also a shield: a rolling hero gets away from foes that have to walk around.
Test: `tools/regress/lava-roll.mjs`.
