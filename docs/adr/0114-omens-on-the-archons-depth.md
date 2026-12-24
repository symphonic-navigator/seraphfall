# ADR 0114: Omens on the Archon's depth, until his fight begins

Date: 2026-12-24. Status: accepted (Chris asked for it). Extends ADR 0082 (the key's omen) and ADR 0107 (Lights Out).

## Context

Depth 8 rolled no omens, so that the Archon's fight is the same for everybody. But most of depth 8 is an ordinary walk
through halls, elites and a keybearer. After his first playthrough Chris missed the omens there: it is enough if they are
gone when the fight begins.

## Decision

- Depth 8 rolls like depths 5-7: two curses, often a blessing. Lights Out is in its pool (it is heaven), and the key
  stirs one more omen there as well. The playtest tools (F7) can set them.
- **`endOmens()`** (`js/modifiers.js`) runs once, when the hero steps into the arena (`updateBoss`). Nothing of an omen
  reaches into the fight: living foes lose Frenzy and Ironhide and keep their share of life, death bursts and debris
  already marked on the floor go out, a fountain's minute carried in from depth 7 ends, light and hero stats are rebuilt.
  The light has to be back before `goDark` stores it, or form 2 would restore the dark of an omen.
- What an omen already brought stays: the extra packs of The Horde, the young of Brood, mimics in their chests.
- The hero sees it: the chips move under the Archon's life bar and burn away in 3.4 s, a ring runs out from the hero, and
  a line names the silenced omens. The banner stays the Archon's.
- `omensOver()` guards every way to set omens (roll, key, F7, trial), so nothing brings them back mid-fight. The save then
  holds an empty list, so they stay gone after a reload. After a death the hero rises at the start of the depth, with them.
- **Old saves:** a new depth is marked `levelBuild.d8`. A depth 8 without the mark keeps having no omens. Only restarting
  it from its start on purpose (F7, "Restart depth 8") adds the mark, and builds its foes anew under the omens.
- The Balancing Lab and the boss tests are unchanged: the first keeps the omens set for an experiment, the others have none.
  A Depth Trial of depth 8 set to "rolled, as in a run" now has omens; its record names them although they ended.

## Consequences

- The way to the Archon is harder than before, by about what two curses add on depth 7. The fight itself is unchanged.
- Check: `node tools/regress/archon-omens.mjs [shot_dir]`.
