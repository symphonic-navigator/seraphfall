# 0025: Townsfolk instead of gem altars, portal in the middle of the plaza

Date: 2026-12-19 · Status: accepted (portal and arrival spot changed by ADR 0095)

## Context

The town had two altars that held every gem function: the Altar of Sacrifice (sacrifice, fuse, refine; ADR 0021)
and the Altar of Chance (dust for random gems). Chris wanted the town to feel inhabited and asked for the gem trade to
be split over three characters: a folk priest at the sacrifice altar, an old wise woman, and a pirate gambler with an
eye patch and a parrot, set apart on the east side. The portal should stand in the middle so the fountain and the
townsfolk are a few steps away.

## Decision

- `NPCS` in `js/town.js` describes each townsperson: rig, spot, facing, name, and which altar window and tabs they
  open. **Father Aldric** opens `openAltar('sacrifice', 0, { tabs: ['sacrifice'] })`, **Mother Wenna** the Fuse and
  Refine tabs, **Corvin Saltgrave and Ha'penny** the gamble (`'chance'`). The altar code and its rules stay as they
  were; `opts` only adds `who`, `title`, `sub` and `at` (where effects play), so toasts read "Mother Wenna fuses
  three…". No rule changed.
- Layout: plaza 26 × 22 tiles centred on the portal, the fountain at the top of a semicircle in the north, priest
  north-west with the altar, wise woman north-east by her hut, a nook on the east side for the gambler and his
  beached ship. The arrival campfire sits just south of the portal. Every prop and NPC blocks its tiles.
- The Altar of Chance mesh is gone; Corvin replaces it. Interaction stays "walk up and press A"; interact entries
  carry an `r` so the larger NPC footprint still counts as near.
- Models: three rigged townsfolk (`npc_priest`, `npc_wisewoman`, `npc_gambler`) from the monster pipeline with a new
  `anim.rest` option (calm idle that does not bend the arms, so held props don't stretch), plus two static props
  (`town_hut`, `town_ship`). Until a rig has loaded, a cone stand-in is shown and swapped in place.

## Consequences

- Texts that named the altars (README, Compendium, item hints) now name the townsfolk.
- The biome portal work (ADR 0023, portals) places its portal at `SPOTS.portal`, which now is the plaza centre.
- Voices, dialogue lines and a shop for Corvin's parrot are open follow-ups.
