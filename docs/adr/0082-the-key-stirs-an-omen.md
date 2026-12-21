# 0082: The key stirs an omen

Date: 2026-12-21. Status: accepted (Chris asked for it).

## Context

Killing the keybearer and taking its key was a pure win: the gate opens, nothing changes on the depth. Chris
wanted the key to cost or give something, using the omens we already have (curses, blessings, mixed) rather than
new effects. The only thing he called important: the player must clearly see that an omen was added.

## Decision

- `keyOmen()` in `js/modifiers.js`, called from the key pickup in `js/entities.js`, adds one omen to `G.mods`:
  picked at random from every omen whose `minL` fits the depth, not already active and not clashing (`CLASH`).
  All kinds are equally likely, so it can be a blessing, a curse or Glass Cannon. If none is left, nothing happens.
- Indicator: the arrival banner shows "The key stirs an omen" with the omen's icon, name and description, a toast
  "New omen: ...", a ring and particles in the omen's colour around the hero, and the choir-inhale sound. Its HUD
  chip pulses for about 9 s and keeps a NEW tag until the depth is left (`G.modNew`, `.mod.new` in index.html);
  the pause menu's omen list says "(new, stirred by the key)".
- Foes already on the depth catch up: Frenzy speeds them and shortens their cooldowns, Ironhide raises their
  life, The Horde adds swarmer packs to halls that still hold living foes (at least 8 m from the hero). Lights Out
  rebuilds the lighting through `setOmenRelight()` (main.js passes `applyLighting`); blessings that change hero
  stats go through `computeStats()`.
- The added omen is part of `G.mods`, so the autosave and the depth record keep it; `modNew` is saved beside it.
- Not on depths whose omens are fixed: a Depth Trial with its own omen set, or `?mods=` in the URL. The boss arena
  has no key.

## Consequences

- Taking the key is a small gamble. Balancing (Depth Trials, curve fits) does not include the extra omen yet.
- Check: `node tools/regress/key-omen.mjs [shot.png]`.
