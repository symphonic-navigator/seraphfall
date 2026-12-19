# Seraphfall balance report

Generated 2026-12-19 09:26 UTC from 4200 simulated runs (21 batches) by `tools/balance`. The game code in `js/` ran unchanged; only who fights whom and the player's dodging and aim are modelled (assumptions in `tools/balance/engine.mjs`, `SKILLS`).

## 1. Survival: who dies where

| Path | Skill | Runs | Reach the Archon | † D1 | † D2 | † D3 | † D4 | † D5 | † D6 | † D7 | † D8 | Run time | Killed by |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 300 | 6 % | 68 % | 11 % | 6 % | 3 % | 4 % | 1 % | 2 % | · | 55:37 | elite 38 %, brute 37 % |
| Blade | average | 300 | 64 % | 20 % | 3 % | 2 % | 2 % | 4 % | 2 % | 2 % | 0 % | 52:24 | elite 43 %, brute 18 % |
| Blade | expert | 300 | 98 % | 1 % | 0 % | · | 0 % | 0 % | · | · | · | 50:59 | volatile elite 40 %, elite 40 % |
| Hunter | novice | 300 | 32 % | 60 % | 4 % | 1 % | · | 2 % | 1 % | 1 % | 0 % | 53:12 | elite 51 %, brute 34 % |
| Hunter | average | 300 | 87 % | 10 % | 0 % | 0 % | · | 0 % | 1 % | · | 1 % | 52:24 | elite 74 %, searing 11 % |
| Hunter | expert | 300 | 100 % | 0 % | · | · | · | · | · | · | · | 52:06 | elite 100 % |
| Mystic | novice | 300 | 25 % | 42 % | 13 % | 5 % | 2 % | 3 % | 4 % | 4 % | 1 % | 55:11 | elite 61 %, brute 26 % |
| Mystic | average | 300 | 84 % | 5 % | 2 % | 2 % | 0 % | 1 % | 2 % | 3 % | 0 % | 53:22 | elite 65 %, volatile elite 23 % |
| Mystic | expert | 300 | 99 % | · | · | · | · | · | 1 % | 0 % | · | 52:20 | volatile elite 75 %, elite 25 % |

"Reach the Archon" = cleared depths 1–8 up to the boss door. † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).

## 2. Depth by depth (average skill, thorough)

### Blade

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 105 | 5:38 | 43 % | 68 | 1.8 | 0.14 | 6.9 | 39 | 6.7 | 0.25 | 139 |
| 2 | 146 | 5:52 | 33 % | 148 | 2.0 | 0.19 | 5.8 | 52 | 8.2 | 0.42 | 149 |
| 3 | 182 | 6:29 | 33 % | 194 | 3.0 | 0.23 | 6.2 | 66 | 8.5 | 0.67 | 145 |
| 4 | 198 | 6:42 | 32 % | 267 | 3.0 | 0.32 | 6.3 | 71 | 7.3 | 0.88 | 150 |
| 5 | 249 | 7:16 | 32 % | 340 | 3.9 | 0.20 | 7.5 | 81 | 7.0 | 1.09 | 151 |
| 6 | 264 | 7:31 | 32 % | 416 | 4.0 | 0.25 | 6.9 | 87 | 6.3 | 1.19 | 148 |
| 7 | 313 | 8:18 | 31 % | 499 | 4.0 | 0.21 | 7.2 | 99 | 6.1 | 1.53 | 148 |
| 8 | 130 | 3:29 | 32 % | 547 | 4.0 | 0.40 | 7.9 | 44 | 3.7 | 0.45 | 133 |

