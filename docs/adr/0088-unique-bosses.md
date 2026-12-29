# ADR 0088: Twelve Unique bosses for depths 2, 4, 6 and 8

- Status: accepted, depth 2 released on 2026-12-22, depth 4 on 2026-12-23, depths 6 and 8 on 2026-12-26: all twelve are in the game (`UNIQUE.released` in `js/uniques.js`)
- Date: 2026-12-22
- Since 2026-12-29 there are four, one per depth, the same on every difficulty (ADR 0151). What follows about the other eight and the draw is history.

## Context

Chris wanted memorable optional foes half way down some depths, a tier above the Uber Elites. From twelve concepts
(three per depth 2, 4, 6 and 8) he decided on 2026-12-22 to build all of them, first only for the dev tools and the
Balancing Lab, because they need balancing. In the finished game every run draws one of the three per depth, and nobody
meets the same one twice on the way through Normal, Nightmare and Judgement: three difficulties, twelve bosses.

## Decision

1. **`js/uniques.js` holds everything** about them: the table `UNIQUES` (life, damage, every number of their moves; all of
   it Lab knobs, group "Uniques"), the draw, the placement and the fights. `js/uniquefx.js` holds their meshes and the
   bar at the top of the screen. The bar names the gimmick in one sentence and shows its meter, because the game never
   hides from the player what they can do.
2. **A fight is a generator.** A boss is an ordinary entry of `G.enemies` with `unique: id`; `updateEnemies` hands it to
   `stepUnique`. Its `script` yields the seconds to wait, `tick` runs beside it for meters and orbiting things. What can
   be shot (hearts, lanterns, cradles) is a small foe with `prop: true`. Shockwaves, pools and shrinking arenas are
   hazards (`HZ`) that die with the fight.
3. **A chamber of its own.** Side chambers are too small for these fights. `generate(L, { lair })` carves one of
   16-18 x 14-16 tiles about half way between start and stairs, only when the depth has a boss, so every other map stays
   as it was for its seed. A map without room for it is rolled again.
4. **The draw** (`drawUnique`) is pure: from the depth's three it leaves out those in `G.run.uniques.seen`. What was drawn
   and slain is saved with the run. It is off until release; a dev browser can switch it on in the F7 panel.
5. **What a depth was built with** (`G.levelBuild.uq`) is saved like pack size and omens (ADR 0087), so a reload finds
   the same boss.
6. **Trial multipliers do not touch them.** `DEPTH_TUNE` belongs to the depth's own foes. A boss's life and damage are
   its table values times threat and difficulty, so the Lab and a run show the same fight.
7. **Loot:** three items rolled one depth deeper, 33 % for a normal gem of the best tier the altar gives, and
   independently 10 % for a legendary gem (not on a reset depth, never in the Lab). *The gems are replaced by
   [ADR 0090](0090-legendaries-from-unique-bosses.md).*
8. **Losing gems is a loan.** The Tithe-Taker's gems stay in their sockets and are only marked dark (`G.darkGems`), so no
   crash, death or reload can lose one.
9. **Models:** twelve generated bodies, rigged with our humanoid rig. Bone heat needs dozens of hand-placed capsules for
   robes and wings, so `rig_humanoid.py` got **envelope weights** (weights by distance over radius per bone); see
   tools/models/README.md. The rigs are `lazy`: about 1.4 MB each, fetched when a boss is about to appear. A plain
   figure stands in until then.

## Balance

Target for the Hunter with the gear carried into the depth: 45-75 s, life down to about a third in a typical fight, no
single hit above 40 % of it, nearly always winnable for an average player. `tools/curve/uniques-fit.mjs` fits life and damage with
the Lab bot, `tools/curve/uniques.mjs` measures. Results for Normal are in `tools/curve/uniques.json`. The bot is a
yardstick: it knows the gimmicks but has no surprise to get over, so the real numbers come from playing them.

Depths 2 and 4 are measured in their reference sets (see the play tests), 6 and 8 still in the older default set.

