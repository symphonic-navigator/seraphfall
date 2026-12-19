# No safe distance: before and after (2026-12-19)

Balance sim, 200 runs per batch, on master + PR 55 (eight character levels), with the Blade's block and parry modelled (`SKILLS.block`, `SKILLS.perfect`). "Off" = gap closers and volleys switched off, "On" = this change (ADR 0021).

## Off

### 1. Survival: who dies where

| Path | Skill | Runs | Reach the Archon | † D1 | † D2 | † D3 | † D4 | † D5 | † D6 | † D7 | † D8 | Run time | Killed by |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 200 | 81 % | 11 % | 6 % | 2 % | 1 % | · | · | 1 % | · | 84:38 | elite 61 %, searing 24 % |
| Blade | average | 200 | 99 % | 1 % | 1 % | · | · | · | · | · | · | 92:42 | elite 50 %, volatile omen 50 % |
| Blade | expert | 200 | 100 % | · | · | · | · | · | · | · | · | 86:57 | – |
| Hunter | novice | 200 | 44 % | 48 % | 6 % | 1 % | · | 1 % | 1 % | · | · | 79:11 | elite 47 %, brute 32 % |
| Hunter | average | 200 | 93 % | 7 % | 1 % | · | · | · | · | · | · | 90:33 | elite 53 %, searing 27 % |
| Hunter | expert | 200 | 100 % | · | · | · | · | · | · | · | · | 80:05 | – |
| Mystic | novice | 200 | 50 % | 13 % | 18 % | 4 % | 5 % | 5 % | 4 % | 3 % | 1 % | 69:53 | elite 63 %, volatile elite 14 % |
| Mystic | average | 200 | 95 % | 1 % | · | 1 % | 1 % | 1 % | · | 3 % | · | 65:27 | volatile elite 90 %, elite 10 % |
| Mystic | expert | 200 | 100 % | · | 1 % | · | · | · | · | · | · | 74:24 | volatile elite 100 % |

"Reach the Archon" = cleared depths 1–8 up to the boss door. † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).

### 2. Depth by depth (average skill, thorough)

### Blade

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:08 | 33 % | 68 | 2.0 | 0.42 | 3.4 | 45 | 7.4 | 0.21 | 135 |
| 2 | 144 | 5:43 | 32 % | 145 | 2.9 | 0.45 | 3.6 | 54 | 8.1 | 0.40 | 144 |
| 3 | 182 | 6:23 | 29 % | 201 | 4.0 | 0.49 | 3.9 | 68 | 8.3 | 0.67 | 147 |
| 4 | 196 | 6:38 | 27 % | 268 | 5.0 | 0.57 | 3.3 | 71 | 7.4 | 0.79 | 144 |
| 5 | 246 | 7:19 | 25 % | 358 | 6.7 | 0.57 | 4.1 | 85 | 7.6 | 0.88 | 142 |
| 6 | 251 | 8:12 | 22 % | 449 | 8.0 | 0.60 | 3.6 | 88 | 6.7 | 1.13 | 146 |
| 7 | 311 | 24:14 | 16 % | 550 | 8.0 | 0.60 | 3.8 | 104 | 6.5 | 1.31 | 142 |
| 8 | 130 | 16:59 | 16 % | 628 | 8.0 | 0.66 | 3.9 | 44 | 3.8 | 0.38 | 132 |

### Hunter

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:36 | 40 % | 34 | 1.9 | 0.31 | 3.0 | 43 | 7.4 | 0.28 | 139 |
| 2 | 143 | 5:47 | 34 % | 81 | 3.0 | 0.42 | 2.2 | 53 | 8.5 | 0.50 | 144 |
| 3 | 184 | 6:26 | 31 % | 115 | 4.0 | 0.51 | 1.9 | 67 | 8.6 | 0.55 | 146 |
| 4 | 198 | 6:44 | 27 % | 166 | 5.1 | 0.55 | 1.6 | 70 | 7.2 | 0.89 | 145 |
| 5 | 245 | 7:32 | 27 % | 226 | 6.8 | 0.54 | 2.0 | 86 | 7.5 | 1.03 | 151 |
| 6 | 264 | 8:12 | 24 % | 295 | 8.0 | 0.56 | 1.3 | 91 | 6.2 | 1.18 | 144 |
| 7 | 312 | 13:50 | 18 % | 388 | 8.0 | 0.47 | 1.4 | 103 | 6.3 | 1.45 | 149 |
| 8 | 130 | 14:42 | 18 % | 454 | 8.0 | 0.52 | 1.8 | 43 | 3.8 | 0.46 | 135 |

### Mystic

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:14 | 35 % | 54 | 2.0 | 0.25 | 2.0 | 45 | 7.8 | 0.22 | 135 |
| 2 | 145 | 6:14 | 32 % | 113 | 3.0 | 0.21 | 2.0 | 54 | 8.4 | 0.51 | 147 |
| 3 | 183 | 6:55 | 31 % | 159 | 4.0 | 0.35 | 2.0 | 66 | 8.9 | 0.69 | 150 |
| 4 | 195 | 6:55 | 30 % | 252 | 5.0 | 0.35 | 1.6 | 69 | 7.3 | 0.83 | 148 |
| 5 | 252 | 7:48 | 27 % | 349 | 6.7 | 0.36 | 2.0 | 83 | 7.4 | 1.08 | 151 |
| 6 | 262 | 8:13 | 26 % | 447 | 8.0 | 0.37 | 1.8 | 90 | 6.4 | 1.40 | 150 |
| 7 | 320 | 9:31 | 27 % | 585 | 8.0 | 0.35 | 1.9 | 103 | 6.2 | 1.45 | 149 |
| 8 | 130 | 3:39 | 27 % | 660 | 8.0 | 0.42 | 2.4 | 43 | 3.8 | 0.54 | 138 |

Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).