### Hunter

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 106 | 5:55 | 45 % | 34 | 1.9 | 0.17 | 3.7 | 42 | 7.2 | 0.39 | 144 |
| 2 | 145 | 5:54 | 33 % | 77 | 2.0 | 0.33 | 2.3 | 55 | 8.4 | 0.43 | 145 |
| 3 | 183 | 6:29 | 32 % | 112 | 3.0 | 0.40 | 1.9 | 68 | 8.6 | 0.65 | 150 |
| 4 | 196 | 6:38 | 32 % | 158 | 3.0 | 0.46 | 1.8 | 70 | 7.3 | 0.90 | 148 |
| 5 | 244 | 7:23 | 32 % | 208 | 3.9 | 0.40 | 2.1 | 83 | 7.5 | 1.06 | 142 |
| 6 | 268 | 7:34 | 31 % | 260 | 4.0 | 0.40 | 2.0 | 88 | 6.4 | 1.31 | 146 |
| 7 | 313 | 8:18 | 31 % | 319 | 4.0 | 0.35 | 2.0 | 100 | 6.2 | 1.47 | 147 |
| 8 | 130 | 3:30 | 32 % | 386 | 4.0 | 0.50 | 1.8 | 45 | 3.8 | 0.53 | 138 |

### Mystic

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 106 | 5:35 | 39 % | 54 | 1.9 | 0.15 | 3.1 | 44 | 7.5 | 0.23 | 142 |
| 2 | 145 | 6:06 | 35 % | 114 | 2.0 | 0.22 | 2.0 | 53 | 8.7 | 0.48 | 151 |
| 3 | 180 | 6:38 | 35 % | 162 | 3.0 | 0.29 | 1.6 | 67 | 8.6 | 0.72 | 142 |
| 4 | 198 | 6:50 | 33 % | 230 | 3.0 | 0.36 | 1.7 | 70 | 7.5 | 0.83 | 146 |
| 5 | 252 | 7:35 | 34 % | 288 | 3.9 | 0.30 | 2.2 | 87 | 7.2 | 1.07 | 146 |
| 6 | 261 | 7:42 | 34 % | 378 | 4.0 | 0.28 | 2.0 | 87 | 6.3 | 1.37 | 149 |
| 7 | 316 | 8:35 | 33 % | 477 | 4.0 | 0.24 | 2.1 | 102 | 6.2 | 1.55 | 149 |
| 8 | 131 | 3:38 | 36 % | 560 | 4.0 | 0.30 | 2.6 | 43 | 3.8 | 0.50 | 138 |

Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).

## 3. Time to kill (average skill)

Hits to kill, median, per enemy kind and depth. A Blade combo is ~3.2 swings per second, a Hunter ~2.5 arrows, a Mystic ~2.6 bolts plus bursts. "Elite" = named elites, "keybearer" = the key elite.

