# ADR 0120: "Scarce mana", a dev switch to try out

- Status: trial (Chris plays with it, then we decide)
- Date: 2026-12-25

## Context

Chris: mana stops mattering for the Hunter as soon as there is one source of it, a legendary III in the bow for instance
(+4.2 per hit). The fight logs agree. From depth 2 on, mana was at 90 % or more for 81 to 94 % of the combat time, and a
heal was refilled within about 2 seconds. The main reason is Multishot: it costs 8 mana, but its hits bring about 14, so
the only spender earns mana. Piercing arrows and Triple Shot add to that, since every foe hit pays.

## Decision

A switch, for the Hunter only, off by default and only in dev mode (`js/scarcemana.js`):

- Mana on hit pays once per normal shot, however many foes the arrow and its Triple Shot side arrows go through.
- Multishot, chained, detonated and carried hits pay nothing.
- Multishot costs 12 instead of 8 (`PLAYER.scarceMana.multishot`).

Gem values, the costs of trap and heal, orbs and regeneration stay as they are. Replaying the logged depth 8 fights with
these rules leaves mana at 90 % or more for 56 % of the time instead of 94 %.

It sits in the playtest tools (F7) of a run and in the Depth Trials, on the setup screen with the boss test and in the
panel of a running trial. The browser keeps it. It works at once.

## Consequences

- With the switch off nothing changes, so the boss tuning on depths 6 and 8 stays comparable.
- Fight logs and trial results carry `scarceMana: true` when it was on, and `scarceManaSwitched: true` when it was flipped
  during the fight. A leg of the run log gets the note "scarce mana". HUD: "scarce mana" in the TUNED or TRIAL badge.
- It does not mark the run as a dev run: it only takes something away, and it outlives the run it was turned on in.
- The Balancing Lab always plays without it, so its seeded fights stay comparable.
- Risk: on depth 2, with little mana, about a third of the heals in the logged boss fights would have come some 4 seconds
  later. The depth 2 bosses are therefore tested first.
- Whoever reads Multishot's cost uses `multishotCost()`. Once decided, the rules move into the game or the module goes.
