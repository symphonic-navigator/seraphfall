# ADR 0128: The boss song never breaks off, and the cast takes a bow

Date: 2026-12-26 · Status: accepted

## Context

After his first look at the finale (ADR 0124) Chris asked for three things. The credits should flash on the drop as the fight
does, and then show some of our models, perhaps as a slideshow. The choir in the boss fight is too loud. And the song of the
Archon's first form "keeps being interrupted": was that the choir?

It was next to the choir. The Hymn and the Approach each faded the whole music out for 1.2 to 1.3 s as a tell and needed about as
long to bring it back. From the second phase on that happened every few attacks. It was meant as a held breath, and it sounded
like a broken song. The credits did flash, but for half a second and without holding the white, under half of what the change
into Seraphfall does.

## Decision

- **No attack touches the music.** The Hymn is announced by the choir's breath and its cone, the Approach by its line. One
  silence stays: the mask cracking at 65 %, which happens once per fight. `duckMusic` is only for such single moments.
- **The Hymn sings under the song.** Breath and scream play at 45 % of their former level (about 7 dB less) through `HYMN_VOL`
  and the new second argument of `sfx(name, k)`. The same clips elsewhere keep their level.
- **The flash of the credits** stands white for 0.3 s and burns out over 1.1 s, as in the fight. Still a single flash.
- **The parade (js/parade.js).** From the end of the title to the song's last blow there are sixteen bars: eight groups of two
  bars each. The hero with the pet, the townsfolk, forest and cellar, nine Uniques, and at the end the Archon, who becomes
  Seraphfall between his two bars. On the downbeat in the middle of its turn a group strikes, with the attack clips it has in the game. The names
  of the credits roll on the right, the group stands on the left with its names below.
- The parade is a scene of its own on the game's canvas. While it is drawn, the level is not, so the credits cost less than the
  fight. Every group is built and drawn once unseen while the picture is black; what isn't loaded in time is left out.

## Consequences

- The credits fetch the Uniques' models they need (up to nine, about 1.5 MB each) while the title is up.
- Everything the parade built goes through `retire()` when it ends (ADR 0112).
- Tests: `archon-finale.mjs` checks the flash and all eight groups; `boss-music.mjs` plays every attack of the first form and
  checks that the song stays up.
