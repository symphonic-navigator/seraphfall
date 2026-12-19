# Damage sources and the semi-AFK test (2026-12-19)

Balance sim, 200 runs per batch, on master a418213 (no safe distance, enemy damage slope 0.30; character levels still capped at 4, PR 55 not merged). New in this run: damage taken split by source, the biggest single hit, and a `SKILLS.afk` profile (holds attack, never dodges, kites or blocks, heals late).

## Findings

- **Semi-AFK does not carry the ranged heroes:** reach the Archon Hunter 5 %, Mystic 1 % (average 79 % / 61 %). **The Blade still does: 42 %** (average 98 %). The Blade is the only path a half-asleep player can finish. The sim has no facing and likely overrates the Blade (Chris found the Warrior hard in play), so verify by play before nerfing.
- **Ranged enemy damage barely matters:** bolts and volleys are 1–10 % of all damage taken. Casters die in 1–2 hits (0 s TTK) before they shoot much. The threats are brute slams (Blade 31 %), gap closers (Hunter/Mystic ~50 %) and Volatile bursts (18–28 %, the top killer of experts).
- **Mystic is a glass cannon:** median biggest hit 48 % of max life, p90 74 %. Deaths there are spikes, not attrition; Judgement clear after ascending 27 % (average) vs Blade 97 %.
- **Normal foes die in 1–2 hits at every depth**, elites in ~2 s, the Archon in 12–16 s of pure damage. Rooms are short bursts; most of the challenge comes from elites and affixes.

## Experiment: casters with 55 life instead of 31

Average / afk reach the Archon: Blade 97 / 33 %, Hunter 80 / 4 %, Mystic 67 / 1 %. Ranged share of damage taken: Blade 9 → 18 %, Hunter 1 → 4 %, Mystic 2 → 5 %. Tougher casters make ranged pressure real mostly for the Blade, which is the path that needs it.

## Full report


Generated 2026-12-19 17:25 UTC from 3402 simulated runs (24 batches) by `tools/balance`. The game code in `js/` ran unchanged; only who fights whom and the player's dodging and aim are modelled (assumptions in `tools/balance/engine.mjs`, `SKILLS`).

## 1. Survival: who dies where

| Path | Skill | Runs | Reach the Archon | † D1 | † D2 | † D3 | † D4 | † D5 | † D6 | † D7 | † D8 | Run time | Killed by |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 200 | 58 % | 14 % | 10 % | 6 % | 1 % | 4 % | 5 % | 3 % | · | 55:29 | elite 45 %, brute 24 % |
| Blade | average | 200 | 98 % | 1 % | 1 % | · | · | · | · | 1 % | · | 54:03 | searing 75 %, volatile elite 25 % |
| Blade | expert | 200 | 100 % | · | · | · | · | · | · | · | · | 56:22 | – |
| Blade | afk | 200 | 42 % | 19 % | 16 % | 7 % | 5 % | 6 % | 4 % | 3 % | 1 % | 52:43 | elite 44 %, brute 27 % |
| Hunter | novice | 200 | 21 % | 56 % | 5 % | 6 % | 4 % | 2 % | 4 % | 2 % | · | 61:51 | elite 40 %, brute 37 % |
| Hunter | average | 200 | 79 % | 6 % | 2 % | 1 % | 3 % | 4 % | 3 % | 4 % | · | 56:17 | elite 51 %, searing 16 % |
| Hunter | expert | 200 | 97 % | 1 % | · | 1 % | · | · | 1 % | 1 % | · | 73:44 | elite 83 %, leap 17 % |
| Hunter | afk | 200 | 5 % | 72 % | 6 % | 7 % | 2 % | 3 % | 4 % | 2 % | 1 % | 96:26 | brute 48 %, elite 36 % |
| Mystic | novice | 200 | 6 % | 22 % | 21 % | 22 % | 5 % | 9 % | 7 % | 6 % | 3 % | 80:48 | elite 62 %, brute 23 % |
| Mystic | average | 200 | 61 % | 4 % | 3 % | 6 % | 3 % | 8 % | 7 % | 5 % | 4 % | 59:23 | elite 57 %, volatile elite 19 % |
| Mystic | expert | 200 | 92 % | · | · | 2 % | 1 % | 2 % | 2 % | 2 % | 1 % | 62:02 | elite 50 %, volatile elite 44 % |
| Mystic | afk | 200 | 1 % | 29 % | 31 % | 26 % | 4 % | 4 % | 5 % | 2 % | · | 90:32 | elite 47 %, brute 35 % |

