# Seraphfall balance report

Generated 2026-12-19 09:12 UTC from 900 simulated runs (3 batches) by `tools/balance`. The game code in `js/` ran unchanged; only who fights whom and the player's dodging and aim are modelled (assumptions in `tools/balance/engine.mjs`, `SKILLS`).

## 1. Survival: who dies where

| Path | Skill | Runs | Reach the Archon | † D1 | † D2 | † D3 | † D4 | † D5 | † D6 | † D7 | † D8 | Run time | Killed by |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | novice | 300 | 10 % | 71 % | 5 % | 4 % | 2 % | 3 % | 3 % | 1 % | 0 % | 54:38 | brute 42 %, elite 37 % |
| Hunter | average | 300 | 88 % | 7 % | 0 % | 0 % | · | 1 % | 2 % | 2 % | 1 % | 53:59 | elite 36 %, brute 25 % |
| Hunter | expert | 300 | 99 % | · | · | 0 % | · | 1 % | 0 % | · | · | 53:37 | volatile elite 75 %, elite 25 % |

"Reach the Archon" = cleared depths 1–8 up to the boss door. † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).

## 2. Depth by depth (average skill, thorough)

### Hunter

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 107 | 5:56 | 43 % | 47 | 1.9 | 0.13 | 4.3 | 43 | 7.5 | 0.37 | 142 |
| 2 | 147 | 5:59 | 34 % | 82 | 2.0 | 0.28 | 2.8 | 53 | 8.6 | 0.51 | 146 |
| 3 | 182 | 6:37 | 35 % | 112 | 3.0 | 0.29 | 2.7 | 66 | 8.7 | 0.75 | 149 |
| 4 | 198 | 6:54 | 34 % | 150 | 3.0 | 0.36 | 2.8 | 71 | 7.3 | 0.97 | 146 |
| 5 | 247 | 7:35 | 34 % | 188 | 3.9 | 0.29 | 3.4 | 86 | 7.6 | 1.12 | 149 |
| 6 | 262 | 7:54 | 34 % | 229 | 4.0 | 0.33 | 3.0 | 90 | 6.4 | 1.31 | 147 |
| 7 | 318 | 8:37 | 34 % | 281 | 4.0 | 0.29 | 3.4 | 101 | 6.2 | 1.62 | 150 |
| 8 | 131 | 3:40 | 35 % | 310 | 4.0 | 0.38 | 3.6 | 44 | 3.9 | 0.53 | 139 |

Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).

## 3. Time to kill (average skill)

Hits to kill, median, per enemy kind and depth. A Blade combo is ~3.2 swings per second, a Hunter ~2.5 arrows, a Mystic ~2.6 bolts plus bursts. "Elite" = named elites, "keybearer" = the key elite.

### Hunter

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.0 s) | 3.0 (0.9 s) | 2.0 (0.5 s) | 6.0 (1.8 s) | 9.0 (3.1 s) | 10.0 (4.0 s) | 9.0 (4.5 s) |
| 2 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.4 s) | 5.0 (1.3 s) | 8.0 (2.0 s) | 11.0 (3.5 s) | 8.0 (2.4 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 5.0 (0.9 s) | 7.0 (1.8 s) | 9.0 (2.7 s) | 8.0 (2.3 s) |
| 4 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.0 s) | 4.0 (0.9 s) | 7.0 (1.6 s) | 8.0 (2.4 s) | 7.0 (2.0 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.0 s) | 4.0 (0.8 s) | 6.0 (1.4 s) | 9.0 (2.4 s) | 7.0 (2.3 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.0 s) | 4.0 (0.7 s) | 6.0 (1.4 s) | 9.0 (2.7 s) | 7.0 (2.0 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.0 s) | 4.0 (0.6 s) | 6.0 (1.4 s) | 9.0 (2.3 s) | 6.0 (1.8 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.0 s) | 4.0 (0.5 s) | 5.0 (1.3 s) | 6.0 (2.0 s) | 6.0 (1.8 s) |

Seconds are counted from the first hit to the kill, so one hit is 0 s.

## 4. Character levels against the XP curve

Design intent (data.js, since the threat shift): level 2 during depth 1, level 3 around depth 3, level 4 late in depth 5 (and only once every named elite so far has fallen).

| Path | Route | Level 2 (depth · time · share) | Level 3 | Level 4 | XP at the end |
|---|---:|---:|---:|---:|---:|
| Hunter | thorough | D1.0 · 4:00 · 93 % | D3.0 · 15:10 · 93 % | D5.0 · 32:11 · 92 % | 9387 |

XP at the end of each depth (mean, thorough; XP stops counting at level 4). The table asks for 550 / 1800 / 3900.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | 714 | 1948 | 3997 | 6449 | 9569 | 9848 | 9855 | 9866 |

XP the kills of each depth are worth, ignoring the level cap (mean, thorough), and the running total. This is the yardstick for a new XP table.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | 714 (714) | 1188 (1902) | 1959 (3861) | 2449 (6311) | 3520 (9831) | 4226 (14057) | 5567 (19624) | 2826 (22450) |

## 5. Loot, dust and the Altar of Chance (average skill)

| Path | Picks up | Items/run | Chests/run | Dust/run | Grand offerings | Legendary gems | Seraphic gems | First Seraphic | Forged/run |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | all | 560 | 189 | 14587 | 59.3 | 9.6 | 1.4 | D7.0 | 7.3 |

"all" sells every item that is no upgrade at the Altar of Sacrifice; "upgrades" only picks up upgrades and gems (the old gear it replaces is still sold). The simulated player always stakes the Grand offering (260 dust).

Gems that drop in the dungeon per depth (all paths):

| Depth | Chipped | Flawless | Perfect | Seraphic | Legendary |
|---|---:|---:|---:|---:|---:|
| 1 | 17.1 | 0.0 | 0.0 | 0.0 | 0.00 |
| 2 | 19.3 | 1.8 | 0.0 | 0.0 | 0.00 |
| 3 | 7.8 | 18.5 | 0.0 | 0.0 | 0.00 |
| 4 | 8.0 | 19.2 | 0.0 | 0.0 | 0.00 |
| 5 | 10.3 | 23.8 | 0.0 | 0.0 | 0.00 |
| 6 | 9.0 | 22.9 | 3.1 | 0.0 | 0.00 |
| 7 | 0.0 | 11.8 | 28.1 | 0.0 | 0.00 |
| 8 | 0.0 | 5.6 | 12.0 | 0.0 | 0.00 |

## 6. The Archon (damage race)

| Path | Skill | Archon life (both forms) | Sheet DPS | Seconds of pure damage | Thorough | Level | Max life |
|---|---:|---:|---:|---:|---:|---:|---:|
| Hunter | novice | 7800 | 339 | 23.0 | 100 % | 4.0 | 145 |
| Hunter | average | 7800 | 344 | 22.7 | 100 % | 4.0 | 177 |
| Hunter | expert | 7800 | 345 | 22.6 | 100 % | 4.0 | 177 |

Seconds of pure damage = life of both forms / sheet DPS: the floor of the fight's length before phases, the shield, the Gaze and dodging stretch it.

