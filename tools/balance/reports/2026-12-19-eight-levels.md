# Seraphfall balance report

Generated 2026-12-19 16:40 UTC from 840 simulated runs (21 batches) by `tools/balance`. The game code in `js/` ran unchanged; only who fights whom and the player's dodging and aim are modelled (assumptions in `tools/balance/engine.mjs`, `SKILLS`).

## 1. Survival: who dies where

| Path | Skill | Runs | Reach the Archon | † D1 | † D2 | † D3 | † D4 | † D5 | † D6 | † D7 | † D8 | Run time | Killed by |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 60 | 77 % | 10 % | 10 % | 2 % | · | · | · | 2 % | · | 52:45 | elite 43 %, searing 36 % |
| Blade | average | 60 | 98 % | · | 2 % | · | · | · | · | · | · | 49:55 | searing 100 % |
| Blade | expert | 60 | 100 % | · | · | · | · | · | · | · | · | 49:44 | – |
| Hunter | novice | 60 | 58 % | 27 % | · | 7 % | 2 % | 3 % | 3 % | · | · | 51:21 | elite 40 %, brute 20 % |
| Hunter | average | 60 | 93 % | 5 % | 2 % | · | · | · | · | · | · | 51:58 | elite 50 %, brute 25 % |
| Hunter | expert | 60 | 100 % | · | · | · | · | · | · | · | · | 51:45 | – |
| Mystic | novice | 60 | 42 % | 12 % | 15 % | 5 % | 7 % | 5 % | 5 % | 5 % | 5 % | 54:36 | elite 51 %, volatile elite 20 % |
| Mystic | average | 60 | 92 % | 2 % | 2 % | · | 3 % | · | · | 2 % | · | 52:46 | elite 60 %, volatile elite 40 % |
| Mystic | expert | 60 | 100 % | · | · | · | · | · | · | · | · | 52:13 | – |

"Reach the Archon" = cleared depths 1–8 up to the boss door. † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).

## 2. Depth by depth (average skill, thorough)

### Blade

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:13 | 33 % | 68 | 2.0 | 0.36 | 4.2 | 45 | 7.6 | 0.18 | 131 |
| 2 | 150 | 5:45 | 32 % | 135 | 3.0 | 0.32 | 4.7 | 51 | 8.1 | 0.45 | 140 |
| 3 | 182 | 6:28 | 32 % | 206 | 4.0 | 0.45 | 4.6 | 68 | 8.0 | 0.83 | 139 |
| 4 | 198 | 6:31 | 31 % | 271 | 5.1 | 0.46 | 4.4 | 70 | 7.1 | 0.76 | 140 |
| 5 | 259 | 7:10 | 31 % | 347 | 6.9 | 0.50 | 5.5 | 85 | 8.1 | 0.85 | 144 |
| 6 | 267 | 7:28 | 30 % | 431 | 8.0 | 0.55 | 4.6 | 95 | 7.1 | 1.14 | 141 |
| 7 | 308 | 7:55 | 30 % | 554 | 8.0 | 0.52 | 5.5 | 97 | 6.3 | 1.31 | 149 |
| 8 | 129 | 3:20 | 31 % | 590 | 8.0 | 0.65 | 5.9 | 44 | 3.7 | 0.34 | 141 |

### Hunter

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:38 | 41 % | 34 | 1.9 | 0.22 | 3.2 | 43 | 7.3 | 0.27 | 145 |
| 2 | 147 | 5:53 | 34 % | 75 | 3.0 | 0.46 | 1.8 | 54 | 8.4 | 0.46 | 144 |
| 3 | 181 | 6:34 | 33 % | 113 | 4.0 | 0.41 | 2.6 | 70 | 8.6 | 0.75 | 136 |
| 4 | 191 | 6:45 | 32 % | 155 | 5.0 | 0.49 | 1.7 | 73 | 7.4 | 0.79 | 145 |
| 5 | 253 | 7:39 | 30 % | 212 | 6.8 | 0.45 | 1.9 | 92 | 7.4 | 0.96 | 144 |
| 6 | 266 | 7:52 | 30 % | 273 | 8.0 | 0.57 | 1.8 | 96 | 6.6 | 1.45 | 147 |
| 7 | 304 | 8:04 | 30 % | 340 | 8.0 | 0.46 | 1.6 | 96 | 6.0 | 1.32 | 146 |
| 8 | 130 | 3:21 | 32 % | 421 | 8.0 | 0.47 | 2.0 | 43 | 4.0 | 0.50 | 138 |

