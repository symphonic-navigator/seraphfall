# ADR 0039: The town gets a day-night cycle and weather

- Status: accepted
- Date: 2026-12-19
- Context: town hub (ADR 0025), torchlight and darkness (ADR 0007), backdrops (ADR 0004)

## Context

Chris (2026-12-19): the town felt static and a little boring. He asked for a change of day and night, and for
weather now and then: rain, lightning and thunderstorms, so Emberhold feels alive and players like to linger
there (together with a longer, more varied town theme, handled separately).

## Decision

1. **One module, `js/weather.js`, owns the town's sky.** It keeps a clock (`SKY.dayLen` = 420 s of play for a
   full day) and a weather state machine (`SKY.weather`: clear, cloudy, rain, storm with weights and durations).
   Both run whenever the game runs (town and dungeon, not in menus or the Lab), so every trip back to town finds
   another hour and maybe another sky. The dungeon never shows them.
2. **Time of day is a keyframe table** (`SKY.keys`): hemisphere sky and ground colours, sun colour and strength,
   fog colour, how much the lanterns and the hero's own light count (`flame`, `hero`), and how much day blue and
   dusk glow the backdrop shows. The sun (and at night the moon) travels east to west around the camera target, so
   shadows swing round and grow long at dawn and dusk. Night stays close to the old town look (lantern-lit), noon
   is bright, dawn and dusk are warm.
3. **Weather modulates the time of day** instead of having its own colours: cloud cover dims the sun, greys the
   light and the fog, and calls the lanterns back. Changes blend over `SKY.blend` seconds. The first visit is
   always clear.
4. **Effects are built once and updated in place** (no per-frame materials or geometry): rain is one
   `LineSegments` mesh of up to 1400 streaks around the camera target (draw range follows the rain strength) plus
   small spark splashes; a lightning bolt is one camera-facing ribbon mesh (main path + branch) rewritten per
   strike, with a flash envelope (a few flickers) that lifts the hemisphere and sun and lights the backdrop; cloud
   shadows are one ground plane with a noise shader in multiply blending. Sheet lightning (about a third of the
   strikes) flashes without a bolt and thunders later.
5. **Sound is synthesised** in `js/audio.js` (`setRainLevel`, `thunder`): a looping filtered noise bed for rain
   and a brown-noise rumble with a second swell for thunder, plus a crack for close strikes. The thunder delay
   grows with distance. No new samples, no change to the music.
6. **Hooks into existing systems stay small:** `lighting.js` multiplies the flame pool by `G.flameK` (1 outside
   town), `backdrop.js` reads `skyState` for fog and four uniforms (`uDay`, `uDusk`, `uCover`, `uFlash`) that only
   act in the town's calm sky. `main.js` calls `updateWeather` after `updateVisuals` (it steers the town's sun).

## Consequences

- The town looks different on every visit; the clock and weather are not saved (a reload starts in the late
  afternoon, clear).
- Debug: F2 has *Town time* (◀ ▶ in 3 h steps) and *Town weather* (◀ ▶ switches at once, Enter strikes
  lightning); console `__dbg.weather()` reads the state, `__dbg.weather(0.5, 'storm')` sets noon and a storm,
  `__dbg.bolt()` strikes.
- Possible follow-ups: wet, reflective cobbles in rain, puddles, townsfolk reacting to rain, saving the clock.
