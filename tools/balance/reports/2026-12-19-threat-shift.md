# Seraphfall balance report

Generated 2026-12-19 08:05 UTC from 4200 simulated runs (21 batches) by `tools/balance`. The game code in `js/` ran unchanged; only who fights whom and the player's dodging and aim are modelled (assumptions in `tools/balance/engine.mjs`, `SKILLS`).

## 1. Survival: who dies where

| Path | Skill | Runs | Reach the Archon | † D1 | † D2 | † D3 | † D4 | † D5 | † D6 | † D7 | † D8 | Run time | Killed by |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 300 | 4 % | 70 % | 11 % | 6 % | 3 % | 3 % | 2 % | 1 % | 0 % | 56:00 | elite 38 %, brute 30 % |
| Blade | average | 300 | 73 % | 14 % | 3 % | 2 % | 1 % | 3 % | 2 % | 2 % | · | 52:11 | elite 44 %, brute 24 % |
| Blade | expert | 300 | 99 % | 0 % | 0 % | · | · | 1 % | · | · | · | 50:39 | searing 50 %, elite 50 % |
| Hunter | novice | 300 | 9 % | 72 % | 4 % | 4 % | 1 % | 4 % | 3 % | 2 % | 1 % | 53:56 | brute 48 %, elite 31 % |
| Hunter | average | 300 | 79 % | 12 % | 2 % | 1 % | 0 % | 1 % | 2 % | 2 % | 1 % | 54:01 | elite 47 %, searing 23 % |
| Hunter | expert | 300 | 100 % | 0 % | · | · | · | · | · | · | · | 53:28 | volatile elite 100 % |
| Mystic | novice | 300 | 24 % | 34 % | 14 % | 8 % | 2 % | 5 % | 5 % | 5 % | 2 % | 55:28 | elite 64 %, brute 22 % |
| Mystic | average | 300 | 86 % | 2 % | 1 % | 1 % | · | 3 % | 4 % | 3 % | 0 % | 53:28 | elite 65 %, volatile elite 28 % |
| Mystic | expert | 300 | 99 % | 0 % | · | · | · | 0 % | · | 0 % | · | 52:46 | volatile elite 67 %, elite 33 % |

"Reach the Archon" = cleared depths 1–8 up to the boss door. † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).

## 2. Depth by depth (average skill, thorough)

### Blade

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 106 | 5:37 | 41 % | 68 | 1.9 | 0.14 | 6.6 | 41 | 7.1 | 0.25 | 139 |
| 2 | 146 | 5:53 | 34 % | 144 | 2.0 | 0.19 | 5.6 | 53 | 8.1 | 0.45 | 149 |
| 3 | 184 | 6:27 | 34 % | 199 | 3.0 | 0.22 | 6.4 | 67 | 8.5 | 0.58 | 144 |
| 4 | 201 | 6:41 | 32 % | 271 | 3.0 | 0.30 | 6.2 | 71 | 7.4 | 0.78 | 150 |
| 5 | 244 | 7:22 | 32 % | 340 | 3.9 | 0.17 | 7.6 | 84 | 7.3 | 0.98 | 149 |
| 6 | 270 | 7:32 | 32 % | 418 | 4.0 | 0.26 | 6.9 | 89 | 6.7 | 1.30 | 150 |
| 7 | 316 | 8:17 | 31 % | 492 | 4.0 | 0.25 | 7.1 | 101 | 5.9 | 1.59 | 146 |
| 8 | 131 | 3:28 | 32 % | 553 | 4.0 | 0.37 | 8.0 | 44 | 3.9 | 0.43 | 139 |

