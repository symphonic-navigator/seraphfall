# 0030: Pooled ghost afterimages with shared materials

Date: 2026-12-19 · Status: accepted

## Context

Chris saw the frame rate collapse whenever a ghost (Pale Dryad, Wraith, Shadow, Void Angel or a Blinking elite) was
zooming around. The glide (ADR of PR #9, `js/glide.js`) left an afterimage every 35 ms by cloning the whole body:
for a rigged ghost that is `SkeletonUtils.clone` of a ~40k-triangle skinned mesh with a fresh `Skeleton`, plus a new
`MeshBasicMaterial` per afterimage. Measured in Playwright (three ghosts gliding, SwiftShader):

- every fresh skeleton got its own bone texture on the GPU, and nothing ever freed it: textures grew by ~8 per glide
  (52 → 193 in ~100 s of game time);
- disposing the last afterimage material released the shared shader program, so three.js deleted and recompiled it
  on the next glide (a compile hitch per glide on real drivers);
- median JavaScript time per frame rose from ~17 ms to ~60 ms and kept climbing.

## Decision

- Afterimages are pooled per body kind (rig name; procedural bodies by their body object in a `WeakMap`). A pooled
  clone keeps its skeleton for good; reuse only copies the source pose onto its bones (by index, same template).
- Materials are shared and never disposed: one `MeshBasicMaterial` per (colour, opacity step), 8 steps for the fade.
- At most 24 live afterimages per body kind; past that a veil frame is skipped.
- Anything riding a bone (crowns, caster orbs, halos) and outline hulls stay hidden in afterimages.

## Consequences

- Same test after the change: textures flat (~49–52), no program churn, median frame JS ~12 ms.
- The fade is stepped (8 levels) instead of continuous; at 0.32 s life this is not visible.
- Pools hold a few clones per ghost kind for the session (bounded, no growth).
