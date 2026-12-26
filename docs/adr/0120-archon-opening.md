# ADR 0120: The Archon's fight opens with a staged scene

Date: 2026-12-25 · Status: accepted

## Context

The end boss woke the moment the hero stepped into the sanctum: music, a banner, the fight. Chris wants the fight staged
like a film. The order was settled on samples: first the dark and a whispered line, then the light. The other way round
the dark would have hidden the collapse of heaven.

## Decision

`js/opening.js` holds the whole scene, about 20.6 seconds on one clock (`OPENING`, every value a second of the scene):

1. **Dark (0-12 s).** The hero walks his last steps in, control and HUD go, the music dies. A heart beats, the Archon only
   watches. A voice whispers "It is older than you can even imagine, mortal." and the line stands in the middle of the
   dark as a quotation, each word as it is spoken; a light runs over it, it fades. The heart races and stops. Silence.
2. **Light (12-20.6 s).** The sky turns radiant, the halls break off from the far edge inwards, the bridges go out tile by
   tile, the golden rings fall. The camera backs away, goes once around the sanctum and ends in exactly the play view.
3. The scene hands back to `updateBoss`, which starts the fight as before: banner, omens silenced (ADR 0114), boss life.

How it fits into the game:

- `G.mode` is `opening`. Only `play` moves foes and shots or lets `damagePlayer` through, so nobody can be hurt, and no
  game timer runs (trial clock, damage taken).
- It plays in full once per browser (`seraphfall.archonOpening`). From then on one press (confirm, back or pause) skips
  it. Watched or skipped, `settle` is the only way out, so both end in the same state.
- **Loot first.** What lies in the other halls flies to the hero while the picture darkens, best finds first. With a full
  bag it lands around him in the sanctum. What he threw away himself stays behind. One message sums it up.
- **What is left.** Afterwards every tile outside the sanctum is closed, foes and chests out there are gone, `map.left`
  tells both maps and the waypoints that only the sanctum exists. Foes that followed the hero in stay and fight.
- The collapse needs no tags on the level: everything in the level group is sorted into halls by its position, instanced
  meshes instance by instance. Only the sky decor carries `userData.sky`.
- `G._radiant` (sky, fog) stays at 0.86 for the first form. The dark of Seraphfall still swallows it.
- `bossHooks.opening` (entities.js) is empty in the Lab. The boss test "Seraphfall" (`skipForm`) goes without the scene.
  `?opening=off` turns it off for tests.
- The quotation is DOM text that only changes opacity and background position, never rotation or scale (ADR 0119).

## Consequences

- A death sends the hero back to the start of the depth, so the scene comes again on every try, one press long.
- A save made during the fight still rebuilds the whole depth; the opening plays again when he enters.
- Anything new placed in heaven falls with the hall it stands in, without extra work. Decor that sets its own position in
  every frame has to add `userData.sink`, as rings and rocks do.
- The change to Seraphfall and the way back are staged in ADR 0123, which also turns the dark fully black, with two
  watching eyes.
- Test: `tools/regress/archon-opening.mjs`.
- Added 2026-12-26, because Chris heard nothing while heaven fell: `archonCollapse` is the burst of light and is over before
  most halls go. Now `heavenFall` (rubble and deep rumble) lies under the whole fall, and every hall cracks off with
  `heavenSlab1/2`, louder the closer it is. The rubble is mixed about 9 dB lower from the fourth second on and the last
  cracks play at half, so the hero's line stays clear. Skipping plays none of it.
