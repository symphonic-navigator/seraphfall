# 0015 Eight character levels

Date: 2026-12-19 · Status: accepted

## Context

Since the threat shift (ADR 0009) the hero topped out at level 4, late in depth 5, and only if every named elite
had fallen. In his ~82 minute Hunter run Chris had the XP for level 5 long before the end, and the second half of
the run had no growth left. Chris asked to carry the system up to level 8 so that a thorough hero reaches it
around the middle of hell (depth 5 or 6).

## Decision

- `MAX_CHAR_LEVEL = 8`, `XP_TABLE = [0, 550, 1700, 3300, 5300, 7300, 9300, 11500]` (data.js). Built against the kill
  XP per depth from the balance simulator (report section 4): a thorough hero gets level 2 in depth 1, then about
  one level per depth, levels 6 and 7 in depth 5 and level 8 early in depth 6 (sim: D6, ~37 min, all paths).
  Rush routes reach level 7 in depth 7.
- Levels 5 to 8 are ordinary levels: the same one choice of life, path damage or capacity. Something special for
  level 5 (exceptional and path-specific, not a flat percentage) is an idea for later, kept in Kumbu² Ideas.
- The thoroughness gate moves with the cap: it always holds back the **top** level (now 8), not level 4. Code
  and texts read `MAX_CHAR_LEVEL` instead of a literal 4.
- The Archon is now tuned for a level-7 hero; with three extra picks the sim burned it down about 10 % faster
  (Mystic up to 20 %), so `BOSS.hp` goes from 3900 to 4300. That brings the seconds of pure damage back to
  roughly where they were (Blade ~13, Hunter ~18, Mystic ~12).

## Consequences

- Heaven (depths 7 and 8) has no character growth left for a thorough hero; gear, gems and the special level-5
  idea have to carry it. Rush heroes still level there.
- Fleetfoot stacks multiplicatively (0.85^n), so a Hunter who takes it on all seven level-ups rolls about
  three times as often. Watch it in play; cap it if it breaks the game.
- Survival rose a little for novices (sim: Blade 52 → 77 %, Mystic 25 → 42 % reach the Archon); average and
  expert heroes are unchanged at 92–100 %. Snapshot: `tools/balance/reports/2026-12-19-eight-levels.md`.
