# ADR 0143: Watching a balancing session while it runs

- Status: accepted, 2026-12-28 (Chris' idea)
- Continues ADR 0048 (fight recorder), 0059 (Depth Trials) and 0101 (run log)

## Context

Chris plays, then asks for an evaluation of the logs. He wants the evaluation to follow him by itself: about every ten
minutes something looks for new logs, and after each depth or group of bosses it writes up what should change.

## Decision

- `tools/runlog/watch.mjs` turns saved answers of the artifact database into one section per finished depth or boss, next to
  what the Lab bot predicted (ADR 0131, 0139, 0140, 0141). It keeps no state: `--after` is the finish of the last section
  that was already written up, so any session can take over the watch.
- A depth is finished when its trial result or its run log leg arrives. Its fights are counted back from there until the
  kills match, so tries that were broken off stay out. `--open` writes up what has no result yet: the Archon's trial
  only sends one after the credits.
- Trash is measured without the stretches in which a named foe was being shot. A foe's time runs from the first hit to its
  death, with pauses counted as 5 s at most, as in the run log.
- The ten-minute rhythm, the judgement and the end of the watch are not in the repo. They are in the Claude skill
  `balancing-watch`. It proposes changes and never applies them.

## Consequences

- The predictions are copied into `PLAN` and `BOSS_PLAN` of the tool. Whoever retunes a depth updates them there.
- Checked with the logs of 2026-12-27: it gives the numbers that were worked out by hand that evening
  (boss fights won and lowest life on Nightmare 2, Uber Elites on Nightmare 6, seconds per kill on Nightmare 7).
- `node tools/regress/watch.mjs` checks it with a small made-up session.
