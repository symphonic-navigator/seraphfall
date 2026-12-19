# 26. The Blade swings 20 % faster, the Antlered Horror is lighter

Date: 2026-12-19 · Status: accepted

## Context

Chris playtested the Warrior and the Valkyrie after the block (ADR 0020): Ranger, Archer and Witch played
fluidly, the Blade "like wading through tar". A level-1 Blade on depth 1 died to the forest brutes, the
Antlered Horror, after about 12 blows on one of them without a kill. Measured in the real game code:

| Level 1, depth 1 | Blade (sword) | Hunter (bow) |
|---|---|---|
| damage per hit (weapon × path bonus) | 19.3 | 14.9 |
| hit against the Antlered Horror (15 % physical resistance) | 17 | 12 |
| sheet damage per second, single target | ~75 (3-hit combo in 0.975 s) | ~37 (one arrow per 0.4 s, pierces) |
| Antlered Horror: 183 life, slam 41 every 2.6 s | ~11 hits, inside the slam | ~16 arrows, from range |

On paper the Blade already has twice the Hunter's damage per second; the gap is exposure. It must stand inside
the brute's 2.4 m slam, and each slam takes 32 % of its 130 life, while the Hunter shoots from 6 m. Hit-stop on
every melee hit (about a fifth of the combo's time) and knock-back that pushes the target out of reach stretch
the fight further. Chris decided: leave the other foes alone (otherwise Hunter and Mystic get too easy), soften
only the Antlered Horror, and give the Blade about 20 % more damage per second.

## Decision

- **Blade:** +20 % attack speed for sword and axe as part of the path bonus (`PLAYER.blade.atkSpd`), so combo
  and Cleave run 20 % faster: about +20 % damage per second and a quicker, less sluggish rhythm, rather than
  bigger numbers on the same slow swing. The Shield Charge is unchanged.
- **Antlered Horror:** a per-skin tuning table `SKIN_TUNE` (data.js) multiplies a role's life and damage for one
  biome. The forest brute gets 70 % life and 80 % damage: 183 → 128 life (about 7-8 sword hits) and a
  41 → 33 slam at depth 1. Cellar, hell and heaven brutes are unchanged.
- **Follow-up, same evening:** Chris saw the Horror shrug off Volatile Dead blasts (about 29 damage to foes at
  depth 1) that kill the other forest foes; at 128 life it took 4-5 of them. Life is now 50 % of a brute's:
  92 at depth 1, three blasts or about six sword hits, a little tougher than a Hollow Woodsman (69).

## Consequences

`SKIN_TUNE` is the place for future single-creature outliers; the compendium lists every entry under "Foes per
biome". Balance numbers before/after are in the PR.