"Reach the Archon" = cleared depths 1–8 up to the boss door. *afk* = semi-AFK: holds attack, never dodges or kites, heals late (`SKILLS.afk`). † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).

## 2. Depth by depth (average skill, thorough)

### Blade

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:08 | 33 % | 68 | 2.0 | 0.37 | 3.5 | 45 | 7.4 | 0.23 | 135 |
| 2 | 146 | 5:43 | 32 % | 144 | 2.0 | 0.39 | 4.1 | 55 | 8.1 | 0.39 | 147 |
| 3 | 183 | 6:15 | 30 % | 202 | 3.0 | 0.40 | 4.6 | 67 | 8.3 | 0.51 | 148 |
| 4 | 197 | 6:36 | 29 % | 258 | 3.0 | 0.50 | 4.5 | 70 | 7.3 | 0.78 | 147 |
| 5 | 242 | 7:18 | 29 % | 331 | 3.9 | 0.37 | 5.7 | 84 | 7.6 | 0.97 | 147 |
| 6 | 260 | 7:53 | 27 % | 413 | 4.0 | 0.39 | 4.7 | 92 | 6.9 | 1.07 | 145 |
| 7 | 311 | 9:29 | 22 % | 489 | 4.0 | 0.40 | 5.4 | 102 | 6.4 | 1.26 | 147 |
| 8 | 131 | 3:36 | 21 % | 589 | 4.0 | 0.53 | 6.0 | 44 | 3.9 | 0.39 | 133 |

### Hunter

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:40 | 41 % | 34 | 1.9 | 0.23 | 3.6 | 43 | 7.4 | 0.28 | 136 |
| 2 | 144 | 5:51 | 33 % | 81 | 2.0 | 0.34 | 3.0 | 54 | 8.4 | 0.50 | 146 |
| 3 | 180 | 6:29 | 28 % | 117 | 3.0 | 0.23 | 6.3 | 68 | 8.5 | 0.63 | 142 |
| 4 | 198 | 6:37 | 25 % | 170 | 3.0 | 0.29 | 7.2 | 70 | 7.1 | 0.79 | 144 |
| 5 | 247 | 7:27 | 26 % | 209 | 3.8 | 0.19 | 8.7 | 85 | 7.1 | 0.97 | 146 |
| 6 | 265 | 7:56 | 23 % | 268 | 4.0 | 0.21 | 9.1 | 90 | 6.4 | 1.11 | 143 |
| 7 | 318 | 9:11 | 20 % | 343 | 4.0 | 0.18 | 10.3 | 97 | 5.9 | 1.18 | 142 |
| 8 | 129 | 3:32 | 19 % | 407 | 4.0 | 0.27 | 11.0 | 43 | 3.8 | 0.43 | 135 |

### Mystic

| Depth | Enemies | Time | Fighting | Sheet DPS | Level out | Low HP p10 | Dmg taken/s | Items | Class ups | Forged | Dry p90 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 101 | 5:16 | 35 % | 54 | 2.0 | 0.23 | 2.6 | 44 | 7.7 | 0.23 | 137 |
| 2 | 145 | 6:02 | 32 % | 113 | 2.0 | 0.20 | 2.7 | 53 | 8.3 | 0.53 | 145 |
| 3 | 180 | 6:37 | 31 % | 163 | 2.9 | 0.12 | 5.7 | 64 | 8.4 | 0.61 | 145 |
| 4 | 201 | 6:38 | 31 % | 234 | 3.0 | 0.20 | 6.1 | 71 | 7.4 | 0.87 | 146 |
| 5 | 250 | 7:26 | 30 % | 290 | 3.8 | 0.12 | 7.8 | 82 | 6.8 | 0.95 | 143 |
| 6 | 260 | 7:40 | 27 % | 387 | 4.0 | 0.09 | 8.1 | 86 | 6.4 | 1.18 | 151 |
| 7 | 317 | 9:01 | 25 % | 482 | 4.0 | 0.12 | 9.1 | 98 | 5.9 | 1.42 | 151 |
| 8 | 129 | 3:36 | 24 % | 554 | 4.0 | 0.19 | 10.1 | 41 | 3.7 | 0.47 | 144 |

Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).
## 2b. Where the damage comes from

