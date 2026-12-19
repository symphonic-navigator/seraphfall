# Seraphfall balance report

Generated 2026-12-19 19:03 UTC from 840 simulated runs (21 batches) by `tools/balance`. The game code in `js/` ran unchanged; only who fights whom and the player's dodging and aim are modelled (assumptions in `tools/balance/engine.mjs`, `SKILLS`).

## 1. Survival: who dies where

| Path | Skill | Runs | Reach the Archon | † D1 | † D2 | † D3 | † D4 | † D5 | † D6 | † D7 | † D8 | Run time | Killed by |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 60 | 52 % | 13 % | 10 % | 7 % | 7 % | 8 % | 2 % | 2 % | · | 59:19 | brute 34 %, elite 34 % |
| Blade | average | 60 | 97 % | 2 % | 2 % | · | · | · | · | · | · | 54:38 | elite 100 % |
| Blade | expert | 60 | 100 % | · | · | · | · | · | · | · | · | 51:00 | – |
| Hunter | novice | 60 | 17 % | 57 % | 7 % | 7 % | 3 % | 3 % | 3 % | 2 % | 2 % | 69:01 | elite 46 %, brute 32 % |
| Hunter | average | 60 | 80 % | 10 % | 3 % | · | · | · | 2 % | 5 % | · | 52:43 | elite 50 %, searing 33 % |
| Hunter | expert | 60 | 100 % | · | · | · | · | · | · | · | · | 72:39 | – |
| Mystic | novice | 60 | 5 % | 10 % | 33 % | 23 % | 7 % | 8 % | 7 % | 5 % | 2 % | 80:20 | elite 68 %, brute 23 % |
| Mystic | average | 60 | 62 % | · | 7 % | 7 % | 7 % | 5 % | 3 % | 8 % | 2 % | 75:28 | elite 48 %, volatile elite 22 % |
| Mystic | expert | 60 | 95 % | · | · | 2 % | 2 % | 2 % | · | · | · | 61:33 | elite 67 %, volatile elite 33 % |

"Reach the Archon" = cleared depths 1–8 up to the boss door. † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).

## 2. Depth by depth (average skill, thorough)

### Blade

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:04 | 34 % | 68 | 1.0 | 0.38 | 3.8 | 44 | 7.6 | 0.28 | 133 |
| 2 | 143 | 5:42 | 34 % | 135 | 1.0 | 0.35 | 4.3 | 53 | 8.0 | 0.37 | 137 |
| 3 | 187 | 6:31 | 32 % | 185 | 2.0 | 0.39 | 4.2 | 70 | 8.7 | 0.62 | 140 |
| 4 | 200 | 6:30 | 30 % | 263 | 3.0 | 0.38 | 4.8 | 72 | 7.2 | 0.81 | 149 |
| 5 | 242 | 7:10 | 30 % | 340 | 4.0 | 0.39 | 5.4 | 86 | 7.7 | 0.90 | 140 |
| 6 | 256 | 7:26 | 28 % | 420 | 4.8 | 0.46 | 4.8 | 90 | 6.8 | 1.14 | 143 |
| 7 | 315 | 8:52 | 22 % | 522 | 5.0 | 0.44 | 4.9 | 99 | 6.4 | 1.24 | 141 |
| 8 | 129 | 3:34 | 20 % | 584 | 5.1 | 0.50 | 5.7 | 43 | 4.0 | 0.33 | 138 |

### Hunter

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:34 | 42 % | 34 | 1.0 | 0.18 | 3.3 | 42 | 7.4 | 0.23 | 131 |
| 2 | 141 | 5:46 | 33 % | 76 | 1.0 | 0.38 | 3.0 | 51 | 8.1 | 0.52 | 152 |
| 3 | 180 | 6:36 | 27 % | 109 | 2.0 | 0.25 | 5.6 | 72 | 8.5 | 0.65 | 155 |
| 4 | 192 | 6:37 | 25 % | 176 | 3.0 | 0.22 | 6.6 | 71 | 7.6 | 0.65 | 143 |
| 5 | 252 | 7:08 | 25 % | 220 | 4.0 | 0.10 | 8.8 | 84 | 7.7 | 1.04 | 142 |
| 6 | 272 | 7:43 | 23 % | 277 | 4.8 | 0.23 | 9.8 | 87 | 6.2 | 0.92 | 145 |
| 7 | 335 | 8:49 | 21 % | 363 | 5.0 | 0.06 | 11.2 | 101 | 6.6 | 1.27 | 153 |
| 8 | 130 | 3:28 | 21 % | 406 | 5.1 | 0.31 | 11.6 | 43 | 3.3 | 0.46 | 148 |

