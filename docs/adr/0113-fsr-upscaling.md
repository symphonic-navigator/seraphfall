# 0113: FSR 1 brings the level back to full resolution, monsters get lighter

Date: 2026-12-24. Status: accepted (Chris asked for FSR: the game gets sluggish with more than a handful of foes).
Extends ADR 0083 (adaptive resolution) and changes the frame layout of ADR 0080.

## Context

Since ADR 0083 the whole canvas shrank to as little as 60 % when the GPU missed the refresh, and the browser
stretched it back with plain bilinear filtering. That blurs the picture exactly when a fight gets busy. It also
shrank the sky around the stage, and every step reallocated the canvas with its antialiasing buffers.

FSR 1 is spatial: it needs only the finished picture. FSR 2 and later are temporal: they also need motion vectors
and depth for every pixel and a jittered camera, so skinned foes, particles, weather and lava would all have to
write motion. That is a different renderer, not a pass.

## Decision

- `js/fsr.js` ports the two FSR 1 passes to GLSL ES 3 fragment shaders: EASU (edge-adaptive upsampling, 12 taps) and
  RCAS (contrast-adaptive sharpening, 5 taps). MIT licence, text in `js/vendor/FSR1-LICENSE.txt`.
- The level is drawn into a render target of its own, 4x antialiased, sized stage x render scale. The canvas stays at
  full resolution and has no antialiasing of its own any more, because nothing but full-screen passes is drawn on it.
- Only the 16:9 stage goes through this. The backdrop around it is drawn at full resolution.
- The target is flagged `isXRRenderTarget` with sRGB colour and `RGBA8` storage. That makes three.js write
  display-encoded colour and blend it as on the canvas, so additive effects look the same, the shader programs are
  shared, and FSR gets the perceptual input it wants.
- At 100 % both passes are skipped and the picture is copied. The full-size EASU buffer is freed then.
- Sharpness follows the scale (`FSR.sharp60`, `FSR.sharp85`), so that the contrast between neighbouring pixels stays
  close to the full picture. AMD's default of 0.2 stops overshot it by about a third on our painted textures.
- The scale still comes from `js/resscale.js` with the same rules and the same floor of 60 %.
- `?up=fsr|smooth` and a debug-menu row switch between FSR and plain smoothing.
- The fight recorder's one-second snapshots carry `perf`: fps, worst frame, script ms, GPU ms, render scale, triangles
  and draw calls of the level (`perfTick` in `js/perf.js`).

## Measurements

`tools/regress/fsr.mjs`: one frozen frame, 1600x900 stage, compared with the same frame at 100 %. PSNR in dB (higher
is closer); sharpness is the contrast between neighbouring pixels relative to the full picture (1 = the same).

| scale | depth 7 smooth | depth 7 FSR | depth 5 smooth | depth 5 FSR |
|---|---|---|---|---|
| 85 % | 36.3 / 0.83 | 37.1 / 1.01 | 41.3 / 0.79 | 42.3 / 0.94 |
| 70 % | 34.7 / 0.77 | 35.6 / 0.98 | 39.2 / 0.73 | 40.1 / 0.89 |
| 60 % | 33.6 / 0.75 | 34.4 / 0.99 | 37.9 / 0.69 | 38.7 / 0.88 |

## Consequences

- FSR does not raise the frame rate by itself. The lower render scale does, and it was there before; FSR makes it look
  better and costs two passes. The GPU cost on real hardware is **not measured** (the test machine has no GPU).
- It only helps with work per pixel. Each foe on screen adds about 24k triangles to the main pass and 6k to the shadow
  passes (`tools/perf/bench.mjs` setup, depth 5), and that cost does not shrink with the resolution. Whether pixels or
  geometry limit a crowded fight has to be read from `perf` in real fight logs (see below).
- Graphics memory should fall on wide windows, since only the stage is antialiased instead of the whole canvas.
- Fine texture detail below the small picture's resolution is lost; FSR sharpens what is there, it invents nothing.

## Addendum, same day: real numbers, and monsters at 30 %

