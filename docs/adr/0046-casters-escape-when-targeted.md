# ADR 0046: Casters escape when the hero targets them

- Status: accepted
- Date: 2026-12-20
- Context: ranged pressure (ADR 0022), ghost glide (shades, Blinking elites), Balancing Lab experiments (ADR 0037)

## Context

Chris (2026-12-20, voice): as a level 1 Hunter on depth 2 nothing threatens him. He shoots the casters first
(an Imp Pyromancer takes about five arrows, which is fine) and then kites the melee elite with ease. Bigger
structural fixes (role quotas per pack, fire zones) are postponed on purpose: this is our first ARPG and we keep it
simple. The simple first step: a caster can bring itself to safety when the hero targets it, with a cooldown.

## Decision

1. **Focus.** Every caster keeps a `focus` value in seconds (`tryEscape` in `js/pressure.js`, called at the top of
   the AI step). It rises by 1 per second while the hero targets it: target lock on it, or the hero attacking
   (melee swing, arrow, wand bolt or spell) with the aim within `cone` (0.2 rad) of it, in sight and within
   `reach` (15 m). A landed hit adds `hitFocus` (0.25 s). Otherwise focus drains at `forget` per second.
2. **Escape.** At `notice` (0.5 s) of focus, with no cooldown running, not in a wind-up, glide, gap move or snare,
   the caster flickers for `tell` (0.3 s) and glides `min`-`max` (4.5-7.5 m) away from the hero, reusing the
   shades' ghost glide (`startGlide`) with its landing ring as the tell, tinted in the caster's bolt colour.
   Then `cd` (6-8.5 s) until it can escape again. Focus resets on every escape.
3. **Fair landing spots.** Of 16 random candidates (first straight away from the hero, then wider) only spots
   that are free floor (`freeAt`, so no wall, pillar, lava, closed door or stair shaft), in the caster's own room
   when it stands in one, reachable in a straight line, at least `away` (6 m) and farther than now from the hero
   and **in the hero's line of sight** count. A caster never hides behind a wall. Of those it picks the farthest
   from the hero, with each fighter (non-caster foe) within `guardR` (3 m) worth `guardW` (2 m) extra: it
   retreats behind its friends. No valid spot: it tries again 0.5 s later.
4. **Who:** every caster (named and elite casters too) from depth 1 (`minThreat` 0); not the Archon.
5. **Tuning** lives in the new `ESCAPE` table, which `js/tuning.js` walks like `PRESSURE` (group "Foe moves"),
   so every number is an experiment knob. `ESCAPE.notice` x 1000 switches the escape off for comparisons.
6. **Lab:** escapes are logged (`k: 'escape'`) and counted in the fight summary and per foe. New built-in
   situation "Depth 2 casters and elite" (Chris' case) and `tools/lab/scenarios/casters.json`.
   Regression: `tools/regress/caster-escape.mjs`.

## Numbers (Lab bot, average skill, 8 seeds, escape on vs off)

| Fight | Blade | Hunter | Mystic |
| --- | --- | --- | --- |
| L1 starter vs depth 2 casters + elite | 10.9 -> 11.9 s | 10.3 -> 11.2 s | 9.8 -> 11.1 s |
| L3 vs depth 5 hell gauntlet | 14.2 -> 14.0 s | 10.8 -> 11.3 s | 9.3 -> 9.8 s |

About 2-3 escapes per fight at depth 2; clears take ~10 % longer early on, less later, where casters die in one
or two hits before focus builds. All fights still won. The bot doesn't feel the threat it would add for a human
(it hardly gets hit either way), so Chris' playtest is the real check.

## Consequences

- Focusing casters first costs a chase or a re-aim, so the other foes get more time on the hero.
- A caster comes back into its range after the escape (its normal AI), so the escape buys time, not immunity.
- Later options if this is too weak: shorter `cd`, longer glides, or the postponed structural ideas.
