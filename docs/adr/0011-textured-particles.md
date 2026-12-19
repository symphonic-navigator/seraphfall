# ADR 0011: Textured billboard particles from a painted atlas

- Status: accepted
- Date: 2026-12-19

## Context

Particles were untextured cubes (and additive octahedra for sparks) in two instanced meshes. Deaths and spells read
as flat confetti. Chris asked for textures and better particles for kills and spells.

## Decision

1. **One procedurally painted atlas** (`js/particles.js`, 4 × 3 cells of 128 px, painted on a canvas at start-up):
   soft glow, spark streak, two smoke puffs, two shaded chunks, droplet, ember, star, rune sigil, flare, mote. No image
   files, so nothing to load, license or keep in sync; the cells are white and tinted per particle.
2. **Camera-facing quads in three instanced layers** with one small `ShaderMaterial`: `solid` (alpha-tested chunks and
   droplets, depth-writing, no sorting), `soft` (alpha-blended smoke and motes) and `add` (additive glows). Sparks and
   droplets stretch along their screen-space velocity. The solid and soft layers use fog, so the line-of-sight darkness
   patch (ADR 0007) also hides them in unseen halls; the additive layer has no fog, so glows never turn into dark quads.
3. **The old API stays.** `spawnParticles(x, y, z, n, colors, opts)` gains `tex`, `drag`, `grow`, `spin`, `alpha`,
   `stretch`. Without `tex`, old calls map automatically: `glow` → spark, floaty (`grav <= 0`) → mote, else chunk. So
   every existing effect upgrades at once, and the key ones were tuned by hand.
4. **Composed effects in `FX`** (`blast`, `rise`, `trail`, `dust`) so spells, hits and deaths read the same everywhere.
5. The budget is 1600 live particles (was 900). The balance simulator stubs `particles.js` like `gfx.js`.

## Consequences

- New effects should pick a `tex` (or use `FX`) instead of relying on the automatic mapping.
- Real painted textures (Higgsfield or hand-made) can replace cells later without touching any call site: only the
  atlas painter changes.
