# ADR 0149: Judgement after Chris' first playthrough

- Status: accepted, 2026-12-28. Chris: "spielbar" (playable)
- Continues ADR 0093, 0140 and 0147

## Context

Chris played Judgement's depths 1 to 8 and the final fight in one go, as Depth Trials with the Ranger: the "Planned hero" on
depth 1, carried on to depth 7, and the "Planned hero" again on depth 8. No death.

| Depth | Trash s/kill (bot) | Named elites s (bot) | Uber Elites s (bot) | Lowest life |
|---|---|---|---|---|
| 1 | 1.12 (0.89) | 11, 9, 32, 8 (13.8) | 21, 33 (24.7) | 22 % |
| 2 | 0.81 (0.81) | 7, 10, 6, 9 (14.2) | 22, 18 (22.9) | 43 % |
| 3 | 0.60 (0.78) | 17, 11, 5, 34, 7, 14 (15.7) | 38, 18 (27.5) | 39 % |
| 4 | 0.65 (0.75) | 19, 19, 17, 15, 4, 35 (13.7) | 19.5, shade 29 (25.8, shade 31) | 30 % |
| 5 | 0.72 with Brood (0.74) | mean 8.6 (11.9) | 22.5, 16 (24.8) | 53 % |
| 6 | 0.68 (0.75) | mean 8.6 (13.5) | 14, 12 (24.8) | 54 % |
| 7 | 0.76 with Brood (0.67) | mean 13.9 (15.0) | 18, 38 (24.5) | 52 % |
| 8 | 0.79 (0.61) | mean 13.7 (17.0) | 43 with Stoneskin (26.5) | 51 % |

The fallen Archon fell after 43 s (lowest life 59 %) and Seraphfall after 70 s (44 %), both on the first try and almost as on
Nightmare (35 s and 60 %, 61 s and 42 %). The hero had 434 life there, 360 on the rest of the depth.

Named shades with Stoneskin stood out: 32, 34, 31 and 35 s on depths 1, 3 and 4. Shades resist 60 % of physical damage by
nature, and Stoneskin took them to the cap of 75 %, so arrows did 25 % instead of 40 %. On depth 7 one took 18 s, but 65 hits,
where three shades without Stoneskin took 40 to 47.

## Decision

- **Stoneskin gives a shade 65 % physical resistance**, not 75 %, on every depth and difficulty. Arrows do 1.4 times as much to
  it as before: 35 s become about 25 s by calculation. Brutes got the same kind of exception in ADR 0093.
- **`DEPTH_TUNE[2]` and `ARCHON_TUNE[2]` stay as they are.** More life for depth 6's Uber Elites (`uh` 0.67 to 0.77) was
  proposed and dropped: on depth 7 they did not fall as fast, and the two on depth 6 were both warriors.

## Consequences

- Named shades with Stoneskin also fall sooner on Normal and Nightmare. Nobody has replayed them yet.
- Four of the twelve Unique bosses were met once each on Judgement and all fell on the first try (41 to 66 s, lowest life 51 to
  70 %). One fight each is too few for new values.
- `tools/runlog/watch.mjs` names the longest picture stall instead of calling all of them short.
- Test: `node tools/regress/stoneskin.mjs`.