### Mystic

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 102 | 5:23 | 34 % | 54 | 2.0 | 0.35 | 1.9 | 45 | 8.0 | 0.25 | 140 |
| 2 | 142 | 6:02 | 35 % | 120 | 3.0 | 0.25 | 2.1 | 51 | 8.4 | 0.53 | 147 |
| 3 | 182 | 6:32 | 33 % | 165 | 4.0 | 0.37 | 1.6 | 69 | 9.1 | 0.78 | 146 |
| 4 | 195 | 7:04 | 33 % | 259 | 5.1 | 0.42 | 1.5 | 74 | 7.5 | 0.91 | 141 |
| 5 | 255 | 7:32 | 33 % | 346 | 6.9 | 0.39 | 1.6 | 88 | 7.1 | 0.96 | 141 |
| 6 | 265 | 7:29 | 33 % | 451 | 8.0 | 0.30 | 2.0 | 85 | 6.2 | 1.38 | 141 |
| 7 | 316 | 8:48 | 32 % | 563 | 8.0 | 0.35 | 1.7 | 106 | 6.5 | 1.59 | 145 |
| 8 | 130 | 3:35 | 35 % | 666 | 8.0 | 0.40 | 2.5 | 43 | 3.5 | 0.53 | 145 |

Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).

## 3. Time to kill (average skill)

Hits to kill, median, per enemy kind and depth. A Blade combo is ~3.2 swings per second, a Hunter ~2.5 arrows, a Mystic ~2.6 bolts plus bursts. "Elite" = named elites, "keybearer" = the key elite.

