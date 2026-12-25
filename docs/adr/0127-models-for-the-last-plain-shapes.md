# ADR 0127: Generated models for the last plain shapes

- Status: accepted
- Date: 2026-12-25

## Context

Chris saw in the boss tests that the Lullaby Nurse's cradles were still made of boxes and spheres. A look over the whole
game found the same in 19 more places: other boss props, the town's furniture, the pillars, the locked gate, the snare
trap, the elites' crown and the hands in the last fight.

## Decision

- 20 models from the usual pipeline (`tools/models/README.md`, picture then Tripo mesh, 512 px texture):
  `boss_*` (cradle, candles, grave, mound, pod, quench, angel_lantern), `prop_*` (lantern, gate, trap, crown, hand,
  mushrooms), `pillar_cellar`, `pillar_hell` and `town_*` (fountain, altar, campfire, tree, lamp).
- Looks only: hit radii, life bars, telegraphs, collision and timing are unchanged. What a fight must tell the player
  (the cradle's pink ring and its beat before it hatches, the pod's glow, flames) stays a separate moving part over the model.
- Boss props load with their boss (`fetchBossProps`, `js/uniquefx.js`), everything else with the shared models. The plain
  shapes stay as the fallback; a boss prop swaps itself for its model when that arrives (`dressed`).
- One mesh, moving parts: the snare trap is cut into its bed and two jaws in the browser (`trapParts`, `js/trap.js`).
- One gate model for every depth, stretched to one tile; in heaven it is painted gold.
- Glow comes from the model's own bright pixels (`GLOWS` in `js/assets.js`), so there is no second texture to ship.

## Left alone on purpose

The Rootwife's Sap-hearts (Chris' own design), arrows, light shafts, portals, and the textured crates, barrels, stairs and
tree trunks.

## Consequences

- About 255 Higgsfield credits. A new prop needs a model name, a fallback shape and a line in `GLOWS` if it shines.
- The gate's middle tile used to turn its bars across the opening when the mouth is three tiles wide; it now lines up.
- `tools/regress/prop-models.mjs` checks that every prop shows its model.
