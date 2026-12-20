# 0067 Difficulty curve for depths 4-8 from the approved depths 1-3

Date: 2026-12-21 · Status: accepted for testing (Chris tests the shipped values; he approves or retunes per depth)

## Context

Chris approved Normal depths 1-3 in the Depth Trials (ADR 0059, `DEPTH_TUNE` in `js/trialmul.js`). For depths 4-8 he
asked (2026-12-20) for a curve built on those three, with these design goals, Hunter only:

- **Trash dies faster with every depth**, so hell brings the Rambo feeling back.
- **An elite fight lasts about as long** as on depths 1-3.
- Assume a **fairly good gem set**: from the gems that actually drop, the player makes about 80 % of the fusion
  decisions right. Gem tiers already get costlier through the Rule of Three.
- Later the same evening: put the values straight into the game for testing, rather a bit harder than too easy.

## Decision

`tools/curve/` derives the curve in three steps.

1. **Gem model** (`gemset.py`). Monte Carlo over 20,000 Normal runs: per-depth gem drops and item dust measured by
   the balance simulator (`tools/balance`, Hunter, average skill, 400 runs, `drops.json`), five colours at random.
   The player keeps the gear simulator's colours (sapphire bow, topaz quiver, ruby armor), sacrifices the rest,
   fuses three into one up to the altar's cap and gambles surplus dust. Every keep / sacrifice / fuse call is
   right with p = 0.8. Result (`TRIAL.gems` in `js/trial.js`): Flawless gems on depths 2-3, Perfect from depth 4-5,
   Seraphic in depth 8. **The altar cap binds, not the drops**: an 80 % player and a perfect one end up within half a
   tier of each other from depth 5 on.
2. **Damage** (analytic). Hits-to-die = the hero's effective life (gear sheet, that gem set) over the foes' damage
   (`enemyDmgMul × nd`) stays at depth 3's value for normal foes and at the depth 1-3 mean for elites. So a hit
   hurts as much as on depth 3; deeper depths get dangerous through more foes, not harder single hits.
3. **Life** (measured). The Balancing Lab bot (average skill) fights each depth's hall pack (rolled like
   `spawnEnemiesForLevel`, pack size × `pk`), a named elite with the depth's affix count and an Uber Elite, 40
   seeds each; `nh`, `eh`, `uh` are scaled until
   - trash: seconds per kill fall 13 % per depth from depth 3 (`--decay 0.87`),
   - named elite and Uber Elite: the depth 1-3 mean fight time.

   Pack size rises by hand: 1.3, 1.35, 1.4, 1.45, 1.5 on depths 4-8.

The fitted values are kept as `DEPTH_CURVE` (trial panel: *Curve proposal*). `DEPTH_TUNE` ships them 5 % harder in
life and damage (`finish.mjs --harder 1.05`), per Chris' "rather a bit harder". Named elites vary a lot with their
affix rolls (one seed set was off by up to 20 %), so their life is calibrated on 80 fights (the fit's seeds and a
check run on fresh ones) to the 5 %-harder target; Uber Elites keep the plain 5 % margin. A last check run on a
third seed set is in `tools/curve/check.json`. Depth Trials default sets use the 80 % gem set on Normal, and the
trial knobs now reach x10 (elite life is above x6 on depth 8).

## Why the numbers are big

Untuned, the hero outgrows the foes: gear-sheet DPS rises about 12× from depth 1 to 8, foe life (`enemyHpMul`) about
3×. With the 80 % gem set the bot killed trash in 0.4-0.65 s per foe on depths 4-8 (1.1-1.4 s on 1-3) and named
elites in under 4 s. Depth 4 is the big step: the altar lets the player fuse Perfect gems from depth 3 on.

## Consequences

- Normal runs play depths 4-8 much harder than before; Chris tests them and retunes per depth in the Depth Trials.
- The bot is a yardstick for time, not for danger: it takes almost no damage from trash at any depth. Danger is
  set by the hits-to-die rule and Chris' playtests.
- Rerun after big balance changes: `uv run tools/curve/gemset.py`, `node tools/curve/baseline.mjs 40`,
  `node tools/curve/sheets.mjs`, `node tools/curve/fit.mjs`, `node tools/curve/finish.mjs`,
  `python3 tools/curve/apply_ui.py`. See `tools/curve/README.md`.
- Nightmare and Judgement are not covered; the same method applies with their gem caps.