### Hunter

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 106 | 5:55 | 45 % | 47 | 1.9 | 0.15 | 4.9 | 41 | 7.2 | 0.36 | 139 |
| 2 | 144 | 5:59 | 35 % | 81 | 2.0 | 0.26 | 3.1 | 53 | 8.3 | 0.47 | 148 |
| 3 | 184 | 6:37 | 35 % | 111 | 3.0 | 0.27 | 3.3 | 66 | 8.7 | 0.74 | 150 |
| 4 | 200 | 6:51 | 34 % | 146 | 3.0 | 0.35 | 3.2 | 71 | 7.5 | 0.93 | 149 |
| 5 | 247 | 7:35 | 34 % | 184 | 3.9 | 0.23 | 4.4 | 85 | 7.5 | 1.14 | 147 |
| 6 | 258 | 7:59 | 34 % | 229 | 4.0 | 0.23 | 3.8 | 91 | 6.6 | 1.44 | 149 |
| 7 | 316 | 8:39 | 34 % | 284 | 4.0 | 0.25 | 4.0 | 102 | 6.2 | 1.63 | 150 |
| 8 | 130 | 3:34 | 36 % | 311 | 4.0 | 0.37 | 4.5 | 44 | 3.6 | 0.56 | 140 |

### Mystic

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 107 | 5:38 | 38 % | 54 | 2.0 | 0.17 | 3.0 | 45 | 7.7 | 0.30 | 141 |
| 2 | 143 | 6:02 | 34 % | 117 | 2.0 | 0.26 | 1.8 | 55 | 8.6 | 0.47 | 152 |
| 3 | 186 | 6:38 | 34 % | 160 | 3.0 | 0.27 | 1.9 | 67 | 8.9 | 0.71 | 149 |
| 4 | 199 | 6:51 | 33 % | 225 | 3.0 | 0.37 | 1.7 | 70 | 7.5 | 0.92 | 149 |
| 5 | 248 | 7:39 | 34 % | 295 | 3.9 | 0.27 | 2.0 | 87 | 7.2 | 1.05 | 152 |
| 6 | 262 | 7:46 | 33 % | 392 | 4.0 | 0.32 | 2.0 | 88 | 6.2 | 1.37 | 152 |
| 7 | 314 | 8:31 | 32 % | 486 | 4.0 | 0.27 | 1.9 | 101 | 6.3 | 1.66 | 150 |
| 8 | 131 | 3:39 | 35 % | 574 | 4.0 | 0.37 | 2.5 | 44 | 3.8 | 0.57 | 140 |

Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).

## 3. Time to kill (average skill)

Hits to kill, median, per enemy kind and depth. A Blade combo is ~3.2 swings per second, a Hunter ~2.5 arrows, a Mystic ~2.6 bolts plus bursts. "Elite" = named elites, "keybearer" = the key elite.

