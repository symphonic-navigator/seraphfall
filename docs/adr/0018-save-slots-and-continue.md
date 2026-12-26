# 0018: Save slots and Continue

Date: 2026-12-19
Status: accepted (extends 0008)

## Context

The autosave (ADR 0008) kept one run in `localStorage['seraphfall.run']` and resumed it on every page load. Chris
wants what games usually offer today: *Continue* for the run played last, and save slots so several heroes can be
on their way at once. Permadeath stays: a run is never kept as older snapshots that could be reloaded after a
death.

## Decision

- 4 slots, `localStorage['seraphfall.slot.<n>']`, each in the format of ADR 0008 (`v: 1`). A slot holds exactly
  one run and is overwritten as it goes. Death, victory and abandoning empty it. `SAVE.slot` is the slot the
  current run writes to; `saveNow`, `loadSave` and `clearSave` default to it, so the existing hooks keep working.
- The title screen (`js/slots.js`) offers *Continue* (the slot with the newest save time `t`), *New hero* (first
  empty slot; if all are full it opens the slot screen and asks to abandon one) and *Save slots*. The slot screen
  lists hero, path, level, depth, tier, play time and when it was last played. Confirm resumes or starts a hero
  there; X twice abandons a run.
- Reload vs. fresh visit: the slot this tab is playing is kept in `sessionStorage['seraphfall.live']`. A page load
  with it (a reload, for example when a new build is published) resumes that slot straight away in the pause menu,
  as before. A fresh visit (new tab, new browser session) shows the title with *Continue*. Leaving to the title
  (*Save and quit to title*), death and abandoning clear it.
- The pause menu gains *Save and quit to title*; *Abandon run* now asks for a second press.
- The old single save is moved into the first empty slot on first load and keeps resuming on that reload.

## Consequences

- A save is about 25 KB on depth 1 and grows with the depth records kept for stairs (ADR 0012); four slots stay
  far below the browser's ~5 MB `localStorage` budget.
- Two tabs playing the same slot overwrite each other; the last write wins.
- Unlocked difficulty tiers stay per browser (`seraphfall.unlocked`), not per slot. (Superseded by ADR 0134: each hero climbs for themselves, and a victory below Judgement no longer empties the slot.)
