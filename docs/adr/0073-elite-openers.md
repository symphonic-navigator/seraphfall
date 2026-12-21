# ADR 0073: Named elites open with a telegraphed threat

- Status: accepted
- Date: 2026-12-20
- Asked for by: Chris (after the fight recorder showed combat #10: "I didn't even feel there was an elite")

## Context

Combat #10 (fight recorder, ADR 0048) and its Lab rebuild (`tools/lab/scenarios/combat10.json`) showed named
elites dying in 1.4-2.6 s without ever acting: Brakka, a Mighty caster elite, cast one bolt in Chris' fight and
none in most bot runs. More life alone (x6) doubled the fight but the elite still barely threatened the hero, and
a salvo on every cast never fired because the elite died before its first cast. The elite has to do something
the moment it enters the fight.

## Decision

- When a named elite notices the hero (active, alert hop over, within `ELITES.opener.range` = 13 m, line of sight)
  it opens once, before anything else:
  - casters and shades: a red **cone** on the ground for `tell` = 1 s, then a salvo of `shots` = 5 bolts along it
    (each `dmg` = 0.6 of the elite's hit, red bolts);
  - every other elite: a red **lane** for 1 s, then a straight **charge** down it (`chargeSpeed` 15 m/s, up to
    `chargeLen` 11 m) that hits for `chargeDmg` = 1.3x and stops on the hero or a wall.
- It runs through pressure.js' move machinery (`e.gap` with a `run` hook), so everything that answers pounces and
  rushes answers it too: a trap or Shield Charge during the warning cancels it, the red mark counts for Hunter Fury,
  the Lab bot sees the telegraph.
- All numbers live in `ELITES.opener` and are experiment knobs; `ELITES.opener.range` 0 switches it off.
- Elite life stays as it is for now: Chris tunes life and damage per depth with the interactive balancing tool.
- Also in this change (Lab knobs, neutral as shipped): `ELITES.salvo` (salvo on every elite cast),
  `PLAYER.multishot.repeat` (falloff for several fan arrows on one foe), `VOLATILE.*` (Volatile Dead's burst).

## Numbers (combat10, bot average / novice, 10 seeds)

| | time | damage taken | Brakka alive under fire | Brakka's damage |
|---|---|---|---|---|
| before | 6.2 s | 4 / 4 | 2.6 s | 0 / 0 |
| with opener | 7.1 s | 2 / 15 | 3.7 s | 2 / 11 |
| opener + elite life x6 (experiment) | 9.5 s | 21 / 30 | 5.9 s | 17 / 26 |

## Consequences

- Every elite fight now starts with a readable beat; a careless player takes a real hit, a good one rolls.
- Two openers per fight with two elites; elites that blink or glide still open first.