| Depth | Boss | Gimmick | Won | Time | Lowest life (median) |
|---|---|---|---|---|---|
| 2 | Old Mattock, the Sexton | digs after you by lantern light; shoot the lantern and he is blind | 24/24 | 28 s | 61 % |
| 2 | The Rootwife | hangs out of reach until three sap-hearts burst, then crawls | 24/24 | 37 s | 57 % |
| 2 | The Moth Bride | can only be hurt in candlelight, and snuffs the candles | 23/24 | 29 s | 55 % |
| 4 | The Bellfounder | rings shockwaves with one gap, faster the hotter he gets; quench him in the basin | 24/24 | 62 s | 34 % |
| 4 | The Tallow Abbot | his wax slows and burns; shoot out the wick to stop the fire | 24/24 | 56 s | 28 % |
| 4 | The Tithe-Taker | takes a socketed gem per hit; free the chained debtors to win it back | 24/24 | 56 s | 40 % |
| 6 | Sister Concord | two halves, two life bars; bring both down together or she sews one back on | 24/24 | 56 s | 33 % |
| 6 | Warden Halter | lanterns hold angels that attack whoever is closest, him included | 21/24 | 53 s | 24 % |
| 6 | The Ashen Pilgrim | walks to the light to heal; your hits slow it, a snare drags it back | 24/24 | 57 s | 40 % |
| 8 | The Recording Angel | your own echo repeats your shots four seconds later | 24/24 | 54 s | 34 % |
| 8 | The Lullaby Nurse | standing still puts you to sleep; cradles hatch cherubs | 24/24 | 53 s | 37 % |
| 8 | The Last Herald | each blast breaks the ground away and throws you at the edge | 24/24 | 53 s | 34 % |

Nightmare and Judgement: `UNIQUE.tiers` raises the bosses of depths 2 to 6, because a hero returns there with much
better gear than the difficulty accounts for (without it the Sexton lasted 7 s in Judgement). Results of the same bot:

- Nightmare, 6 fights per boss: 70 of 72 won, 53 to 65 s, median lowest life 21 to 38 %.
- Judgement, 8 fights per boss at depths 2 and 4, 6 at depths 6 and 8: 81 of 84 won, 49 to 71 s, median lowest life
  17 to 39 %.

### Play tests

2026-12-22, Chris, Normal depth 2, well-geared Ranger, before the change below (from the fight recorder):

- Old Mattock: beaten once in 33 s after several deaths. Good and hard, life -5 % (1470 to 1400).
- The Rootwife and the Moth Bride: beaten in 21 s each, too short. Life +10 % (1130 to 1240, 800 to 880).
- With the extra life the bot lost too often to the Rootwife in Nightmare, so the damage factor there fell from 2.2 to
  1.95. The bot, 24 fights per boss at depth 2: Nightmare 62 of 72 won, 53 to 63 s; Judgement 62 of 72 won, 52 to 61 s.
- Same day, second step: his recorded kills were far shorter than the bot's, so both went to +50 % of their first life
  (1700 and 1200), about as long as Old Mattock for him. The bot now needs about 80 s and wins 23 of 24 (Normal). The
  Rootwife is the hardest of the three later on: 8 of 12 in Nightmare, 7 of 12 in Judgement (Moth Bride 11 and 10).
- Principle (Chris): the bosses are optional, so they should be hefty. If one is still too tame, raise its danger next,
  not its life.
- Third step, the Moth Bride's danger (Chris agreed): in his three fights no Dive ever hit and the first candle went out
  after 16 to 18 s, so her darkness never mattered. Now she dives twice in a row (three times in phase 2), the later
  dives aim at where the hero is running, she goes for a candle every round, her swarm puts out the candles it flies over,
  and she sends more moths; hit 23 to 25, life unchanged. The bot takes 144 % of its life instead of 114 % on Normal and
  wins 24 of 24, 17 of 24 in Nightmare, 8 of 12 in Judgement.