| Path | Skill | Dmg taken/s | Melee | Slam | Gap | Ranged | Shade | Aura | Burst | Biggest hit (med) | Biggest hit p90 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 9.3 | 23 % | 37 % | · | 9 % | 13 % | 3 % | 15 % | 31 % | 45 % |
| Blade | average | 5.4 | 20 % | 31 % | · | 9 % | 14 % | 4 % | 22 % | 28 % | 43 % |
| Blade | expert | 2.2 | 18 % | 20 % | · | 10 % | 18 % | 5 % | 28 % | 21 % | 33 % |
| Blade | afk | 10.5 | 19 % | 41 % | · | 7 % | 12 % | 3 % | 18 % | 31 % | 46 % |
| Hunter | novice | 11.0 | 13 % | 25 % | 31 % | 2 % | 6 % | 2 % | 20 % | 40 % | 59 % |
| Hunter | average | 7.9 | 7 % | 14 % | 49 % | 1 % | 5 % | 2 % | 22 % | 40 % | 62 % |
| Hunter | expert | 3.9 | 5 % | 6 % | 53 % | 1 % | 7 % | 2 % | 26 % | 36 % | 53 % |
| Hunter | afk | 11.5 | 15 % | 33 % | 23 % | 3 % | 6 % | 2 % | 17 % | 39 % | 56 % |
| Mystic | novice | 8.7 | 16 % | 32 % | 25 % | 4 % | 2 % | 3 % | 18 % | 50 % | 73 % |
| Mystic | average | 7.1 | 8 % | 15 % | 48 % | 2 % | 1 % | 3 % | 24 % | 48 % | 74 % |
| Mystic | expert | 3.6 | 6 % | 6 % | 56 % | 1 % | 1 % | 3 % | 27 % | 43 % | 65 % |
| Mystic | afk | 8.8 | 18 % | 39 % | 17 % | 4 % | 2 % | 3 % | 18 % | 48 % | 65 % |

Share of all damage taken (all depths, fighting time) by attack kind: melee swings, brute slams, gap closers (leaps and dashes that land), ranged bolts and volleys, shades, burning (Searing) auras and bursts (Volatile). Biggest hit = the largest single hit in a depth as a share of max life.

## 3. Time to kill (average skill)

Hits to kill, median, per enemy kind and depth. A Blade combo is ~3.2 swings per second, a Hunter ~2.5 arrows, a Mystic ~2.6 bolts plus bursts. "Elite" = named elites, "keybearer" = the key elite.

