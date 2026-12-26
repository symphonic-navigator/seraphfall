# ADR 0125: Metal everywhere, day and night songs, playlists

- Status: accepted
- Date: 2026-12-25

## Context

Chris wants metal in every area, the way Bobby Prince scored Doom, but nothing outside hell may be as intense as hell. He
voted on nine instrumental candidates and kept the slow, heavy ones (88 to 92 BPM) for the dungeon; everything that gallops
or stomps went out. For the town he picked two songs, one for the day and one for the night. An area should be able to
alternate between several songs.

## Decision

- Forest (depths 1-2): "Root and Bone" and "Damp Earth", tribal sludge, and "Between the Trees", creeping doom (added
  2026-12-26: two related songs were too few for two depths). Cellar (depths 3-4): "Behind the Next Door" and
  "The Patient Dead", slow doom. The songs of an area take turns.
- Hell (depths 5-6): the song it had and "Furnace Liturgy", industrial doom. Heaven (depths 7-8): the song it had and
  "Golden Choir", symphonic power metal with organ. The new ones mirror the intensity of the old ones.
- Town: "Market at Emberhold" by day (`town`), "Hall of Emberhold" by night (`townnight`). `townTrack()` in `js/weather.js`
  picks by the town's clock; the songs change shortly after sunrise and sunset, also while the hero stands there. Each
  resumes where it stopped.
- A track in `MUSIC_TRACKS` can have `files`: at each loop seam the crossfade goes to the next file, then round again.
  Tracks without `files` loop their one file as before.
- The last song heard of each playlist is remembered in the browser (`seraphfall.songs`). A page opened anew goes on with
  the song after it; before, every reload began with the first song again (added 2026-12-26, Chris noticed it).
- Levels: forest and cellar at -14 LUFS, town at -16. Hell (-11.7) and heaven (-10.8) stay the loudest, both songs of each at
  the same level.
- The two boss songs are unchanged. `music/bossdark.mp3` must never be replaced or re-encoded.

## Consequences

- More songs for an area need only their files and a `files` list.
- A section of a song owned by a fight (`songPart`, ADR 0122) is for tracks without a playlist.
- `tools/regress/music.mjs` covers the day and night change, the playlist and the missing-file check.
