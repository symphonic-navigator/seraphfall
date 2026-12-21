# 0082: Omen fountains and healing springs

Date: 2026-12-21. Status: accepted (Chris, voice call).

## Context

Chris wanted short boosts and healing in the depths: per depth 1-2 short boost fountains and 2-3 health fountains.
The first version gave +50 % damage, +25 % crit chance or +50 % XP for a minute. On the same call Chris changed
the boosts into **omen fountains**: each lays one of our existing positive omens on the hero for a minute, with a
countdown at the top that blinks in its last seconds. Health fountains stay as they were.

His look rules: small rather than big, glowing, the two kinds clearly different, and a design of their own per
biome (hell fiery, heaven clear radiant water, the forest wooden, as if someone had built a little well from
logs). He asked for the whole pipeline (concepts and 3D models). On spacing: as far apart as possible.

A minute was checked against his pacing: a depth takes 7-9 minutes, so 1.5 fountains on average cover about 20 %
of a depth: a spike, not a new baseline, and the player chooses when to take it (before an Uber Elite or a full hall).

## Decision

- **`js/shrines.js`**, tuning `SHRINES` in `js/data.js`. `placeShrines` runs in `loadLevel` right after
  `buildLevel` on its own seed stream (`seed + 6`), so a depth rebuilt from its seed has the same fountains.
  None in town, the Archon's Sanctum or the Balancing Lab.
- **Placement:** one candidate spot per room (not the start, stairs or boss room; 3x3 floor, away from the room
  centre where the chest appears, doors, stairs and props). Farthest-point spread: each fountain goes to the room
  farthest from those already placed and from the start, at random among the best three, at least
  `SHRINES.minGap` m apart. Then a random 1-2 of them become omen fountains, the rest springs. The prop's tile joins
  `map.blockSet`, so heroes and foes walk around it while shots pass over.
- **Omen fountains:** each gets a different boon from `SHRINES.omen.pool` (Bloodthirst, Arcane Tide, Quicksilver,
  Treasure Hoard) that the depth did not roll. Walking into it (`SHRINES.touch`) sets `p.boost[omen] = 60`.
  `hasMod()` in `modifiers.js` also answers true while such a timer runs, so every existing omen hook works
  unchanged; `computeStats()` runs when one starts or ends (Arcane Tide and Quicksilver change stats). The timer
  ticks only outside town (omens never hold in town). `renderModChips` adds a chip per running fountain omen,
  coloured like its orb, with a bar that shrinks over the minute and blinks in the last `SHRINES.omen.blink` s
  (`updateOmenChips`, every frame). The timers live on the hero and are not saved: a reload ends them.
- **Healing springs:** walking in while life or mana is not full restores both (`SHRINES.spring`); at full
  strength the spring keeps its water.
- **Looks:** two generated models per biome (`shrine_<biome>_boost` / `_heal`): concept images with ElevenLabs
  (gpt-image-2.5, 3/4 view on grey), meshes with Tripo H3.1 on Higgsfield (12 credits each), simplified to 35 %
  with `gltf-transform simplify` and packed with `tools/models/pack.sh` (~300-380 KB each). Raw GLBs and concepts in
  the project files under `shrines/`. Omen fountains are slim pillars with an empty bowl; the game floats an orb in
  the omen's colour above it. Springs are low basins of glowing water. Each has a steady light from the light pool
  (`omen_*` / `spring_<biome>` in `LIGHT.kinds`), a halo and drifting sparkles; a spent one keeps 18 % of its light
  (`userData.lightMul`, read by `lighting.js`) and loses its orb.
- **Information:** a prompt names a fountain and its omen (with the omen's text) from 3.2 m; the minimap and the
  full-screen map show unspent ones as diamonds (legend: Omen fountain, Healing spring); the Compendium explains both.
- **Save:** spent fountains go into the depth record (`depth.shrines`, a 0/1 string) and are restored spent.

## Consequences

- A depth's power curve gets one or two chosen spikes and a couple of emergency heals; Depth Trials replay the
  same fountains (same seed). If a minute feels too short, `SHRINES.omen.t` is the knob.
- New boons in `MODIFIERS` can join the fountains by adding them to `SHRINES.omen.pool` (with a colour and an
  `omen_<id>` light kind).
- `tools/regress/shrines.mjs` checks counts, spread, biome sets, use, the omen chip and its blink, Quicksilver's
  speed, springs and the depth record.
