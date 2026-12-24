# ADR 0101: A run log for whole playthroughs

- Status: accepted
- Date: 2026-12-23

## Context

The fight recorder (ADR 0048) keeps single fights in full detail. Chris plays whole runs now (about 80 minutes for
depths 1 to 8) and wants the bird's-eye view to tune from: time per kill by kind of monster, what drops how often, how
much dust comes in, all with the omens of the moment, written after every death and every depth. He also wants to load
the hero as they left a depth, to tune the next one with exactly that gear.

## Decision

1. **One document per leg.** A leg starts when the hero arrives on a depth and ends when they leave it, fall, win,
   restart with F7 or abandon the run (`js/runlog.js`). Dev mode only; Depth Trials and the Lab are not logged.
2. **Rows, not only averages.** Each kill and each drop is one short row (`killCols`, `dropCols` name the fields), so
   questions nobody thought of can still be answered. A summary by kind and by name is computed at the end.
3. **Time to kill** runs from the hero's first hit to the death on the game's clock. A gap of more than 5 s between two
   hits counts as 5 s, so a foe left standing for a minute does not look tough. `awake` is alerted to dead. Packs die in
   parallel, so `combatSecondsPerKill` (time in combat divided by kills) stands next to it.
4. **Omens are intervals**, with where they came from: rolled, stirred by the key, a fountain, or F7.
5. **Dust has named sources and sinks.** What moved the dust without being named shows up as `dustUnexplained`.
6. **It survives a reload.** The open leg is written to localStorage in the same step as the autosave, so counts and run
   always describe the same moment. A finished leg waits in localStorage until the database has it.
7. **Same collection as the fights.** Legs go to `fightlogs` with `kind: 'leg'`, as the crash reports do. It is admin
   only already, so the public artifact's rules stay as they are.
8. **The hero is kept at the end of each depth** (`keepHero` in `js/trial.js`): gear, bag, gem pouch with its locks,
   dust, level and XP. It goes to the character library, so Depth Trials list it as *Your hero* for the next depth and
   the Lab can use it too. The newest 24 stay. `carry` holds what a plain gear set lacks; `applyKit` puts it on.
9. **Each death carries its post mortem** (ADR 0092): every fact that applied, with `shown` on the ones the death screen
   had room for, and the counters of the fight behind them. The log asks `window.__pm` at the moment of death, so facts
   added there later are logged without a change here.

## Consequences

- `node tools/runlog/report.mjs legs.json` turns the documents into tables.
- New code that gives or takes magic dust calls `rlDust(amount, source)` or `rlSpend(amount, on, item)`.
- New code that drops loot calls `rlSource(...)` right before `spawnPickup`, else the drop is listed under `other`.
- Whoever edits `js/main.js` keeps `initRunLog`, `beginLeg`, `endLeg`, `dropLeg` and `tickRunLog`; in `js/save.js`
  `keepLeg` belongs to the autosave and `endLeg('death')` to `onHeroDeath`.
- A fact that needs something new from other modules gets it through `deathFacts` in `initRunLog` (`js/main.js`), next
  to the same values for the death screen.
- What a leg ending in a death or a restart brought in is lost to the hero, so sums over a run count it twice. The
  report shows each leg's outcome.
