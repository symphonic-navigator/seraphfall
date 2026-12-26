# ADR 0131: Nightmare tuning and items that need a level

- Status: accepted (Chris, 2026-12-26: the average hero as the measure, items with a level); the values wait for his play test
- Date: 2026-12-26

## Context

Normal has a tuning per depth since ADR 0093, Nightmare had none: only the difficulty's own factors, far too easy for a hero
who comes from the tuned Normal. Chris' goals: Nightmare must not be doable by accident with a starter character, it scales
with the progression of items, gems and character levels, and the Rambo factor (mowing down crowds) rises slightly.

## Decision

- **Anchor:** the approved fights of Normal depth 8. For every Nightmare depth there is a reference hero: average rolls,
  items of the depth before, tier V gems as fast as the dust allows, no legendaries, the level of the XP curve. Life of the
  foes follows its damage per second, their damage follows its effective life (`tools/curve/nightmare.mjs`). The rows are
  `DEPTH_TUNE[1]`. The blow limits for brutes and shades are those of Normal depth 8.
- **Rambo factor:** trash dies a little faster depth by depth, and the difficulty's 20 % more foes come on top. Named elites
  and Uber Elites keep their length.
- **The Archon** (`ARCHON_TUNE`, was `ARCHON_NORMAL`): 2.3 times life and damage on Nightmare. For the average hero that is
  the same number of hits, given and taken, as on Normal; before, it hit softer than on Normal.
- **Items need a level** (`ITEM_LEVELS`): item level 9 and up character level 3, 17 and up level 5. The foes alone stop a
  fresh hero in the first halls, but a bow of item level 9 from the first chest carried it through 5 of 12, and a full set
  through 10 of 12. Gems stay free. A find that would be an upgrade at
  that level is kept (Chris, 2026-12-26): the best one per slot, two rings, gets the item lock of ADR 0028, so it cannot be
  sacrificed, dropped or sent off with the companion. The lock goes with the level or when something better is found;
  unlocking by hand holds (`syncLevelLocks` in `js/inventory.js`). A hero who ascends is level 4 or more, so it never meets the rule. Worn items stay on.
- The "Planned hero" gear set of the Depth Trials exists for all eight Nightmare depths.

## Consequences

Lab bot, 12 fights each, reference hero:

| Depth | Trash s/kill | Named elites s | Uber Elites s (won) |
| --- | --- | --- | --- |
| Normal 8 | 0.95 | 14.2 | 23.4 (9) |
| Nightmare 1 | 0.96 | 11.8 | 22.6 (10) |
| Nightmare 2 | 0.86 | 12.4 | 19.8 (10) |
| Nightmare 4 | 0.88 | 11.3 | 23.6 (11) |
| Nightmare 6 | 0.90 | 11.9 | 22.6 (11) |
| Nightmare 7 | 0.81 | 13.0 | 21.8 (10) |
| Nightmare 8 | 0.76 | 15.7 | 25.6 (11) |

Compare rows, not seconds: Chris
plays differently than the bot. The Archon's second form lasts 34.6 s against 31.0 s on Normal (6 of 6 won on both).

- A fresh hero without finds wins none of 12 first halls; with a tier III gem in every socket 7 of 12, one hall of many.
- A hero with better gear than average starts with an advantage: Chris' own from Normal clears trash on Nightmare 1 at 0.65
  s per kill against 0.58 on Normal 8.
- Judgement has no tuning yet, so it is easier than Nightmare until it gets one.
