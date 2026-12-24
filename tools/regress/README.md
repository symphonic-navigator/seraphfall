# Regression checks

Small headless Playwright scripts for bugs that came out of playtests. Each serves the repo itself and exits non-zero on failure.

```sh
node tools/regress/fuse-cap.mjs   # Mother Wenna's Fuse tab vs the tier cap (ADR 0042)
node tools/regress/roomy-levels.mjs  # hall sizes, corridor width, stairs, foes, determinism per depth (ADR 0047)
node tools/regress/stair-gates.mjs  # one gate per entrance of the stairs hall, never a row of gates along a corridor
node tools/regress/gate-shots.mjs  # nothing gets through the closed gate, at 60, 30 and 20 fps: shots, blasts, chains, traps, foe hits (ADR 0105)
node tools/regress/fight-recorder.mjs   # dev-mode fight recorder: numbered fights saved to the database (ADR 0048)
node tools/regress/run-log.mjs   # run log: legs per death and depth, drops, dust, omens, reload, kept hero in a trial (ADR 0101)
node tools/regress/caster-escape.mjs  # casters glide away when targeted (ADR 0049)
node tools/regress/levelup-calm.mjs   # level-up choice waits until the fight is over (ADR 0075)
node tools/regress/gearsim.mjs 5 3   # gear sheet + gem study for all three paths (depth-5 gear, Perfect gems), ADR 0051
node tools/regress/gem-pouch.mjs  # fixed gem pouch pages, pyramid, colour order (ADR 0050), direct pick of legendaries (ADR 0091)
node tools/regress/upgrade-all.mjs  # Upgrade all (LT/U), close rules with the pet errand, HUD +N, glowing pill (ADR 0061)
node tools/regress/bigmap.mjs [shot_dir]  # full-screen map: D-pad down / N toggle, drawing, game keeps running (ADR 0064)
node tools/regress/hud-hints.mjs [shot_dir]  # skill bar: trap blink near elites, Map/Upgrade slots, D-pad up = Upgrade all in the inventory
node tools/regress/low-life.mjs [shot_dir] [root]  # screen edges pulse red below 25 % life, playfield stays clear (ADR 0104)
node tools/regress/elite-legendary.mjs  # named elites 2 % / Uber Elites 9 % legendary drops, none on reset depths or in the Lab (ADR 0065)
node tools/regress/depth-trials.mjs  # Depth Trials: default sets, foe multipliers, replay, outcomes, slots untouched (ADR 0059)
node tools/regress/hpgraph.mjs    # life graph statistics: min, drop, taken/gained, pauses (ADR 0063); plain Node, no browser
node tools/regress/kb-newcomer.mjs [root] [shot.png]  # first steps, two mouse buttons at once, held Multishot, F lock, pad unchanged (ADR 0109)
node tools/regress/controls.mjs  # keyboard + mouse presets, click-to-move, right-click equip, Blade hold combo (ADR 0072)
node tools/regress/pet-offering.mjs [shot_dir]  # what the pet takes to town is dust at once; locked items, upgrades, gems stay; old saves (ADR 0099)
node tools/regress/companion.mjs [shot_dir]  # animal companions: pet appears, fetches gems, leaves gear, idle tricks (ADR 0054)
node tools/regress/gains.mjs  # upgrade gain floaters on close + quick upgrade on D-pad up / U (ADR 0062)
node tools/regress/achievements.mjs  # achievements: earned in real runs only, survive a reload, title page (ADR 0066)
node tools/regress/checkpoints.mjs   # depth checkpoints: death rises at the depth start, reload can't skip it; Hardcore ends the run (ADR 0086)
node tools/regress/post-mortem.mjs [shot_dir]  # death screen: only what mattered, one point after the other, first press shows all (ADR 0092)
node tools/regress/runtools.mjs [shot_dir] [part]  # playtest tools (F7 in a dev run): live foe values and omens, restart / earlier depths, build saved (ADR 0087)
node tools/regress/uniques.mjs [shot_dir] [part]  # the twelve Unique bosses: draw, lair, F7, reload, Lab picker, all fights end, held gems in the inventory (ADR 0088)
node tools/regress/boss-test.mjs [shot_dir]  # Depth Trials' boss test: kept heroes, all six fights of depths 6 and 8, reload, saved run untouched (~7 min, ADR 0088)
node tools/regress/uniques.mjs [shot_dir] [part]  # the twelve Unique bosses: draw, lair, F7, reload, Lab picker, all fights end (ADR 0088)
node tools/regress/boss-legendary.mjs [draw|pay]  # Unique bosses' legendaries: 1-2 of 4, kept over reload and death, extra one from the fourth (ADR 0090)
node tools/regress/refset-upgrade.mjs  # Upgrade all with a fixed gear set on, and 400 random bags without (ADR 0093)
node tools/regress/socket-nav.mjs  # D-pad through the gem sockets: all reachable, the way back leads back (ADR 0093)
node tools/regress/secret-ending.mjs [shot_dir] [part]  # the secret ending needs all elites and all old ones met: rule, reload, the Archon's death on Normal and Judgement (ADR 0106)
node tools/regress/loot-labels.mjs  # ground labels with icons, faceted SVG gems, three beam grades (ADR 0081)
node tools/regress/new-loot.mjs  # "+N since you last looked", Gems n/legendary count, legendary sweep (ADR 0068)
node tools/regress/pouch-lift.mjs  # gem pouch at every interface size: page badges and hints inside the panel (ADR 0068, 0080)
node tools/regress/throwaway.mjs  # throwaway gems once a Gems-page lock exists, never legendaries; "mark everything" spares all other gems (ADR 0070)
node tools/regress/pickup-reach.mjs  # loot glides in from 2.8 m, full bag, dropped items stay (ADR 0071)
node --import ./tools/balance/register.mjs tools/regress/smart-loot.mjs  # smart loot odds per path, no browser (ADR 0078)
node tools/regress/ps-glyphs.mjs  # PlayStation glyphs from the pad id, back to Xbox on an Xbox pad (ADR 0079)
node tools/regress/jewel-sockets.mjs  # jewellery sockets open at Resonance 3/3, amulet = how much, rings = how often (ADR 0077)
node tools/regress/barks.mjs  # the Hunters' spoken lines: moments, cooldowns, no overlap, kept over reload and death (ADR 0108)
node tools/regress/key-omen.mjs [shot.png]  # the keybearer's key adds one omen, NEW chip + banner, foes catch up (ADR 0082)
node tools/regress/mimic.mjs  # mimics: share, tell, wake-up, every move, loot, save/restore, Nasty Surprise omen (ADR 0096)
node tools/regress/stage.mjs [shot_dir]  # 16:9 stage on five window shapes, interface size 80-130 % (ADR 0080)
node tools/regress/town-portal.mjs [shot_dir]  # town portal off the path: walking up from the arrival spot never re-enters it, all ways clear (ADR 0095)
node tools/regress/waypoints.mjs [shot_dir]  # waypoint pillars: exit gate, keybearer, up to 3 elites spread out; waking, travel list, depth record (ADR 0084)
node tools/regress/gem-use.mjs  # which gems count for a path: sapphire for all, ruby not in the wand (ADR 0094)
node tools/regress/waypoints.mjs [shot_dir]  # waypoint pillars: exit gate, keybearer, up to 3 elites spread out; waking, travel list, depth record (ADR 0084), a model per biome and state (ADR 0103)
node tools/regress/gem-sheet.mjs [shot_dir]  # every gem description fits its box, all paths, 100-130 % (ADR 0089)
node tools/regress/secret-walls.mjs  # secret walls cave in within 1 m of the hero, hits still work from afar (ADR 0097)
node tools/regress/stride.mjs [shot_dir] [root]  # swift stride: x1.75 out of danger, the speed limit, brakes for foes, attacks and new rooms, no flicker, pet and run log (ADR 0102)
node tools/regress/lights-out.mjs [shot_dir]  # forest, cellars and hell always dark, heaven only under Lights Out, old saves keep their other omens (ADR 0107)
node tools/regress/shrines.mjs  # omen fountains + healing springs: counts, spread, biome looks, omen chip and blink, springs, depth record (ADR 0085)
node tools/regress/trap-exposed.mjs  # how long the snare trap exposes elites, Ubers and Uniques; two traps in a row (ADR 0045)
node tools/regress/lava-roll.mjs  # dodge rolls cross lava when they end on floor; walls and the closed gate still stop them (ADR 0110)
```

Playwright comes from `tools/lab` (`pnpm install` there) or a global install (`NODE_PATH=$(npm root -g)`).
