# ADR 0007: Torch lighting with a fixed light pool, line-of-sight darkness in a shader patch

- Status: accepted
- Date: 2026-12-19

## Context

With the rigged skeletons in, the dungeons looked flat: a strong hemisphere light and a sun lit everything evenly and
nothing seemed to cast a shadow. Chris asked for wall torches as flickering lights, a warm light around the hero, lower
ambient light and real shadows from only the nearest few torches. He then went further: only the rooms the player can
see into should be lit, everything else should lie more or less in darkness, for a fog-of-war feel.

## Decision

1. **Fixed light pool (`js/lighting.js`).** Six point lights are created once at start-up. Each frame the nearest
   flames the player can see (cellar wall torches, hell and heaven braziers, town lanterns) borrow a light and flicker.
   Only the two nearest cast cube shadows (512², sticky so the shadow doesn't jump between equally near torches).
   A fixed number of lights means three.js never recompiles shaders while the player walks; per-torch lights would.
2. **Lower ambient.** Hemisphere and sun intensities per biome dropped to roughly a third (heaven keeps more, it is the
   radiant biome); the hero's own light carries the scene. The Lights Out omen and the Archon's darkness scale the
   torches down too.
3. **Line of sight on the grid.** From the player's tile, 540 rays walk up to 24 tiles; walls stop them (and are lit
   themselves), pillars and gates don't. The room the player stands in is always fully lit. The result is recomputed only
   when the player changes tile. A tile seen once is remembered on the map (`map._seen`, survives town trips).
4. **One global shader patch instead of per-material code.** The visibility map is a 128×128 texture (R = in sight,
   G = seen before). `fog_vertex` / `fog_fragment` are extended for every built-in material: the fragment samples the
   map at its world position. In sight: unchanged. Remembered: dim, cold and desaturated. Never seen: a dark silhouette
   tinted like the sky. The uniforms reach every program through `Material.prototype.onBeforeCompile`;
   materials with their own hook (`textures.js`) call it first. Materials with `fog: false` are untouched.
5. **Enemies out of sight are hidden** (with their health bars and elite name plates), not just darkened.
6. **Escape hatches:** `?fow=off` (no darkness), `?torches=off` (no torch lights), `__dbg.light()` for counts,
   tuning in `LIGHT`.

7. **The hero's light casts shadows too, from behind the hero.** A light straight above the hero would black out
   the floor around them with their own body (three r160 can't leave one object out of one light's shadow: the
   shadow pass tests layers against the main camera). So the light hangs high (3.4) and 1.1 units towards the camera,
   like a lantern over the shoulder: the hero's own shadow falls away from the camera, mostly hidden behind them, and
   chests, pillars and enemies get dark sides. That makes three shadow-casting point lights in total.
8. **Chest cavities get ambient occlusion in the shader** (`cavityShade`, `js/assets.js`): a hole that small is below
   what a 512² cube shadow resolves, so the plank wood darkens with depth (base: towards the floor, lid: up into the vault),
   measured in the rest pose so the opening lid keeps it.

## Consequences

- Sight fades in fast and out slowly, so turning a corner reveals a room and leaving it lets it sink into memory.
- Any new material that sets `onBeforeCompile` must call `THREE.Material.prototype.onBeforeCompile(shader)` first,
  otherwise its program declares the visibility sampler without a value.
- Three cube shadow maps cost eighteen extra depth renders per frame; `LIGHT.shadowSlots` is the knob if a device struggles.
- The town has no darkness (all of it is in sight), but its lanterns use the same light pool.
