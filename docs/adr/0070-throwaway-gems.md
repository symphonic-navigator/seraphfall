# 0070: Throwaway gems follow from gem locks

Date: 2026-12-21 · Status: accepted (Chris)

## Context

Once a build settles, most gem colours are useless to it. Chris' Hunter runs red-green in the bow, life steal
(emerald) in the quiver and topaz in the armor; rubies, amethysts and sapphires will never be socketed again. Yet
they kept the upgrade arrow and had to be marked by hand at the altar. Chris first asked for a second mark,
"throwaway", next to the lock, then (same morning) for a simpler rule with no new button.

## Decision

- **Locks switch throwaway on.** As long as no cell or colour on the Gems page is locked, nothing is throwaway. As soon
  as one is, every normal gem whose cell is not locked is throwaway (`trashOn()`, `cellTrashed()`, `gemTrashed()`
  in `js/pouch.js`). `syncGemLocks()` mirrors it into `it.trash` on bag stacks, like `it.locked`.
- **Legendaries never.** Legendary gems are never throwaway, and a lock on the Legendary page does not switch
  throwaway on for normal gems (Chris: the two must stay separate).
- **Throwaway gems are never upgrades:** `bagUpgrades()` and the gem part of `planUpgrades()` skip them, so no
  arrow, no ◆+N, no glowing Gems tab for them.
- **Altar:** opening Father Aldric's Sacrifice tab pre-marks every throwaway gem (`premark()` in `js/town.js`), so
  whatever is offered, they go along. Unmarking one keeps it this time; "mark everything" includes them.
- **No unasked gem (Chris, 2026-12-23):** "mark everything" takes gear, and of the gems *only* the throwaway ones. It
  used to take every unlocked gem that was no upgrade, which cost Chris all his gems twice without a single lock set.
  Now, with no lock on the Gems page, a gem is offered only if it is marked by hand; unlocked legendaries too. Taking
  the last lock off at the altar also takes back the marks of the gems that were throwaway through it.
- **UI:** throwaway cells are dimmed with a 🗑 (also empty cells, in advance), the colour name gets a 🗑 when the whole
  row is throwaway, the hint bar says "Unlocked gems: throwaway", the detail panel explains it. Socketing strips the
  flag like the lock.

## Consequences

A single lock (say Ruby II, kept for Mother Wenna) makes every other normal gem throwaway: that is the rule Chris
chose, and the pouch shows it plainly. Regression: `node tools/regress/throwaway.mjs`.