### Blade

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.0 (0.0 s) | 2.0 (0.5 s) | 2.0 (0.3 s) | 4.0 (1.8 s) | 5.0 (2.2 s) | 4.0 (1.7 s) | 6.0 (2.9 s) |
| 2 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.3 s) | 4.0 (1.8 s) | 5.0 (1.8 s) | 7.0 (3.0 s) | 6.0 (2.6 s) |
| 3 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (1.4 s) | 5.0 (1.4 s) | 6.5 (2.7 s) | 5.0 (2.2 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (1.4 s) | 5.0 (1.4 s) | 7.0 (2.6 s) | 5.0 (2.1 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (1.3 s) | 4.0 (1.4 s) | 4.5 (2.2 s) | 5.0 (2.4 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 1.0 (0.0 s) | 3.0 (1.1 s) | 4.0 (1.1 s) | 5.0 (2.1 s) | 4.0 (2.0 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.2 s) | 1.0 (0.0 s) | 3.0 (0.9 s) | 4.0 (1.1 s) | 4.0 (1.9 s) | 4.0 (1.9 s) |
| 8 | 1.0 (0.0 s) | 1.0 (0.0 s) | 1.0 (0.0 s) | 3.0 (0.8 s) | 3.0 (0.9 s) | 4.0 (1.8 s) | 4.0 (1.8 s) |

### Hunter

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2.0 (0.0 s) | 3.0 (0.7 s) | 2.0 (0.4 s) | 6.0 (1.6 s) | 8.0 (3.1 s) | 6.0 (1.8 s) | 9.0 (3.8 s) |
| 2 | 2.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 5.0 (0.9 s) | 8.0 (1.8 s) | 11.0 (2.8 s) | 9.0 (2.2 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.4 s) | 2.0 (0.0 s) | 4.0 (0.7 s) | 7.0 (1.6 s) | 10.0 (2.7 s) | 7.0 (1.8 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (0.5 s) | 6.0 (1.4 s) | 8.0 (2.3 s) | 6.0 (1.4 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.0 s) | 4.0 (0.5 s) | 6.0 (1.3 s) | 7.0 (2.0 s) | 7.0 (1.6 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.0 s) | 3.0 (0.3 s) | 5.0 (1.1 s) | 7.0 (1.8 s) | 6.0 (1.3 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 3.0 (0.3 s) | 5.0 (0.9 s) | 6.0 (1.4 s) | 6.0 (1.2 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.0 s) | 1.0 (0.0 s) | 2.0 (0.3 s) | 5.0 (0.9 s) | 6.0 (1.4 s) | 5.0 (1.0 s) |

### Mystic

| Depth | swarmer | warrior | caster | shade | brute | keybearer | elite |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.0 (0.0 s) | 3.0 (0.8 s) | 2.0 (0.4 s) | 2.0 (0.3 s) | 7.0 (2.2 s) | 6.0 (1.6 s) | 8.0 (2.4 s) |
| 2 | 1.0 (0.0 s) | 3.0 (0.7 s) | 2.0 (0.3 s) | 2.0 (0.3 s) | 7.0 (2.0 s) | 10.0 (2.8 s) | 8.0 (2.4 s) |
| 3 | 1.0 (0.0 s) | 3.0 (0.5 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 6.0 (1.8 s) | 12.0 (3.1 s) | 7.0 (1.9 s) |
| 4 | 1.0 (0.0 s) | 2.0 (0.4 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.6 s) | 7.0 (2.0 s) | 6.0 (1.8 s) |
| 5 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.4 s) | 9.0 (2.5 s) | 6.0 (1.8 s) |
| 6 | 1.0 (0.0 s) | 2.0 (0.3 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 5.0 (1.3 s) | 7.0 (2.1 s) | 6.0 (1.6 s) |
| 7 | 1.0 (0.0 s) | 2.0 (0.2 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 4.0 (1.3 s) | 9.0 (2.5 s) | 6.0 (1.6 s) |
| 8 | 1.0 (0.0 s) | 2.0 (0.1 s) | 2.0 (0.1 s) | 1.0 (0.0 s) | 4.0 (1.1 s) | 7.0 (2.1 s) | 5.0 (1.5 s) |

Seconds are counted from the first hit to the kill, so one hit is 0 s.

## 4. Character levels against the XP curve

Design intent (data.js, since the threat shift): level 2 during depth 1, level 3 around depth 3, level 4 late in depth 5 (and only once every named elite so far has fallen).

| Path | Route | Level 2 (depth · time · share) | Level 3 | Level 4 | XP at the end |
|---|---:|---:|---:|---:|---:|
| Blade | thorough | D1.0 · 3:30 · 100 % | D3.0 · 14:01 · 99 % | D5.0 · 30:31 · 99 % | 9415 |
| Blade | rush | D2.0 · 4:18 · 98 % | D4.0 · 13:36 · 96 % | never | 13183 |
| Hunter | thorough | D1.0 · 4:02 · 95 % | D3.0 · 14:50 · 92 % | D5.0 · 31:19 · 86 % | 9337 |
| Hunter | rush | D2.0 · 4:43 · 91 % | D4.0 · 14:03 · 83 % | never | 12919 |
| Mystic | thorough | D1.0 · 3:37 · 96 % | D3.0 · 14:44 · 88 % | D5.0 · 31:53 · 75 % | 9223 |
| Mystic | rush | D2.0 · 4:17 · 98 % | D4.0 · 13:56 · 86 % | never | 12562 |

XP at the end of each depth (mean, thorough; XP stops counting at level 4). The table asks for 550 / 1800 / 3900.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 696 | 1882 | 3883 | 6284 | 9368 | 9851 | 9851 | 9839 |
| Hunter | 672 | 1875 | 3869 | 6291 | 9415 | 9929 | 9931 | 9923 |
| Mystic | 682 | 1870 | 3813 | 6340 | 9410 | 9858 | 9877 | 9860 |

XP the kills of each depth are worth, ignoring the level cap (mean, thorough), and the running total. This is the yardstick for a new XP table.

| Path | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | 696 (696) | 1178 (1873) | 1912 (3785) | 2402 (6187) | 3471 (9658) | 4280 (13938) | 5491 (19429) | 2810 (22239) |
| Hunter | 672 (672) | 1166 (1838) | 1900 (3738) | 2409 (6147) | 3518 (9664) | 4197 (13862) | 5432 (19294) | 2781 (22075) |
| Mystic | 682 (682) | 1161 (1843) | 1844 (3687) | 2421 (6108) | 3403 (9511) | 3962 (13473) | 5337 (18810) | 2696 (21506) |

## 5. Loot, dust and the Altar of Chance (average skill)

| Path | Picks up | Items/run | Chests/run | Dust/run | Grand offerings | Legendary gems | Seraphic gems | First Seraphic | Forged/run |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blade | all | 559 | 189 | 13312 | 54.3 | 8.6 | 1.1 | D7.0 | 5.6 |
| Blade | upgrades | 559 | 188 | 8370 | 35.2 | 5.5 | 0.7 | D7.0 | 5.8 |
| Hunter | all | 561 | 189 | 12936 | 53.0 | 8.1 | 1.1 | D7.0 | 6.0 |
| Hunter | upgrades | 560 | 189 | 8126 | 34.5 | 5.4 | 0.8 | D7.0 | 6.0 |
| Mystic | all | 562 | 189 | 13558 | 55.3 | 8.8 | 1.4 | D7.0 | 6.5 |
| Mystic | upgrades | 567 | 189 | 8563 | 36.1 | 6.0 | 0.8 | D7.0 | 6.7 |

"all" sells every item that is no upgrade at the Altar of Sacrifice; "upgrades" only picks up upgrades and gems (the old gear it replaces is still sold). The simulated player always stakes the Grand offering (260 dust).

Gems that drop in the dungeon per depth (all paths):

| Depth | Chipped | Flawless | Perfect | Seraphic | Legendary |
|---|---:|---:|---:|---:|---:|
| 1 | 17.3 | 0.0 | 0.0 | 0.0 | 0.00 |
| 2 | 19.8 | 1.7 | 0.0 | 0.0 | 0.00 |
| 3 | 7.8 | 18.4 | 0.0 | 0.0 | 0.00 |
| 4 | 8.1 | 19.5 | 0.0 | 0.0 | 0.00 |
| 5 | 9.9 | 23.0 | 0.0 | 0.0 | 0.00 |
| 6 | 9.3 | 22.9 | 3.1 | 0.0 | 0.00 |
| 7 | 0.0 | 11.9 | 27.4 | 0.0 | 0.00 |
| 8 | 0.0 | 5.0 | 12.2 | 0.0 | 0.00 |

## 6. The Archon (damage race)

| Path | Skill | Archon life (both forms) | Sheet DPS | Seconds of pure damage | Thorough | Level | Max life |
|---|---:|---:|---:|---:|---:|---:|---:|
| Blade | novice | 7800 | 641 | 12.2 | 100 % | 4.0 | 245 |
| Blade | average | 7800 | 657 | 11.9 | 100 % | 4.0 | 232 |
| Blade | expert | 7800 | 627 | 12.4 | 100 % | 4.0 | 232 |
| Hunter | novice | 7800 | 486 | 16.1 | 100 % | 4.0 | 190 |
| Hunter | average | 7800 | 465 | 16.8 | 100 % | 4.0 | 190 |
| Hunter | expert | 7800 | 484 | 16.1 | 100 % | 4.0 | 190 |
| Mystic | novice | 7800 | 617 | 12.6 | 100 % | 4.0 | 170 |
| Mystic | average | 7800 | 622 | 12.6 | 100 % | 4.0 | 157 |
| Mystic | expert | 7800 | 631 | 12.4 | 100 % | 4.0 | 157 |

Seconds of pure damage = life of both forms / sheet DPS: the floor of the fight's length before phases, the shield, the Gaze and dodging stretch it.

## 7. Ascending: Normal → Nightmare → Judgement with the same hero

| Path | Skill | Chains | Clear Normal | Clear Nightmare | Clear Judgement | Death on NM (median depth) | Death on Judgement | Archon s (NM) | Archon s (Judgement) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hunter | average | 67 | 79 % | 75 % | 67 % | D7.0 | D5.0 | 15.8 | 11.4 |
| Hunter | expert | 67 | 99 % | 94 % | 90 % | D7.0 | D6.0 | 13.5 | 11.7 |
| Mystic | average | 67 | 55 % | 36 % | 27 % | D6.0 | D7.0 | 12.1 | 10.3 |
| Mystic | expert | 67 | 85 % | 75 % | 66 % | D7.0 | D7.0 | 11.2 | 10.1 |
| Blade | average | 67 | 99 % | 97 % | 97 % | D7.0 | – | 13.7 | 12.4 |
| Blade | expert | 67 | 100 % | 100 % | 100 % | – | – | 13.9 | 12.8 |

