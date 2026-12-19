# ADR 0035: The Balancing Lab replays exact fights from a seed

- Status: accepted
- Date: 2026-12-19

## Context

The balance simulator (ADR 0005) answers questions about whole runs: thousands of them, with no positions and
no AI. Chris wants the other half: one fight, set up exactly, looked at closely. Which hero, at which level, with
which picks, gear and gems, against which foes, placed where, with which elite affixes and omens. Then the same
fight with another hero (a Mystic against the group the Warrior just fought), or again after a change to the
numbers, and a record of what happened: who hit whom, with what, for how much, and what life and mana were left.

He wants to play those fights himself, and he wants Claude to be able to set them up, run them and read the
results without a person at the keyboard. He noticed that the Volatile Dead omen makes the game easier and wants
to keep it that way; a lab is how such a hunch gets numbers.

## Decision

1. **A lab mode in the game itself** (`js/lab.js`, editor `js/labui.js`), reached from the title menu, the debug
   menu (it saves and leaves the run) and `?lab`. It runs the real game code (`updatePlayer`, `updateEnemies`,
   `updateProjs`, elites, omens, traps, telegraphs, orbs): only the depth around the fight is replaced by an
   arena, one rectangular room with optional pillars, built by `buildLevel` like any depth (`map.isArena` skips
   stairs and portals).
2. **Three things are edited, saved, loaded and deleted separately**: a *character* (path, hero, level, level-up
   picks, every gear slot with item level, roll and gems, starting life and mana; or a hero taken from a save
   slot, item by item), a *situation* (arena size and biome, the depth whose threat the foes fight at,
   difficulty, omens, whether foes wake at once or on sight, orbs on or off, the hero's spot and every foe with
   type, skin, depth, elite affixes or an elite template, keybearer, life and damage multipliers) and *elite
   templates* (a named set of affixes, optionally a creature). They live in `localStorage` (`seraphfall.lab`)
   and export and import as one JSON library. Built-in examples come back if deleted.
3. **Fights are deterministic.** Every lab fight runs at a fixed step of 1/60 s, on screen as well as headless.
   `Math.random` draws from a seeded stream (seed for the arena, seed + 1 for the foes, seed + 2 for the fight);
   calls from drawing, particles, sound, number pop-ups and three.js keep real randomness, recognised by the
   calling module, because how often they draw depends on the frame rate and on what is drawn at all. Same
   character, situation, seed and inputs give the same fight, event for event.
4. **Three drivers**: the player (keyboard or pad; every input change is recorded per step, so the fight can be
   replayed), the bot (a scripted hero: fights the nearest foe the way its path wants, uses its skills when they
   pay off, heals when low, and reacts to wind-ups, telegraphs and bolts with a roll or the Blade's shield as
   often as its skill allows: `BOT_SKILL` novice / average / expert), and a replay of recorded inputs. The bot
   and replays run on screen in real time or headless in one go.
5. **The combat log** comes from a handful of hooks in the game (`js/combatlog.js`): `hit` (by the hero or an
   omen, which skill, damage, the foe's life after), `hurt` (who, which attack, raw and taken damage, blocked,
   parried, the hero's life and mana after), `avoid` (rolled through, charging), `attack` (a foe strikes),
   `cast` (dodge, Cleave, Shield Charge, Nova, Multishot, trap, Burst, heal, orbs, with mana after), `kill`,
   `spawn` (followers, brood), a `tick` every 0.5 s with life, mana and every foe's life, and a result summary
   (per foe and per skill). The hooks cost one boolean check when no lab fight records. The log is JSON with
   the full character, situation, seed and hero sheet, so it can be run again.
6. **Claude drives it through `window.__lab`** (catalogue, library, `run`, `runSeeds`, `watch`, `setup`, `log`)
   and `tools/lab/run.mjs`, which plays scenario files headless in Chromium, writes the logs, compares them with a
   baseline (result and first diverging event), runs many seeds for win rates, and checks determinism.

## Consequences

- A balance change can be measured on the fights it is about: save the situation, run it before and after,
  diff the logs. The first diverging event says where the fight changed.
- The bot is a yardstick, not a player. Its absolute win rates depend on `BOT_SKILL`; comparisons (this hero vs
  that one on the same fight, before vs after a change) are what it is good for. Chris' own fights, recorded
  and replayed, are the other yardstick: after a change the replay plays the same inputs against foes that may
  now act differently, so it shows where the fight starts to differ, not what he would have done.
- New gameplay code that draws `Math.random` for something drawn only on screen belongs in one of the cosmetic
  modules (or must not draw from inside the fight's update) to keep fights deterministic; the runner's
  `--check` catches it.
- The lab never saves a run: `saveNow` and `tickSave` do nothing while it is open, and levels gained in the lab
  are ignored.
