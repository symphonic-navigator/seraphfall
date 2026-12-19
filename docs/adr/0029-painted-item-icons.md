# 0029: Painted bitmap icons for gear in the inventory

Date: 2026-12-19 · Status: accepted

## Context

Inventory, paper doll and altar rows showed gear as CSS shapes (a gradient line for a sword, a gold circle for a
ring). Chris found them plain, especially weapons and jewelry, and asked for nicer painted pictures made with
Higgsfield.

## Decision

- 15 painted icons in `assets/icons/<name>.webp` (128 × 128, alpha): sword, axe, wand, bow, crossbow, tome, quiver,
  shield, armor, and one ring and one amulet per school (`ring_sword|bow|magic`, `amulet_sword|bow|magic`), so a
  Blade ring (iron signet, ruby) reads apart from a Hunter ring (bone and emerald) or a Mystic ring (silver,
  sapphire).
- Style: hand-painted dark fantasy, gritty and horror-tinged, muted palette with one accent, single object at a 3/4
  angle, rim light from the upper left. Rendered by Higgsfield (`nano_banana_3`, 1:1, 2048 px) on flat black, two
  takes per icon, the better one picked. About 23 credits.
- `tools/icons/make_icons.py` (`uv run`) cuts them out: black flood-filled from the border plus large enclosed black
  pockets (ring holes, the gap between bow and string) become transparent, small dark shadows stay; then it crops,
  centres and scales down. `PICKS` records which take was used. The 2048 px sources are kept in the project files
  (`item-icons/raw/`), not in the repo.
- `icon()` in `js/inventory.js` maps a kind (and a jewel's `school`) to its picture through `ICON_ART` and renders
  `.ic.pic` with the image as background; sizes 30 px (lists), 54 px (bag/doll), 88 px (armor slot). Kinds without a
  picture fall back to the old CSS shapes.
- Gems keep their coloured diamonds: colour and tier are the information, and the diamond shape matches the sockets.

## Consequences

- New gear kinds need an `ICON_ART` entry and a painted icon, or they show the CSS fallback.
- Item tiers and legendaries are not shown in the picture itself; the frame and text do that.
