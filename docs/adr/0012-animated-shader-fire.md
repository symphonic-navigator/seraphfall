# ADR 0012: Animated shader fire instead of cone flames

- Status: accepted
- Date: 2026-12-19

## Context

Every flame in the game (wall torches, lanterns, hell and heaven braziers, the town campfire, the hellfire fissures of
depth 4) was two stacked unlit cones whose height wobbled with a sine. From the game camera they read as orange
pyramids. Chris asked for fire that sits in the 3D scene but really looks like fire.

## Decision

1. **`js/fire.js`, `makeFire(r, h, kind)`**: a drop-in for the old cones. The returned group sits where the cone's centre
   was, so `userData.flame` (and with it the torch lights of ADR 0007) keeps working unchanged.
2. **A fire is a few camera-facing quads ("tongues") with one shared `ShaderMaterial`**: scrolling value-noise fbm bends
   and tears a teardrop body (round bulb at the base, tapering tongue, licks breaking off at the top); a heat ramp
   colours it deep → mid → white-hot core. Tongues stand at different 3D spots inside the fire's footprint, so the fire
   has parallax as the camera follows the hero. A soft additive halo sits behind it. Palettes: `torch`, `campfire`,
   `hell`, `gold`.
3. **No per-mesh state.** Each tongue's phase is seeded from its world position in the vertex shader; one global time
   uniform (`updateFire(t)`, called from `main.js`) animates every fire. All fires share four materials, so the number of
   programs doesn't grow with the number of torches.
4. **Fog of war**: the fire shader samples the visibility map itself (the uniforms come in through the global
   `onBeforeCompile` of `lighting.js`). Additive output is multiplied by visibility, so fires are dim in remembered
   rooms and invisible in unseen ones instead of turning into dark quads.
5. **Embers**: fires near the hero and in sight occasionally release an `ember` particle (`js/particles.js`).

## Consequences

- New fire sources should use `makeFire` (and set `userData.flame` to the group) instead of cones.
- Tuning lives in `FIRE` and `FIRE_PALETTES` in `js/fire.js`.
- The shape is procedural; a painted flipbook could replace the fragment shader later without touching call sites.
