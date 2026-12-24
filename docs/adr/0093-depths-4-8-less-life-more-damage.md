# ADR 0093: Depths 4-8: less foe life, a little more damage

- Status: live since 2026-12-23, depths 5, 7 and 8 approved by Chris 2026-12-24, depth 6 played and liked; the Archon's last damage raise not replayed yet
- Date: 2026-12-23
- Changes: ADR 0067 (the shipped values of depths 4-8)

## Context

On his first real run into Normal depth 4 Chris found trash and elites far too tanky, while the damage was low enough to
play half AFK. His fight logs (#846-#865) show three effects on top of each other:

- **The depth's own multiplier**: foe life x3.01 against x1.10 on depth 3.
- **The Ironhide omen**: another x1.5, on elites too. A brute had 1625 life and took 30 hits, against 8 to 10 on depth 3.
- **The curve assumed too strong a hero.** Compared by gear sheet with his real run:

  | | real run | hero of the curve |
  | --- | --- | --- |
  | Depth 4, damage per second | 167 on arrival, 198 later | 182 |
  | Depth 4, effective life | 231-242 | 321 |
  | Level on arrival, depth 4 | 2, reaches 3 there | 3 |
  | Growth of damage, depth 3 to 4 | about x1.35 | x1.65 |

  The level table is about one depth early, every piece had a good roll, and the armor carried three rubies where he
  wears one ruby and two topazes. Elite life grew x3.3 from depth 3 to 4 while his damage grew x1.35.

## Decision

Depth 4 takes the values Chris set live: nd 1.63, nh 1.91, ed 1.42, eh 1.95, uh 1.09. Keeping elite fights as long as on
depth 3 for his real damage gives about x1.9, so his value and the calculation agree.

Depths 5-8 follow from depth 4 for a corrected hero (one level later from depth 4 to 6, average rolls, one ruby and two topazes):

- elite life grows with the hero's damage, all damage with the hero's effective life;
- trash life stays below that growth (2.00 / 1.94 / 1.75 / 2.13), so trash falls faster on deeper levels;
- pack sizes stay.

Lab bot with the corrected hero, 16 fights each, depths 4 / 5 / 6 / 7 / 8:

| | 4 | 5 | 6 | 7 | 8 |
| --- | --- | --- | --- | --- | --- |
| Trash, seconds per kill | 1.22 | 0.98 | 1.00 | 0.70 | 0.70 |
| Named elite, seconds | 9.9 | 10.1 | 7.2 | 8.7 | 11.3 |
| Uber Elite, seconds | 16.6 | 19.6 | 18.5 | 19.9 | 22.5 |
| Uber Elite, won of 16 | 10 | 10 | 10 | 14 | 11 |

### Update 2026-12-23, evening: trash life down once more

In his second run Chris lowered trash life on depth 4 from x1.91 to **x1.76**. His gear on arrival was again near the
corrected hero (157 damage per second, 255 effective life), this time without borrowed gems, but trash took about 1.5 s
per kill and brutes 15 hits. Depths 5-8 follow by the same 8 %: 1.84 / 1.79 / 1.61 / 1.96. Elites stay: at x1.95 most named ones fell in 4 to 16 s.

Bot, 16 fights each, trash seconds per kill on depths 4-8: 1.16 / 0.97 / 0.86 / 0.63 / 0.63. The table and the trash
values above show the state before this change.

### Update 2026-12-23, night: depth 5 at Chris' values

Depth 5 trash felt too easy, first because of the Glass Cannon omen, then still without it. Chris raised it live and
liked the result, so depth 5 ships his last values: nd 1.96, nh 2.44, ed 1.68, eh 2.56, uh 1.04 (before: 1.76 / 1.84 /
1.53 / 2.36 / 1.09). His hero was ahead of plan (level 4, 244 damage per second), so the values were checked with
heroes at level 2, as the new level curve (ADR 0098) gives on arrival. Bot, 20 fights each:

| Hero on arrival | damage per second | trash, s per kill | elite, s | Uber, s | Uber won |
| --- | --- | --- | --- | --- | --- |
| Chris' gear, level 4 | 244 | 1.02 | 9.3 | 17.9 | 16 |
| Chris' gear, level 2 | 219 | 1.05 | 10.2 | 20.8 | 17 |
| His depth 4 bow gear, level 2 | 190 | 1.20 | 11.4 | 24.1 | 16 |
| Corrected hero, level 2 | 216 | 1.23 | 8.6 | 19.2 | 11 |

So they hold; a fresh hero needs up to a fifth longer per trash foe. Depths 6-8 follow below.

### Update 2026-12-23, late night: depths 6-8 for tier IV gems

Two targets from Chris: the player is expected to wear tier IV gems in every socket on depth 7 (rather ask for more
merging than for less; upgrading gear is part of the game like dodging), and from depth 5 on the average kill time of
trash falls slightly while elites, Uber Elites and bosses stay level.

Fitted from depth 5 with a hero at the arrival level (3 / 3 / 4) who wears tier III in all nine sockets on depth 6 and
tier IV on depths 7-8 (sapphire bow, emerald quiver, ruby and topaz armor, amethyst jewellery):

| Depth | nd | nh | ed | eh | uh | before (nd / nh / ed / eh / uh) |
| --- | --- | --- | --- | --- | --- | --- |
| 6 | 1.84 | 2.40 | 1.58 | 2.94 | 1.08 | 1.65 / 1.79 / 1.44 / 2.56 / 1.09 |
| 7 | 2.00 | 3.00 | 1.72 | 3.25 | 0.96 | 1.57 / 1.61 / 1.37 / 2.89 / 1.09 |
| 8 | 1.92 | 3.45 | 1.65 | 3.40 | 0.96 | 1.63 / 1.96 / 1.42 / 3.36 / 1.09 |

Bot, seeds 9000+; trash 40 fights per cell, elites and Ubers 32 (depth 5: 40). Elites and Ubers do not depend on nh,
which was fine-tuned after their runs:

| Depth, gems | trash, s per kill | elite, s | Uber, s | Uber won |
| --- | --- | --- | --- | --- |
| 5, tier III | 1.29 | 11.4 | 25.5 | 29 of 40 |
| 6, tier III | 1.19 | 12.1 | 24.9 | 28 of 32 |
| 7, tier IV | 1.12 | 10.9 | 26.8 | 31 of 32 |
| 8, tier IV | 1.10 | 12.7 | 24.0 | 25 of 32 |

A hero with tier III everywhere wins 15 of 24 Uber fights on depth 7 and 17 of 24 on depth 8. That is intended.

Reachability (`tools/curve/gemset9.py`): tier IV can only be fused once depth 7 has been reached, so nobody arrives
there with it. A player who makes 80 % of the calls right (a perfect one) has tier IV in 5 (7) of nine sockets halfway
through depth 7 and in 7 (8) on arrival at depth 8. Gems, not dust, are the limit. Unique bosses skip these values.

### Update 2026-12-24: brutes hit less hard, Glass Cannon fades

Chris died on depth 5 to single blows, all under Glass Cannon and all from brutes: 204 of 197 life (#1166, follow-up of a
mighty Uber Elite), 148 (#1171, slam of a mighty named elite), 163 (#1173, #1175, plain Pit Fiends). A brute starts at 2.1 x
a warrior's hit, and elite x1.2, mighty x1.4, Uber x1.1, charge x1.3, the depth's factor and the omen's x1.5 multiply on
top. His aim: no single blow far above half the life, without the omen.

A hard ceiling per blow was live for about two hours; Chris prefers tuning, so it is gone again. Instead:

**Brute factors in `DEPTH_TUNE`** (Normal only, damage only, nothing else touched):

| | depth 1 | 2 | 3-4 | 5-6 | 7-8 |
| --- | --- | --- | --- | --- | --- |
| `br` all brutes | - | - | - | 0.70 | 0.60 |
| `bm` mighty brutes (x1.4 -> x1.2) | - | 0.86 | 0.86 | 0.86 | 0.86 |
| `bu` Uber brutes (their extra taken back) | - | 0.61 | 0.91 | 0.91 | 0.91 |
| `bc` opening charge of brutes (x1.3 -> x1) | 0.77 | 0.77 | 0.77 | 0.77 | 0.77 |

The hardest blow of a mighty brute Uber Elite falls from 112-128 % of the life of a hero in normal gear to 46-47 % on
depths 5-8, from 133 / 88 / 89 % to about 54 % on depths 2-4. Normal and plain elite brutes on the hand-tuned depths
1-4 are unchanged.

**Glass Cannon fades (Chris' idea).** Up to the average blow of the depth it adds its full +50 %. Above that it adds only
what an average blow gets, so its share falls (+25 % at twice the average) and a harder blow always stays the harder one.
The average is `GLASS.avg` 13 (about a warrior's strike) x the depth's scaling; landed blows in his run measured 13.9 to
11.8 on depths 1-5. The curve holds on every difficulty. The hero's own +50 % stays.

| Blow (197 life) | before, without / with omen | now, without / with omen |
| --- | --- | --- |
| Uber follow-up, #1166 | 136 / 204 | 75 / 98 |
| Mighty elite slam, #1171 (as built: 155 / 232) | 99 / 148 | 93 / 116 |
| Pit Fiend slam, #1173 | 109 / 163 | 75 / 98 |

Test: `tools/regress/brute-blow.mjs`.

## Depth 5 approved (2026-12-24)

Chris played depth 5 through and approved it, with one change: the Uber Elites lived a little too long, so their life
drops by 6 % (`uh` 1.04 to 0.98). In his run Gor'thul (warrior, Stoneskin) took 31 s from first hit to death and Azkhar
(brute) 21 s; the bot had predicted 25 s. The approval holds for a run with Bloodless, Glass Cannon and Quicksilver.
Depths 6-8 keep their values until he has played them.

Gor'thul's Strike, Follow-up, Strike dealt 282 damage in 2.5 s once (197 life, Glass Cannon). The brute factors do not
reach a warrior. Chris liked the fight and wanted 7 % off the combo as a precaution, no more: `wc` 0.93, on the Strike and
the Follow-up of warrior Uber Elites on depth 5 only. Under Glass Cannon the drop is about 5 %, because the omen's share
of a heavy blow is a fixed amount.

## Depth 7: brutes fall faster (2026-12-24)

In Chris' first nine fights on depth 7 (Ironhide at +50 %) two named brutes with Stoneskin took 60 and 56 s, longer than an
Uber Elite on depth 6; a normal Colossus took 21 hits, a Pit Fiend on depth 6 took 13. Brutes start at 15 % physical
resistance, so Stoneskin's +40 brought them to 55 % and nearly doubled the fight. Chris chose both changes:

- `bh` 0.85 on depth 7: normal and named brutes have 15 % less life, Uber Elites keep theirs.
- Stoneskin gives a brute +20 instead of +40 points, on every depth and difficulty; other foes keep +40.

Expected from his fights with Ironhide at +30 %: about 30 s for a named brute with Stoneskin, 23 s without the omen.

## Depths 7 and 8 after Chris' whole run (2026-12-24)

Depth 7 felt "very tough" and still "too easy", depth 8 (old values, no omens) "a bit slow" and "a touch" too easy. His
log agrees: 1.96 s of combat per kill on depth 7 (Ironhide on) and 1.64 s on depth 8, against 1.15 s on depth 6 and a
planned 1.1 s; no death on either, lowest life 37 % and 17 %.

| | nd | nh | ed | eh | ud | uh | bm | new |
|---|---|---|---|---|---|---|---|---|
| Depth 7 | 2.00 to 2.40 | 3.00 to 2.45 | 1.72 to 1.90 | 3.25 to 2.90 | 1.00 to 0.91 | 0.96 to 1.08 | 0.86 | `sh` 0.75 |
| Depth 8 | 1.92 to 2.25 | 3.45 to 2.70 | 1.65 to 1.85 | 3.40 | 1.00 to 0.89 | 0.96 to 0.86 | 0.86 to 0.83 | `bh` 0.85, `sh` 0.75 |

- `sh`: life of normal and named shades. They resist 60 % of physical damage by nature and were the slowest foes to kill.
- `ud` offsets `ed`, so Uber Elites' blows stay where they were. Depth 7's `uh` offsets `eh`; depth 8's Uber Elites lose 10 % life.
- Depth 8 gets less extra damage than first proposed (+17 % instead of +28 %): omens are coming to depth 8 (ADR 0114).
- `be` 0.65 (added after Chris replayed both depths the same evening): named brutes lose a further 35 % life. Trash was
  fine by then (1.19 and 1.26 s per kill), other named elites fell in 5-8 s, but named brutes with Stoneskin (5069-5135
  life, 35 % resistance) still held for 19-31 s. Expected now: about 14 s when focused.

**The Archon on Normal** has 80 % more life and deals 2.25x damage (`ARCHON_NORMAL` in `js/data.js`). Both forms fell in
29 s without bringing Chris below 70 % life, and its hardest hit cost less than a normal Oracle's bolt. The bot with his
gear needed 29 s before and 45-47 s now.
The damage started at 1.25x: Chris then took 43 s and never fell below 77 % life, so he chose 80 % more. At 2.25x the weak
bot wins 16 of 16 fights and falls to 35 % life on average; at 2.5x it wins 12 of 16. Nightmare and Judgement keep their numbers, so their
Archon is now 1.3x and 2.5x Normal's life instead of 2.4x and 4.5x; the compendium shows that. Their damage factors (1.6x and 2.3x) now lie below and level with Normal's 2.25x: raise them when
those tiers are tuned.

**Approval (2026-12-24):** Chris approved depths 7 and 8 after a second run. On depth 7 he already wore his gear
from the end of depth 7 (454 damage/s on the gear sheet, 360 on his real arrival). Depth 7:
1.19 s per kill with Ironhide, Lights Out and Arcane Tide, one death. Depth 8: 1.11 s with Lights Out, Wrath from Above and,
from the key, Bloodthirst, one death; he wore 222 life, 48 armor and tier IV gems in nearly every socket.

**Check with the planned hero (2026-12-24, nothing changed):** average rolls, no legendary gems, tier III on depth 7, 7 of 9 tier
IV on depth 8. Bot, this row's values, no omens; 16 / 20 / 24 fights per cell, the Archon with the weak bot:

| Hero | damage/s | effective life | trash, s per kill | elite, s | Uber, s (won) | Archon, s (won) |
|---|---|---|---|---|---|---|
| Depth 7, planned | 235 | 319 | 0.90 | 9.2 | 26 (22 of 24) | |
| Depth 7, Chris on arrival | 360 | 332 | 0.67 | 6.8 | 17 (23 of 24) | |
| Depth 7, Chris' replay | 454 | 389 | 0.56 | 5.9 | 14 (24 of 24) | |
| Depth 8, planned | 288 | 380 | 0.88 | 9.8 | 23 (23 of 24) | 66 (18 of 24) |
| Depth 8, Chris | 460 | 389 | 0.53 | 6.7 | 14 (23 of 24) | 44 (15 of 16) |
| Depth 8, Chris without his 3 legendary gems | 414 | 420 | 0.60 | 7.4 | 16 (24 of 24) | 51 (16 of 16) |

The legendaries are worth about 10 % damage; most of Chris' lead is item level and rolls. A planned hero survives both
depths but kills trash about 1.6x slower than Chris did, which would feel as tough as depth 7 first did to him. The planned hero is a gear
set in the Depth Trials of depths 7 and 8 (`plannedSet` in `js/trial.js`), so a person can check that.

## Consequences

- Ironhide gives foes +30 % life instead of +50 % on every depth (Chris, 2026-12-24); its loot bonus stays. Depths 4 and 7
  both felt too tough to him while it was on. Simulated with his real hero on depth 7: trash 0.80 s per kill without it,
  1.12 s at +50 %, 0.97 s at +30 %; depth 6 was 0.77-0.87 s. The life values of depth 7 stay.
- Normal depth 8 is the anchor of the scaling test (ADR 0116), so its Nightmare values follow. The test still wears the
  stronger set, so Normal 8 plays a little easier there than in a run.

## Second replay, evening of 2026-12-24 (no value changed)

Chris, own hero (three legendaries), final values, one full depth 8 and two almost complete depth 7 runs:

| Run | s per kill | Named Colossi | Uber | Result |
| --- | --- | --- | --- | --- |
| Depth 8 | 0.94 (was 1.03) | 6.5 to 15 s | 11 s | won, never below 33 % life |
| Depth 7, first | 0.95 (was 1.24) | 14.5 s | 11 s | left before the second Uber, never below 43 % |
| Depth 7, second | 1.25 | 12 s | 10 s | killed by the second Uber at 9 % of its life, with Bloodless |

Seconds per kill are the fight time of a run over all its kills, elites included. The Archon with 2.25x damage took 39 s
for both forms (43 s before), a Feather rain hit 50 instead of 28, and the lowest life was 45 % (77 % before).

He also tried the "Default for depth 7" gear set twice and died after 17 and 34 seconds. That set has no life steal and
no gems in rings and amulet, so it is not the planned hero, whose first human test is still open.
