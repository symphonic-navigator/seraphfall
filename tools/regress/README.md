# Regression checks

Small headless Playwright scripts for bugs that came out of playtests. Each serves the repo itself and exits non-zero on failure.

```sh
node tools/regress/fuse-cap.mjs   # Mother Wenna's Fuse tab vs the tier cap (ADR 0042)
node tools/regress/roomy-levels.mjs  # hall sizes, corridor width, stairs, foes, determinism per depth (ADR 0047)
node tools/regress/fight-recorder.mjs   # dev-mode fight recorder: numbered fights saved to the database (ADR 0048)
node tools/regress/caster-escape.mjs  # casters glide away when targeted (ADR 0049)
node tools/regress/gearsim.mjs 5 3   # gear sheet + gem study for all three paths (depth-5 gear, Perfect gems), ADR 0051
node tools/regress/gem-pouch.mjs  # fixed gem pouch pages, pyramid, colour order (ADR 0050)
node tools/regress/upgrade-all.mjs  # Upgrade all (LT/U), close rules with the pet errand, HUD +N, glowing pill (ADR 0061)
node tools/regress/controls.mjs  # keyboard + mouse presets, click-to-move, right-click equip, Blade hold combo (ADR 0072)
node tools/regress/ps-glyphs.mjs  # PlayStation glyphs from the pad id, back to Xbox on an Xbox pad (ADR 0074)
```

Playwright comes from `tools/lab` (`pnpm install` there) or a global install (`NODE_PATH=$(npm root -g)`).
