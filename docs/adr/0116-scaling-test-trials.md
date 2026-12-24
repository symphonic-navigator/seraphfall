# ADR 0116: Four Depth Trials to test automatic scaling

- Status: accepted for testing
- Date: 2026-12-22

## Context

Normal has tuned values per depth (`DEPTH_TUNE`), Nightmare and Judgement only have the flat factors of `DIFFICULTIES`.
The Lab bot shows the difficulty collapsing on the way up: a named elite lasts 20 s on Normal depth 8 and 3 to 5 s
on the Nightmare and Judgement depths measured. Chris asked whether the harder difficulties could scale by a formula
instead of sixteen hand-tuned depths, and agreed (2026-12-22) to try it in four trials.

## Decision

1. **Scale to a fixed reference hero per depth**, never to the hero who plays. Better gear must stay worth finding.
2. **The formula keeps the number of hits.** Foe life is multiplied by the reference hero's damage per second against
   the anchor's, foe damage by its effective life (`gearSheet`), each corrected by what depth and difficulty add.
3. **Normal depth 8 is the anchor.** The other three are recalculated from its values when they are started, so a
   correction of the anchor carries over. Values changed by hand stay.
4. **The test is four trials** in the setup screen: Normal 8, Nightmare 1, 4 and 8. Fixed Hunter set, no omens, no gems to
   bring.
5. **Trials only.** `DEPTH_TUNE` and normal runs do not change.

## Reading the result

The same correction on all three Nightmare depths means one number per difficulty is enough. Different corrections mean the
formula is wrong.

## Limits

- The gem tiers on Nightmare are assumed, not simulated from drops.
- The Archon at the end of depth 8 and the Unique bosses are not scaled.
- Hunter only.
