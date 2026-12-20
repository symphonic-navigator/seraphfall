# 49. The gem pouch gets a fixed layout on two pages

Date: 2026-12-20 · Status: accepted · Amends ADR 0031

## Context

ADR 0031 grew the pouch with the hero's gems: tiers V and VI appeared once the difficulty could drop them, and a
legendary pairing got its own row only while the hero owned (or had locked) such a gem. In play (Chris, voice,
2026-12-20) that made the grid restless: every new legendary pairing pushed rows around, and a legendary that
was sacrificed made its row vanish again. Chris asked for a fixed, two-part pouch: all six tiers always shown
with the unreachable ones greyed, every possible legendary pairing always present, and the D-pad left/right to
switch between normal and legendary gems.

## Decision

- **Fixed grid, always tiers I-VI** (`POUCH_TIERS` in `js/pouch.js`). A tier the current difficulty can't bring
  a gem of that page to (`pageTopTier`: normal gems by drops and fusion `high`/`fuseTo`, legendaries by the
  refining cap `refineTo`; Normal IV, Nightmare V, Judgement VI) is greyed (`cellUnavailable`) unless the hero
  owns such a gem. Greyed cells stay selectable so they can be locked in advance; the detail panel names the
  difficulty that unlocks the tier.
- **Two pages**: `normal` (the five colours) and `legendary` (`LEGENDARY_KINDS`). A legendary is two
  *different* colours in any order (`gemKind` sorts them), so there are C(5,2) = **10** pairings. All ten can
  drop from the Altar of Chance today and none is useless for every path, so all ten are shown. Only
  Sapphire-Amethyst is dead in Blade/Hunter armor; hiding pairings per path is the next iteration (Chris).
- **Legendary page = pyramid** (Chris picked it from a mockup of a 10-row list vs a pyramid). A triangle of
  colour x colour, one field per pairing grouped by the first colour (4 + 3 + 2 + 1), each showing how many the
  hero has and the top tier; moving onto a field selects it, and a strip below shows that pair's tier cells.
  A on a field jumps into the strip; Y on a field locks the whole pair (the row lock of ADR 0031).
- **Colour order** (Chris): ruby, emerald, topaz, amethyst, sapphire (red, green, yellow, violet, blue), set by
  the key order of `GEM_SPEC` and used everywhere (`GEM_COLOURS`). A legendary always names and shows on top the
  colour that comes first (`pairOrder`): Ruby-Sapphire, never Sapphire-Ruby. Stack and lock keys keep sorting
  the colours by name, so saved locks stay valid.
- **Legendaries start at Perfect (III)** (Chris: tiers I and II are worth nobody's time): `LEGENDARY.min`
  replaces the depth table `tierAt` of ADR 0021; the legendary page shows tiers III-VI only. Loading an old save
  lifts legendaries below III to III and reorders their colours (`mergeGemStacks`).
- **Flipping**: D-pad left/right and the arrow keys flip the page (`In.pressed.pageL/pageR`, no auto-repeat)
  while the focus is in the pouch; the left stick and A/D still move left/right through the grid
  (`In.navHard` tells the two apart). On the paper doll left/right moves as before. The page tabs in the bag
  header can be clicked.
- The page follows the focus: when code puts the focus on a gem cell (back from socketing, opening the pouch),
  the page of that gem kind is shown.

## Consequences

- Nothing in the pouch moves when gems arrive or leave; a sacrificed legendary leaves an empty cell.
- The pyramid needs one step more to reach a legendary's tier cell, but fits the panel without scrolling.
- Check: `node tools/regress/gem-pouch.mjs`.
- D-pad left/right can't reach the paper doll from the pouch grid; up/down, the stick or A/D do.