### Mystic

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:20 | 35 % | 54 | 1.0 | 0.25 | 2.7 | 44 | 7.6 | 0.25 | 136 |
| 2 | 145 | 6:23 | 33 % | 103 | 1.0 | 0.17 | 3.3 | 51 | 8.4 | 0.43 | 153 |
| 3 | 189 | 6:45 | 29 % | 140 | 1.9 | 0.14 | 5.7 | 67 | 8.7 | 0.55 | 145 |
| 4 | 193 | 6:28 | 31 % | 220 | 2.9 | 0.15 | 6.5 | 67 | 7.0 | 0.65 | 149 |
| 5 | 256 | 7:47 | 30 % | 274 | 3.9 | 0.18 | 7.5 | 80 | 7.3 | 0.96 | 141 |
| 6 | 283 | 8:04 | 24 % | 375 | 4.8 | 0.16 | 7.4 | 90 | 6.1 | 1.38 | 146 |
| 7 | 331 | 9:48 | 24 % | 499 | 5.0 | 0.11 | 8.6 | 95 | 6.3 | 1.33 | 151 |
| 8 | 127 | 3:37 | 21 % | 578 | 5.1 | 0.32 | 10.0 | 41 | 3.6 | 0.47 | 132 |

Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).

## 3. Time to kill (average skill)

Hits to kill, median, per enemy kind and depth. A Blade combo is ~3.2 swings per second, a Hunter ~2.5 arrows, a Mystic ~2.6 bolts plus bursts. "Elite" = named elites, "keybearer" = the key elite.

