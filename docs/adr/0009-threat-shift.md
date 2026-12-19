# 9. Enemies fight two depths above the depth you stand on

Date: 2026-12-19 · Status: accepted

## Context

Chris started a fresh hero, jumped straight to depth 3 with the debug menu and found it far more fun than depth 1:
a level-1 hero with starting gear against depth-3 foes is tense from the first hall. The balance simulator
(ADR 0005) had already shown overkill from depth 1 and levels arriving about one depth early. He asked to
recalibrate the whole curve: depth 1 fights like the old depth 3, and every later depth climbs from there.
The biome split (cellar 1–2, hell 3–6, heaven 7–8) stays as it is.

## Decision

A depth has a **threat**, `threat(L) = L + THREAT_SHIFT` with `THREAT_SHIFT = 2` (`js/data.js`). Everything that
decides how hard foes fight reads the threat instead of the depth: `enemyHpMul`, `enemyDmgMul` (and with it the
omen bursts), the roster mix in `rollEnemyType`, enemies per hall and side chamber, the keybearer's kind, patrols,
hunting packs, and named elites' affix count and roaming elites. Everything that says where you are keeps
reading the depth: biome and its bleed, music, loot levels, gem tiers, XP per kill (`xpMul`), omens.

The run is kept coherent with two adjustments, checked with the simulator (`tools/balance/reports/2026-12-19-threat-shift.md`):

- **XP table** `[0, 550, 1800, 3900]` → `[0, 550, 3000, 9000]`. More and tougher foes give more XP in total, so
  with the old table every hero hit level 4 at depth 3–4 and the second half of the run had no growth. Now:
  level 2 during depth 1 (the first breather), level 3 around depth 3, level 4 late in depth 5.
- **Archon:** form-1 life 2600 → 3900 and all its damage ×1.18 (`BOSS.hp`, `BOSS.dmg`), so it keeps pace with
  depth 8's foes (old depth 10). Damage race for Blade and Mystic ~8 s → ~12 s, Hunter ~19 s → ~28 s.

Loot is unchanged: the loot flood the simulator found is still there and is a separate decision.

## Consequences

- Depth 1 is the wall: in the simulator an average Blade dies there in 14 % of runs, an average Mystic in 2 %.
  The Hunter, already the weakest path, died there in 56 % and reached the Archon in only 29 % of average runs,
  so Chris asked for a **Hunter buff** in the same change: path bonus +30 % → +100 % bow damage and +20 max
  life (`PLAYER.hunter`). Average runs reaching the Archon: Blade 73 %, Hunter 79 %, Mystic 86 %; experts 99–100 %.
  The Hunter's Archon race stays the longest (~23 s vs ~12 s), offset by fighting at range.
- Chris then gave the Hunter its own mechanic: the dodge roll is 1.5× as fast (150 % distance in the same
  time, `PLAYER.hunter.dodge`). The simulator models it as extra kiting (`kiteOf` in engine.mjs); it moves the
  numbers only a little (novice 9 → 13 %, average 79 %), so the damage buff stays. Its real worth is in hand feel.
- Later depths are harder but stay beatable: once the first levels are in, deaths spread thinly over depths 2–8.
- Shifting further (or back) is one constant.
- Chris (same day): the Hunter's capacity level-up no longer gives mana. *Fleetfoot* cuts the dodge roll cooldown
  by 15 % per pick (multiplying), and in exchange the Hunter's base roll cooldown is 15 % longer
  (0.8 s → 0.92 s; with 1–3 picks 0.78 / 0.66 / 0.56 s). The simulator lets the roll frequency feed the kiting
  model too; average Hunter now reaches the Archon in 88 % (Blade 73 %, Mystic 86 %).
