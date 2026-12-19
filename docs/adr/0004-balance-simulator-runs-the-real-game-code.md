# ADR 0004: The balance simulator runs the real game code

- Status: accepted
- Date: 2026-12-19

## Context

Chris wants to tune Seraphfall from numbers rather than gut feeling: how long enemies live per depth, when
levels come, how often upgrades drop, where runs die. That needs thousands of runs, so it has to run headless
and fast. The obvious way, a separate Python model of the game, would drift from the game the moment anyone
touches `js/data.js` or a formula in `js/entities.js`, and every balance answer would then describe a game
that no longer exists.

## Decision

1. **The simulator imports the game's own modules** (`tools/balance/`, Node, no build step). Dungeon generation,
   side chambers and secret rooms, enemy rosters, named elites and their affixes, patrols, omens, `computeStats`,
   weapon and spell damage, `damageEnemy` / `damagePlayer`, kills, XP and the level-4 gate, every drop
   (`rollDrop` with bad-luck protection, elite loot, chests, secret rooms), `compareItem` and the town's dust and
   gamble maths all run unchanged.
2. **Presentation modules are swapped for stubs at load time**, not edited. A Node module hook
   (`tools/balance/hooks.mjs`) replaces `gfx`, `audio`, `ui`, `input`, `models`, `assets`, `archon`, `textures`,
   `bleed`, `juice` and `town` with modules that export the same names bound to an inert stand-in; browser
   globals (`document`, `window`, `localStorage`) are inert too. three.js itself is the real package (math only,
   no renderer). The game code needs no changes and no flags to be simulated.
3. **What is modelled stays small and in one place**: there are no positions and no AI. A room is one encounter;
   enemies close in and attack on their real cooldowns and wind-ups; the player's dodging, aim and uptime come
   from three skill profiles (`SKILLS` in `engine.mjs`), and area hits catch other enemies with fixed odds
   (`AREA`). The town logic (sell everything that is no upgrade, stake the Grand offering) is re-implemented from
   `town.js` because that module is UI-bound; its maths (`dustValue`, `rollGambleTier`, `makeGem`) is imported.
4. **The simulator reports, it never tunes.** It reads the live values; changing balance stays a decision in
   `js/data.js`.

## Consequences

- A balance change in `js/` shows up in the next simulation without touching the simulator.
- If game code starts doing DOM or WebGL work in a module that is not stubbed, the simulator breaks loudly at
  import time; add the module to `STUBS` in `hooks.mjs` (or move the presentation code out of the logic module).
- Results describe the modelled player, not real players: absolute death rates depend on `SKILLS`. Relative
  answers (which depth is hardest, how TTK moves with depth, how fast XP comes) are the reliable part.
- The boss fight is reported as a damage race (life / sustained damage), not simulated; its patterns, shield
  and the Gaze are not modelled.
