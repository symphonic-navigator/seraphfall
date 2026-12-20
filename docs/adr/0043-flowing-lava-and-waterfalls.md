# ADR 0043: Flowing lava in hell, waterfalls in heaven that turn holy

- Status: accepted
- Date: 2026-12-20
- Context: hell textures and glow (PR #80/#81), heaven floating islands (ADR 0012), torchlight and darkness (ADR 0007), backdrops (ADR 0004)

## Context

Chris (2026-12-20, voice): hell should get real flowing lava (an animated noise surface that glows), and heaven
"something like a waterfall" with the same technique. Extra wish: the waterfalls start as plain water and turn
into **holy water** once every hall of the depth is cleared. Hell (depths 5–6) so far only had glowing joints in
the floor texture and lava veins far below in the backdrop; heaven's islands had no water at all.

Constraints: Chris' reference box is a Ryzen iGPU, there is no post-processing (no bloom), the global
fog-of-war patch (lighting.js) must keep working, and a hell depth must stay fully connected.

## Decision

1. **One shared flow shader** (`js/flow.js`): a 3-octave value-noise fbm advected along a flow direction with the
   two-phase flow-map trick (two copies of the noise slide along the flow and cross-fade before they reset), so
   the surface streams forever without smearing. Materials are `MeshBasicMaterial` with the liquid colour written
   just before tone mapping, so fog and line-of-sight darkness still apply. `ribbonGeo` + `smoothPath` build the
   falls. `tickFlow(G.time)` drives it; the time stops when the game pauses.
2. **Lava is a tile, not paint** (`T.LAVA` = 4, `js/lava.js`). `carveLava(map)` runs at generation on hell depths
   (not the boss depth) and gives ~70 % of the eligible halls (9×9 or larger; not start, stairs, key, boss or side
   chambers) one feature: a **fall** (lava spills over the top of a tall back wall, the north or west one that
   faces the camera, into a half-round basin), a **pool** (a swirling basin off to one side) or a **river**
   (a meandering channel beside the hall's centre). The hall's centre (2.4 tiles) stays floor for chests and
   fallback spawns, and a flood fill rejects any carve that would make a floor tile unreachable.
3. **Gameplay: lava blocks walking, not shots or sight.** `walkable()` only accepts FLOOR, so heroes and foes path
   around lava like around pillars; `passable()` (shots, line of fire) and the fog-of-war rays (only walls stop
   them) let everything fly and see over it. The hero can never enter it.
   **Foes knocked into lava burn** (Chris' pick, 2026-12-20): a foe whose knockback carries it toward a lava tile
   at `LAVA.hurlSpeed` (3.5 m/s) or more dies at once (`intoLava` in entities.js, called from `updateKnock`).
   Shield Charge, its slam, hurled foes bowling others, Cleave, Nova and the Mystic's burst all qualify; arrows
   (2.5) do not, the Archon never burns. The foe stays on the bank, so its loot (and a key) stays reachable;
   the fiery burst plays where it went in. Counts as a kill for the Shield Charge refund.
4. **Looks without new lights or post-processing.** Basins share one material that samples a per-level data
   texture (R = lava mask, linear filtering gives soft crusted banks; G/B = flow direction per tile: swirl in
   pools, along the channel in rivers, outward from the fall in basins). Black crust plates drift with glowing
   seams between them. Every feature registers as a `'lava'` flame source, so it borrows one of the six pooled
   lights (lighting.js) like a brazier does. Embers, bursting bubbles and splash sparks spawn only near the hero
   and only on tiles in sight. The minimap shows lava in orange.
5. **Waterfalls are decor** (`js/waterfall.js`, called from dungeon.js after `buildHeavenDecor`). On ~45 % of the
   islands (at least two per depth) a rim tile that looks out over open sky toward the camera (+x or +z, no other
   island or bridge for 5 tiles) gets a small marble spring 1.6 tiles inside, a stream across the floor (walkable,
   like the floor rifts) and a long arcing fall that dissolves into mist above the cloud sea. Falls ignore fog and
   darkness like the rest of heaven's sky dressing, but dim with the Archon's darkness and the Darkness omen.
6. **Holy water.** When every hall of the depth is cleared, a golden front runs from the springs down the falls
   (`FALLS.holySeconds` = 3.2 s), the water turns gold-white, a soft additive glow ribbon fades in, the cleanse
   chime plays and a toast says *The waters of heaven run holy*. A resumed depth whose halls are all cleared starts
   holy without the fanfare.

## Consequences

- Hell halls get small obstacles that change routes a little (like pillars); ranged play is unaffected. Halls
  with lava reward positioning: charge or blast packs into it.
- Lava placement is part of the seeded generation, so autosave rebuilds the same lava.
- Costs per frame: one basin shader (12 noise lookups per pixel, only where lava is on screen), one fall shader,
  two waterfall shaders, a handful of particles. No extra lights, no new render passes.
- Debug: `__dbg.lava()` lists the features (`lava(i)` stands next to one), `__dbg.falls()` / `falls(i)` the
  waterfalls, `__dbg.clearAll()` clears every hall (turns the falls holy).
