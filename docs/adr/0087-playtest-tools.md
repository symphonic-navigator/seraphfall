# ADR 0087: Playtest tools for normal runs (F7)

- Status: accepted
- Date: 2026-12-22

## Context

Depth Trials (ADR 0059) tune one depth at a time. Chris now tests whole playthroughs and asked (2026-12-22) for dev-mode
tools in the normal game: the life graph, restarting a depth from its checkpoint and going back at least to the start
of the depth before, an overlay for the depth's foe values and omens, and saving the current build.

## Decision

1. **One panel**, `js/runtools.js`, on `F7` in a normal dev run and as a pause menu row, usable with the pad. In a
   Depth Trial `F7` and that row keep opening the trial's own settings. It covers the left side only, so the life
   graph stays visible.
2. **Depth starts.** In dev mode the first arrival on a depth also keeps the checkpoint snapshot under
   `seraphfall.slot.<n>.cp.<depth>` (about 25 KB each). `rewindTo(L)` copies one over the slot and its checkpoint and
   `resumeRun(slot, { rise: true })` plays on, the same path as a death. The depth in play restarts from the
   checkpoint itself. A new run, ascending and clearing the slot forget them. Going back keeps the starts of deeper
   depths, so one can also jump forward again.
3. **The depth's own values** live in `G.run.tune['tier:depth']`, only what differs from the shipped `DEPTH_TUNE`;
   `runShip` lays them over it. They are per run, not the Depth Trials' table: old trial values must not change a
   playthrough unseen.
4. **What a depth was built with** (`G.levelBuild`: pack size, chosen omens) is saved with the run and each depth
   record, and used when it is rebuilt after a reload or a walk back. Without it a pack size changed mid-depth would
   make the layout signature differ, and a reload would throw the depth's progress away. A restart or a death builds
   with the values as they are now.
5. **Frenzy and Ironhide** sit on the foes, so each foe carries a mark and `syncOmenFoes` puts them on or takes them
   off as the depth's omens change. This also fixes foes losing a key-stirred Frenzy or Ironhide after a reload.
6. **Cheat mark.** Changed values or omens, and any restart in Hardcore, end the run's achievements. The mark,
   the values and the time played now survive a death and a restart (the mark was lost on a death before).
7. **Builds** go into the Lab's character library and the artifact database. They use the existing admin-only
   collection `trials` (id `build-...`, `kind: 'build'`), so the public artifact's database rules stay as they are.

## Consequences

- Runs started before this build have no starts for the depths already passed; they collect from the next new depth on.
- Whoever edits main.js keeps: `initRunTools`, mode `tools` in the loop, `runToolsTick`, `markCheckpoint(first)`,
  `forgetStarts` in `startRun` and `ascend`, and `build` passed to `loadLevel` in `resumeRun` and `goToDepth`.
- Test: `node tools/regress/runtools.mjs`.