### Blade

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.0 (0.0 s) | 3.0 (0.7 s) | 2.0 (0.6 s) | 4.0 (2.5 s) | 6.0 (2.6 s) | 8.0 (3.6 s) | 7.0 (3.8 s) |
| 2 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.4 s) | 4.0 (1.8 s) | 5.0 (1.9 s) | 7.0 (3.2 s) | 6.0 (3.0 s) |
| 3 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.3 s) | 3.0 (1.6 s) | 5.0 (1.6 s) | 6.0 (2.6 s) | 5.0 (2.6 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 3.0 (1.3 s) | 4.0 (1.4 s) | 6.5 (2.5 s) | 5.0 (2.5 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 3.0 (1.1 s) | 4.0 (1.3 s) | 6.0 (2.5 s) | 5.0 (2.5 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 3.0 (1.1 s) | 4.0 (1.1 s) | 6.0 (2.2 s) | 5.0 (2.4 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 3.0 (1.0 s) | 4.0 (1.1 s) | 5.0 (1.9 s) | 5.0 (2.1 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 3.0 (0.9 s) | 4.0 (1.1 s) | 6.0 (2.0 s) | 5.0 (2.1 s) |

### Hunter

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.1 s) | 3.0 (0.9 s) | 2.0 (0.5 s) | 6.0 (2.3 s) | 9.0 (3.6 s) | 10.0 (4.3 s) | 9.0 (4.1 s) |
| 2 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.3 s) | 5.0 (1.2 s) | 8.0 (1.9 s) | 10.0 (3.1 s) | 8.0 (2.6 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.2 s) | 5.0 (0.9 s) | 7.0 (1.8 s) | 9.0 (3.1 s) | 8.0 (2.3 s) |
| 4 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.0 s) | 4.0 (0.9 s) | 7.0 (1.7 s) | 9.0 (2.7 s) | 7.0 (2.0 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.0 s) | 4.0 (0.8 s) | 6.0 (1.6 s) | 10.0 (2.7 s) | 7.0 (2.3 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.0 s) | 4.0 (0.7 s) | 6.0 (1.4 s) | 8.0 (2.3 s) | 7.0 (1.9 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.0 s) | 4.0 (0.6 s) | 6.0 (1.4 s) | 9.0 (2.3 s) | 6.0 (1.8 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.0 s) | 4.0 (0.5 s) | 5.0 (1.3 s) | 8.0 (2.1 s) | 6.0 (1.8 s) |

### Mystic

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.1 s) | 3.0 (0.8 s) | 2.0 (0.4 s) | 2.0 (0.4 s) | 8.0 (2.5 s) | 12.0 (4.0 s) | 10.0 (3.2 s) |
| 2 | 1.0 (0.0 s) | 3.0 (0.7 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 7.0 (2.0 s) | 10.0 (3.0 s) | 8.0 (2.4 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 6.0 (1.8 s) | 8.0 (2.6 s) | 7.0 (1.9 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 6.0 (1.5 s) | 9.0 (2.5 s) | 6.0 (1.7 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.4 s) | 7.0 (2.3 s) | 6.0 (1.9 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 5.0 (1.2 s) | 7.0 (2.1 s) | 6.0 (1.8 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.2 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 6.0 (1.8 s) | 6.0 (1.6 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 5.0 (1.6 s) | 5.0 (1.4 s) |

Seconds are counted from the first hit to the kill, so one hit is 0 s.

## 4. Character levels against the XP curve

Design intent (data.js, since the threat shift): level 2 during depth 1, level 3 around depth 3, level 4 late in depth 5 (and only once every named elite so far has fallen).

| Path | Route | Level 2 (depth · time · share) | Level 3 | Level 4 | XP at the end |
|---|---:|---:|---:|---:|---:|
| Blade | thorough | D1.0 · 3:45 · 86 % | D3.0 · 14:30 · 80 % | D5.0 · 31:16 · 76 % | 9277 |
| Blade | rush | D2.0 · 4:34 · 83 % | D4.0 · 14:17 · 74 % | never | 12333 |
| Hunter | thorough | D1.0 · 4:03 · 89 % | D3.0 · 15:16 · 85 % | D5.0 · 32:05 · 84 % | 9240 |
| Hunter | rush | D2.0 · 4:49 · 88 % | D4.0 · 14:36 · 87 % | never | 13116 |
| Mystic | thorough | D1.0 · 3:36 · 98 % | D3.0 · 14:44 · 96 % | D5.0 · 31:45 · 92 % | 9396 |
| Mystic | rush | D2.0 · 4:16 · 96 % | D4.0 · 14:00 · 96 % | never | 13393 |

XP at the end of each depth (mean, thorough; XP stops counting at level 4). The table asks for 550 / 1800 / 3900.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 667 | 1912 | 3967 | 6471 | 9533 | 9855 | 9864 | 9867 |
| Hunter | 672 | 1914 | 3925 | 6426 | 9504 | 9805 | 9815 | 9826 |
| Mystic | 740 | 1928 | 3965 | 6430 | 9529 | 9800 | 9791 | 9783 |

XP the kills of each depth are worth, ignoring the level cap (mean, thorough), and the running total. This is the yardstick for a new XP table.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 667 (667) | 1155 (1822) | 1933 (3755) | 2462 (6217) | 3484 (9701) | 4201 (13902) | 5421 (19323) | 2844 (22167) |
| Hunter | 672 (672) | 1166 (1838) | 1908 (3746) | 2495 (6241) | 3504 (9745) | 4183 (13928) | 5570 (19498) | 2818 (22316) |
| Mystic | 740 (740) | 1169 (1909) | 1940 (3849) | 2453 (6303) | 3533 (9836) | 4144 (13980) | 5556 (19536) | 2826 (22362) |

## 5. Loot, dust and the Altar of Chance (average skill)

| Path | Picks up | Items/run | Chests/run | Dust/run | Grand offerings | Legendary gems | Seraphic gems | First Seraphic | Forged/run |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | all | 564 | 189 | 14629 | 59.4 | 9.7 | 1.5 | D7.0 | 6.6 |
| Blade | upgrades | 565 | 188 | 9450 | 39.4 | 6.3 | 1.0 | D7.0 | 6.7 |
| Hunter | all | 562 | 189 | 14647 | 59.7 | 9.8 | 1.4 | D7.0 | 7.4 |
| Hunter | upgrades | 565 | 189 | 9319 | 38.9 | 6.1 | 1.0 | D7.0 | 7.3 |
| Mystic | all | 564 | 189 | 14690 | 59.7 | 10.0 | 1.4 | D7.0 | 7.1 |
| Mystic | upgrades | 571 | 189 | 9506 | 39.9 | 6.5 | 1.3 | D7.0 | 7.2 |

"all" sells every item that is no upgrade at the Altar of Sacrifice; "upgrades" only picks up upgrades and gems (the old gear it replaces is still sold). The simulated player always stakes the Grand offering (260 dust).

Gems that drop in the dungeon per depth (all paths):

| Depth | Chipped | Flawless | Perfect | Seraphic | Legendary |
|---|---:|---:|---:|---:|---:|
| 1 | 16.9 | 0.0 | 0.0 | 0.0 | 0.00 |
| 2 | 19.4 | 1.9 | 0.0 | 0.0 | 0.00 |
| 3 | 7.9 | 18.4 | 0.0 | 0.0 | 0.00 |
| 4 | 8.5 | 19.3 | 0.0 | 0.0 | 0.00 |
| 5 | 10.1 | 23.7 | 0.0 | 0.0 | 0.00 |
| 6 | 9.1 | 22.8 | 3.1 | 0.0 | 0.00 |
| 7 | 0.0 | 11.9 | 28.0 | 0.0 | 0.00 |
| 8 | 0.0 | 5.2 | 12.2 | 0.0 | 0.00 |

## 6. The Archon (damage race)

| Path | Skill | Archon life (both forms) | Sheet DPS | Seconds of pure damage | Thorough | Level | Max life |
|---|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 7800 | 642 | 12.1 | 100 % | 4.0 | 200 |
| Blade | average | 7800 | 617 | 12.6 | 100 % | 4.0 | 187 |
| Blade | expert | 7800 | 608 | 12.8 | 100 % | 4.0 | 187 |
| Hunter | novice | 7800 | 355 | 22.0 | 100 % | 4.0 | 177 |
| Hunter | average | 7800 | 341 | 22.9 | 100 % | 4.0 | 177 |
| Hunter | expert | 7800 | 340 | 23.0 | 100 % | 4.0 | 177 |
| Mystic | novice | 7800 | 644 | 12.1 | 100 % | 4.0 | 157 |
| Mystic | average | 7800 | 642 | 12.2 | 100 % | 4.0 | 157 |
| Mystic | expert | 7800 | 632 | 12.3 | 100 % | 4.0 | 157 |

Seconds of pure damage = life of both forms / sheet DPS: the floor of the fight's length before phases, the shield, the Gaze and dodging stretch it.

## 7. Ascending: Normal → Nightmare → Judgement with the same hero

| Path | Skill | Chains | Clear Normal | Clear Nightmare | Clear Judgement | Death on NM (median depth) | Death on Judgement | Archon s (NM) | Archon s (Judgement) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | average | 100 | 70 % | 64 % | 58 % | D8.0 | D6.0 | 26.0 | 27.4 |
| Hunter | expert | 100 | 99 % | 98 % | 93 % | D6.0 | D6.0 | 25.3 | 23.7 |
| Mystic | average | 100 | 84 % | 77 % | 68 % | D6.0 | D6.0 | 11.8 | 11.8 |
| Mystic | expert | 100 | 96 % | 94 % | 88 % | D8.0 | D7.0 | 11.9 | 12.0 |
| Blade | average | 100 | 65 % | 53 % | 42 % | D7.0 | D5.0 | 13.9 | 12.0 |
| Blade | expert | 100 | 96 % | 94 % | 90 % | D6.0 | D7.0 | 11.9 | 14.1 |

