# 0032: A stun or snare interrupts a foe's wind-up

- Status: accepted (2026-12-19, Chris)

## Context

Chris asked whether the Blade's Shield Charge can break a red, telegraphed attack. It could not. The stun (`e.snareT`, shared with the Hunter's snare trap) only skipped the foe's AI step, so the wind-up timer froze. The red warning circle kept its own clock and faded, and when the stun ran out the foe finished the wind-up and struck: an unannounced slam right after the charge, which is the opposite of what a stun should feel like.

## Decision

When a foe is stunned or snared while `e.state === 'windup'`, `interruptAttack(e)` in `js/entities.js`:

- removes the telegraph (`telegraph.dead = true`, so `updateTelegraphs` drops it without firing),
- puts the foe back to `chase` and clears the slam target,
- sets its cooldown to the rest of the stun plus half its attack cooldown, so it can't start a new wind-up the moment it wakes,
- shows a yellow "Interrupted" number.

This covers every foe that can be stunned: named elites, keybearers and crowned guardians are interrupted too (their stun is shorter, 0.5 s, which is the trade-off already). The Archon is never stunned or snared, so its attacks can't be interrupted. Pressure moves (pounce, rush, leap) were already cut short by a stun.

## Consequences

- The Shield Charge becomes a real answer to a telegraphed slam, not only damage plus a pause; the Hunter's trap gains the same property.
- Balance sim does not model wind-up timing, so it is unaffected.
