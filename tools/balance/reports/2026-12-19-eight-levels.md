# Seraphfall balance report

Generated 2026-12-19 17:25 UTC from 840 simulated runs (21 batches) by `tools/balance`. The game code in `js/` ran unchanged; only who fights whom and the player's dodging and aim are modelled (assumptions in `tools/balance/engine.mjs`, `SKILLS`).

## 1. Survival: who dies where

| Path | Skill | Runs | Reach the Archon | † D1 | † D2 | † D3 | † D4 | † D5 | † D6 | † D7 | † D8 | Run time | Killed by |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 60 | 62 % | 15 % | 2 % | 3 % | 8 % | · | 5 % | 5 % | · | 74:39 | elite 43 %, brute 30 % |
| Blade | average | 60 | 97 % | 2 % | 2 % | · | · | · | · | · | · | 73:01 | elite 100 % |
| Blade | expert | 60 | 100 % | · | · | · | · | · | · | · | · | 52:10 | – |
| Hunter | novice | 60 | 32 % | 42 % | 7 % | 7 % | · | 5 % | 7 % | 2 % | · | 106:42 | elite 46 %, brute 32 % |
| Hunter | average | 60 | 70 % | 7 % | · | · | 5 % | 8 % | 3 % | 5 % | 2 % | 59:56 | elite 50 %, brute 22 % |
| Hunter | expert | 60 | 100 % | · | · | · | · | · | · | · | · | 77:08 | – |
| Mystic | novice | 60 | 5 % | 17 % | 22 % | 12 % | 5 % | 22 % | 7 % | 7 % | 5 % | 69:38 | elite 63 %, brute 21 % |
| Mystic | average | 60 | 72 % | 2 % | 5 % | · | · | 7 % | 5 % | 7 % | 3 % | 67:59 | elite 35 %, leap 29 % |
| Mystic | expert | 60 | 92 % | · | · | 2 % | 2 % | · | 2 % | 2 % | 2 % | 66:52 | elite 60 %, volatile elite 40 % |

"Reach the Archon" = cleared depths 1–8 up to the boss door. † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).

## 2. Depth by depth (average skill, thorough)

### Blade

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:08 | 34 % | 68 | 2.0 | 0.43 | 3.6 | 45 | 7.2 | 0.20 | 137 |
| 2 | 142 | 5:46 | 32 % | 149 | 2.8 | 0.38 | 4.2 | 53 | 7.9 | 0.34 | 144 |
| 3 | 179 | 6:34 | 29 % | 201 | 3.0 | 0.48 | 4.3 | 66 | 8.6 | 0.55 | 144 |
| 4 | 194 | 6:36 | 28 % | 271 | 4.0 | 0.53 | 4.6 | 68 | 7.3 | 0.76 | 150 |
| 5 | 243 | 7:16 | 27 % | 330 | 4.0 | 0.47 | 4.8 | 83 | 7.6 | 0.74 | 142 |
| 6 | 254 | 7:38 | 25 % | 422 | 5.0 | 0.45 | 4.5 | 86 | 6.9 | 1.16 | 145 |
| 7 | 308 | 9:29 | 21 % | 526 | 5.0 | 0.46 | 5.0 | 102 | 6.2 | 1.21 | 141 |
| 8 | 131 | 7:58 | 18 % | 589 | 5.1 | 0.57 | 5.3 | 43 | 3.9 | 0.45 | 132 |

### Hunter

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:39 | 42 % | 34 | 1.9 | 0.22 | 3.7 | 42 | 7.4 | 0.37 | 140 |
| 2 | 141 | 5:46 | 33 % | 80 | 2.8 | 0.36 | 2.9 | 53 | 8.4 | 0.55 | 147 |
| 3 | 181 | 6:31 | 27 % | 120 | 3.0 | 0.33 | 5.9 | 67 | 8.6 | 0.46 | 146 |
| 4 | 191 | 6:49 | 25 % | 167 | 4.0 | 0.34 | 6.9 | 69 | 7.2 | 0.77 | 150 |
| 5 | 235 | 7:23 | 25 % | 223 | 4.0 | 0.19 | 9.0 | 79 | 6.8 | 0.92 | 148 |
| 6 | 269 | 8:13 | 22 % | 283 | 5.0 | 0.22 | 10.0 | 92 | 5.9 | 0.98 | 147 |
| 7 | 308 | 9:04 | 20 % | 354 | 5.0 | 0.13 | 10.8 | 97 | 5.8 | 1.43 | 141 |
| 8 | 131 | 3:30 | 20 % | 448 | 5.1 | 0.28 | 12.0 | 43 | 3.7 | 0.47 | 135 |

