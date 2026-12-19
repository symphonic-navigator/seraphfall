# ADR 0001: Drop grades are presentation only

- Status: accepted
- Date: 2026-12-19

## Context

The game-feel pass wants drops to announce themselves the way ARPG loot does: a beam, a sound and sparkle that tell
the player at a glance whether a drop is worth walking to. Seraphfall has no rarity system yet. Adding one (rarity
rolls, affixes per rarity, drop tables) changes the balance of every depth and belongs to the later loot-psychology
work.

## Decision

`dropGrade(item)` in `js/juice.js` derives a grade from facts the game already has, without changing any roll:

- **plain:** everything else;
- **notable:** an upgrade over the item worn in that slot (weapon damage per second for this path, armor value,
  jewel power of your own school), a top roll (in the best ~15 % of its item level), or an item level above the
  depth's normal drops (elite, chest and secret-room bonus loot);
- **glorious:** a Seraphic gem, or an upgrade that is also a top roll.

The grade only picks the beam, ground ring, particles and sound of the drop. It is computed when the item drops, so an
item that was an upgrade stays marked as notable even after you equip something better.

## Consequences

- Drop presentation works today and costs no balancing.
- A later rarity system can replace `dropGrade` (or feed into it) without touching the drop effects.
- Because "upgrade" is relative to the hero, the same item can be notable for one hero and plain for another. This is
  intended: it rewards looking, but it is not a rarity and must not be read as one in tuning.
