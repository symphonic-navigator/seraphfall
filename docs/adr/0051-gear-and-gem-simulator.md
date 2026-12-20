# ADR 0051: Gear and gem simulator in the Balancing Lab

- Status: accepted
- Date: 2026-12-20
- Context: Balancing Lab (ADR 0035), experimental builds (ADR 0037), gem comparison (PR #51)

## Context

Chris (2026-12-20): "I put my gear together like in the inventory: what DPS do I have, what alpha strike, and the
other values that follow from it? Above all I want to find out which gems are how good." We already knew that
sapphires only pay off for the Mystic; the open questions were of the kind "are violet gems better or worse than
red ones?", and per class. The answer may lead to a rebalance where every path has one especially good gem colour
and one that does not fit.

Fighting it out with the bot answers this only slowly and with noise (many seeds per variant, 5 colours × 3
socket groups × 3 paths). The numbers behind a gem are all in tables, so they can be worked out exactly.

## Decision

1. **`js/gearsim.js` works a character out instead of fighting it.** `gearSheet(character)` builds a stand-in hero
   from a Lab character spec (`characterKit()` in lab.js, the same item builder a fight uses), swaps it into
   `G.player` for the moment of the call, runs the real `computeStats()`, `weaponDamage()`, `spellDamage()`,
   `mainSwingTime()`, and puts everything back. So every tuning table, gem number and experiment counts exactly
   as in a fight (the character's experiment is put in force for the call).
2. **One model rotation per path, single target:**
   - Blade: the three-swing combo chained without a break (finisher 1.8 x, 1.25 x as long; Resonance shockwave),
     Cleave, Shield Charge (rush + slam) and its Momentum buff as average uptime.
   - Hunter: held shots at the bow's or crossbow's interval, Multishot (one arrow lands on one target; the pack
     value is shown too).
   - Mystic: held wand bolts, Burst (plus one Resonance split on the same target), Arcane Nova.
   Skills fire on cooldown in order of damage per mana until the mana income (regen + mana on hit from the hits
   of the rotation) is spent; the income is solved iteratively because mana on hit depends on the hits. A skill
   that takes the hero's time and deals less on one target than the basic attack would in that time (Cleave) is
   left out of the single-target rotation and marked so.
3. **The sheet** shows rotation DPS, basic-attack DPS, alpha strike (hardest single blow), each skill's hit,
   uses per minute (on cooldown or mana-limited), life, armor and its reduction, effective life
   (life / (1 - reduction)), sustain (regen + life steal per second at the rotation's damage), heal, mana income
   and spare mana, move speed, roll cooldown and the multipliers. A target can be picked: neutral or any foe type
   with its physical resistance and mythic multiplier (`ENEMIES[].resPhys/myth`).
4. **Gem study:** for each socket group (weapon, off hand, armor) every colour (optionally the ten legendary
   pairs) of one tier fills all its sockets, the rest of the gear as it is, measured against that group left
   empty: DPS %, alpha %, effective life %, life/s, mana/s, roll frequency and speed. For the character as built,
   or for a Blade, Hunter and Mystic at the same level and item level (typical gear, no gems), side by side.
   Colour order: red, green, yellow, violet, blue.
5. **UI:** the sheet sits under the gear table in the Lab's character column and updates on every change;
   *💎 Gem study* opens the study as its own view. `window.__lab.gearSheet(ch)` and `__lab.gemStudy(ch, tier, o)`
   give the same to scripts; `node tools/regress/gearsim.mjs [depth] [tier]` prints it for all three paths.

## Consequences

- It is a model, not a fight: no misses, no movement, no dodging, one target always in reach. Left out and named
  on the sheet: Hunter Fury, the trap's bonus on held elites, the Blade's riposte and hurled foes, mana from orbs
  and drops, extra targets. For those the bot fights stay the measure.
- A new player skill or damage rule must be added to `kitOf()` in gearsim.js, or the sheet will not know it.
- Life steal is counted as life per second at the rotation's damage. When life steal becomes a leech pool
  (PR #103, ADR 0046) the throughput stays the same as long as the pool's rate cap is not hit; revisit then.
- First findings (depth-5 gear, Perfect gems, neutral target): amethyst in the weapon gives every path far more
  DPS than ruby (Blade +45 % vs +14 %); for the Mystic, sapphire in the wand is the best DPS gem (+60 %, its
  bursts are mana-limited); topaz in armor triples the roll frequency and adds about 40 % move speed. These are
  for Chris to weigh, nothing is changed in the game.
