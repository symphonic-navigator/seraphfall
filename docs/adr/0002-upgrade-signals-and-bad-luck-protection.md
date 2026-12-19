# ADR 0002: Upgrade signals, bad-luck protection and legendary gems

- Status: accepted
- Date: 2026-12-19

## Context

Loot psychology is the next pillar after the game-feel pass. Chris wants every drop to be a quick, readable
decision ("is this better than what I wear?") and wants a real upgrade to turn up every few minutes, without a
rarity system yet. He also proposed legendary gems from the Altar of Chance: two colours in one stone, each weaker
than a normal gem by about 1/sqrt(2), so the legendary is stronger overall but no two full gems.

## Decision

1. **Upgrade signals are live and presentation only** (`js/upgrades.js`). Whether an item is an upgrade comes from
   `compareItem` / `upgradeGain` in `js/inventory.js`, the same comparison the bag uses. The hopping green arrow is
   re-checked every 0.4 s, so it disappears when you equip something better. This differs on purpose from drop
   grades (ADR 0001), which are frozen at drop time: the beam says "this was special when it fell", the arrow says
   "this is better than what you wear right now". Ground labels and the pickup toast show a green/red delta.
2. **Bad-luck protection is the one balance lever** (`LUCK` in `js/data.js`, `rollDrop` in `js/upgrades.js`).
   All dungeon item drops (kills, keybearers, chests) go through `rollDrop`. A timer counts dungeon game time since
   the last *class upgrade* dropped (gear, not gems, your path can use, at least `minGain` = 5 % better than what you
   wear, or filling an empty slot). After `softAfter` (100 s) each item drop has a rising chance, reaching 100 % at
   `hardAfter` (210 s), to be re-forged into a class upgrade at the depth's item level (or one above, if your gear
   is already at the top of this level). Any class upgrade, natural or forged, resets the timer. Town time and menus
   do not count. Drop *rates* are unchanged: only the content of a drop changes.
3. **Legendary gems** carry a second colour (`gem2`). Each colour works at `LEGENDARY.split` = 1/sqrt(2) of the gem's
   power (`gemParts`), so a legendary is worth about 1.41 gems of its tier (`gemScore`). They come only from the Altar
   of Chance, with a per-offering chance (3 % / 8 % / 16 %), at whatever tier that offering rolled, and Seraphic
   legendaries awaken like other Seraphic gems. They count as glorious drops and sacrifice for 1.5x dust.

## Consequences

- Upgrades read at a glance without a rarity system; the same item can be an upgrade for one hero and not another.
- The forge only kicks in for unlucky stretches, so normal play keeps its natural randomness. If upgrades feel too
  frequent or too rare, tune `LUCK` only.
- Gem effects are now applied per colour through `gemParts`, so future multi-colour or fractional-power gems need no
  further changes in `computeStats`. Effect texts round to one decimal.
