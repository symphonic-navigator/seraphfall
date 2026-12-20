# Regression checks

Small headless Playwright scripts for bugs that came out of playtests. Each serves the repo itself and exits non-zero on failure.

```sh
node tools/regress/fuse-cap.mjs   # Mother Wenna's Fuse tab vs the tier cap (ADR 0042)
node tools/regress/caster-escape.mjs  # casters glide away when targeted (ADR 0049)
```

Playwright comes from `tools/lab` (`pnpm install` there) or a global install (`NODE_PATH=$(npm root -g)`).
