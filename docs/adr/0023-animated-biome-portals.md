# ADR 0023: Animated, biome-themed portals

- Status: accepted
- Date: 2026-12-19

## Context

The town portal and the exit portals (into and through heaven) were a flat torus, a translucent disc and a ground
ring; only the torus turned. Chris found them boring and asked for animated portals in the spirit of Diablo and Path
of Exile, themed by the biome you are in: green and leafy in the forest, clay and earth in the root hollows, a fiery
inferno in hell, angel wings in heaven, each with its own colour.

## Decision

1. **`js/portal.js`, `makeBiomePortal(biome, {scale})`** builds every portal. The theme comes from the biome
   (`portalTheme`): `forest`, `roots` (depth 2, The Root Hollows), `cellar`, `hell`, `heaven`. Colours and swirl
   settings live in `PORTAL_THEMES`, sizes in `PORTAL`.
2. **The vortex is one shader** on an upright oval facing the camera: noise rotated by an angle that grows towards the
   centre (the inside turns faster than the rim), plus logarithmic spiral arms, coloured deep -> mid -> bright with a
   pulsing core and a bright rim. A soft additive halo sits behind it and a glow pool on the floor in front. All of them
   sample the fog-of-war visibility map like the fire shader (ADR 0012), and share one material per theme.
3. **Frames are cheap procedural geometry**, modelled after the town review's portal concept sheet: bark ring with
   swaying leaves, vines and roots (forest); clay stones, winding root tubes and glowing cave mushrooms (roots);
   masonry voussoirs with glowing runes (cellar); obsidian ring with a lava seam, spikes, iron chains and a crown of
   `makeFire` flames (hell); a gold ring with a halo and two feathered wings that beat slowly (heaven).
4. **Animation runs through decor `userData.anim(t)`** (main.js): swirl time, swaying leaves, beating wings, the turning
   floor rune (`userData.glow`, pulsed by main.js) and theme particles from the rim, only near the hero and in sight.
   The line-of-sight test is handed in by main.js (`setPortalSight`), because importing lighting.js from portal.js would
   close an import cycle through dungeon.js.
5. **Light:** each portal carries `userData.flame` (an anchor) with `lightKind` `portal_<theme>`, so lighting.js hangs a
   coloured point light on it like on a torch.
6. **Which theme where:** a town portal opened on a depth uses that depth's biome. The town's return portal is
   re-themed on arrival (`themeTownPortal(biomeFor(G.level))`) to the depth it leads back to, so both ends of the trip
   match. The exit portal on depth 6 and in heaven is the heaven theme at 1.2x scale. Portal code is position-agnostic:
   it uses `SPOTS.portal` and the portal's own position, so the town layout can move it.

## Consequences

- New portal looks are a new `PORTAL_THEMES` entry, a frame function and a branch in `emit`.
- Opening and channelling effects use the theme colours (`portalColors`).
- Corrupted heaven still shows the golden portal; a violet variant could follow the corruption later.
