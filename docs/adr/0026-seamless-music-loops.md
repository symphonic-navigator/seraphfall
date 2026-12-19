# 0026: Seamless music loops via two-voice crossfade

- Status: accepted
- Date: 2026-12-19

## Context

Music played through one `<audio>` element per track with `loop = true`. The ElevenLabs tracks are
2-minute pieces that do not end where they begin, and most files end in ~0.6 s of silence (MP3 encoder
padding plus the generator's tail). When the track wrapped, the player heard a hard cut, a gap and a
pop (reported by Chris in the forest biome). Track switches (biome change, boss) used a 1.7 s linear
fade, which dips in loudness halfway through because the two pieces are uncorrelated.

## Decision

- Each track gets two `<audio>` voices with `loop = false`. When the playing voice reaches
  `duration - LOOP.tail - LOOP.xfade` (0.7 s + 4 s), the other voice starts from the top and the two
  crossfade with an equal-power curve (sin/cos). The new voice then becomes the playing one.
- Switches between tracks keep their linear ramp but are shaped by the same equal-power curve and take
  `LOOP.switch` (2.5 s).
- An `ended` listener is a safety net: in a background tab frames stop, so if a voice runs out before
  the frame loop started the crossfade, the other voice takes over at once (hard loop, no silence).
- `__dbg.seam(n)` jumps to n seconds before the seam for listening tests.

## Alternatives

- Web Audio `AudioBufferSourceNode` with `loopStart/loopEnd`: sample-exact, but decodes every
  2-minute track to PCM (~40 MB each in memory) and still needs a crossfade because the pieces were not
  composed as loops.
- Re-rendering the MP3s with baked-in crossfades: fixes only the wrap, not the gap from MP3 padding in
  `<audio>`, and needs regeneration per new track.

## Consequences

- Twice the `<audio>` elements; the second voice only preloads once its track first plays.
- New tracks loop seamlessly with no extra work. Tracks shorter than 12 s skip the seam crossfade.
