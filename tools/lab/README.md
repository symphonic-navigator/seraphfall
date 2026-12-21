# Balancing Lab runner

Plays saved Balancing Lab fights headless in Chromium through the game's own `window.__lab` API and writes the
full combat log of every fight to `out/`. See the *Balancing Lab* section of the main README and
`docs/adr/0035-balancing-lab.md`.

```sh
pnpm install                                   # Playwright (a global install works too)
node run.mjs                                   # every file in scenarios/
node run.mjs scenarios/classes.json --seeds 10 # win rate and averages over ten seeds
node run.mjs --skill novice                    # how a weaker player fares
node run.mjs --save-baseline                   # write the logs to baselines/ as the reference
node run.mjs --baseline baselines              # compare: changed results and the first diverging event
node run.mjs --check                           # run each fight twice: the logs must be identical
node run.mjs --url http://localhost:8000/      # use a running server instead of the built-in one
node run.mjs --experiment "Foes +20 % life"    # every fight with that experiment ("none": as the game ships)
node run.mjs --experiment exp.json --compare --seeds 10   # with and without, side by side (kills/min, presses/min)
```

It exits with 1 when a fight differs from its baseline, a determinism check fails or the page throws.

## Scenario files

`scenarios/combat10.json` rebuilds a real fight from the fight recorder (ADR 0048): Chris' Ranger with his gear
from combat #10, depth 2 forest, two elites in a pack, Volatile Dead. It runs as shipped and with the elite
proposals (elite life x6, Volatile death bursts half as strong against foes, knob `VOLATILE.foes`).

A scenario file is a JSON list of fights (or one fight). Each fight names a character and a situation, either
by their name in the Lab's library (the built-in examples always exist) or as the full JSON the Lab exports:

```json
[
  { "name": "blade-L3-vs-cellar-elite", "character": "Blade L3 depth 4", "situation": "Depth 3 cellar elite",
    "seed": 1, "bot": { "skill": "average" }, "maxTime": 120, "experiment": "Blade +20 % power" }
]
```

To use your own setups, export the library from the Lab (*⇩ Library*) and paste the characters and situations
into a scenario file, or save them in the Lab of the browser you test with.

`experiment` is optional: a name from the library, `{ "name": "...", "knobs": { "PLAYER.blade.power": 1.2 } }`, or
`null`. Every knob is a multiplier on the number as the game ships (`window.__lab.knobs()` lists them; ADR 0037).

## What a log holds

`format: "seraphfall-lab-log"`, the hero's sheet and the foes at the start, the `result` (outcome, time, life,
mana, kills, damage dealt and taken, DPS, heals, dodges, blocks, parries, casts per skill, a row per foe), the
`events` (hits with attacker, skill, damage and the target's life afterwards; hurts with the hero's life and
mana; casts; kills; a snapshot every half second), the `experiment` with every number it changed, and the `inputs` of a fight played by hand, so it can be
replayed.
