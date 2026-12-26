# ADR 0086: Depth checkpoints instead of permadeath, Hardcore as an option

- Status: accepted; the checkpoint before the Archon's gate was added by [ADR 0133](0133-respawn-before-the-archons-gate.md)
- Date: 2026-12-21

## Context

Until now every death ended the run and emptied its save slot (ADR 0008, ADR 0018). With a full run taking about
3.5 hours per class (Normal 1.5 h, Nightmare 1 h, Judgement 1 h), losing everything to one bad fight is too harsh
for most players. Chris' design (2026-12-21, voice call):

- autosave at the start of every depth;
- when the hero dies, the run continues only from that last depth-start save, so dying costs the current depth's
  progress;
- an optional **Hardcore** mode with permadeath, chosen when a new run begins;
- the achievements about completing depths, difficulties and the game get Hardcore variants.

## Decision

1. **Checkpoint = the autosave taken on arrival.** `markCheckpoint()` (`js/save.js`) flags the next `saveNow()`
   to also write its snapshot to `seraphfall.slot.<n>.cp`. main.js calls it right before the save that follows
   every arrival on a depth: a new run (`startRun`), the stairs down **and** up (`takeStairs`), ascending to the
   next tier (`ascend`). A run resumed without a checkpoint (saved before this change) takes its first one at the
   resume spot. Town trips and waypoint travel are not arrivals. The Lab and Depth Trials never set one.
   The snapshot is the same as any autosave (hero, gear, bag, dust, XP, the depth's seed, the other depths'
   records), so restoring it reuses `resumeRun` unchanged.
2. **Death** (`onHeroDeath`, once per death; called by `tickSave` the frame the hero falls and by the death
   screen): in a normal run the checkpoint is copied over the slot's run straight away, with `run.deaths + 1` and
   the real time played kept. So a reload right after a death lands on the checkpoint too: there is no
   reloading out of a death, as before. In a Hardcore run the slot and its checkpoint are cleared (permadeath).
3. **The death screen** says what happens: *rise again at the start of depth N* (confirm), with the note that
   everything won on this depth since arriving is lost; or, in Hardcore, *Your legend ends here* and a new
   descent. Rising runs `resumeRun(slot, { rise: true })`: straight into play with 2 s of invulnerability instead
   of the pause menu. Back goes to the title with the run kept in its slot.
4. **Hardcore** is `G.run.hardcore`, saved with the run and carried into the next tier on ascending. It is picked
   on the class screen with the lock-item button (Y / △ / R, or a click on the line) and cannot change later. It is
   always visible there with a one-line explanation of both modes (never withhold information from the player).
   The HUD badge, the slot list and *Continue* show ☠ Hardcore; normal runs show their death count in the slot
   list and the run stats.
5. **Achievements:** the Depths (24), Victories (9) and Apotheosis get Hardcore twins `hc.<id>` in three new groups
   (Hardcore depths, Hardcore victories, Hardcore Apotheosis), 81 in all. A Hardcore run earns both the plain and
   the Hardcore one. Legendary and refine achievements have no twins: they are about items, not survival.
   Old saves are not seeded into the Hardcore groups (no Hardcore runs existed).

## Consequences

- Dying is a setback, not the end: the time on one depth (about 10-15 minutes) is what a death costs.
- Since a checkpoint is the state on arrival, the boss depth's checkpoint is the start of the Sanctum: a fallen
  hero tries the Archon again.
- A slot now holds up to two entries (run + checkpoint, about 25 KB each).
- Every main.js publisher must keep `markCheckpoint()` before the saves in `startRun`, `takeStairs` and `ascend`,
  and `showDeath()` in place of the old `clearSave()` on death.
- Test: `node tools/regress/checkpoints.mjs`; `tools/regress/achievements.mjs` counts 81.
