# 0066: Achievements, kept in the browser and shown on the title screen

Date: 2026-12-20. Status: accepted (Chris asked for it on a voice call).

## Context

Chris wanted achievements for the player, stored in their browser, that they can look at from the main menu: which
ones they already have and which are still missing, so they can plan their next run from it. His list: one for every
depth reached, one for every legendary gem found, the first legendary gem refined to the top tiers, the first win
with every class on depth 8, 16 and 24, and the first Apotheosis.

## Decision

- **One module, `js/achievements.js`.** `ACHIEVEMENTS` is built from the game's own tables, so it follows them if
  they change. 47 in five groups:
  - **Depths (24):** `depth.N`, counted across the tiers the way Chris counts them: Normal 1-8, Nightmare 9-16,
    Judgement 17-24. Each tile names the tier depth and its biome title.
  - **Legendary gems (10):** `leg.<a>-<b>`, one per colour pair (5 colours, pair order of ADR 0049).
  - **Refining (3):** `refine.4/5/6`, the first legendary at Seraphic, Halcyonic and Empyrean. Chris said "level 5, 6
    and 7"; gems end at VI, so we read it as the three tiers past the altar's grant. Each tile says from which
    difficulty the tier is reachable (`DIFFICULTIES[].refineTo`).
  - **Victories (9):** `win.<path>.<tier>`, the Archon slain with each path on each tier (depth 8, 16, 24). Paths,
    not the six heroes: the hero is look only. Blade and Mystic are listed with the "work in progress" note
    (ADR 0057).
  - **Apotheosis (1).**
- **How they are earned.** `achTick` (every frame from main.js, scans once a second) grants the depth the hero stands
  on and every legendary pair and refine tier in the hero's gear, sockets, bag and stash. Scanning instead of hooking
  every way a gem can arrive (pickup, pet, altar, gamble, refine, elite drop) keeps it in one place. `achWin` runs at
  the top of `showWin`, before the save is cleared.
- **Only real runs count.** No achievements in the Balancing Lab, in Depth Trials, or in a run after a debug cheat:
  debug rows marked `cheat: true` (go to depth, god mode, XP, key, loot, legendary, dust, kill all, difficulty, slay
  elites, wound Archon, experimental build) call `cheated()`, which sets `G.run.cheat` (kept in the save) and tells
  the player once with a toast. Toggles such as music, FPS, shadows or the life graph stay free.
- **Storage.** localStorage `seraphfall.achievements` = `{ v: 1, seeded, got: { id: { t, hero, path } } }`. Not
  part of a save slot: they outlive every run, like the unlocked tiers.
- **Old players keep what their saves prove.** On the first start with achievements, `seedFromSaves()` grants,
  quietly, all depths of every tier already unlocked (winning a tier means walking all of it) and the depths and
  legendary gems of every saved run. Victories cannot be told apart by path afterwards, so they are not seeded.
- **The screen.** Title menu entry *Achievements* (`12 of 47 earned`). The screen shows a progress bar, a *Next up*
  line (the next depth, the next victory of a released path, the next refine tier) and every achievement as a tile:
  earned ones in gold with the date and the hero, missing ones greyed but fully described (never withhold information
  from the player). Arrows / D-pad browse the grid, B or Esc go back, mouse wheel scrolls.
- **Toast** `Achievement: <name>` in gold with the upgrade jingle.

## Consequences

- New depths, tiers, gem colours or paths add achievements on their own; ids stay stable as long as their keys do.
- Check: `node tools/regress/achievements.mjs [shot_dir]`.