- Fourth step, slightly better than average gear (iron bow of item level 2 to 3): the Moth Bride was too hard, Old Mattock
  only fell with a fountain running, the Rootwife is right as she is.
  - Old Mattock: 60 to 80 % of his damage came from the blind sweeps, in the very phase that is meant as the reward for
    shooting the lantern. They come slower (0.6 s warning, longer pause), reach a little less and hit about 18 % softer.
  - Moth Bride, halfway back: one dive in phase 1 and two in phase 2, a candle every second round, the swarm puts out one
    light, fewer moths; hit 25 to 22, life 1200 to 1050.
  - In the lost fight a pack of three dealt 92 of 156 damage. Hunting packs (`updateHunters`) now wait while a Unique
    fights, as they do for the Archon.
  - Bot damage taken on Normal: Mattock 105 to 77 % of life, Moth Bride 144 to 89 %. Nightmare 16 of 16 each; Judgement
    16 of 16 and 13 of 16.
  - Old Mattock's hint line now explains the burning trench of phase 2; the ring's meaning was not clear in play.
- Fifth step, a fixed reference set (Chris, 2026-12-22: "what do we tune against?"). The Rootwife suddenly felt much
  harder although nothing of hers had changed: his gear changes from fight to fight. From now on the bosses of a depth
  are tuned against **one set per depth** and judged by Chris' fights in it, without fountain. Goal: with this set a win
  every second or third try, clearly easier with top gear, and weak gear may lose.
  - The set (`bossSet` in `js/trial.js`): the finds of the depth itself in every slot, as the balance simulator's Hunter
    wears them half way down (`tools/curve/bossgear.mjs`, 221 runs), with the gems of the 80 % model (ADR 0067) after
    half of the depth's drops. Depth 2: item level 2, bow 15, quiver 16, armor 18, rings 12 + 12, amulet 20; Flawless
    sapphire in the bow, Flawless and Chipped topaz in the quiver, Flawless and Chipped ruby in the armor.
  - The bot in it, 24 fights each, all won: Old Mattock 17 s, 19 % of life taken; Rootwife 33 s, 67 %; Moth Bride 28 s,
    39 %. The bot numbers above are from the older, weaker set (item level 1, no amulet) and not comparable.
  - His eight recorded Rootwife fights (3 won, 5 lost) had 93 to 125 damage per second on the gear sheet against 121 of
    the set, but only 120 life against 165: he wears topaz in the armor, not ruby.
  - `F7`, section *Unique boss*: *Wear the reference set* (`js/refset.js`). It stays on over a death, a restart and a
    reload; the hero's own gear is kept with the run and comes back with the same row.
- Sixth step, all three scaled up together. Chris beat each on the first try in the reference set, without omens: easy,
  and about equally hard. His fights (165 life):

  | Boss | Time | Damage taken | Lowest life | Life | Hit |
  |---|---|---|---|---|---|
  | Old Mattock | 32 s | 198 | 79 | 1400 to 2100 | 13 to 17 |
  | The Rootwife | 34 s | 113 | 54 | 1700 to 2050 | 31 to 38 |
  | The Moth Bride | 34 s | 153 | 31 | 1050 to 1250 | 22 to 29 |

  - Against the last two he wore a found bow (41.8 instead of 32.7 damage a shot) in place of the set's. So they get less
    extra life: with the set's own bow all three should now last him about 50 s, and the damage he takes should come
    close to his life plus what he heals. The set now holds: a find put on goes to the bag (`hold` in `js/refset.js`).
  - The factors of Nightmare and Judgement at depth 2 fall by as much ([5.5, 1.95] to [4.2, 1.52], [6.8, 2.1] to
    [5.2, 1.64]), so those tiers stay about where they were: the bot wins 44 of 48 and 44 of 48.
