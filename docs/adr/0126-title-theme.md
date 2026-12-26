# ADR 0126: A theme for the title screen

- Status: accepted
- Date: 2026-12-25

## Context

The title screen was silent until a run began. Chris wants music there that belongs to the picture as closely as Horizon
Zero Dawn's does: close to metal, heroic, and without giving away what waits below. He turned down three slow laments and
picked "Defiance" from three heroic drafts (D minor, 112 BPM, a wide melody from the first second).

## Decision

- `music/title.mp3`, track `title`, at -16 LUFS like the town. Instrumental: singing is kept for the last fight and the credits.
- `openTitle()` starts it, and so does the hero choice, which can also follow a death or a victory. It plays on through the
  slots, achievements and hero choice; the first depth or the town crossfades into its own song.
- Browsers allow sound only after a click, a key or a button. Until then the "enable sound" hint shows; a gamepad's first
  press on the title screen unlocks the sound too, where the browser counts it.

## Consequences

- A reload in the middle of a run goes straight back into it, so the theme is not heard there.
- `tools/regress/music.mjs` covers the title, the hero choice, the loop and the way back from a run.
