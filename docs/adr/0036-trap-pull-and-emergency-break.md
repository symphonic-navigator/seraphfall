# 0036: The snare trap pulls small foes together and breaks red attacks

- Status: accepted (2026-12-19, Chris)

## Context

In a fast Hunter run Chris never used the snare trap (Y). Holding one foe for 2.8 s is worth little when the
Hunter kills most foes in a Multishot or two, and the trap had to be set at your feet and walked into, so it
was useless at the one moment a held foe matters: when a big foe winds up a red, telegraphed attack.
Chris picked a combination of two roles. He rejected arrows gaining a bonus when they fly through the trap.

## Decision

`TRAP` in `js/data.js`, logic in `js/trap.js`:

- **Pull (vortex).** When the jaws snap, every ordinary small foe within `pull.radius` (4.5 m) is held at once
  and dragged into the jaws over `pull.time` (0.4 s, with a slight swirl), then held `pull.hold` (2 s more).
  The Hunter gets a tight knot for Multishot. Not pulled: named elites, keybearers, crowned guardians, big
  foes (`r > pull.maxR`, i.e. brutes) and the Archon. A pulled foe mid wind-up is interrupted as before (ADR 0033).
- **Emergency switch.** Setting the trap while a foe within `snapReach` (3.5 m, edge to edge) is winding up a
  red attack, or telling/running a pounce, rush or leap, throws the trap under the nearest such foe; it bites
  at once (no arming delay). The interrupt is made loud: gold ring, sparks, a small screen jolt and a big
  "Attack broken!" label (the generic "Interrupted" number is suppressed for that hit). A tough foe caught this
  way is held `breakHold` (2.2 s) instead of `eliteHold` (1.1 s). The Archon still ignores traps.

## Consequences

- The trap now has two uses: an opener for packs and an answer to a telegraphed slam or gap closer.
- The balance simulator still models the trap as a single hold; the pull and the emergency throw are not
  simulated. Use the Balancing Lab for exact checks.
