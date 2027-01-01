# ADR 0151: Four Unique bosses instead of twelve

- Status: accepted (Chris, 2026-12-29)
- Nightmare values of the Tithe-Taker and Concord replaced by ADR 0153
- Changes ADR 0088 and 0130 (twelve bosses, three per depth, no repeats over the difficulties); Nightmare values continue ADR 0138

## Context

Twelve optional bosses were built and released, three for each of the depths 2, 4, 6 and 8. After the Nightmare boss tests
Chris decided that less is more: what does not serve the game goes. Four good bosses are more fun than twelve "meh"
ones, and one person does all content design and balancing.

## Decision

1. **One boss per depth, the same four on every difficulty:** Old Mattock (2), the Tithe-Taker (4), Sister Concord (6), the
   Recording Angel (8).
2. **The other eight leave the game** with their code, models and achievements: the Rootwife, the Moth Bride, the
   Bellfounder, the Tallow Abbot, Warden Halter, the Ashen Pilgrim, the Lullaby Nurse, the Last Herald. They are kept for our
   CRPG; the last commit that holds them is `46a2f58`. So nothing is drawn any more, a depth simply has its boss.
3. **Unchanged rules:** the legendary draw (ADR 0090, 0115) and the secret ending (ADR 0106) always asked about depths, not
   about names: one or two of the four carry a legendary, and all four met must fall.
4. **Nightmare, from Chris' fights of 2026-12-29** (Tithe-Taker 3 of 3, Concord 3 of 3 won, length fine): damage x1.2 for the
   Tithe-Taker and x1.35 for Concord, life unchanged (`UNIQUE.single`). The Recording Angel (1 of 4 won) stays as it is.
5. **Judgement, from his fights the same evening** (three each, planned hero): damage x1.45 instead of x1.25 for Old Mattock
   (3 of 3 won) and x1.35 for Concord (3 of 3 won). The Tithe-Taker (2 of 3 won) stays as it is: the lost fight was a
   spiral of taken gems and no mana, which more damage only makes worse. The Recording Angel stays too (3 of 3 won, once
   with 4 % life left).
6. **Achievements:** 91 instead of 99. The eight of the dropped bosses are gone from the list, earned or not.
7. **Runs from before:** a dropped boss still alive in a saved run is replaced by the depth's own one, in the same
   chamber of the same depth. A slain one stays slain, its chamber stays empty, and it counts for the secret ending, the
   legendary draw and *All four*.
8. **End credits:** the parade keeps its eight groups, because each stands for two bars of the song. The bosses fill two
   groups instead of three; the foes of hell take the free one.

## Consequences

- Average bot on Nightmare with the planned hero, 12 fights each: Tithe-Taker 61 s, hardest blow 24 % of life (was 57 s,
  19 %); Concord 63 s, 41 % (was 63 s, 31 %), 10 of 12 won.
- The same bot on Judgement: Old Mattock 44 s, hardest blow 47 % (was 40 %), 12 of 12 won; Concord 65 s, 41 % (was 58 s,
  28 %), 10 of 12 won.
- Played by Chris on 2027-01-01. Judgement fits; Nightmare was raised again (ADR 0153).
- 13 model files fewer in the artifact, about 15 MB.
- `tools/runlog/watch.mjs` still knows all twelve names, so that older logs can be read.
- Tests: `node tools/regress/uniques.mjs`, `secret-ending.mjs`, `achievements.mjs`, `boss-test.mjs`, `judgement-bosses.mjs`.