- Seventh step (Chris agreed: "step by step"). His fights after the sixth, full set, no omens:

  | Boss | Won | Time | Lowest life of 165 | Change |
  |---|---|---|---|---|
  | Old Mattock | 1 of 1 | 46 s | 122 | hit 17 to 20, blind 11 to 8 s |
  | The Rootwife | 1 of 3, by the bug below | 67 s, 59 s (lost), 114 s | 62 | life 2050 to 1850, hit 38 to 33 |
  | The Moth Bride | 1 of 1 | 86 s | 59 | life 1250 to 1100 |

  - None of Old Mattock's 13 blind sweeps hit; he is dangerous when he digs, so he is blind for less time.
  - Bug: after 4 s outside the lair a boss gives up, and the fight started over while her life stayed low. The Rootwife
    hung up three new hearts, each worth 12 % of her life, and died without a second phase. Now hearts, halves (Sister
    Concord) and phase stay as the hero left them; only when the boss has healed to full life at home does it start over.
- Eighth step: no boss changed. Chris is content after nine fights in the reference set (no omens, full set):

  | Boss | Won | Time | Lowest life of 165 |
  |---|---|---|---|
  | Old Mattock | 3 of 3 | 56, 57, 58 s | 108, 103, 46 |
  | The Rootwife | 3 of 3 | 64, 52, 68 s | 26, 59, 33 |
  | The Moth Bride | 2 of 3 | 58, 42 s (lost at 53 s, she had 97 life left) | 19, 3 |

  - That is easier than the aim of a win every second or third try, but close: four of the eight wins took him to a fifth
    of his life or less. He knows all three by now.
  - A second row in `F7` puts on the **good set** (depth 2 only; `TRIAL.goodGems`, `bossSet('bow', 2, 'good')`): the same
    pieces with Chris' own gem pick, all tier II: ruby in the bow, two emeralds in the quiver, three topazes in the
    armor, amethysts in both rings and the amulet. It should feel clearly easier, but still a boss fight. The bosses are
    not tuned against it.
  - The numbers say it is not stronger against a boss. Gear sheet, target boss: 94 damage a second against 121,
    120 life against 165; in return life steal (8 %, half of it against a boss), 21 % more move speed and a dodge roll
    every 0.72 instead of 0.92 s. The amethysts work at a third there (`JEWEL.eliteShare`, ADR 0077). The bot, average skill, Normal:

    | Set | Old Mattock | The Rootwife | The Moth Bride |
    |---|---|---|---|
    | Reference (24 fights) | 24 won, 28 s, 48 % of life taken | 24 won, 37 s, 72 % | 23 won, 29 s, 47 % |
    | Good (24) | 24 won, 32 s, 68 % | 23 won, 38 s, 82 % | 24 won, 32 s, 58 % |
    | Good, ruby in the armor (16) | 16 won, 32 s, 45 % | 16 won, 39 s, 66 % | 16 won, 31 s, 35 % |
    | Good, topaz in the quiver (16) | 16 won, 22 s, 33 % | 15 won, 31 s, 83 % | 15 won, 24 s, 53 % |

    The bot makes little of speed; a good player may make more. His fights decide.
- Ninth step: two gems of the good set swapped (Chris), no boss changed. With the set above he won 2 of 2 against Old
  Mattock, 1 of 3 against the Rootwife and 0 of 3 against the Moth Bride.
  - He ran out of mana. The reference set's bow holds a sapphire (mana on hit); the ruby took its place, and the Moth
    Bride brings no foes that drop orbs. During 62 to 92 % of those fights he could not pay for a heal (28 mana): 1, 1
    and 3 heals instead of 4 to 6. Life steal gave about 35 to 50 life a fight.
  - Now a sapphire in the bow and one ruby for one of the topazes in the armor: 103 damage a second against a boss, 150
    life, 16 mana a second instead of 1.6. Wins of the bot with little skill (`--skill novice`, 40 fights a boss; the
    average bot wins nearly all):

    | Set | Old Mattock | The Rootwife | The Moth Bride |
    |---|---|---|---|
    | Reference | 40 | 9 | 34 |
    | Good, before | 37 | 22 | 25 |
    | Good, now | 40 | 34 | 39 |

  - Chris' learning: a boss rewards a balanced build, not min-maxing.
