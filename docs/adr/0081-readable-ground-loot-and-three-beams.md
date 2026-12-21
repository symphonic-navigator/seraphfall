# 0081: Readable ground labels, faceted gem art and three light beams

- Status: accepted (Chris, 2026-12-21)
- Supersedes the grade table of [0001](0001-drop-grades-are-presentation-only.md) (still presentation only)

## Context

Chris found the ground labels "almost unreadable": 12 px text, no picture. Gems were CSS diamonds that only differed
by colour and glow, so neither "this is a gem" nor its tier read at a glance. And the full pillar of light went to
every Seraphic gem and every upgrade that was also a top roll, so it no longer meant "stop, this is special".

## Decision

1. **Labels:** 16 px at 100 % interface size (scaled by `--ui`, ADR 0080), the item's icon on the left spanning
   both lines (name, delta). Painted icons for gear (ADR 0029), the new gem art for gems. Labels of beam drops get
   a gold border (`data-g` on `.llab`).
2. **Gem art** (`js/gemart.js`, `gemSvg(gem)`): inline SVG, crown facets shaded by their direction to a light from
   the upper left. One cut per colour (ruby round brilliant, sapphire oval, emerald step cut, topaz pear, amethyst
   hexagon), so shape reads as well as colour. Tiers: I dull, chipped corner and cracks; II cracks; III a hairline;
   IV clean with a floating halo, a glow and a sparkle; V adds a crown of pale rays; VI golden rays, a golden ring and
   more sparkles. Legendary gems are split into their two colours with a gold seam and rim. No SVG ids, so any number
   of copies can sit in the page. Used for the inventory, pouch and ground labels; sockets stay CSS.
3. **Three beams** (`dropGrade` in juice.js; 0 plain, 1 notable, 2 bright, 3 glorious):
   - glorious (full pillar, gold, choir, shake): **legendary gems only**;
   - bright (new medium beam, 10 m, in the item's colour with a gold sheath, a chime and a short burst):
     a gem of the best tier that can drop at this depth and difficulty right now (`gemTopTier(il)` in data.js,
     mirrors `makeGem`), but only once that is Perfect (III) or better; and gear that is an upgrade **and** a top
     roll at the depth's item level or above;
   - notable (unchanged) plus Seraphic-or-better gems below the current top tier.

## Consequences

- On Normal the medium beam for gems starts where Perfect gems drop (depth 7); before that no gem beams.
- On Nightmare and Judgement the top tier is Halcyonic / Empyrean from depth 1 (rare high tiers), so only those beam.
- `__dbg.drops()` drops one of each grade. Check: `node tools/regress/loot-labels.mjs [shot.png]`.
