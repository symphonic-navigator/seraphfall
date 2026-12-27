# ADR 0139: Shade Uber Elites have half the life on Nightmare

- Status: accepted by Chris on 2026-12-27, depth 5 replayed the same day
- Continues ADR 0131

## Context

Chris died on Nightmare depth 5 to a shade Uber Elite that still had 20 % of its life after 51 s; another one took 34 s on
depth 4. The plan was about 23 s. Shades resist 60 % of physical damage, so arrows need 2.5 times as long. Two gaps hid it:

- The Lab fights behind the Nightmare values only used warriors and brutes. That fits the keybearer, but the guardian of
  the stairs hall can be any type.
- `sh`, the life factor for shades, leaves Uber Elites out on purpose.

## Decision

`DEPTH_TUNE[1]` gets `us: 0.50` on all eight depths: the life of Uber Elites that are shades. Damage stays. Normal has no
`us` and does not change: Chris has approved its depths.

`tools/curve/nightmare.mjs check 12 4,5 uber-shade` measures one type of Uber Elite.

## Consequences

Lab bot, 12 fights each, reference hero, seconds per shade Uber Elite (won):

| Nightmare depth | Before | After |
| --- | --- | --- |
| 1 | 65.8 (10) | 35.2 (12) |
| 4 | 53.3 (10) | 27.3 (12) |
| 5 | 55.0 (10) | 30.3 (12) |
| 8 | 51.1 (11) | 27.6 (12) |

A brute takes 27 s on depths 4 and 5, a warrior 18 to 20 s, a caster 22 to 25 s. On Normal depth 8 a shade takes 52 s.

## After the replay

Chris cleared depth 5 with the *Planned hero* (lowest life 46 %, "ziemlich gut") and asked for about 5 % less life on the
last foe. The shade guardian fell in 12.5 s, the brute keybearer took 34.6 s. `uh` acts on both, so depth 5 goes from
0.70 to 0.665.

Depth 6 (carried on from depth 5, Ironhide the whole way) was "etwas zäh": 1.57 s per kill, two brute Uber Elites of 43 and
44 s. Ironhide gives every foe 30 % more life; without it that is 1.21 s, less than the 1.31 s of depth 5. So trash stays,
and `uh` goes from 0.70 to 0.665 like on depth 5.

Ironhide itself now gives 15 % more life on Nightmare instead of 30 % (`IRONHIDE` in `js/modifiers.js`, one value per
difficulty), decided by Chris the same evening. Its loot bonus stays, and so do 30 % on Normal and Judgement.

Depth 8 followed: 0.85 s per kill, the Archon 35 s (lowest life 60 %), Seraphfall 61 s (42 %), with the 25 % more life a
thorough hero gives it. Chris wants the last fight about 5 % more dangerous: `ARCHON_TUNE` damage on Nightmare goes from 2.3
to 2.415, its life stays.