- Tenth step: Old Mattock's hit 20 to 21.5 (+7 %, Chris: "a few percent"); the good set fits now. His seven fights in it
  (150 life, no omens; mana for a heal nearly all the time):

  | Boss | Won | Time | Lowest life of 150 |
  |---|---|---|---|
  | Old Mattock | 2 of 2 | 45, 60 s | 59, 88 |
  | The Rootwife | 2 of 3 | 63, 84 s (lost once, straight after Old Mattock) | 62, 49 |
  | The Moth Bride | 2 of 2 | 40, 49 s | 34, 17 |

  - Bot against Old Mattock with 21.5, 40 fights a set: average skill 40 won in both sets; novice 37 in the reference set
    (40 with 20) and 40 in the good one.
- A good player with good gear is two to three times as fast as the bot, so bot times are an upper bound.

### Sap-hearts

Chris, 2026-12-22: ovals built from hexagon plates (`PROPS.heart` in `js/uniquefx.js`) with glowing seams between them.
While a heart is alive its seams glow slowly up and down (2.4 s) and it swells a little; asleep before the fight, or
burst, the seams stay in their darkest state. A hit flares the seams instead of the usual white flash. A burst heart
stays as an open husk, so one sees what is done.

## Consequences

- Release goes depth by depth (Chris, 2026-12-22: depth 2 first, the others when they are balanced). `UNIQUE.released`
  lists the depths where every run draws one of its three bosses, for every player; `UNIQUE.ready` those that are tuned
  and wait for Chris' word. Depth 2 is out since that evening, depth 4 since 2026-12-23, depths 6 and 8 since 2026-12-26. `F7`, *One drawn boss*, plays it that way beforehand.
  - No repeat over the three difficulties holds for each depth on its own, so it does not depend on the others.
  - The elites' lower legendary chances (ADR 0090) waited until all four depths were out: `uniqueDrawOn()` without a depth
    asks for the full set, `uniqueDrawOn(L)` for one depth.
  - A depth that was built before the release keeps its old layout and draws nothing, so no boss counts as met unseen.
  - The compendium explains the bosses as soon as a depth is released. The achievements came with depths 6 and 8 (ADR 0130).
- Leaving the depth heals (Chris, 2026-12-23): through a portal or to another depth, the boss is back at full life and
  the fight starts from the beginning. Not locked: a trip to the merchant is allowed, chipping it down is not. Stairs and
  a reload build the depth anew, so it stood there fresh already; only the town keeps the depth as it was, so
  `restUniques()` runs at the start of `enterTown`. Leaving only its lair stays as it was: it heals 5 % a second.
- Whoever edits main.js keeps: `restUniques` in `enterTown`, `uniqueToBuild` before `generate`, `placeBuiltUnique` after `tagLevel`, `updateUniques`
  after `updateElites`, `clearUniques` in `disposeLevel`, and `G.run.uniques` in `ascend`.
- Test: `node tools/regress/uniques.mjs` (parts 1-8).

### Depth 4: a reference set from a real run (2026-12-22)

Chris played his own run down to depth 4, so that its set comes from real gear and not only from the model. The
calculated set was far too strong, mostly too tough:

| Hunter, half way down depth 4, Normal | Damage/s | Life | Effective life |
|---|---|---|---|
| Calculated (three rubies, one life pick, two topazes in the quiver) | 246 | 265 | 380 |
| Chris, recorded fights 846-865 | up to 198 | 165 | 231-242 |
| The set now (`TRIAL.bossReal`) | 195 | 165 | 237 |

- Item level and rolls of the model were right (4 and about 1.1). The gems and the level-up picks were not: he plays
  one ruby and two topazes in the armor, emeralds in the quiver, amethysts in the jewels, and took might twice.
