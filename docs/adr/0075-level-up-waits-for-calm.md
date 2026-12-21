# 0075: The level-up choice waits until the fight is over

Date: 2026-12-21. Status: accepted (Chris asked for it on a voice call).

## Context

A level-up paused the game and opened the choice of three cards the very frame the XP came in. XP comes from kills,
so this nearly always happened in the middle of a fight. Chris found that unpleasant: the flow of the fight breaks,
and the player has to switch from combat to a menu while foes are still winding up around them.

## Decision

- The level-up itself still happens at once: XP, the gold flash, the sound and the toast. Only the **choice screen**
  waits. While it waits, the toast adds "(choose once the fight is over)" and the XP ring keeps its `ready` glow.
- The choice opens once the hero has been **out of combat for `LEVELUP.calm` (1.5 s)**. In combat means any of:
  - an alerted foe (`e.active`, alive) within `LEVELUP.range` (16 m, the same as the portal's alert range),
  - the Archon fight (`G.bossActive`),
  - the hero was hit less than `calm` seconds ago (`p.lastHurtT`, set in `damagePlayer`), which covers ranged foes
    out of range and lingering hazards.
- In town there is never combat. `G.inCombat` and `G.calmT` are updated every play frame by `updateCombatCalm()` in
  `js/main.js`; other systems may read them.
- No time cap: a long fight (the Archon) simply delays the choice until it is won.

## Consequences

- Several level-ups during one fight queue up as before (`p.levelUps`) and open one after the other afterwards.
- A foe that stays alerted but cannot reach the hero keeps the choice closed; walking away or killing it ends that.
- Regression test: `node tools/regress/levelup-calm.mjs`.
