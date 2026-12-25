# ADR 0121: Scarce mana for the Hunter

- Status: accepted (Chris, 2026-12-25)
- Date: 2026-12-25

## Context

Chris: mana stops mattering for the Hunter as soon as there is one source of it, a legendary III in the bow for instance
(+4.2 per hit). The fight logs agree. From depth 2 on, mana was at 90 % or more for 81 to 94 % of the combat time, and a
heal was refilled within about 2 seconds. The main reason was Multishot: it cost 8 mana, but its hits brought about 14, so
the only spender earned mana. Piercing arrows and Triple Shot added to that, since every foe hit paid.

The new rules were first live as a dev switch, off by default. Chris played with it: it does not annoy, the game feels more
balanced, and a skill as brutal as Multishot may cost something.

## Decision

For the Hunter, in every run, trial and the Balancing Lab:

- Mana on hit pays once per normal shot, however many foes the arrow and its Triple Shot side arrows go through
  (`paysMana` in `js/entities.js`).
- Multishot, chained, detonated and carried hits pay nothing.
- Multishot costs 12 mana instead of 8 (`PLAYER.multishot.cost`).

Gem values, the costs of trap and heal, orbs and regeneration stay as they are. Blade and Mystic keep a payout for every
foe hit until they are tuned to the Hunter. The switch and its rows in the panels are gone.

## Consequences

- Replaying the logged depth 8 fights with these rules leaves mana at 90 % or more for 56 % of the time instead of 94 %.
- On depth 2, with little mana, about a third of the heals in the logged boss fights would have come some 4 seconds later.
- Fight logs and trial results of the Hunter carry `scarceMana: true`. Older ones without it were played with the old rules
  (or with the switch off). `scarceManaSwitched: true` marks the few where the switch was flipped during the fight.
- Lab and simulation results of the Hunter from before this change are not comparable with later ones.