### Mystic

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 102 | 5:19 | 34 % | 55 | 2.0 | 0.29 | 2.6 | 45 | 7.5 | 0.32 | 143 |
| 2 | 142 | 6:02 | 34 % | 112 | 2.7 | 0.21 | 3.0 | 52 | 8.4 | 0.41 | 145 |
| 3 | 183 | 6:37 | 31 % | 161 | 3.0 | 0.19 | 5.8 | 68 | 8.9 | 0.71 | 141 |
| 4 | 192 | 6:46 | 30 % | 222 | 4.0 | 0.24 | 5.4 | 72 | 7.0 | 0.91 | 145 |
| 5 | 249 | 7:37 | 28 % | 312 | 4.0 | 0.09 | 7.8 | 87 | 6.8 | 0.88 | 145 |
| 6 | 271 | 8:03 | 24 % | 380 | 5.0 | 0.07 | 8.3 | 86 | 6.2 | 1.19 | 147 |
| 7 | 304 | 8:52 | 24 % | 493 | 5.0 | 0.13 | 8.7 | 98 | 6.2 | 1.33 | 146 |
| 8 | 128 | 3:34 | 23 % | 597 | 5.0 | 0.14 | 10.4 | 41 | 3.7 | 0.38 | 138 |

Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).

## 3. Time to kill (average skill)

Hits to kill, median, per enemy kind and depth. A Blade combo is ~3.2 swings per second, a Hunter ~2.5 arrows, a Mystic ~2.6 bolts plus bursts. "Elite" = named elites, "keybearer" = the key elite.

