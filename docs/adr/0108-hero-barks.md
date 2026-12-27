# ADR 0108: The heroes speak

- Status: accepted
- Date: 2026-12-24
- Context: hero voices, autosave (ADR 0008), checkpoints (ADR 0086)

## Context

Chris wants heroes with a character of their own, and few words: lines at transitions, never chatter every other
minute. Both Hunters are Scots with a strong accent. Chris picked the voices from eight candidates (the Archer a
deep, bone-dry Highlander, the Ranger a cheeky Glaswegian) and approved the lines, vulgar on purpose.

## Decision

1. **Four moments** to start with: the first visit to the town, entering depth 1, a cast that fails for lack of mana,
   life falling below 25 %.
2. **One table**, `LINES` in `js/barks.js`: hero, moment, clip key, words. Clips are `sfx/barks/<hero>_<key>.mp3`.
   A new line is a clip and a table entry; a `depth<N>` entry makes that depth speak. Heroes without an entry stay silent.
3. **Life:** at most one line per 3 to 4 minutes (drawn anew each time). Against trash one per minute, but only if life
   was above 90 % since the last one. A named or Uber elite, a Unique or the Archon within 20 m, now or in the last 5 s,
   makes it no trash fight. Only the fall through 25 % counts, not being low.
4. **Mana:** the first failed cast, then again only after 5 minutes and once the pool was above 75 % in between.
5. **Town and depth** lines are said once per hero (depths once per difficulty). With the sound off they are kept.
6. **Never two lines at once**, 8 s of silence after each, and not over the Archon's own voice. A wound or an empty pool
   that has to wait is dropped, an arrival waits. No line twice in a row; each life line is heard once before any returns.
7. **Memory** is `G.run.barks` (a clock of play time and what was said when), so it is in the save. A reload, a death
   (`carryRun`) and ascending keep it. Older saves have none and start fresh: such a hero greets the town once more.
8. The Balancing Lab and Depth Trials stay silent (but see the Archon's lines below).

## Addendum, 2026-12-24: all six heroes

Chris picked voices for the other four, from seven candidates each: the Mage and the Witch are Russian, arrogant and
smug; the Warrior and the Valkyrie are Norwegians speaking English, cynical and deadpan. Each has the same seven lines
as a Hunter (town, depth 1, mana, four for life). The rules did not change. Blade and Mystic stay dev-only (ADR 0057).

## Addendum, 2026-12-26: two lines for the Archon

Chris wants each hero to answer the Archon, and to say a second line when Seraphfall appears.

- `barkScene(moment)` speaks at once, when a staged scene asks for it: `archon` in the opening as the camera comes home
  (`OPENING.hero`), `seraphfall` in the change after the third flame, in the dark while its song is still quiet
  (`CHANGE.hero`). It doesn't wait its turn, and it drops a line that was about to come.
- Whoever watches the scene hears the line every time. Whoever skips it hears it once per run and difficulty.
- The boss test speaks too: Depth Trials allow these two lines, since they change nothing in the fight. The Lab stays silent.
- The music is not lowered for them; they are a little louder than other lines (`BARKS.scene.gain`).
- The first lines are the ones the voices were cast with. Chris chose the second ones from two proposals each. He wants
  them balanced: no line repeats the joke of another one.

## Addendum, 2026-12-26: Chris' takes

Chris picked a take for each of the 28 everyday lines of the Mage, the Witch, the Warrior and the Valkyrie. 15 clips
changed; all takes in the game are now his choice. `valkyrie_life4` is lifted by 5 dB with a limiter, since her pause and
low voice left the picked take far quieter than the others.

## Consequences

- Lines follow the Effects volume and the mute switch. The clips load when that hero first plays.
- There is one mana line per hero, so that one can come twice in a row, at least 5 minutes apart.
- Hooks to keep: `barkTown` in `zoneTravel`, `barkDepth` in `loadLevel`, `updateBarks` in `updatePlay` (main.js),
  `noMana` in entities.js, `carryRun` in save.js.
- Hooks to keep: `barkScene` in opening.js (`updateOpening`, `settle`) and archonscenes.js (`changeTick`).
- Check: `node tools/regress/archon-lines.mjs` for the Archon's lines, and `node tools/regress/barks.mjs` (all six heroes; `. mage,witch` as arguments plays only those).
