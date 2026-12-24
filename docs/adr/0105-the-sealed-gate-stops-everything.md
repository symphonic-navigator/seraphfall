# 0105: The sealed gate stops everything

Date: 2026-12-24. Status: accepted (bug found in play by Chris).

## Context

The crowned guardian behind the closed gate of the stairs hall could be hurt from outside, without the key and
without being able to strike back. Three causes:

- Shots were tested against walls only at the end of each frame. Below about 21 fps an arrow (21 m/s) flies more
  than the one metre a gate is thick, so it skipped the bars: about a third of the arrows in the test at 20 fps.
- A shot hits what it overlaps on screen (`js/screenhit.js`), so now and then one still in front of the bars
  touched a foe right behind them.
- Everything with a radius only measured distance: Resonance Detonation and Chain, the ruby ring's carry, bursts,
  the nova, blade swings, the sword wave and the thrown trap. A foe's slams reached the hero the same way.

## Decision

- `shotBlocked()` in `js/dungeon.js` sweeps the whole way of a shot in a frame, for walls and gates, for both sides.
- `gateBetween(a, b)`: while the gate is closed, the tiles of the stairs hall (everything reachable from it without
  passing a gate tile) are a side of their own. If two points lie on different sides, nothing passes.
- `damageEnemy`, `hitEnemy` and `damagePlayer` ask it, so new skills are covered without extra work. Loops that pick
  targets (shots, chain, carry, blades, trap, aim assist, target lock) skip such foes as well.
- Omens and lava (`noMod`) are not the hero's blows and stay as they were between foes.

## Consequences

- Damage from the hero has to carry a `skill` name in `damageEnemy` for the check to apply. All of it does today;
  the debug menu's kill commands do not and still work through the gate.
- Blasts still reach over ordinary walls, as before.
- Check: `node tools/regress/gate-shots.mjs`.
