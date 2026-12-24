# ADR 0059: Depth Trials, playing one depth for real to tune its difficulty

- Status: accepted
- Date: 2026-12-20
- Context: Balancing Lab (ADR 0035), experiments (ADR 0037), gear simulator (ADR 0051), Uber Elites (ADR 0053/0056), dev mode (ADR 0041), autosave (ADR 0008)

## Context

Chris (2026-12-20, after a playtest on depth 3): the game is far too easy again, the Hunter mows everything down and
he had to heal once. The two levers are how hard foes hit and how much they take. Bot fights in the Lab answer "is
this number bigger" but not "does this depth feel crisp". His plan:

- Tune the whole game on **one class, the Hunter** (Archer / Ranger), then bring Blade and Mystic to it later.
- For every depth, assume the **best gear a player could realistically have by the end of the depth before**, and
  tune the depth so that it is still crisp with it: the player has to stretch, it is never AFK.
- Start a depth directly, with a gear set, play it for real, turn **four multipliers** (damage and life of normal
  foes, damage and life of elites + Uber Elites), play it again from the same start, as often as it takes. The
  multipliers per depth become the tuning table that later goes into the game's numbers.
- Default set per character per depth, plus named sets to save and load.

## Decision

1. **A Depth Trial is a real run of one depth** (`js/trial.js`), not a Lab arena: real level generation, real foes,
   omens, Uber Elites, town portal. Title screen *Depth Trials* (dev mode), debug menu, `F7` in play,
   `window.__trial`.
2. **Four multipliers per difficulty tier and depth** (`trialmul.js`, no imports so entities.js reads it without a
   cycle): `nd` / `nh` normal foes' damage / life, `ed` / `eh` elites' (named elites, Uber Elites, gold elites).
   The Archon is left out; it has its own BOSS knobs in the Lab. Damage is multiplied in `damagePlayer` by the
   source foe (`src.e`; no foe = normal). Life is scaled on the foe itself (life and max life together, every frame
   for new foes, rescaled live when a knob turns), not by dividing the hero's damage, so leech and other
   on-damage effects keep working as they do in a run.
   Added on Chris' asks: `pk` pack size (foes per hall, `trialPack()` in spawnEnemiesForLevel, on the next
   (re)start), `bag` (PLAYER.bagSize, live) and `om` omens (null = rolled as in a run, else a fixed list).
   `rollModifiers` always rolls first (same random draws, kept as `G.modsRolled`) and then takes the trial's list;
   mid-run changes go through the host's `omens()` (setModifiers + applyLighting, so Lights Out takes hold).
   **Folding in:** approved values go into `DEPTH_TUNE` in `trialmul.js` (absolute multipliers per tier and depth
   on top of data.js). Normal runs use them (`TM.ship`, set when a depth is built or entered; Lab fights excluded);
   a trial starts from them for any depth Chris has not tuned, and *As shipped* resets to them. First entry:
   Normal depth 1 (2026-12-20) nd 1.10, nh 1.05, ed 1.05, eh 1.05, pk 1.10; depth 2 nd 1.15, nh 1.05, ed 1, eh 1,
   ud 1.50, uh 1.50, pk 1.25; depth 3 (after fight #347) nd 1.35, nh 1.10, ed 1.15, eh 1.60, ud 1, uh 0.75, pk 1.25
   (phase 2, combos and bolt stream are on everywhere since then; their trial toggles are gone, ADR 0062). Knob
   `sm` scales an Uber Elite's reinforcements per depth (0 = none).
3. **Gear sets** are Lab character specs. The default set for depth d (`defaultSet`): character level from the XP
   plan at the end of depth d-1 (Normal 1,1,2,3,4,5,5,5; Nightmare and Judgement carry on), level-up picks in a
   fixed order, weapon / off hand / armor at item level d-1 (+ the tier's shift) with good rolls (1.12, jewels 1.1),
   rings of the path from depth 2 and 3, an amulet from depth 4, every socket filled with the drop tier of depth
   d-1 in the colour the gear simulator rates best (weapon and off hand by DPS, armor by effective life, chosen
   twice round because they depend on each other). Depth 1 is a fresh hero. Named sets live in the Lab's character
   library, so the Lab can fight with them too and edit them piece by piece. In dev mode every new depth of a
   normal run is snapshotted (hero and gear as it enters) and can be replayed as a trial.
4. **Same start every time**: the depth's seed is kept per tier and depth, so a replay meets the same layout and
   foes; *New layout* rolls a fresh one. A trial never writes or clears a save slot; a reload during a trial
   starts it again from the depth's start (sessionStorage flag, like the slots' live flag).
5. **A trial ends** at the stairs down (cleared), on death (died, no dead screen, no permadeath) or when the Archon
   falls (won). The result keeps time, damage taken, lowest life, heals, kills, elites, the multipliers and Chris'
   verdict (too easy / crisp / too hard) plus a note, in localStorage and in the artifact database (collection
   `trials`) for Claude. The fight recorder tags fights with the trial (`context.trial`). *Save table for Claude*
   writes the tuning table to `trials/table`.
6. **No way back up** (Chris, 2026-12-24, who lost an attempt by walking up by accident): in a trial the stairs up are
   barred (`shutStairsUp` in `js/stairs.js`: bars, blocked entry row, red light, red on both maps, a line of text at
   the bars). They are closed after the depth is populated, so foes and loot stand exactly where a run has them. The
   town portal stays: it leads back to the same spot. The Lab's arena has no stairs.

## Consequences

- Balancing becomes a loop Chris can run alone: pick depth, play, turn, replay. The result is a per-depth table of
  four multipliers per tier, to be folded into `SCALING` / `ELITES` / `DIFFICULTIES` once it settles.
- The multipliers only exist inside a trial; the shipped game is unchanged until the table is folded in.
- The default sets depend on the gear simulator's rotation model (e.g. it rates a sapphire in the Hunter's bow
  highly while mana is short). If that looks wrong in play, a named set is the way around it.
- Main.js keeps small hooks: `beginTrial`, `trialDepthStart` in loadLevel, `trialTick` in updatePlay, the outcome
  checks at the stairs, death and win, and the pause menu's quit / abandon leaving a trial instead of a slot.