### Blade

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.3 s) | 4.0 (1.9 s) | 5.0 (2.2 s) | 4.0 (1.7 s) | 6.0 (2.9 s) |
| 2 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.3 s) | 4.0 (1.8 s) | 5.0 (1.8 s) | 8.0 (3.3 s) | 6.0 (2.5 s) |
| 3 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (1.4 s) | 5.0 (1.6 s) | 5.0 (2.3 s) | 5.0 (2.3 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (1.1 s) | 4.0 (1.4 s) | 5.5 (2.6 s) | 5.0 (2.0 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (1.1 s) | 4.0 (1.3 s) | 6.0 (2.5 s) | 4.0 (2.1 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (0.9 s) | 4.0 (1.1 s) | 4.5 (1.6 s) | 4.0 (2.0 s) |
| 7 | 1.0 (0.0 s) | 1.0 (0.0 s) | 1.0 (0.0 s) | 3.0 (0.8 s) | 3.0 (0.9 s) | 4.0 (1.6 s) | 4.0 (1.5 s) |
| 8 | 1.0 (0.0 s) | 1.0 (0.0 s) | 1.0 (0.0 s) | 3.0 (0.7 s) | 3.0 (0.9 s) | 4.5 (1.6 s) | 4.0 (1.5 s) |

### Hunter

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.0 s) | 3.0 (0.8 s) | 2.0 (0.4 s) | 6.0 (1.8 s) | 9.0 (2.8 s) | 7.0 (2.2 s) | 9.0 (3.6 s) |
| 2 | 2.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 5.0 (0.9 s) | 8.0 (1.8 s) | 13.0 (3.1 s) | 9.0 (2.2 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.4 s) | 2.0 (0.0 s) | 4.0 (0.7 s) | 7.0 (1.6 s) | 10.5 (2.8 s) | 7.0 (1.8 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (0.6 s) | 6.0 (1.4 s) | 8.5 (2.3 s) | 7.0 (1.4 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.2 s) | 2.0 (0.0 s) | 3.0 (0.4 s) | 5.0 (1.2 s) | 8.0 (2.0 s) | 6.0 (1.3 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 3.0 (0.3 s) | 5.0 (1.0 s) | 8.0 (2.1 s) | 6.0 (1.3 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 3.0 (0.3 s) | 5.0 (0.9 s) | 5.0 (1.1 s) | 5.0 (1.1 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 2.0 (0.1 s) | 4.0 (0.8 s) | 6.0 (1.4 s) | 5.0 (0.9 s) |

### Mystic

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.0 (0.0 s) | 3.0 (0.8 s) | 2.0 (0.4 s) | 2.0 (0.4 s) | 7.0 (2.1 s) | 6.0 (1.9 s) | 8.0 (2.8 s) |
| 2 | 1.0 (0.0 s) | 3.0 (0.8 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 7.0 (2.1 s) | 12.0 (3.6 s) | 8.0 (2.3 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.2 s) | 2.0 (0.1 s) | 6.0 (1.9 s) | 9.0 (2.8 s) | 8.0 (2.3 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 6.0 (1.6 s) | 7.5 (2.4 s) | 7.0 (1.8 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.4 s) | 7.0 (2.3 s) | 6.0 (1.6 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.2 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 5.0 (1.3 s) | 7.0 (1.9 s) | 6.0 (1.6 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.2 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 6.0 (1.6 s) | 5.0 (1.3 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 8.0 (2.0 s) | 4.0 (1.3 s) |

Seconds are counted from the first hit to the kill, so one hit is 0 s.

## 4. Character levels against the XP curve

Design intent (data.js, ADR 0024): levels 2-5 on Normal (5 in hell), 6 in the first third of Nightmare, 7 in its second third, 8 around the middle of Judgement (only once every named elite so far has fallen). This table covers Normal; see the ascend section for the rest.

| Path | Route | Level 2 (depth · time · share) | Level 3 | Level 4 | Level 5 | Level 6 | Level 7 | Level 8 | XP at the end |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | thorough | D1.0 · 3:32 · 98 % | D2.0 · 10:17 · 97 % | D4.0 · 20:02 · 97 % | D6.0 · 36:05 · 97 % | D8.0 · 141:09 · 5 % | never | never | 22288 |
| Blade | rush | D2.0 · 4:17 · 100 % | D3.0 · 9:54 · 100 % | D5.0 · 18:55 · 100 % | D8.0 · 34:29 · 87 % | never | never | never | 12712 |
| Hunter | thorough | D1.0 · 4:04 · 93 % | D2.0 · 10:52 · 93 % | D4.0 · 20:51 · 90 % | D6.0 · 35:37 · 78 % | D8.0 · 52:01 · 8 % | never | never | 22214 |
| Hunter | rush | D2.0 · 4:43 · 100 % | D3.0 · 10:15 · 93 % | D5.0 · 19:27 · 90 % | D7.0 · 32:02 · 80 % | never | never | never | 13077 |
| Mystic | thorough | D1.0 · 3:38 · 98 % | D2.0 · 10:48 · 93 % | D4.0 · 20:58 · 93 % | D6.0 · 36:05 · 85 % | D8.0 · 59:36 · 2 % | never | never | 22104 |
| Mystic | rush | D2.0 · 4:24 · 97 % | D3.0 · 9:35 · 90 % | D5.0 · 18:57 · 87 % | D8.0 · 32:18 · 60 % | never | never | never | 12305 |

XP at the end of each depth (mean, thorough; XP stops counting at level 8). The table asks for 550 / 1800 / 5000 / 12000 / 25000 / 32000 / 57000.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 691 | 1862 | 3862 | 6235 | 9660 | 13671 | 19471 | 22262 |
| Hunter | 656 | 1880 | 3927 | 6306 | 9863 | 14343 | 19991 | 23121 |
| Mystic | 698 | 1828 | 3878 | 6319 | 9841 | 14140 | 19558 | 22481 |

XP the kills of each depth are worth, ignoring the level cap (mean, thorough), and the running total. This is the yardstick for a new XP table.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 691 (691) | 1156 (1848) | 1899 (3747) | 2373 (6120) | 3425 (9545) | 3994 (13539) | 5639 (19178) | 2786 (21965) |
| Hunter | 656 (656) | 1176 (1832) | 1958 (3790) | 2384 (6174) | 3481 (9654) | 4271 (13926) | 5350 (19276) | 2858 (22134) |
| Mystic | 698 (698) | 1116 (1815) | 1915 (3729) | 2444 (6174) | 3522 (9696) | 4070 (13766) | 5120 (18886) | 2637 (21522) |

## 5. Loot, dust and the Altar of Chance (average skill)

| Path | Picks up | Items/run | Chests/run | Dust/run | Grand offerings | Legendary gems | Seraphic gems | First Seraphic | Forged/run |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | all | 548 | 188 | 12654 | 51.7 | 7.8 | 1.0 | D7.0 | 5.4 |
| Blade | upgrades | 552 | 188 | 8558 | 35.5 | 5.0 | 0.5 | D7.0 | 5.5 |
| Hunter | all | 562 | 188 | 13399 | 54.6 | 9.3 | 1.5 | D7.0 | 6.3 |
| Hunter | upgrades | 554 | 188 | 8689 | 35.9 | 5.8 | 0.9 | D7.0 | 5.9 |
| Mystic | all | 568 | 188 | 13757 | 55.6 | 9.1 | 1.3 | D7.0 | 6.3 |
| Mystic | upgrades | 556 | 189 | 8362 | 35.4 | 6.3 | 0.8 | D7.0 | 6.6 |

"all" sells every item that is no upgrade at the Altar of Sacrifice; "upgrades" only picks up upgrades and gems (the old gear it replaces is still sold). The simulated player always stakes the Grand offering (260 dust).

Gems that drop in the dungeon per depth (all paths):

| Depth | Chipped | Flawless | Perfect | Seraphic | Legendary |
|---|---:|---:|---:|---:|---:|
| 1 | 17.5 | 0.0 | 0.0 | 0.0 | 0.00 |
| 2 | 19.3 | 1.8 | 0.0 | 0.0 | 0.00 |
| 3 | 8.0 | 18.5 | 0.0 | 0.0 | 0.00 |
| 4 | 8.7 | 19.6 | 0.0 | 0.0 | 0.00 |
| 5 | 9.9 | 22.6 | 0.0 | 0.0 | 0.00 |
| 6 | 8.9 | 23.0 | 3.3 | 0.0 | 0.00 |
| 7 | 0.0 | 11.8 | 27.7 | 0.0 | 0.00 |
| 8 | 0.0 | 5.2 | 10.9 | 0.0 | 0.00 |

## 6. The Archon (damage race)

| Path | Skill | Archon life (both forms) | Sheet DPS | Seconds of pure damage | Thorough | Level | Max life |
|---|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 7800 | 697 | 11.2 | 100 % | 5.1 | 225 |
| Blade | average | 7800 | 686 | 11.4 | 100 % | 5.1 | 232 |
| Blade | expert | 7800 | 656 | 11.9 | 100 % | 5.1 | 232 |
| Hunter | novice | 7800 | 505 | 15.4 | 100 % | 5.1 | 190 |
| Hunter | average | 7800 | 496 | 15.7 | 100 % | 5.1 | 190 |
| Hunter | expert | 7800 | 514 | 15.2 | 100 % | 5.1 | 184 |
| Mystic | novice | 7800 | 657 | 11.9 | 100 % | 5.0 | 170 |
| Mystic | average | 7800 | 646 | 12.1 | 100 % | 5.0 | 157 |
| Mystic | expert | 7800 | 664 | 11.7 | 100 % | 5.0 | 157 |

Seconds of pure damage = life of both forms / sheet DPS: the floor of the fight's length before phases, the shield, the Gaze and dodging stretch it.

## 7. Ascending: Normal → Nightmare → Judgement with the same hero

| Path | Skill | Chains | Clear Normal | Clear Nightmare | Clear Judgement | Death on NM (median depth) | Death on Judgement | Archon s (NM) | Archon s (Judgement) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | average | 20 | 90 % | 80 % | 75 % | D7.0 | D7.0 | 14.9 | 10.9 |
| Hunter | expert | 20 | 100 % | 100 % | 100 % | – | – | 15.0 | 10.4 |
| Mystic | average | 20 | 55 % | 45 % | 40 % | D6.0 | D8.0 | 10.8 | 10.0 |
| Mystic | expert | 20 | 95 % | 95 % | 90 % | – | D7.0 | 10.4 | 9.2 |
| Blade | average | 20 | 100 % | 100 % | 100 % | – | – | 13.0 | 11.5 |
| Blade | expert | 20 | 100 % | 100 % | 100 % | – | – | 13.5 | 11.2 |

