# Difficulty curve

Derives the Normal depth tuning for depths 4-8 from the approved depths 1-3 (`docs/adr/0067-difficulty-curve.md`).
Hunter only. Needs Node 22+, Playwright (preinstalled or `pnpm install` in `tools/lab`) and uv.

```sh
# 1. drops and dust per depth from the balance simulator -> drops.json (see ADR for the one-liner)
cd tools/balance && node --import ./register.mjs sim.mjs --path bow --skill average --runs 400 --out out/bow-avg.json
# 2. which gems an 80 % player carries into each depth -> gemset-0.8.json (TRIAL.gems in js/trial.js)
uv run tools/curve/gemset.py --precision 0.8 --out tools/curve/gemset-0.8.json
# 3. fight times of every depth with its current tuning, and the hero's gear sheets
node tools/curve/baseline.mjs 40 && node tools/curve/sheets.mjs
# 4. fit depths 4-8 (damage analytic, life by Lab bot fights) -> fit.json
node tools/curve/fit.mjs --seeds 40 --iters 5 --decay 0.87
# 5. curve.json (raw + shipped x --harder), then a check run of depths 1-8 -> check.json
node tools/curve/finish.mjs --harder 1.05
# 6. write DEPTH_TUNE / DEPTH_CURVE / TRIAL.gems into js/
python3 tools/curve/apply_ui.py
```

Files: `page.mjs` (opens the game headless in Lab mode), `pool.mjs` (four pages in parallel), `harness.js` (in-page:
hall pack, named elite and Uber Elite fights per depth, the trial default hero), `gemset.py` (gem economy model),
`gemset9.py` (the same for all nine sockets and five colours: when is tier IV everywhere reachable?).
`blowtable.mjs <depth>:<life>:<armor> ...` prints what every foe attack costs a hero on several depths side by side (no browser).

## Unique bosses (ADR 0088)

On Normal the bot wears the depth's reference set (`bossSet` in `js/trial.js`); `--gear good` is the good set (depth 2 only,
narrow it with `--only sexton,rootwife,moth`), `--gear start` the older, weaker set.
`--skill novice` tells sets apart; the average bot wins nearly every fight.

```sh
node tools/curve/uniques.mjs --seeds 24 --by            # time, wins, life lost and what took it, per boss
node tools/curve/uniques.mjs --tier 1 --only bell,abbot # Nightmare (2: Judgement); --skill, --path sword|magic
(cd tools/balance && node --import ./register.mjs ../curve/bossgear.mjs --runs 250) # what a Hunter wears half way down
node tools/curve/uniques-fit.mjs --only herald          # life and damage multipliers that hit the target
```

## Nightmare (ADR 0131)

```sh
(cd tools/balance && node --import ./register.mjs sim.mjs --tiers 2)     # drops on Nightmare -> tools/curve/drops-nightmare.json
uv run tools/curve/gemset_nm.py                    # tier V gems worn on arrival at each depth
node tools/curve/nightmare.mjs sheets|fit          # the reference heroes; the multipliers (js/trialmul.js DEPTH_TUNE[1])
node tools/curve/nightmare.mjs check 12 1,4,8      # bot fights: seconds per trash kill, elites, Uber Elites
node tools/curve/nightmare.mjs fresh 12            # a new hero on Nightmare depth 1, with and without finds
node tools/curve/nightmare.mjs archon|uniques      # the bosses; seraphfall.mjs --tier 1 for the Archon's second form
node tools/curve/nightmare.mjs hero <character.json> 1,2
```
