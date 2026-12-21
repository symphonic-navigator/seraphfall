# 0083: Frame-rate pass: culled rigs, scheduled shadows, low-poly stand-ins, adaptive resolution

Date: 2026-12-21. Status: accepted (Chris asked to double the frame rate; on his laptop iGPU at 75 Hz the
game ran at about 60 FPS and dropped to about 45 with many foes on screen).

## Context

Measured with `tools/perf/bench.mjs` (depth 3, seed 4242; SwiftShader, so the GPU side is judged by the work
submitted, not by its frame times):

| scene | draw calls (main + shadow) | shadow triangles | main triangles |
|---|---|---|---|
| idle in a hall | 185 + 482 | 1.68 M | 340 k |
| 12 awake foes | 209 + 691 | 5.59 M | 739 k |
| 4 gliding wraiths | 325 + 822 | 7.81 M | 1.04 M |

Three causes stood out:

1. **Rigged meshes were never culled** (`frustumCulled = false`, because three's skinned bounds are the bind
   pose). Every foe in sight went into all six faces of every cube shadow, wherever it stood.
2. **Every shadow map was redrawn every frame:** the hero's light and two torches are cube maps (6 renders
   each) plus the sun: 19 scene renders a frame, also for torches nothing moves near.
3. **~20k-triangle monsters (30k heroes) everywhere:** in each shadow face, in the outline hull (a second full
   copy) and in every glide afterimage (up to 24 per ghost kind).

JS game logic is under 5 % of the frame (CPU profile in the bench); the work is on the GPU.

## Decision

- **Culling** (`js/rigged.js`): skinned meshes and hulls get a bind-pose bounding sphere grown by
  `POSE_PAD` 1.6 and are culled again, in the main pass and per shadow face.
- **Shadow scheduling** (`SHADOWS` in `js/lighting.js`): torch cube shadows are redrawn only while the
  hero or a visible foe is near the flame (light reach + 1.5 m), on every other frame; once more after it
  left, at least every 0.6 s while lit (opened chests, broken crates), and at once when a flame takes the
  slot. The hero's light redraws on the other frames. Suns weaker than 0.35 (cellars, hell) redraw every
  other frame. The hero light's shadow camera ends at the light's reach. `?shadows=every` restores the old
  behaviour for comparison.
- **Low-poly stand-ins** (`js/lod.js`, meshoptimizer vendored in `js/vendor/`, MIT): at load each skinned
  mesh gets a second index list with 20 % of the triangles over the same vertices (skin weights and GPU
  buffers shared). Shadow passes draw that part of the index buffer (`SkinnedMesh.prototype.onBeforeShadow`
  swaps the draw range), the outline hull is built on it, glide afterimages draw it. `?lod=off` disables it.
- **Adaptive resolution** (`js/resscale.js`): with `EXT_disjoint_timer_query_webgl2` the real GPU time per
  frame is measured; when it passes 95 % of the refresh interval (capped at 75 FPS) the canvas renders below
  full resolution (down to 60 % per axis, 5 % steps) and comes back up when there is room. Without the
  extension it goes by frame intervals and undoes a step that didn't help. HUD stays sharp (HTML).
  `?res=auto|full|0.8`, a debug-menu row cycles Auto / 100 / 85 / 70 % and remembers it. The F3 overlay
  shows the scale and the GPU time.

## Consequences

After (same bench): idle 175 + 225 calls, 0.38 M shadow triangles; 12 foes 200 + 275 calls, 0.59 M shadow /
0.56 M main triangles; 4 wraiths 289 + 299 calls, 0.67 M / 0.68 M. Shadow triangles fall by about 90 % with
foes on screen, total triangles by about 80 %. SwiftShader runs the swarm scene 3x faster.

- New skinned models go through `prepSkinned` and get all of it for free. A skinned mesh made elsewhere
  (the Archon in `js/archon.js`) is culled only if it gets bounds the same way.
- Anything that changes static shadow casters near a torch (a door, a collapsing wall) is picked up within
  0.6 s; call it out if it must be instant.
- Measure with `node tools/perf/bench.mjs [depth] [seed] [--profile] [--q=lod=off]`; compare looks with
  `node tools/perf/shots.mjs <outdir> [query]`. Chris' real numbers come from the F3 overlay (GPU ms).
