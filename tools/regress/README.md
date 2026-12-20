# Regression checks

Small headless Playwright scripts for bugs that came out of playtests. Each serves the repo itself and exits non-zero on failure.

```sh
node tools/regress/fuse-cap.mjs   # Mother Wenna's Fuse tab vs the tier cap (ADR 0042)
node tools/regress/gearsim.mjs 5 3   # gear sheet + gem study for all three paths (depth-5 gear, Perfect gems), ADR 0051
```

Playwright comes from `tools/lab` (`pnpm install` there) or a global install (`NODE_PATH=$(npm root -g)`).
