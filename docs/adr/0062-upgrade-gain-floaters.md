# 0062: Upgrade gain floaters and the quick upgrade

Date: 2026-12-20. Status: accepted (Chris asked for it on a voice call).

## Context

Upgrade all (ADR 0061) made putting on gear two presses, but the player still had to trust the green arrows: nothing
said what the new set was worth. Chris: "When you upgrade your setup and close the inventory, it should pop up from
below: +25 DPS, +6 % life steal. Really punchy, right when you close it. They should rise and burst, rise and burst.
Readable, but not covering the screen forever." And: "maybe upgrade without going in at all: D-pad up does the
upgrade and the gains come right away." It is the same principle as the "+N" on the HUD: never withhold information
from the player.

## Decision

- **What is measured**: the gear simulator's sheet of the hero as worn (`liveSheet()` in `js/gearsim.js`, ADR 0051):
  a stand-in copy of the real hero runs the real `computeStats()` and the rotation model, so the DPS is the same
  number the Lab shows, buffs left out, and nothing of the real hero is touched. `gearSheet()` and `liveSheet()`
  share `sheetOf()`.
- **When**: the inventory takes a snapshot when it opens and `closeInventory()` pops the difference, whatever changed
  in between (Upgrade all, a single piece, a gem). The **quick upgrade** pops at once.
- **Quick upgrade** (`quickUpgrade` in `js/inventory.js`; d-pad up, keyboard `U`, in play): puts on exactly what
  Upgrade all would (`planUpgrades().gear`), gems stay hand-socketed. Without item upgrades: a toast (pointing at gem
  upgrades if there are some) and the "no" sound. The HUD's gold "+N" shows its key (`▲` on the pad, `U` on the
  keyboard). The d-pad had no use in play before.
- **What is shown** (`STATS` in `js/gains.js`, in this order): Resonance gained, DPS, Life, Armor, Life steal, Spell
  life steal, Life / s, Crit chance, Crit damage (once crits land, ADR 0060), Attack speed, vs elites, Mythic damage, Mana, Mana / s, Mana on hit, Mana cost, Spell area,
  Move speed, Roll cooldown. Tiny changes are left out. Losses are shown too, in red, after the gains. At most 7
  lines; more are summed up as "+N more".
- **How it looks**: DOM floaters (Web Animations, so they don't depend on the game loop). They rise from below the
  hero one after another (0.14 s apart), pop in large and settle, each stops in its own row of a short column above
  the hero (first line on top), then swells, flares and blurs away while sparks fly out of it, with a short glassy
  pop (`sfx/gainPop.mp3`, ElevenLabs take 1 of 3, Chris' pick; synth fallback). One line lives 1.5 s; seven lines are all gone after about 2.3 s.

## Consequences

- Any new stat that gear can change should get a line in `STATS`, or the floaters stay silent about it.
- `js/gains.js` loads `gearsim.js` with a dynamic import: a static one would pull `lab.js` into the import cycle of
  `inventory.js` (`Cannot access 'BOSS' before initialization`).
- Check: `node tools/regress/gains.mjs [shots-dir]`.