Eleven real fights on depth 8 (Radeon 780M, 75 Hz, so 13.3 ms per frame; 434 one-second samples):

| foes within 16 m | samples | fps (mean / lowest second) | GPU ms | render scale |
|---|---|---|---|---|
| 0-3 | 191 | 67 / 34 | 9.4 | 70 % |
| 8-15 | 96 | 57 / 40 | 10.6 | 66 % |
| 20 and more | 31 | 49 / 29 | 11.8 | 64 % |

- GPU time and frame time move together (correlation 0.79). A linear fit gives about 4.6 ms per million triangles of
  the main pass and no measurable gain from the lower render scale. The fit explains only half of the variation, and
  the scale itself reacts to the load, so take this as a direction, not as a price list.
- The GPU time covers our own passes. The browser's compositing of canvas and HUD comes on top and is not measured,
  which fits frames being missed from about 11 ms on.
- The script time in these first logs (`js`) was measured from the wrong starting point and says nothing. It is now
  taken inside the game loop, with `draw` as the part that hands the frame to the GPU.

So monsters now draw a second, finer stand-in in the main pass: 30 % of the triangles, simplified with texture
coordinates and normals taken into account (`LOD.foe` in `js/lod.js`). The 20 % shadow list was not good enough for
this: it ignores texture seams, and patterns on robes and skin broke up. With eight foes on depth 5 the main pass falls
from 296k to 147k triangles. It costs about 20 ms per model at load. Heroes and pets keep their full meshes.
`?lod=shadow` shows the previous state.

## Second addendum, same day: the script was the limit, foes out of sight are parked

The next 42 fights (depths 7 and 8), now with the script time measured correctly, correct the reading above.

| depth 8, 20+ foes within 16 m | before the lighter monsters | after |
|---|---|---|
| fps (mean / lowest second) | 49 / 29 | 52 / 38 |
| GPU ms | 11.8 | 11.1 |
| render scale | 64 % | 79 % |
| script ms | not known | 17-20 |

The lighter monsters mostly bought resolution. Frame time follows the script (correlation 0.99), not the GPU (0.67), and
17-20 ms of script can't fit into 13.3 ms. Fewer triangles would not help further.

Where the script time went (CPU profile of a crowded fight, draw calls stubbed out):

- **The whole depth was in every frame.** Depth 7 holds about 360 foes, 15,000 of the scene's 16,000 objects, most of
  them bones. three.js updated every matrix, and every foe's animation ran, however far away. `js/parkfoes.js` now parks
  foes that are outside the picture (with 9 m to spare for shadows) or in the dark: no matrices, no picture, no shadow
  passes, animation paused. `visible` is restored right after the render, so game code sees no difference, and a foe that
  comes back catches up on its animation first. `?park=off` shows the previous state.
- **Afterimages encoded textures.** three.js' `clone()` copies `userData` through JSON, and a flashed or ghosted mesh keeps
  its material there (`userData.mat`). Every new afterimage of a gliding wraith turned all textures of the body into PNGs
  in the middle of the fight. `cloneBody` in `js/glide.js` hides `userData` during the copy. Rule: never clone a foe with
  its `userData` in place.
- **The stage size was asked for several times a frame**, which made the browser lay out the page each time.
  `stageRect()` in `js/view.js` remembers it until the window changes.
- **Corpses kept animating** after the fall was over.

In the profile a frame of that fight went from 26 to 21 ms of script (slow test machine, so read the share, not the
milliseconds). `tools/regress/parkfoes.mjs` checks that the picture is identical pixel for pixel with and without parking.

On real hardware (Radeon 780M, 44 fights after the change; "before" is the state with the lighter monsters):

| 8+ foes within 16 m | depth 7 before | depth 7 after | depth 8 before | depth 8 after |
|---|---|---|---|---|
| fps (mean / lowest second) | 50 / 30 | 65 / 51 | 55 / 37 | 62 / 46 |
| script ms | 18.9 | 12.0 | 16.4 | 12.1 |
| GPU ms | 10.5 | 9.5 | 10.7 | 10.4 |
| render scale | 80 % | 100 % | 83 % | 94 % |
