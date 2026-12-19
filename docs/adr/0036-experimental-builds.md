# ADR 0036: Experimental builds change tuning numbers by multiplier, never the shipped game

- Status: accepted
- Date: 2026-12-19
- Context: Balancing Lab (ADR 0035)

## Context

Chris wants to balance by experiment: "make it 20 % stronger, 20 % weaker" and play or watch the result, while
the heroes as they ship stay untouched. His balancing goals: every path feels *brachial* after about ten
minutes, the three paths clear about equally fast, and the player's workload is about the same for all three.

The Lab could already set up exact fights, but every tuning number lived in code: some in tables (`PLAYER`,
`ENEMIES`, `PRESSURE` ...), some hardcoded in `computeStats` (the path bonuses, every gem's effect) and in the
threat scaling functions.

## Decision

1. **Every balance number lives in a table.** The path bonuses moved into `PLAYER.blade`, `PLAYER.hunter` and the
   new `PLAYER.mystic`; `computeStats` reads every gem effect from `GEM_SPEC` (now exported); the threat slopes
   moved into `SCALING`. Each path gained `power` (a multiplier on every hit it deals) and `vigor` (on its max
   life), both 1, so "the Blade 20 % stronger" is one number. With all of them at their shipped values the game
   plays exactly as before: the Lab's saved fights reproduce event for event.
2. **An experiment is a set of multipliers** on those numbers: `{ name, note, knobs: { 'PLAYER.cleave.dmg': 1.2 } }`.
   Multipliers, not values, so "+20 %" keeps meaning +20 % when the base number changes later. `js/tuning.js`
   builds the knob list (`KNOBS`, about 210 numbers in nine groups) by walking the tables once at start-up and
   remembers each shipped value; `useExperiment()` writes base × multiplier into the tables (whole numbers stay
   whole) and recomputes the hero; `null` writes the shipped values back. One experiment is in force at a time.
3. **Experimental builds:** a Lab character may name an experiment (`character.experiment`). A fight uses the
   fight's own experiment if it names one, else its character's. The Lab compares *with and without* and the
   *three paths at the same level and gear level*, over many seeds, with clearing speed (kills per minute) and
   workload (new button presses per minute) next to win rate, time, damage dealt and taken.
4. **A run can be played with an experiment** from the debug menu (F2). It is not saved: a reload is the game as
   it ships. A badge shows the experiment while it is in force. A lab fight puts its own in force and the run's
   back when it ends.

## Consequences

- New balance numbers belong in a table, or experiments cannot reach them. A number hardcoded in a function
  (affix effects, omen effects) is not a knob yet.
- Weapon base damage only reaches items made after the change. In a run with an experiment such items are saved
  with their changed damage.
- The bot's presses per minute are a yardstick for comparing variants, not a person's workload; a human fight in
  the Lab counts the player's own presses.
