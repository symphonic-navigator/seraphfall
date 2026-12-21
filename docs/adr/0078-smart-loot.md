# 0078: Smart loot as one knob per item family

Date: 2026-12-21. Status: accepted (Chris asked for it on a voice call; on 2026-12-21 he chose to keep the existing strength).

## Context

Chris wants a light form of Diablo 3's smart loot: items for your own class should drop noticeably more often,
"about 25 % likelier". Gems are not part of it, only ordinary items.

Reading `rollLoot` showed the game already had smart loot, as two hard-coded rules: a dropped weapon came from your
own path's kinds 70 % of the time (else any of the eight kinds), and a ring or amulet had your path's school 55 % of
the time (else any of the three). For the Hunter that is 81 % own weapons (37.5 % by plain chance) and 70 %
own-school jewelry (33 %). A literal "1.25 x" weight would cut those to 43 % and 38 %, and while only the Hunter is
released (ADR 0057) every off-class weapon or ring is altar fodder.

## Decision

- **One weight per item family:** `SMART_LOOT = { weapon, jewel }` in `js/data.js`. A weapon kind or ring/amulet
  school of your own path is that many times as likely as one of another path (`ownPick`). This is the "x times as
  likely" Chris thinks in, so any strength is one number.
- **Gems and armor stay unweighted.** Armor has no class; gems are excluded by Chris' wish. The shares of the item
  families themselves (40 % gems, 30 % weapons, 13 % armor, 11 % rings, 6 % amulets) do not change.
- **Default keeps the old odds for the Hunter:** weapon 7.2, jewel 4.7 (81 % / 70 %). The Blade gets the same; the
  Mystic, with only two own weapon kinds, 71 % (was 77.5 %), irrelevant until it is released.
- `smartLootOdds(path)` returns the resulting chances (used by the regression check).
- The bad-luck forge (`forgeUpgrade`, `LUCK`) is untouched: it already only forges own-class upgrades.

## Consequences

- Tuning smart loot is a single edit; `tools/regress/smart-loot.mjs` checks the weights against 200 000 rolls per path.
- Chris kept the old strength once he saw the numbers; a literal "+25 %" would be SMART_LOOT 1.25 / 1.25.
