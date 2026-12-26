# ADR 0133: Whoever falls to the Archon rises right before his gate

- Status: accepted
- Date: 2026-12-26

## Context

A death sends the run back to the start of the depth (ADR 0086). On depth 8 that meant clearing the whole Sanctum
again, key and all, for every new try at the Archon. Chris (2026-12-26): the point of no return and the respawn for
the boss fight is directly before the gate; a hero who stands right there to open it and then dies rises there.

## Decision

1. **The checkpoint moves to the gate.** `updateDoors` (`js/entities.js`) calls `bossHooks.gate` when the hero comes
   to stand before the Archon's gate (within the 1.9 m that open it) with the key, or with the gate already open.
   `holdGate` in main.js then takes the normal checkpoint, marked `gate: true`. This happens before the key turns, so
   a risen hero stands there with the key and the gate opens anew.
2. **Each arrival counts.** Someone who opens the gate, goes to town first and then comes back would otherwise lose
   that trip. Every new approach overwrites the checkpoint, until the fight begins.
3. **Risen at full life and mana.** A hero may reach the gate nearly dead; kept like that, every try would start so.
4. **The fight starts over.** Rising rebuilds the depth from its seed (as every rise does), so the halls the opening
   tore down stand again, omens hold until the fight begins, and the Archon is in his first form. The opening is
   skippable once seen. The song of his first form starts from the top (`top` in `MUSIC_TRACKS`); before, it went on
   where the lost fight had stopped. `bossdark` always started from the top.
5. **Said to the player:** a line at the gate, the death screen, the class screen and the compendium.
6. Unchanged: Hardcore ends with a death. The Lab, trials and boss tests keep no checkpoints. Optional Unique bosses
   have no respawn point of their own. A death on depth 8 before the gate still goes back to its start.

## Consequences

- If a new build generates depth 8 differently, the hero starts at its entrance, as with any save (ADR 0008).
- The F7 tools' "restart depth 8" uses the start kept in dev mode, never the checkpoint at the gate.
- The run log marks such a new try with `how: 'gate'`.
- main.js publishers keep `bossHooks.gate = holdGate` and the `s.gate` part of `resumeRun`.
- Test: `node tools/regress/archon-gate.mjs`.
