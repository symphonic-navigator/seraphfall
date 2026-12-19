# 22. No safe distance: gap closers and volleys pressure ranged heroes

Date: 2026-12-19 · Status: accepted

## Context

Chris played a whole Normal run with the Hunter (about 82 minutes) and was never in danger of dying, while the
Warrior felt too hard. The reason was simple: nothing ever got close to a ranged hero. Melee foes walk at a
steady pace, so a Hunter or Mystic who keeps backing off and rolling denies almost every blow. The balance
simulator agreed: on average skill the Hunter and the Mystic took about 2 damage per second, the Blade 5 to 6.
Chris wants the game to always feel a little dangerous; the player should be engaged, not playing semi-AFK.

## Decision

Foes get moves that close the gap (`js/pressure.js`, tuning in `PRESSURE`):

- **Pounce** (swarmers): crouch 0.45 s, leap onto the hero, bite on landing (one normal hit).
- **Rush** (warriors, from threat 3): a war cry, then a sprint at 2.1x speed until they reach the hero.
- **Leaping slam** (brutes, from threat 5): 0.8 s wind-up, a high jump, and their normal slam where the hero stood.
- **Volley** (casters, from threat 3): every second spell is a fan of three bolts at 60 % each. Casters are a bit
  more common from threat 4 (roster weight 1.6 to 1.9).

They only fire against a hero who stays out of reach: a foe must have chased for `PATIENCE` (1.2 s) without
getting into range. Standing and fighting resets the clock, so the Blade mostly meets them on the way in, and the
pressure lands where the problem was. Every move is telegraphed with a red landing ring (pounce, leap) or a cry
and a flash (rush); the dodge roll, a wall between foe and hero, the snare trap and the Shield Charge (which
cancels a wind-up) all beat them. Airborne foes cannot be trapped and do not push other foes.

The balance simulator models the moves (`CUT`, `VOLLEY_SIDE`, `avoid.leap` in `tools/balance/engine.mjs`): they
shorten the walk in against a ranged hero, bite on landing, and take back part of what kiting denies. The sim
now also models the Blade's block and parry from ADR 0020 (`SKILLS.block`, `SKILLS.perfect`) through the real
`shieldGuard`.

## Consequences

- Ranged heroes have to keep moving and read the rings; walking backwards while holding fire no longer works.
- The Blade is barely affected, except by volleys (which its shield's 30 % frontal ranged guard softens).
- New moves reuse the existing rigs: the attack clip is stretched over wind-up and flight (`e.windupLen`), and
  the body is lifted through `e.lift`. No new models.
- Sim numbers (before and after) are in `tools/balance/reports/2026-12-19-no-safe-distance.md`.

## Amendment (2026-12-19): steeper enemy damage

The simulator showed that with eight character levels (ADR 0024) and the Blade's block (ADR 0020) every path
reached the Archon in 92-99 % of average runs and 100 % of expert runs. Chris wants the game relatively hard,
with the player engaged. He picked the moderate step: `enemyDmgMul` rises 0.30 per threat step instead of 0.24
(the Archon's damage is separate and unchanged). Sim, average skill: Blade 98 %, Hunter 82 %, Mystic 78 %.
