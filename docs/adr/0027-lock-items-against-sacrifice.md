# 27. Locked items are kept out of every sacrifice

Date: 2026-12-19 · Status: accepted

## Context

Gems stack and Mother Wenna fuses three identical gems into one of the next tier (ADR 0019). Collecting a
stack of three means carrying gems through several town trips, and Father Aldric's first row marks
"everything except upgrades". Once every socket holds a stronger gem, a half-collected stack is no upgrade any
more, gets marked and turns into dust. Chris asked for a way to lock items in the inventory so that they are
never offered.

## Decision

- A bag item can be **locked**: `it.locked = true`, toggled with **Y** on the gamepad / **R** on the keyboard
  (`In.pressed.lockItem`, `toggleLock` in `js/inventory.js`). The same button works on Father Aldric's
  Sacrifice tab, so a forgotten stack can still be locked at the altar. Y is free in menus (it only casts in play).
- A locked item shows a 🔒 in the bottom-left corner of its bag cell (also when a filter greys it out), a
  blue-tinted border and a line in the detail panel.
- **Sacrifice:** a locked row shows 🔒 instead of its dust value and cannot be marked; "mark everything" skips it;
  `sacrifice()` drops locked items from the marked set as a last guard.
- **Drop:** a locked item can't be dropped on the floor either (X is refused with a toast). Losing it to a slip
  of the thumb is the same mistake as sacrificing it.
- **Gems stay usable.** Socketing takes one gem off a locked stack (the socketed gem loses the flag, it guards
  the bag stack, not the socket). Fusing and refining work on locked stacks; the fused gem inherits the lock, and
  a locked gem that joins a stack locks the whole stack (`bagAdd`), so a fusion chain stays protected.
- The flag lives on the item, so the autosave keeps it without any change to `js/save.js`.

## Consequences

- One stack is one item: when an unlocked gem joins a locked stack it is locked too, and when a locked gem
  joins an unlocked stack the stack becomes locked. We err on the side of keeping.
- Items picked up from the ground are never locked; only the player locks.
