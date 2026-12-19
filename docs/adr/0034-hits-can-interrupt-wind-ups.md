# 0034: Ordinary hits can interrupt a red wind-up, by chance

- Status: accepted (2026-12-19, Chris)

## Context

ADR 0033 made a stun (Shield Charge, snare trap) during a wind-up cancel the attack. Chris wanted more: any attack that lands while a foe winds up a red, telegraphed attack should also break it with some chance, while the Shield Charge always does.

## Decision

- In `damageEnemy` (js/entities.js), a non-lethal hit on a foe in `windup` with a telegraph rolls `rollInterrupt(e)`: `PLAYER.interrupt.chance` 20 %, `tough` 8 % for named elites, keybearers and crowned guardians, 0 for the Archon. On success, `interruptAttack(e)` from ADR 0033 runs (telegraph gone, "Interrupted", half the attack cooldown).
- Only red-telegraphed wind-ups (slams) can be broken this way; plain melee swings and casts are too short to matter.
- The silent mythic share of a hit doesn't roll a second time; each Multishot arrow, bolt or Nova hit rolls on its own.
- Rough odds against a brute's 0.95 s slam wind-up: a Blade landing 3 swings breaks it about half the time, a Hunter landing 1-2 arrows about 20-35 %.
- The balance sim mirrors it on its slam wind-ups (`stats.interrupts`). Normal, average skill, 300 runs, seed 7, reach the Archon before -> after: Blade 98.7 -> 99.3 %, Hunter 81.7 -> 87.3 % (D1 deaths 6 -> 1), Mystic 62.3 -> 65.0 %. About 28-43 interrupts per run.

## Consequences

Standing in and hitting a brute becomes a gamble that pays off, which helps the Blade most (it is the one in slam range). The Shield Charge stays the sure answer.