- Five tier II gems had leaked from the depth 2 good set into his run (fixed in PR #162). For them the set has one topaz
  and the amulet's amethyst a tier lower than he wore.
- Bot in the new set, 16 fights each, no boss changed:

| Boss | Average | Time | Novice | Lowest life, novice (median) |
|---|---|---|---|---|
| The Bellfounder | 16/16 | 58 s | 15/16 | 50 % |
| The Tallow Abbot | 16/16 | 53 s | 14/16 | 35 % |
| The Tithe-Taker | 16/16 | 50 s | 13/16 | 18 % |

- All three sit in the 45-75 s band. Chris' play test decides the rest. The sets of depths 6 and 8 rest on the same
  assumptions and should get a real run too.

### Depth 4, first step down (2026-12-23)

Chris: "still a bit overtuned". Three recorded fights, all in his own gear (not the reference set) and with Crumbling
Vaults running: #984 Bellfounder won in 81 s, #985 Tallow Abbot lost after 32 s with 62 % left, #990 Bellfounder lost
after 77 s with 33 % left. The falling debris took 17 to 28 % of his damage, so it is left out below. Yardstick: his depth 2
fights in the reference set, which he called right.

| | Boss damage per second, share of his life | Time |
|---|---|---|
| Depth 2, reference set | 1.6 to 4.3 % | 42 to 64 s |
| Bellfounder | 5.2 to 6.1 % | 81 s, about 113 s for the lost one |
| Tallow Abbot | 9.0 % | about 80 s for the lost one |

- Bellfounder: life 5510 to 4150 (-25 %). The toll dealt most of the damage and hit about 3 times in 10 s: its damage
  1.1 to 0.9, the gap a fifth wider, and in phase 2 the second ring follows after 0.75 s instead of 0.42 s, so a hero
  can answer both.
- Tallow Abbot: life 4820 to 3700 (-23 %), hit 41 to 29 (-29 %). One fight only, so the damage is not cut all the way.
- Tithe-Taker: not played yet. Lowered by 15 % in life and hit, to stay level with the other two.
- Bot, reference set, 24 fights each: all won. The novice loses 3.1 / 3.6 / 4.6 % of its life per second, against
  2.3 to 4.8 % on depth 2.
- Nightmare and Judgement multiply the same base, so they came down too; they need their own look before release.

### Depth 4, second round (2026-12-23)

Chris: Bellfounder and Tallow Abbot "could do a little more damage"; the Tithe-Taker is fine. Again his own gear and
Crumbling Vaults (left out below): #996 Bellfounder won in 55 s at 2.0 % of his life per second, #997 Tallow Abbot won in
72 s at about 4 to 4.6 %, then the Tithe-Taker lost after about 60 s with 28 % left, at 5.0 %.

- Bellfounder: hit 18 to 21 (+17 %). Tallow Abbot: hit 29 to 32 (+10 %). Life unchanged.
- Bot, novice, reference set, 12 fights each: 11/12 in 48 s and 12/12 in 41 s, losing 3.6 and 4.3 % per second (before:
  3.1 and 3.6). The Tithe-Taker is at 4.6 %, so the three sit closer together.
- In #997 mana fell from a steady 60 to under 12 for the last 17 s, most likely because the sapphire in the bow was one of
  the held gems. That is the mechanic, but nothing outside the fight's own meter said so. The inventory now marks a held
  gem: dark and struck through in gold in its socket, a line on the gem and on its item, and a row above the stats.

### Tithe-Taker, second phase (2026-12-23)

Chris: "the second phase is rather... powerful". Three recorded fights (#997 lost at 28 %, #1004 won in 54 s, #1005 lost at
16 %), split at the phase change:

| | Life he took per second, phase 1 / 2 | Chris' damage per second, phase 1 / 2 | Mana, phase 1 / 2 |
|---|---|---|---|
| #997 lost | 7.6 / 8.5 | 101 / 59 | 32 / 14 |
| #1004 won | 6.1 / 3.2 | 113 / 121 | 58 / 57 |
| #1005 lost | 9.3 / 8.1 (debris included) | 102 / 56 | 53 / 43 |

His hits are not the problem: in the lost fights the hero's damage halves, most likely because the gems that matter are gone
and there is no quiet moment to win them back. Phase 2 only:

- Every held gem falls out when the scales tip, so phase 2 starts with whole gear.
- Two quill lunges in a row instead of three; 2.2 s of rest after the scales instead of 1.4 s.
- Bot, novice, reference set, 24 fights: all won before and after; it loses 4.0 instead of 4.6 % of its life per second and
  its lowest point rises from 27 to 44 %. That puts him between the Bellfounder (3.6) and the Tallow Abbot (4.3).
- His chained debtors have a model of their own, an old man on his knees in chains, facing the camera. A ring of gold light
  shows around them only while he holds a gem, so it says when freeing one pays off.

### Depth 4 released (2026-12-23)

Chris, after beating all three: "I think we can take this, the build is fairly optimised". His fights, own gear (all tier II
gems, close to the reference set; a better crossbow against the Abbot):

| | Time | Life he lost to the boss per second |
|---|---|---|
| Tithe-Taker #1008 | 55 s | 3.8 % |
| Bellfounder #1008 | 48 s | 4.0 % |
| Tallow Abbot #1010 | 48 s | 2.1 % |

- Reference set, novice bot: 11/12, 12/12 and 24/24 won (Bellfounder, Tallow Abbot, Tithe-Taker).
- Nightmare and Judgement keep their factors. Novice bot, 12 fights each: Bellfounder 9 and 9, Tallow Abbot 10 and 6,
  Tithe-Taker 11 and 10 won, 42 to 49 s. Harder than Normal, still winnable; nobody has played them yet.
- The same bot wins only 1 to 5 of 12 against the depth 2 bosses there. That is worth a look when Nightmare is played.

### Boss test for depths 6 and 8 (2026-12-24)

Chris tests these six in a second pass, with the hero the run log keeps at the end of depth 5 and depth 7 (ADR 0101), not
in the run that tunes depths 5 to 8. Depth Trials could load that hero but had no bosses, the F7 panel had bosses but only
inside the run, so the trials' setup got a boss test (`js/bosstest.js`): real chamber, nobody else, no omens.

- The kept hero is as they arrive on the depth, the boss stands half way down: slightly behind the reference set.
- No numbers changed. Since the level curve (ADR 0098) the reference sets are level 3 and 4 instead of 5. Bot, 12 fights each,
  average / novice wins: Sister Concord 12/6, Warden Halter 12/9, Ashen Pilgrim 12/8, Recording Angel 12/11,
  Lullaby Nurse 12/8, Last Herald 12/12, all 45 to 56 s. The Herald looks tame, Concord and the Nurse hard.
- Play test 2026-12-25, depth 6, kept hero (level 3, 197 life), 11 fights, none with a freeze:

  | Boss | Won | Fight | Damage taken per second | Hardest blow |
  |---|---|---|---|---|
  | Sister Concord | 3 of 3 | 80, 60, 50 s | 2.5 to 3.8 % of life | 23 % |
  | Warden Halter | 3 of 6 | 27 to 68 s | 8 to 15 % | 33 % |
  | Ashen Pilgrim | 2 of 2 | 40, 32 s | 5.6 to 7 % | 40 % |

  Chris: Concord too easy, the Warden "looks good, now and then I die there". So the Warden is the yardstick of depth 6 and
  stays. Concord's damage 17 to 26 (hardest blow about 36 %), the Pilgrim's life 3160 to 3950 (too short; his blow is hard
  enough). Bot, 12 fights, average / novice wins: Concord 9/0, Pilgrim 12/4. The novice bot is far too pessimistic here:
  before, it gave Concord 6 and the Warden 9 of 12.
- Depth 8, same evening, planned hero (240 life), one win each at the first try, "all three too easy" (Chris):

  | Boss | Fight | Damage taken per second | Lowest life | Life | Damage |
  |---|---|---|---|---|---|
  | Recording Angel | 97 s | 7.4 % of life | 46 % | 5820 to 4400 | 19 to 30 |
  | Lullaby Nurse | 94 s | 9.1 % | 38 % | 4990 to 4200 | 27 to 35 |
  | Last Herald | 104 s | 4.0 % | 68 % | 6670 to 5000 | 12 to 22 |

  Aim: about 60 to 75 s and the Warden's 10 % per second, hardest blow (the Nurse's hands) about 48 %. Average bot, 8 fights:
  Angel 8 won, 39 s; Nurse 8, 44 s; the Herald at damage 28 only 2 (hence 22, not simulated). Their own ideas hardly mattered to a hero who keeps moving: the
  Angel's echo did 15 % of its damage, one bite came from a cradle.
