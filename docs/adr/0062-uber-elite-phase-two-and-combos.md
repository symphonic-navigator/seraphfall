# 0062: Uber Elites enrage at half life and follow up every attack

- Status: accepted (Chris, 2026-12-20)
- Context: Depth Trials, fights #218 and #226 (depth 2, Hunter with the best gear of depth 1)

## Context

Chris found the depth-2 Uber Elites "far too easy" even with raised multipliers. The fight logs show why:
the Uber Elite (812 life) dies in 11-12 s and lands one hit out of five attacks. Every attack has a single ~1 s
tell, and the Hunter's roll is back every 0.92 s, so one roll answers each attack. More damage per hit changes
nothing while it does not hit; turning everything to 11 would also hit the rest of the game.

## Decision

Two mechanics for Uber Elites only (keybearer and crowned guardian), chosen by Chris:

1. **Phase 2** (`ELITES.uber.enrage`): below `at` (50 %) of its life the Uber Elite enrages once: `speed` x1.3,
   attack cooldown x0.7, wind-up x0.85, its ring turns red, a toast and a roar. While enraged it repeats its
   opener (ADR 0059 elite openers: charge lane or salvo cone) every `reopen` (6) seconds.
2. **Combos** (`ELITES.uber.combo`): whenever one of its attacks or openers ends (its wind-up or gap move
   finishes), a red circle (`r` 2 m) appears under the hero and bursts after `tell` (0.5 s) for `dmg` (80 %) of its
   hit. The tell is shorter than the roll's cooldown: after rolling out of the main attack the hero has to walk
   out of the follow-up.

Both are on as shipped (`on: 1`) and are Lab experiment knobs. Depth Trials switch them per tier and depth (p2 / co
toggles) and add two multipliers for Uber Elites only (`ud` / `uh`, on top of the elite knobs).

## Consequences

- Uber fights last longer in phase 2 and ask for movement, not only one roll per tell.
- Fight logs record `Enraged (phase 2)` and `Follow-up` attacks.
- Named elites are unchanged; if they also feel too weak, space-denying affixes are the next step.

## Addendum: bolt stream (2026-12-20, after fight #278)

In #278 a shade Uber Elite (Dunmoor) started 17 attacks and landed 2. The Hunter's roll cooldown with three
topazes was 0.4 s against 0.3 s of i-frames, and a shade's single bolt (5.8 m/s) is beaten by one roll or by
simply walking. So a bolt-casting Uber Elite (shade or caster) now follows each bolt with a **bolt stream**
(`ELITES.uber.stream`): `extra` (2) more bolts, `gap` (0.3 s) apart, `speed` x1.6, homing 1.5 rad/s, `dmg` 70 %.
The bolts alternate between leading the hero's movement and aiming at where they stand. The stream outlasts one
roll's i-frames, so it takes moving as well as rolling. Shipped `on: 0` until Chris approves it; Depth Trials
switch it per depth (`bs`, on by default in trials). Fight logs record `Bolt stream` attacks.
Chris approved it for Normal depth 3 after fight #347 (the shade Uber now landed 8 hits for 232 damage; hero down to
50 of 145): a depth's shipped tuning turns it on with `bs: 1` in `DEPTH_TUNE`, `stream.on` stays 0 elsewhere.
