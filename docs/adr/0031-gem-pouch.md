# 31. Gems get their own pouch: a sorted grid with cell locks

Date: 2026-12-19 · Status: accepted

## Context

Gems stack (ADR 0019) and can be locked (ADR 0028), but they still shared the 16 bag places with the gear and
sat in the bag in the order they were found. Chris (voice, 2026-12-19) asked for gems to be their own inventory
category with no capacity limit, shown as a separate tab and always pre-sorted: one axis the gem kind, the other
the tier, the five colours always present, a row (or column) added ad hoc for every kind of legendary gem the
player owns, and a golden frame where three identical gems could be fused. On top of that the player should
lock inside that grid, lock entries they don't own yet, and lock a whole colour at once.

## Decision

- **Storage stays in `p.bag`.** Gems keep living in the same array as the gear, so the altar (sacrifice, fuse,
  refine, gamble), pickups and the autosave keep working unchanged. What changes is capacity: only gear counts
  against `PLAYER.bagSize` (`gearCount` in `js/data.js`); `bagAdd` always accepts a gem. Stacks have no cap any
  more, so one kind and tier is exactly one stack (`mergeGemStacks` folds older saves that had a split stack).
- **The Gems filter tab becomes the pouch** (`js/pouch.js`, `renderPouch` in `js/inventory.js`). Orientation:
  **rows = gem kind, columns = tier.** The bag column has room for 4 to 6 tier columns side by side, while kinds
  can grow (5 colours + up to 10 legendary pairings), and a list grows better downwards (the grid scrolls).
  Tiers I-IV are always shown, V and VI when the current difficulty tier can drop or refine them, or when one
  is owned. Legendary rows follow the colours, ordered by colour, and exist while the hero owns or has locked
  such a gem. Empty cells show a faint outline of the gem that belongs there.
- **Golden frame** = `canFuse(stack, G.deepest)`: three or more *and* Mother Wenna can fuse that tier right now.
  A frame that leads to a refusal at the NPC would be noise.
- **Locks belong to the grid.** `p.gemLocks` (saved) holds cell keys (`ruby:2`, `amethyst+ruby:1`) and row keys
  (`emerald:*`). `syncGemLocks()` makes every bag gem's `it.locked` match, so ADR 0028's guards (sacrifice,
  mark-all, drop) keep reading the item flag. It runs on every inventory change and again right before the
  altar marks or sacrifices. A gem that arrives with `locked` set (fused or refined from a locked stack, or a
  save from before the pouch) locks its cell first, so a lock still follows a stack up through fusion.
  Unlocking one cell of a locked row turns the row lock into cell locks for the other tiers.
- Socketing, the per-socket comparison (ADR 0019/PR 51), the upgrade arrow (`bagUpgrades`) and dropping a stack
  work on a pouch cell exactly as they did on a bag cell.

## Consequences

- The hero ring's bag arc and the bag counter show gear only; a full bag no longer blocks gem pickups.
- "Mark everything" at Father Aldric's still offers every unlocked gem that is no upgrade, now without a cap on
  how many there can be. Locking a colour in advance is the intended answer.
- New code that adds gems to the bag should go through `bagAdd` and `onInventoryChanged` (which syncs locks).