### Blade

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.3 s) | 4.0 (1.9 s) | 6.0 (2.2 s) | 4.5 (1.8 s) | 6.0 (3.3 s) |
| 2 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.3 s) | 4.0 (1.8 s) | 5.0 (1.8 s) | 7.0 (3.1 s) | 6.0 (2.6 s) |
| 3 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (1.4 s) | 4.0 (1.4 s) | 5.0 (2.5 s) | 5.0 (2.2 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (1.1 s) | 4.0 (1.3 s) | 5.0 (2.4 s) | 4.5 (1.9 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (1.0 s) | 4.0 (1.2 s) | 4.0 (1.3 s) | 4.0 (2.1 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (1.0 s) | 4.0 (1.1 s) | 5.0 (1.9 s) | 4.0 (2.2 s) |
| 7 | 1.0 (0.0 s) | 1.0 (0.0 s) | 1.0 (0.0 s) | 3.0 (0.8 s) | 3.0 (0.9 s) | 4.0 (1.9 s) | 4.0 (1.8 s) |
| 8 | 1.0 (0.0 s) | 1.0 (0.0 s) | 1.0 (0.0 s) | 3.0 (0.7 s) | 3.0 (1.1 s) | 4.0 (1.4 s) | 4.0 (1.8 s) |

### Hunter

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.0 s) | 3.0 (0.6 s) | 2.0 (0.4 s) | 6.0 (1.8 s) | 9.0 (2.7 s) | 8.0 (1.8 s) | 9.0 (3.2 s) |
| 2 | 2.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 6.0 (0.9 s) | 8.0 (1.8 s) | 8.0 (1.8 s) | 9.5 (2.2 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.4 s) | 2.0 (0.0 s) | 5.0 (0.8 s) | 8.0 (1.6 s) | 13.0 (3.5 s) | 8.0 (1.8 s) |
| 4 | 1.0 (0.0 s) | 3.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (0.5 s) | 6.0 (1.3 s) | 7.0 (1.8 s) | 7.0 (1.5 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 3.0 (0.4 s) | 6.0 (1.0 s) | 11.0 (2.8 s) | 6.0 (1.2 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 3.0 (0.5 s) | 5.0 (0.9 s) | 6.0 (1.2 s) | 7.0 (1.2 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 3.0 (0.3 s) | 5.0 (0.8 s) | 7.0 (1.8 s) | 5.0 (0.9 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 2.0 (0.2 s) | 4.0 (0.7 s) | 5.0 (1.2 s) | 5.0 (0.9 s) |

### Mystic

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.0 (0.0 s) | 3.0 (0.8 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 7.0 (2.0 s) | 6.0 (1.8 s) | 7.5 (2.4 s) |
| 2 | 1.0 (0.0 s) | 3.0 (0.7 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 7.0 (2.0 s) | 10.0 (3.0 s) | 8.0 (2.4 s) |
| 3 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 6.0 (1.6 s) | 6.5 (1.9 s) | 6.0 (1.9 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.4 s) | 9.0 (2.7 s) | 6.0 (1.6 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.3 s) | 6.0 (1.8 s) | 6.0 (1.6 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 5.0 (1.2 s) | 5.0 (1.6 s) | 6.0 (1.6 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 5.5 (1.6 s) | 5.0 (1.4 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 8.0 (2.1 s) | 5.0 (1.3 s) |

Seconds are counted from the first hit to the kill, so one hit is 0 s.

## 4. Character levels against the XP curve

Design intent (data.js, ADR 0015): one level per depth, level 8 around the middle of hell (late depth 5 / early depth 6), the top level only once every named elite so far has fallen.

| Path | Route | Level 2 (depth · time · share) | Level 3 | Level 4 | Level 5 | Level 6 | Level 7 | Level 8 | XP at the end |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | thorough | D1.0 · 3:30 · 100 % | D2.0 · 9:25 · 98 % | D3.0 · 14:42 · 98 % | D4.0 · 20:21 · 98 % | D5.0 · 25:13 · 98 % | D5.0 · 29:12 · 98 % | D6.0 · 36:30 · 98 % | 13499 |
| Blade | rush | D2.0 · 4:10 · 90 % | D3.0 · 9:15 · 83 % | D4.0 · 14:25 · 83 % | D5.0 · 19:28 · 83 % | D6.0 · 23:18 · 83 % | D7.0 · 26:53 · 83 % | never | 13087 |
| Hunter | thorough | D1.0 · 4:02 · 95 % | D2.0 · 10:11 · 93 % | D3.0 · 15:56 · 93 % | D4.0 · 21:51 · 93 % | D5.0 · 26:34 · 93 % | D5.0 · 31:04 · 93 % | D6.0 · 38:15 · 93 % | 13480 |
| Hunter | rush | D2.0 · 4:46 · 100 % | D3.0 · 9:43 · 93 % | D4.0 · 15:13 · 93 % | D5.0 · 20:03 · 93 % | D6.0 · 24:13 · 93 % | D7.0 · 27:40 · 93 % | never | 13276 |
| Mystic | thorough | D1.0 · 3:36 · 98 % | D2.0 · 9:59 · 97 % | D3.0 · 15:19 · 97 % | D4.0 · 21:13 · 95 % | D5.0 · 26:22 · 93 % | D5.0 · 30:37 · 93 % | D6.0 · 38:25 · 93 % | 13300 |
| Mystic | rush | D2.0 · 4:16 · 100 % | D3.0 · 9:34 · 100 % | D4.0 · 14:44 · 100 % | D5.0 · 19:45 · 100 % | D6.0 · 24:11 · 100 % | D7.0 · 27:34 · 100 % | never | 13745 |

XP at the end of each depth (mean, thorough; XP stops counting at level 8). The table asks for 550 / 1700 / 3300 / 5300 / 7300 / 9300 / 11500.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 701 | 1893 | 4092 | 6563 | 10139 | 13498 | 13498 | 13498 |
| Hunter | 667 | 1875 | 3908 | 6345 | 9982 | 13574 | 13574 | 13574 |
| Mystic | 688 | 1863 | 3987 | 6453 | 10112 | 13308 | 13308 | 13306 |

XP the kills of each depth are worth, ignoring the level cap (mean, thorough), and the running total. This is the yardstick for a new XP table.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 701 (701) | 1184 (1886) | 2082 (3967) | 2478 (6445) | 3601 (10046) | 4296 (14342) | 5311 (19653) | 2779 (22432) |
| Hunter | 667 (667) | 1168 (1835) | 1929 (3764) | 2440 (6204) | 3642 (9847) | 4364 (14210) | 5338 (19548) | 2820 (22369) |
| Mystic | 688 (688) | 1159 (1846) | 2010 (3856) | 2474 (6330) | 3636 (9966) | 3962 (13928) | 5918 (19846) | 2835 (22681) |

## 5. Loot, dust and the Altar of Chance (average skill)

| Path | Picks up | Items/run | Chests/run | Dust/run | Grand offerings | Legendary gems | Seraphic gems | First Seraphic | Forged/run |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | all | 555 | 188 | 14347 | 58.4 | 9.8 | 1.4 | D7.0 | 5.9 |
| Blade | upgrades | 540 | 189 | 8917 | 37.7 | 5.8 | 1.1 | D7.0 | 5.9 |
| Hunter | all | 570 | 189 | 14643 | 59.7 | 9.7 | 1.3 | D7.0 | 6.5 |
| Hunter | upgrades | 556 | 189 | 9048 | 38.5 | 6.0 | 0.8 | D7.0 | 6.2 |
| Mystic | all | 563 | 189 | 14739 | 59.9 | 9.4 | 1.3 | D7.0 | 6.9 |
| Mystic | upgrades | 578 | 189 | 9685 | 40.9 | 6.8 | 1.0 | D7.0 | 6.9 |

"all" sells every item that is no upgrade at the Altar of Sacrifice; "upgrades" only picks up upgrades and gems (the old gear it replaces is still sold). The simulated player always stakes the Grand offering (260 dust).

Gems that drop in the dungeon per depth (all paths):

| Depth | Chipped | Flawless | Perfect | Seraphic | Legendary |
|---|---:|---:|---:|---:|---:|
| 1 | 17.9 | 0.0 | 0.0 | 0.0 | 0.00 |
| 2 | 18.6 | 1.8 | 0.0 | 0.0 | 0.00 |
| 3 | 8.4 | 18.6 | 0.0 | 0.0 | 0.00 |
| 4 | 8.5 | 20.0 | 0.0 | 0.0 | 0.00 |
| 5 | 10.8 | 23.4 | 0.0 | 0.0 | 0.00 |
| 6 | 9.5 | 23.5 | 3.1 | 0.0 | 0.00 |
| 7 | 0.0 | 11.8 | 27.9 | 0.0 | 0.00 |
| 8 | 0.0 | 5.5 | 12.2 | 0.0 | 0.00 |

## 6. The Archon (damage race)

| Path | Skill | Archon life (both forms) | Sheet DPS | Seconds of pure damage | Thorough | Level | Max life |
|---|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 8600 | 678 | 12.7 | 100 % | 8.0 | 244 |
| Blade | average | 8600 | 661 | 13.0 | 100 % | 8.0 | 225 |
| Blade | expert | 8600 | 697 | 12.3 | 100 % | 8.0 | 233 |
| Hunter | novice | 8600 | 465 | 18.5 | 100 % | 8.0 | 202 |
| Hunter | average | 8600 | 482 | 17.8 | 100 % | 8.0 | 214 |
| Hunter | expert | 8600 | 509 | 16.9 | 100 % | 8.0 | 202 |
| Mystic | novice | 8600 | 751 | 11.4 | 100 % | 8.0 | 182 |
| Mystic | average | 8600 | 737 | 11.7 | 100 % | 8.0 | 182 |
| Mystic | expert | 8600 | 744 | 11.6 | 100 % | 8.0 | 195 |

Seconds of pure damage = life of both forms / sheet DPS: the floor of the fight's length before phases, the shield, the Gaze and dodging stretch it.

## 7. Ascending: Normal → Nightmare → Judgement with the same hero

| Path | Skill | Chains | Clear Normal | Clear Nightmare | Clear Judgement | Death on NM (median depth) | Death on Judgement | Archon s (NM) | Archon s (Judgement) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | average | 20 | 100 % | 100 % | 90 % | – | D6.5 | 17.3 | 16.4 |
| Hunter | expert | 20 | 100 % | 95 % | 95 % | D6.0 | – | 16.6 | 14.9 |
| Mystic | average | 20 | 95 % | 90 % | 85 % | D7.0 | D7.0 | 11.5 | 11.3 |
| Mystic | expert | 20 | 100 % | 100 % | 100 % | – | – | 11.6 | 11.6 |
| Blade | average | 20 | 95 % | 95 % | 95 % | – | – | 14.8 | 13.0 |
| Blade | expert | 20 | 100 % | 100 % | 100 % | – | – | 14.5 | 13.3 |

