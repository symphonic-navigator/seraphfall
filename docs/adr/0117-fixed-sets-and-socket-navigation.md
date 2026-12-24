# ADR 0117: Fixed gear sets lock the slots, socket navigation follows a plan

- Status: accepted
- Date: 2026-12-22

## Context

Chris could press D-pad up (quick upgrade) for ever, and gems changed places with every press. Shortly after, he found
the way through the gem sockets "wonky" on the controller. Three causes:

1. **The gear sets of the playtest tools** (ADR 0088, `js/refset.js`). Quick upgrade put a better find on and moved the
   gems of the set's piece into it, as it always does. One frame later the set put its own piece back, now without gems.
   The find was an upgrade again. Fight logs #792 to #798 show the emptied set pieces, #799 the gems of the set in the
   hero's own gear after the set came off.
2. **Several pieces for an empty slot** all gain "infinitely much", so Upgrade all took the first one in the bag instead
   of the best, and a second press found the next. This happened without a set too (44 of 400 random bags).
3. **Socket navigation.** Since D-pad up means Upgrade all in the inventory (ADR 0069), it did nothing while choosing a
   socket. The other directions took the nearest diamond: left from the bow went to the right ring, and with the
   jewellery sockets open the amulet could not be reached with the D-pad.

## Decision

- While a set is on, nothing is put on over it and nothing is socketed into it. Every such press says so and names
  `F7`. Finds keep their ▲, the "+N" is 0, because a press could not redeem it. `hold()` stays as a safety net.
- Between pieces with the same gain the stronger one wins (`beats` in `js/inventory.js`).
- Choosing a socket follows a fixed plan (`socketStep`): rows amulet / armor / off hand + weapon / rings; left-right is
  one line from the off hand over the armor to the weapon. The opposite direction always leads back. D-pad up moves up
  there; everywhere else it stays Upgrade all.

## Consequences

- A new socketed slot needs a place in `socketStep`, or it can't be reached.
- Gems that moved out of a set before this fix stay in the run; a restart of the depth from its start removes them.
- Checks: `tools/regress/refset-upgrade.mjs`, `tools/regress/socket-nav.mjs`.
