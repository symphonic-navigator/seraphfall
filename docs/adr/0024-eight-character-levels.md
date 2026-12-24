# 0024 Eight character levels over three runs

Date: 2026-12-19 · Status: accepted; the XP table was replaced by ADR 0098

## Context

Since the threat shift (ADR 0009) the hero topped out at level 4, late in depth 5, and only if every named elite
had fallen. In his ~82 minute Hunter run Chris had the XP for level 5 long before the end, and when he ascended
into Nightmare and Judgement there was no growth left at all. Chris asked to carry the system up to level 8,
spread over the three difficulty tiers a hero plays in a row: level 6 in the first third of Nightmare, level 7
in its second third, level 8 around the middle of Judgement.

## Decision

- `MAX_CHAR_LEVEL = 8`, `XP_TABLE = [0, 2600, 5000, 8500, 13000, 25000, 32000, 57000]` (data.js). XP carries over
  when the hero ascends. Built against the kill XP of ascending chains in the balance simulator (60-run matrix,
  Normal → Nightmare → Judgement, thorough route). Where the levels land (most common depth, all paths):

  | Level | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
  |---|---|---|---|---|---|---|---|
  | Reached | Normal D3 | Normal D4 | Normal D5 | Normal D6 | Nightmare D2–3 | Nightmare D5 | Judgement D4–5 |

- Levels 5 to 8 are ordinary levels: the same one choice of life, path damage or capacity. Something special for
  level 5 (exceptional and path-specific, not a flat percentage) is an idea for later, kept in Kumbu² Ideas.
- The thoroughness gate moves with the cap: it always holds back the **top** level (now 8, on Judgement), not
  level 4. Code and texts read `MAX_CHAR_LEVEL` instead of a literal 4.
- The Archon on Normal now meets a level-5 hero instead of level 4 (one extra pick). Its life stays at 3900: the
  sim's seconds of pure damage barely moved (Blade ~11, Hunter ~15, Mystic ~12).

## Consequences

- On Normal a hero is one level stronger at the end than before (5 instead of 4), weaker than the short-lived
  "level 8 on Normal" draft that PR #62's damage slope (0.30) was calibrated against. Sim, Normal, average
  skill, reach the Archon: Blade 97 %, Hunter 70 %, Mystic 72 % (novices 62 / 32 / 5 %). A test with slope 0.27
  only lifted the Hunter (90 %), so the slope stays at 0.30 until Chris decides.
- Fleetfoot stacks multiplicatively (0.85^n): a Hunter who takes it on all seven level-ups rolls about three times
  as often. Watch it in play.
- Snapshot: `tools/balance/reports/2026-12-19-eight-levels.md`.

## Update 2026-12-19 evening: level 2 on depth 3

Level 2 came too fast for Chris; it now arrives in depth 3 (levels 3-5 follow in depths 4, 5 and 6; 6-8 unchanged).
The first two depths are played at level 1, which costs survival there. Sim, Normal, reach the Archon (average
skill): Blade 97 %, Hunter 80 %, Mystic 62 % (novices 52 / 17 / 5 %); deaths move to depths 1-3.
