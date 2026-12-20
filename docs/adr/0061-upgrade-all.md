# 0061: Upgrade all, the glowing Upgrades pill and "+N" on the HUD

Date: 2026-12-20. Status: accepted (Chris asked for it on a voice call, as specification by example).

## Context

With the companion's errand (RT / `G`, ADR 0054) clearing the non-upgrades, the inventory trip was still one press
per upgrade. Chris wanted the whole stop to take two buttons at most, and he wanted the player to know from the HUD
that there is something to put on before opening the inventory. His design principle, recorded for the whole game:
**never withhold information from the player** (his counter-example: games that build their difficulty on hiding
what the player could do). Show what is possible, so the flow stays smooth.

## Decision

- **Upgrade all** (`upgradeAll`: LT on the pad, `U` on the keyboard, or a click on its hint) puts on the best set for
  every slot and socket in one go. `planUpgrades()` in `js/inventory.js` is pure and returns the moves:
  - gear: per main hand / off hand / armor / amulet the best unlocked upgrade (the same pick as `bagUpgrades()`);
    rings: own-path rings, strongest first, each into the slot `ringSlot()` gives (free slot first, then the off-path
    ring, then the weaker one, tie = left, the rule of PR #97), until a ring no longer beats that slot. Two good rings
    both go on in one press. Gems in sockets move over to the new piece as with a manual equip.
  - gems: greedy on the sockets as they will be after the gear: again and again the (stack, socket) pair that adds the
    most usable gem value (`gemValue`, so dead gems count as empty). A socket the plan has filled is not overwritten in
    the same press, so no gem is destroyed for a slightly better one.
  - **Locked items are left alone**, gear and gem stacks alike: a lock means "keep it as it is", and Chris locks gem
    stacks to collect them for Mother Wenna's fusion. They keep their ▲ and can still be equipped by hand.
- **Close rules** (Chris' examples):
  - upgrades and non-upgrades, LT: everything is put on, the inventory **stays open** for RT;
  - only upgrades, LT: put on and **closed**. The pieces that just came off land in the bag but don't count, they are
    the result of the press, not something that was waiting;
  - only non-upgrades, RT: sent to town and **closed** (as before);
  - upgrades left after RT: **stays open** for LT;
  - LT or RT with nothing left to do at all: closes.
  `errandItems()` now also leaves out anything Upgrade all would put on (the second ring, the best unlocked armor
  when a better one is locked), so RT never sends away a piece LT is about to equip.
- **Glowing Upgrades pill**: the Upgrades filter tab gets a pulsing gold frame while `upgradeCount() > 0`.
- **"+N" on the HUD**: next to the bag arc of the hero ring a gold "+N" shows how many moves Upgrade all would make
  (gear pieces plus gems socketed), hidden at 0; the same "+N" follows the bag count in the bottom-right inventory
  hint. `updateBagBadge()` stores it in `G.upgradesN`, `updateRing()` (js/ui.js) draws it.

## Consequences

- One number everywhere: the pill, the HUD and the hint all read `planUpgrades()`, so what is shown is exactly what LT
  does. A locked upgrade shows its ▲ but doesn't light the pill or count in "+N".
- LT is the target lock in play; in the inventory it is free, so there is no clash.
- Check: `node tools/regress/upgrade-all.mjs` (Chris' examples on a Hunter); `tools/regress/companion.mjs` clears
  upgrades before its RT check, since RT now keeps the inventory open while upgrades wait.