- Chris had not noticed their ideas at all: "run around like mad and roll all the time, that is what the hunter is built for".
  They punished standing still. Now they take away the room to run, and each says so in a big line the first time:
  - Recording Angel: the echo leaves burning script on the hero's old path (3.5 s, phase 2: 4.5 s; one shared 0.6 s clock).
  - Lullaby Nurse: two (three) pink circles on the ground, the first one where the hero is heading; inside, the sleep meter
    fills in 1.3 s even while running. Rolling through is free.
  - Last Herald: each blast tears its cone out of the island for 6 s (9 s) on top of the shrinking edge. A roll carries the
    hero over; whoever stands there falls and is put back beside it. Damage of a fall 1.3 to 1.
  Average bot, 8 fights: Angel 7 won, Nurse 8, Herald 3 (before the softer fall).
- Second round on depth 8, 2026-12-25, same planned hero (240 life), ten fights:

  | Boss | Won | Won in | Damage taken per second | Lowest life when won | Change |
  |---|---|---|---|---|---|
  | Recording Angel | 2 of 4 | 76, 78 s | 8 to 13 % of life | 13, 18 % | None: "the best one, a good fight, snappy" (Chris) |
  | Lullaby Nurse | 2 of 4, one left at 3 % | 115, 114 s | 5 to 8 % | 6, 6 % | Life 4200 to 3800, cradles a third less |
  | Last Herald | 3 of 3 | 76, 68, 78 s | 6 to 7 % | 10, 55, 21 % | Damage 22 to 26 |

  The script hit 0 to 4 times a fight (up to 5 % of the damage), yet Chris noticed all three ideas ("they were fully there"): they steer the hero more than they hurt. The falls did 24 to 44 %. Almost half of the
  hero's damage in the Nurse's fight went into cradles and cherubs, hence its length. Falling asleep was not in the log; now
  it is, with the reason (pink circle or stood still).
