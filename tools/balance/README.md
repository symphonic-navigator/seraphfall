# Balance simulator

Plays thousands of Seraphfall runs headless and reports how the numbers behave: time to kill per enemy and
depth, when levels come against the XP curve, how often upgrades and gems drop, how much dust the Altar of
Chance turns into gems, where runs die and how long the Archon takes to burn down.

It runs the **real game code** from `js/` (no copy of the formulas), with drawing, sound, input and the DOM
swapped for inert stubs. See `docs/adr/0005-balance-simulator-runs-the-real-game-code.md`.

## Run it

Needs Node 22+ and pnpm.

```sh
cd tools/balance
pnpm install
pnpm all                     # the standard matrix (300 runs per batch, all cores), then out/report.md
node run-all.mjs --runs 50   # quicker
pnpm sim -- --path magic --skill novice --runs 200 --out out/mystic-novice.json   # one batch
node report.mjs out          # rebuild out/report.md and out/summary.json from the batches
```

`sim.mjs` options: `--path sword|bow|magic`, `--skill novice|average|expert|afk` (afk = semi-AFK: never dodges, kites or blocks), `--runs`, `--seed` (runs are
reproducible), `--route thorough|rush` (rush skips side chambers and a third of the halls), `--loot all|upgrades`,
`--levels balanced|offense|defense`, `--start 3` (a fresh hero begins on that depth, like the debug jump), `--ascend` (Normal, then Nightmare, then Judgement with the same hero),
`--no-mods` (no omens).

A full matrix (about 4,000 runs) takes a few minutes on four cores. Snapshots of reports worth keeping go to
`reports/`.

## What is real and what is modelled

Real, imported unchanged: dungeon generation (side chambers, secret rooms, keys, guardians), enemy rosters and
named elites with affixes, patrols, omens, every tuning value in `data.js`, player stats, weapon and spell damage,
armor and resistances, kills, XP and the level-4 gate, all drops including bad-luck protection, upgrade
comparison, dust and the gamble odds.

Modelled (`engine.mjs`, constants at the top):

- **Encounters:** each hall is one fight; patrols join a random hall on the route; hunting packs ambush you
  while you walk, on the game's own timer. Melee enemies need time to reach you (longer for ranged heroes), at
  most four can hit you at once, and each attack follows the enemy's real cooldown and wind-up.
- **Skill** (`SKILLS`): chance to avoid an attack per kind (melee, slam, bolt, shade, burning aura, bursts),
  aim, melee uptime, how much a ranged hero kites, when the heal is cast, how often secret walls are found.
- **The player:** attacks the weakest engaged enemy with the real attack rate of the path (combo, Cleave and
  Shield Charge, arrows, Multishot and the snare trap, wand bolts, Arcane Nova, Mythic Burst); area hits catch
  other enemies with fixed odds (`AREA`). The Shield Charge opens on a fresh foe (ranged ones first, which it
  pins next to the hero) and stuns it like the trap holds one. Heals below the
  skill's threshold (with the real per-path heal cooldown), picks up orbs, equips whatever `compareItem` calls
  better, sells the rest in town and always stakes the Grand offering. Fountain once per depth when low.
- **Gap closers and volleys** (`js/pressure.js`, ADR 0022): against a ranged hero, swarmers, warriors and brutes
  that may pounce, rush or leap arrive sooner, a pounce or leap that lands bites (`avoid.leap`, `avoid.slam`), the
  move comes again every few seconds while the hero kites, and it takes back part of what kiting denies (`CUT`).
  A caster's volley hits with its middle bolt as usual and each outer bolt with `VOLLEY_SIDE`.
- **The Blade's block and parry** (ADR 0020): a share of the melee blows (`SKILLS.block`) meets a raised shield
  and the real `shieldGuard` decides what gets through (mana per block, guard break); `SKILLS.perfect` of those
  are parries. The Riposte bonus is not modelled.
- **The Archon** is a damage race (life of both forms / sustained damage), not a simulated fight.

Treat absolute death rates as depending on these assumptions; the shape of the curves (which depth spikes,
how TTK and XP move with depth) is the reliable part.

`--tiers 2` chains only Normal and Nightmare (default 3, all difficulties).
