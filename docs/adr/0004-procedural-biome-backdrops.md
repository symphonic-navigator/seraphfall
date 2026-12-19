# ADR 0004: Animated biome backdrops are procedural shaders

- Status: accepted
- Date: 2026-12-19

## Context

Wherever a level has no geometry, the player looked into a flat colour (or, in hell, a flat red plane). Chris wanted
an animated backdrop per biome: a lively night sky with stars for the cellars, a heaven sky that clearly says
"heaven", and for hell an abyss of glowing ash with rising sparks, lava veins pulsing far below and, now and then,
huge shadows of chains or fallen angel wings drifting through (horror-leaning).

Options were generated images or video (Higgsfield), a skybox, or a procedural shader.

## Decision

1. One fragment shader (`js/backdrop.js`) draws all three skies, picked by `G.biome`. It is rendered every frame into
   a screen-sized half-float render target, which is the scene's `background`. No assets, no network cost.
2. Layers move with the camera at different speeds (parallax 0.1–0.9 of the floor's speed), measured in the
   camera's screen plane from the map centre, so the void reads as depth below the level.
3. Game state drives the sky instead of setting colours: heaven reads `G._corrK` (corrupted violet with blinking red
   eyes on the wheels of light, cleansed gold), the boss darkness `G._bossDark`, the Darkness omen `G.skyDim`.
   Bleed depths mix in the next biome (embers rise into depth 2, light falls into depth 6). The town uses a calm night sky.
4. Hell's giant shadows are timed in JavaScript (one every 9–20 s, 17–24 s to drift through) and passed to the shader
   as position, angle, kind and fade, so they can follow parallax and fade smoothly.
5. The backdrop owns the fog colour so far geometry fades into the sky.
6. The old hell lava plane and heaven's cloud spheres are gone; the backdrop replaces them.

## Consequences

- The skies are endlessly animated and cost no generation credits, but the look is limited to what noise, stars and
  signed-distance shapes can do. Painted elements (for example a hand-drawn wing) could later be added as textures
  sampled by the same shader.
- The shader costs one full-screen pass per frame. `BACKDROP.scale` lowers the target size on weak GPUs.
- Tuning lives in `BACKDROP`; `__dbg.sky('chain' | 'wing')` summons a hell shadow at once.