- Third round, 2026-12-25, first with scarce mana (ADR 0121). Depth 6 with "Default: best gear by the end of depth 5" (280 life, stronger than the kept
  hero of round one), depth 8 with the planned hero:

  | Boss | Won | Fight | Damage taken per second | Lowest life when won | Change |
  |---|---|---|---|---|---|
  | Sister Concord | 2 of 4 | 62 to 83 s | 2.5 to 4.5 % of life | 62, 26 % | None |
  | Ashen Pilgrim | 2 of 2 | 84, 44 s | 1.9 to 2.6 % | 17, 41 % | Damage 29 to 32 |
  | Lullaby Nurse | 2 of 2 | 86, 53 s | 7.9 % | 21, 2 % | None |
  | Last Herald | 2 of 3 | 74, 75 s | 8 to 10 % | 4, 15 % | None |

  Mana now decides fights: in both lost fights against Concord it was below the price of a heal (28) for 10 and 18 % of the time, with 24 and 29
  multishots; in both won ones for 0 and 1 %, with 12 and 21.
- The Archon joins the boss test (Chris: tune it at the end with the same tools, against a suboptimal hero too), whole or
  from Seraphfall on. It is the real boss in the real sanctum, so a staged fight needs no change here. The planned hero of
  depth 8 is in the same list of heroes. The result comes after its last words, not 2.5 s after the kill.
- The result screen of a trial stops play before the recorder's six quiet seconds are over, so the last fight was saved late
  or merged with the next one. Every trial now saves it when it ends (`flushFightRec`), and in a boss test each try is one
  log of its own, named boss-date-time (`warden-halter-2026-12-25-18-31-10`), wins, deaths and restarts alike.
- Chris' rule (2026-12-24): without an omen no blow far above half the life of a hero in the depth's normal gear.
