# ADR 0007: Hold-to-lock targeting for gamepad kiting

- Status: accepted
- Date: 2026-12-19

## Context

Chris plays on a gamepad. Running away from an elite, the hero faces the way it runs, and the soft aim assist only
looks in the movement direction, so there was no way to shoot back while kiting. A twin-stick scheme (right stick
aims) existed but is out: the right thumb has to stay on the face buttons, as in Path of Exile 2 on a controller.
A hard auto-target on every attack was also rejected because it makes the game too easy.

## Decision

1. **Hold LT to lock** (keyboard: F). While held, the hero faces the locked enemy, the left stick moves freely,
   backwards too, and every attack, bow shot, wand bolt and spell goes to that enemy. Release ends the lock.
2. **Who gets locked:** the enemy you hit last, if it was hit within 8 s, is alive, within 15 tiles and in sight;
   otherwise the nearest enemy in front of you (movement direction), anything else only as a fallback.
3. **Switching:** while locked, a flick of the right stick left or right (keyboard: arrow keys) moves the lock to the
   next enemy on that side of the screen. The right stick does nothing else while the lock is held.
4. **Breaking:** the lock breaks beyond 19 tiles or when the target dies; while LT stays held it then jumps to the
   next valid target by the same rule.
5. **Marker:** a pulsing red bracket ring under the target and a chevron above it, drawn over everything; the Lock
   slot in the skill bar lights up red.
6. **Without the lock** nothing changes: light aim assist toward the nearest enemy roughly in movement direction.
7. **LT used to be a second dodge button.** Dodge stays on B (and Space); LT now only locks.

Tuning lives in `LOCK` in `js/lock.js`.

## Consequences

- Kiting is a skill expression: you trade the free facing for a committed target and still have to move well.
- Full movement speed while backpedalling. If kiting turns out too strong, a backpedal slow is the first knob.
- The right stick aim still exists when the lock is not held, for players who want it.