## On

### 1. Survival: who dies where

| Path | Skill | Runs | Reach the Archon | † D1 | † D2 | † D3 | † D4 | † D5 | † D6 | † D7 | † D8 | Run time | Killed by |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 200 | 78 % | 14 % | 6 % | 1 % | 1 % | · | 1 % | · | · | 84:14 | elite 43 %, searing 32 % |
| Blade | average | 200 | 99 % | 1 % | 1 % | · | · | · | · | · | · | 97:36 | elite 50 %, volatile omen 50 % |
| Blade | expert | 200 | 100 % | · | · | · | · | · | · | · | · | 80:06 | – |
| Hunter | novice | 200 | 41 % | 46 % | 6 % | 2 % | 2 % | 2 % | · | 3 % | · | 82:20 | elite 44 %, brute 40 % |
| Hunter | average | 200 | 92 % | 6 % | 1 % | 1 % | · | 1 % | 1 % | · | · | 89:27 | elite 44 %, searing 25 % |
| Hunter | expert | 200 | 100 % | · | 1 % | · | · | · | · | · | · | 85:29 | elite 100 % |
| Mystic | novice | 200 | 43 % | 10 % | 16 % | 7 % | 7 % | 6 % | 5 % | 6 % | 2 % | 72:27 | elite 60 %, brute 18 % |
| Mystic | average | 200 | 93 % | 2 % | 1 % | 1 % | 1 % | 1 % | 1 % | 2 % | · | 66:26 | elite 64 %, volatile elite 21 % |
| Mystic | expert | 200 | 100 % | · | · | · | · | · | · | · | · | 65:06 | – |

"Reach the Archon" = cleared depths 1–8 up to the boss door. † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).

### 2. Depth by depth (average skill, thorough)

### Blade

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:08 | 33 % | 68 | 2.0 | 0.40 | 3.3 | 45 | 7.3 | 0.21 | 136 |
| 2 | 144 | 5:45 | 32 % | 142 | 3.0 | 0.42 | 3.6 | 53 | 8.3 | 0.42 | 146 |
| 3 | 183 | 6:27 | 30 % | 202 | 4.0 | 0.53 | 3.8 | 70 | 8.4 | 0.64 | 144 |
| 4 | 197 | 6:31 | 27 % | 272 | 5.1 | 0.60 | 3.4 | 69 | 7.0 | 0.78 | 145 |
| 5 | 252 | 7:14 | 25 % | 362 | 6.8 | 0.57 | 4.2 | 85 | 7.6 | 0.91 | 144 |
| 6 | 259 | 9:00 | 21 % | 450 | 8.0 | 0.59 | 3.9 | 89 | 6.7 | 1.06 | 142 |
| 7 | 309 | 16:00 | 17 % | 552 | 8.0 | 0.59 | 4.4 | 99 | 6.3 | 1.25 | 145 |
| 8 | 130 | 17:03 | 16 % | 615 | 8.0 | 0.64 | 4.2 | 44 | 4.2 | 0.37 | 131 |

### Hunter

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:39 | 41 % | 34 | 1.9 | 0.27 | 3.2 | 44 | 7.4 | 0.33 | 141 |
| 2 | 144 | 5:43 | 33 % | 80 | 3.0 | 0.35 | 2.8 | 54 | 8.4 | 0.52 | 149 |
| 3 | 184 | 6:16 | 28 % | 117 | 4.0 | 0.36 | 6.3 | 66 | 8.4 | 0.56 | 151 |
| 4 | 196 | 6:25 | 25 % | 163 | 5.0 | 0.36 | 6.0 | 69 | 7.1 | 0.75 | 145 |
| 5 | 247 | 7:17 | 24 % | 233 | 6.7 | 0.38 | 7.8 | 84 | 7.5 | 0.77 | 146 |
| 6 | 265 | 7:56 | 21 % | 299 | 8.0 | 0.37 | 8.6 | 89 | 6.3 | 1.11 | 145 |
| 7 | 311 | 12:44 | 17 % | 392 | 8.0 | 0.39 | 8.7 | 99 | 6.1 | 1.33 | 140 |
| 8 | 130 | 3:50 | 17 % | 436 | 8.0 | 0.47 | 9.6 | 44 | 3.8 | 0.39 | 130 |

### Mystic

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:17 | 35 % | 54 | 2.0 | 0.28 | 2.5 | 44 | 7.6 | 0.24 | 136 |
| 2 | 144 | 6:10 | 32 % | 117 | 3.0 | 0.22 | 2.6 | 54 | 8.8 | 0.47 | 144 |
| 3 | 178 | 6:39 | 29 % | 164 | 4.0 | 0.25 | 5.2 | 68 | 8.6 | 0.65 | 143 |
| 4 | 199 | 6:50 | 27 % | 245 | 5.1 | 0.22 | 5.2 | 69 | 7.2 | 0.85 | 145 |
| 5 | 247 | 7:47 | 24 % | 342 | 6.8 | 0.27 | 6.4 | 87 | 7.3 | 0.94 | 148 |
| 6 | 268 | 8:16 | 23 % | 441 | 8.0 | 0.23 | 6.9 | 92 | 6.1 | 1.31 | 147 |
| 7 | 318 | 8:38 | 25 % | 580 | 8.0 | 0.20 | 7.3 | 99 | 6.1 | 1.51 | 146 |
| 8 | 129 | 3:33 | 24 % | 648 | 8.0 | 0.39 | 8.8 | 43 | 3.6 | 0.44 | 132 |

Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).