### Blade

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.0 (0.0 s) | 3.0 (0.7 s) | 2.0 (0.7 s) | 4.0 (2.5 s) | 6.0 (2.6 s) | 8.0 (3.6 s) | 7.0 (4.0 s) |
| 2 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.4 s) | 4.0 (1.7 s) | 5.0 (1.8 s) | 8.0 (3.4 s) | 6.0 (2.9 s) |
| 3 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.3 s) | 3.0 (1.4 s) | 5.0 (1.6 s) | 7.0 (2.9 s) | 5.0 (2.5 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 3.0 (1.3 s) | 4.0 (1.4 s) | 7.0 (2.9 s) | 5.0 (2.2 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 3.0 (1.1 s) | 4.0 (1.3 s) | 6.0 (2.2 s) | 5.0 (2.3 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 3.0 (1.1 s) | 4.0 (1.1 s) | 5.0 (2.2 s) | 5.0 (2.2 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.2 s) | 3.0 (1.1 s) | 4.0 (1.1 s) | 5.0 (1.9 s) | 5.0 (2.2 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 3.0 (0.9 s) | 4.0 (1.1 s) | 6.0 (2.2 s) | 5.0 (2.1 s) |

### Hunter

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.1 s) | 4.0 (0.9 s) | 3.0 (0.5 s) | 7.0 (1.9 s) | 10.0 (3.2 s) | 12.0 (4.0 s) | 11.0 (4.5 s) |
| 2 | 2.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 6.0 (1.0 s) | 8.0 (1.8 s) | 11.0 (2.8 s) | 9.0 (2.3 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.4 s) | 2.0 (0.0 s) | 4.0 (0.7 s) | 7.0 (1.4 s) | 9.0 (2.3 s) | 8.0 (1.8 s) |
| 4 | 1.0 (0.0 s) | 3.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (0.6 s) | 6.0 (1.2 s) | 10.0 (2.3 s) | 7.0 (1.5 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (0.5 s) | 6.0 (1.1 s) | 8.0 (2.0 s) | 7.0 (1.6 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 3.0 (0.4 s) | 5.0 (0.9 s) | 8.0 (1.8 s) | 6.0 (1.4 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 3.0 (0.3 s) | 5.0 (0.9 s) | 7.0 (1.5 s) | 6.0 (1.2 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 2.0 (0.3 s) | 5.0 (0.8 s) | 7.0 (1.4 s) | 5.0 (1.0 s) |

### Mystic

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.1 s) | 3.0 (0.9 s) | 2.0 (0.4 s) | 2.0 (0.4 s) | 8.0 (2.6 s) | 10.0 (3.6 s) | 9.0 (3.2 s) |
| 2 | 1.0 (0.0 s) | 3.0 (0.8 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 7.0 (2.1 s) | 9.0 (2.9 s) | 8.0 (2.4 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 6.0 (1.7 s) | 8.0 (2.4 s) | 7.0 (1.9 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 6.0 (1.5 s) | 8.0 (2.4 s) | 6.0 (1.8 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.4 s) | 7.0 (2.4 s) | 6.0 (1.9 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.3 s) | 7.0 (2.0 s) | 6.0 (1.8 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.2 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 4.0 (1.2 s) | 6.0 (1.9 s) | 6.0 (1.6 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.2 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 7.5 (1.9 s) | 5.0 (1.5 s) |

Seconds are counted from the first hit to the kill, so one hit is 0 s.

## 4. Character levels against the XP curve

Design intent (data.js, since the threat shift): level 2 during depth 1, level 3 around depth 3, level 4 late in depth 5 (and only once every named elite so far has fallen).

| Path | Route | Level 2 (depth · time · share) | Level 3 | Level 4 | XP at the end |
|---|---:|---:|---:|---:|---:|
| Blade | thorough | D1.0 · 3:47 · 80 % | D3.0 · 14:42 · 75 % | D5.0 · 31:14 · 69 % | 9049 |
| Blade | rush | D2.0 · 4:25 · 86 % | D4.0 · 14:07 · 81 % | never | 12757 |
| Hunter | thorough | D1.0 · 4:06 · 90 % | D3.0 · 14:56 · 89 % | D5.0 · 31:27 · 89 % | 9332 |
| Hunter | rush | D2.0 · 4:53 · 92 % | D4.0 · 14:26 · 92 % | never | 13343 |
| Mystic | thorough | D1.0 · 3:39 · 95 % | D3.0 · 14:49 · 91 % | D5.0 · 31:59 · 89 % | 9410 |
| Mystic | rush | D2.0 · 4:18 · 99 % | D4.0 · 14:01 · 97 % | never | 13299 |

XP at the end of each depth (mean, thorough; XP stops counting at level 4). The table asks for 550 / 1800 / 3900.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 624 | 1917 | 3932 | 6361 | 9424 | 9868 | 9860 | 9859 |
| Hunter | 681 | 1932 | 3993 | 6454 | 9509 | 9808 | 9811 | 9811 |
| Mystic | 716 | 1923 | 3964 | 6420 | 9517 | 9830 | 9830 | 9813 |

XP the kills of each depth are worth, ignoring the level cap (mean, thorough), and the running total. This is the yardstick for a new XP table.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 624 (624) | 1163 (1787) | 1899 (3686) | 2383 (6069) | 3420 (9489) | 4128 (13617) | 5518 (19135) | 2819 (21954) |
| Hunter | 681 (681) | 1179 (1860) | 1968 (3828) | 2458 (6286) | 3482 (9768) | 4172 (13940) | 5622 (19562) | 2816 (22378) |
| Mystic | 716 (716) | 1167 (1882) | 1934 (3817) | 2427 (6244) | 3553 (9796) | 4189 (13986) | 5543 (19529) | 2828 (22356) |

## 5. Loot, dust and the Altar of Chance (average skill)

| Path | Picks up | Items/run | Chests/run | Dust/run | Grand offerings | Legendary gems | Seraphic gems | First Seraphic | Forged/run |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | all | 556 | 189 | 14422 | 58.6 | 9.3 | 1.3 | D7.0 | 6.7 |
| Blade | upgrades | 559 | 189 | 9399 | 39.3 | 6.6 | 0.9 | D7.0 | 6.4 |
| Hunter | all | 556 | 189 | 14327 | 58.4 | 9.2 | 1.5 | D7.0 | 6.8 |
| Hunter | upgrades | 558 | 189 | 9093 | 38.2 | 5.8 | 0.9 | D7.0 | 6.9 |
| Mystic | all | 562 | 189 | 14657 | 59.5 | 9.7 | 1.3 | D7.0 | 6.8 |
| Mystic | upgrades | 560 | 189 | 9180 | 38.4 | 6.1 | 1.1 | D7.0 | 7.2 |

"all" sells every item that is no upgrade at the Altar of Sacrifice; "upgrades" only picks up upgrades and gems (the old gear it replaces is still sold). The simulated player always stakes the Grand offering (260 dust).

Gems that drop in the dungeon per depth (all paths):

| Depth | Chipped | Flawless | Perfect | Seraphic | Legendary |
|---|---:|---:|---:|---:|---:|
| 1 | 16.3 | 0.0 | 0.0 | 0.0 | 0.00 |
| 2 | 19.4 | 1.8 | 0.0 | 0.0 | 0.00 |
| 3 | 7.9 | 18.5 | 0.0 | 0.0 | 0.00 |
| 4 | 8.4 | 19.2 | 0.0 | 0.0 | 0.00 |
| 5 | 10.1 | 22.9 | 0.0 | 0.0 | 0.00 |
| 6 | 8.9 | 22.3 | 3.1 | 0.0 | 0.00 |
| 7 | 0.0 | 11.7 | 27.8 | 0.0 | 0.00 |
| 8 | 0.0 | 5.3 | 11.9 | 0.0 | 0.00 |

## 6. The Archon (damage race)

| Path | Skill | Archon life (both forms) | Sheet DPS | Seconds of pure damage | Thorough | Level | Max life |
|---|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 7800 | 584 | 13.4 | 100 % | 4.0 | 192 |
| Blade | average | 7800 | 613 | 12.7 | 100 % | 4.0 | 187 |
| Blade | expert | 7800 | 627 | 12.4 | 100 % | 4.0 | 187 |
| Hunter | novice | 7800 | 460 | 16.9 | 100 % | 4.0 | 177 |
| Hunter | average | 7800 | 435 | 17.9 | 100 % | 4.0 | 177 |
| Hunter | expert | 7800 | 433 | 18.0 | 100 % | 4.0 | 177 |
| Mystic | novice | 7800 | 642 | 12.2 | 100 % | 4.0 | 167 |
| Mystic | average | 7800 | 629 | 12.4 | 100 % | 4.0 | 157 |
| Mystic | expert | 7800 | 633 | 12.3 | 100 % | 4.0 | 157 |

Seconds of pure damage = life of both forms / sheet DPS: the floor of the fight's length before phases, the shield, the Gaze and dodging stretch it.

## 7. Ascending: Normal → Nightmare → Judgement with the same hero

| Path | Skill | Chains | Clear Normal | Clear Nightmare | Clear Judgement | Death on NM (median depth) | Death on Judgement | Archon s (NM) | Archon s (Judgement) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | average | 100 | 90 % | 89 % | 87 % | D6.0 | D7.5 | 16.6 | 14.9 |
| Hunter | expert | 100 | 100 % | 99 % | 95 % | D7.0 | D7.5 | 16.4 | 15.4 |
| Mystic | average | 100 | 89 % | 77 % | 64 % | D7.0 | D7.0 | 11.8 | 11.5 |
| Mystic | expert | 100 | 100 % | 92 % | 82 % | D6.5 | D5.5 | 11.9 | 11.4 |
| Blade | average | 100 | 66 % | 54 % | 39 % | D7.0 | D7.0 | 14.0 | 14.5 |
| Blade | expert | 100 | 98 % | 96 % | 93 % | D6.5 | D7.0 | 12.2 | 12.5 |