### Blade

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.3 s) | 4.0 (1.9 s) | 6.0 (2.2 s) | 4.0 (1.9 s) | 7.0 (3.3 s) |
| 2 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.3 s) | 4.0 (2.1 s) | 6.0 (2.1 s) | 8.0 (2.9 s) | 6.0 (3.3 s) |
| 3 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 4.0 (1.8 s) | 5.0 (1.6 s) | 6.0 (3.3 s) | 5.0 (2.8 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (1.4 s) | 4.0 (1.4 s) | 4.0 (2.2 s) | 4.0 (2.0 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (1.1 s) | 4.0 (1.3 s) | 6.0 (2.2 s) | 4.0 (2.1 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (0.9 s) | 4.0 (1.1 s) | 4.0 (2.2 s) | 4.0 (1.8 s) |
| 7 | 1.0 (0.0 s) | 1.0 (0.0 s) | 1.0 (0.0 s) | 3.0 (0.8 s) | 3.0 (1.1 s) | 6.5 (2.3 s) | 4.0 (2.0 s) |
| 8 | 1.0 (0.0 s) | 1.0 (0.0 s) | 1.0 (0.0 s) | 2.0 (0.7 s) | 3.0 (0.9 s) | 4.5 (1.8 s) | 4.0 (1.8 s) |

### Hunter

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.0 s) | 3.0 (0.6 s) | 2.0 (0.3 s) | 5.0 (1.5 s) | 8.0 (2.8 s) | 6.0 (1.6 s) | 9.0 (3.3 s) |
| 2 | 2.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 5.0 (0.9 s) | 8.0 (1.8 s) | 9.0 (2.1 s) | 8.0 (2.0 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.4 s) | 2.0 (0.0 s) | 4.0 (0.7 s) | 7.0 (1.6 s) | 9.0 (2.4 s) | 7.0 (1.6 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (0.5 s) | 6.0 (1.2 s) | 10.0 (2.4 s) | 6.5 (1.4 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 3.0 (0.5 s) | 6.0 (1.2 s) | 7.0 (1.6 s) | 6.0 (1.4 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 3.0 (0.3 s) | 5.0 (1.0 s) | 8.0 (2.1 s) | 5.0 (1.1 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 3.0 (0.3 s) | 5.0 (0.9 s) | 6.0 (1.2 s) | 5.0 (1.1 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 2.0 (0.2 s) | 4.0 (0.8 s) | 7.0 (1.4 s) | 5.0 (0.9 s) |

### Mystic

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.0 s) | 3.0 (0.8 s) | 2.0 (0.4 s) | 2.0 (0.4 s) | 7.0 (2.4 s) | 6.5 (1.9 s) | 8.0 (2.5 s) |
| 2 | 2.0 (0.0 s) | 3.0 (0.8 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 8.0 (2.4 s) | 9.0 (2.9 s) | 9.0 (2.8 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 2.0 (0.2 s) | 6.0 (1.9 s) | 8.0 (2.8 s) | 7.0 (1.8 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 6.0 (1.6 s) | 7.0 (2.8 s) | 6.0 (1.6 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.4 s) | 6.0 (2.4 s) | 7.0 (1.8 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.4 s) | 6.5 (2.1 s) | 6.0 (1.9 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 6.0 (1.9 s) | 5.0 (1.4 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 8.0 (2.5 s) | 5.0 (1.4 s) |

Seconds are counted from the first hit to the kill, so one hit is 0 s.

## 4. Character levels against the XP curve

Design intent (data.js, ADR 0024): levels 2-5 on Normal (2 in depth 3, 5 in depth 6), 6 in the first third of Nightmare, 7 in its second third, 8 around the middle of Judgement (only once every named elite so far has fallen). This table covers Normal; see the ascend section for the rest.

| Path | Route | Level 2 (depth · time · share) | Level 3 | Level 4 | Level 5 | Level 6 | Level 7 | Level 8 | XP at the end |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | thorough | D3.0 · 13:01 · 97 % | D4.0 · 19:59 · 97 % | D5.0 · 28:07 · 97 % | D6.0 · 36:46 · 97 % | D8.0 · 87:45 · 10 % | never | never | 22590 |
| Blade | rush | D4.0 · 12:13 · 100 % | D5.0 · 18:30 · 100 % | D7.0 · 25:30 · 100 % | D8.0 · 33:23 · 40 % | never | never | never | 12586 |
| Hunter | thorough | D3.0 · 13:33 · 87 % | D4.0 · 20:38 · 87 % | D5.0 · 29:13 · 87 % | D6.0 · 37:39 · 85 % | D8.0 · 102:24 · 7 % | never | never | 22051 |
| Hunter | rush | D4.0 · 13:02 · 87 % | D5.0 · 18:53 · 77 % | D6.0 · 26:41 · 73 % | D8.0 · 33:35 · 40 % | never | never | never | 12755 |
| Mystic | thorough | D3.0 · 13:45 · 88 % | D4.0 · 21:16 · 82 % | D5.0 · 29:42 · 75 % | D6.0 · 41:14 · 72 % | D8.0 · 77:06 · 8 % | never | never | 21780 |
| Mystic | rush | D4.0 · 12:52 · 90 % | D5.0 · 18:49 · 73 % | D6.0 · 26:53 · 63 % | D7.0 · 33:60 · 50 % | never | never | never | 12965 |

XP at the end of each depth (mean, thorough; XP stops counting at level 8). The table asks for 2600 / 5000 / 8500 / 13000 / 25000 / 32000 / 57000.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 695 | 1868 | 3994 | 6382 | 9907 | 13981 | 19935 | 22739 |
| Hunter | 636 | 1834 | 3918 | 6311 | 9780 | 14057 | 19846 | 22764 |
| Mystic | 707 | 1846 | 3861 | 6228 | 9823 | 14271 | 20111 | 23171 |

XP the kills of each depth are worth, ignoring the level cap (mean, thorough), and the running total. This is the yardstick for a new XP table.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 695 (695) | 1163 (1858) | 2024 (3882) | 2388 (6270) | 3525 (9794) | 4054 (13848) | 5781 (19629) | 2799 (22428) |
| Hunter | 636 (636) | 1134 (1770) | 1965 (3735) | 2394 (6129) | 3469 (9598) | 4249 (13847) | 5568 (19415) | 2797 (22213) |
| Mystic | 707 (707) | 1134 (1841) | 1869 (3710) | 2257 (5967) | 3467 (9435) | 4222 (13657) | 5542 (19199) | 2661 (21860) |

## 5. Loot, dust and the Altar of Chance (average skill)

| Path | Picks up | Items/run | Chests/run | Dust/run | Grand offerings | Legendary gems | Seraphic gems | First Seraphic | Forged/run |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | all | 557 | 188 | 12966 | 52.8 | 8.7 | 1.3 | D7.0 | 5.7 |
| Blade | upgrades | 544 | 189 | 8397 | 36.0 | 5.4 | 0.8 | D7.0 | 5.7 |
| Hunter | all | 561 | 188 | 13380 | 54.5 | 7.8 | 1.1 | D7.0 | 5.9 |
| Hunter | upgrades | 555 | 188 | 8775 | 36.6 | 6.7 | 0.7 | D7.0 | 6.6 |
| Mystic | all | 562 | 188 | 13338 | 54.6 | 9.2 | 1.4 | D7.0 | 6.5 |
| Mystic | upgrades | 558 | 188 | 7569 | 31.9 | 5.2 | 0.4 | D7.0 | 6.8 |

"all" sells every item that is no upgrade at the Altar of Sacrifice; "upgrades" only picks up upgrades and gems (the old gear it replaces is still sold). The simulated player always stakes the Grand offering (260 dust).

Gems that drop in the dungeon per depth (all paths):

| Depth | Chipped | Flawless | Perfect | Seraphic | Legendary |
|---|---:|---:|---:|---:|---:|
| 1 | 17.2 | 0.0 | 0.0 | 0.0 | 0.00 |
| 2 | 18.1 | 1.8 | 0.0 | 0.0 | 0.00 |
| 3 | 8.7 | 19.4 | 0.0 | 0.0 | 0.00 |
| 4 | 8.2 | 19.3 | 0.0 | 0.0 | 0.00 |
| 5 | 10.1 | 22.7 | 0.0 | 0.0 | 0.00 |
| 6 | 9.0 | 22.9 | 3.1 | 0.0 | 0.00 |
| 7 | 0.0 | 11.9 | 26.8 | 0.0 | 0.00 |
| 8 | 0.0 | 5.0 | 12.0 | 0.0 | 0.00 |

## 6. The Archon (damage race)

| Path | Skill | Archon life (both forms) | Sheet DPS | Seconds of pure damage | Thorough | Level | Max life |
|---|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 7800 | 661 | 11.8 | 100 % | 5.0 | 219 |
| Blade | average | 7800 | 662 | 11.8 | 100 % | 5.1 | 215 |
| Blade | expert | 7800 | 690 | 11.3 | 100 % | 5.1 | 232 |
| Hunter | novice | 7800 | 482 | 16.2 | 100 % | 5.0 | 177 |
| Hunter | average | 7800 | 501 | 15.6 | 100 % | 5.1 | 190 |
| Hunter | expert | 7800 | 521 | 15.0 | 100 % | 5.1 | 190 |
| Mystic | novice | 7800 | 647 | 12.0 | 100 % | 5.3 | 170 |
| Mystic | average | 7800 | 671 | 11.6 | 100 % | 5.1 | 157 |
| Mystic | expert | 7800 | 648 | 12.0 | 100 % | 5.1 | 157 |

Seconds of pure damage = life of both forms / sheet DPS: the floor of the fight's length before phases, the shield, the Gaze and dodging stretch it.

## 7. Ascending: Normal → Nightmare → Judgement with the same hero

| Path | Skill | Chains | Clear Normal | Clear Nightmare | Clear Judgement | Death on NM (median depth) | Death on Judgement | Archon s (NM) | Archon s (Judgement) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | average | 20 | 70 % | 70 % | 70 % | – | – | 13.3 | 10.7 |
| Hunter | expert | 20 | 95 % | 95 % | 95 % | – | – | 18.1 | 12.0 |
| Mystic | average | 20 | 55 % | 45 % | 35 % | D6.0 | D5.5 | 10.4 | 9.1 |
| Mystic | expert | 20 | 85 % | 80 % | 80 % | D7.0 | – | 10.7 | 9.2 |
| Blade | average | 20 | 95 % | 95 % | 95 % | – | – | 13.1 | 13.7 |
| Blade | expert | 20 | 100 % | 100 % | 100 % | – | – | 12.8 | 11.8 |

