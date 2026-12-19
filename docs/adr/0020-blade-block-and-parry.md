# 20. The Blade blocks with the shield: hold Y to block, tap for the charge, a perfect block parries

Date: 2026-12-19 · Status: accepted

## Context

ADR 0013 gave the Blade a shield and left blocking for later. In a voice call Chris specified it: the Y button
should raise a block at once (Dark Souls style), a quick tap should still be the Shield Charge, a perfectly timed
block should reward an attack right after it, and the shield should protect against ranged damage from the front
even when it is not raised.

## Decision

- **Tap vs. hold on Y.** A press raises the block in the same frame. Let go within 0.2 s (`PLAYER.block.tap`)
  and the press was a tap: the shield comes down and the Shield Charge goes off (mana and cooldown as before).
  Holding longer keeps the block up until you let go. Blocking never costs a press: a tap that caught a hit
  still charges. Holding Y after a dodge roll raises the shield again (no tap, no parry window).
- **Block.** Hits from the front (within 70° of where the hero faces, `arc` 1.22 rad) lose 70 % of their damage
  (`reduce`) for 4 mana each (`mana`); without the mana the guard breaks for 0.8 s and that hit gets through.
  Blocked hits push the hero back less and show as "(blocked)" in the death recap. Behind the shield the hero
  moves at 45 % speed and turns toward the stick at 7 rad/s instead of at once (target lock and the right stick
  still aim directly). Swinging lowers the shield; it comes back up after the swing while Y is held.
- **Perfect block.** A hit inside the first 0.15 s (`perfect`) of a fresh raise is stopped completely ("Parry!").
  The hero's next blow that lands, combo swing, Cleave or Shield Charge, deals +50 % (`parryMul`) damage
  ("Riposte!"), but only within 1 s (`parryWin`) after the shield comes down; the window does not run while the
  shield is still up. A swing that hits nothing keeps the bonus for later in the window.
- **Ranged guard.** Raised or not, the shield stops 30 % (`ranged`) of ranged damage from the front: enemy
  projectiles, the Archon's Lance of light and the Hymn. Raised, both cuts stack (0.3 × 0.7 of a ranged hit
  gets through). `damagePlayer(amount, fromX, fromZ, src, { ranged, at })` marks ranged damage; `at` is where it
  came from when the knock-back point differs.
- **Balance.** The simulator has no facing and does not model blocking (a skill, like dodging, folded into its
  avoid rates); it now feeds ranged hits through the shield with the hero facing the shooter half the time.
  Blade average, 300 runs, seed 7: 94.0 % → 94.3 % reach the Archon.

## Consequences

Y no longer fires on press for the Blade: the charge leaves 0.2 s later, on release. Every new ranged attack
should pass `{ ranged: true }` to `damagePlayer`. Blocking feel (timing windows, mana per hit) is tuning in
`PLAYER.block` and waits for Chris' playtest.
