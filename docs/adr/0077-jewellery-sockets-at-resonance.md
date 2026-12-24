# ADR 0077: Jewellery sockets open at Resonance

- Status: accepted
- Date: 2026-12-21
- Context: Resonance (rings + amulet of one's own path), critical hits and the amethyst split (ADR 0060), dead gems (ADR 0019), Resonance procs (planned, separate ADR)

## Context

Chris (2026-12-21, voice) now locks only emeralds and topazes on his Hunter and throws every other gem away: ruby,
amethyst and sapphire had no job left for him. He wanted gems in rings and the amulet ("Schmuck"), tied to
Resonance, with gems only (no runes or a new item type, "that makes the game far too complicated"). The sockets
should stay greyed and closed until the hero is resonant, "a small step early on". The effects should be
noticeable but weaker than gems elsewhere, mainly against normal foes ("trash"); crits may be generous because they
make big numbers, but the player must not be disappointed when those numbers shrink against elites. His own
alternative: jewellery effects work at 33 % against elites. Proposal artifact:
https://claude.ai/artifact/VQLERUNBE1HcnGRkzDdmRg (with precedents: Diablo II Crushing Blow, reduced on bosses;
Diablo III Area Damage; Diablo IV Season 4 dropping most conditional affixes; PoE 2 rarity-gated Culling Strike).
Chris approved the proposal with its recommendations.

## Decision

1. **One socket per ring and amulet** (`gems: [null]` from `makeJewel`; older saves get it in `ensureJewelSocket`,
   save.js). Socket kinds `am` (amulet) and `rg` (ring) next to `w`, `a`, `b`, `s` (`GEM_KINDS`).
2. **Open only at Resonance 3/3.** Below it the inventory draws the three sockets greyed and dashed with a lock
   (`lockedDiamond`), they can't be selected or targeted, and the jewel's text says "opens at Resonance 3/3 (you:
   x/3)". Losing Resonance never ejects a gem: it stays and goes silent (`computeStats` only reads the jewellery
   gems inside `if (match === 3)`). Gems moved over by equipping work as before.
3. **The amulet says how much, the rings say how often** (the crit rule of ADR 0060: weapon side = multiplier,
   armor = chance). The two rings add up. Per gem tier:

   | Colour | Amulet | Ring |
   |---|---|---|
   | Ruby | +6 % damage (`jDmg`; weapon ruby gives 10 %) | +4 % chance a hit carries on to the nearest other foe within 3.5 m (`jPass`, never chains) |
   | Emerald | +2 life per kill (`jLifeKill`) | +3 % chance on kill to restore 5 % life (`jWind`) |
   | Topaz | +2 % move speed for 2 s after a kill (`jRush`) | +3 % chance on kill to reset the dodge roll (`jRoll`) |
   | Amethyst | +20 % critical damage (`jCritDmg`, full crit value) | +2 points critical chance (`jCritChance`, full value) |
   | Sapphire | 0.05 s off running skill cooldowns per kill (`jCdKill`) | +1.5 % chance on kill to reset the shortest running skill cooldown (`jCdReset`) |

   Skill cooldowns = Multishot, trap, Cleave, Shield Charge, Arcane Nova, spell (`JEWEL.cds`); never the heal,
   the dodge roll (only the topaz ring) or the basic attack. Every colour is useful to every path here.
4. **Full against normal foes, a third against the tough ones.** `jewelShare(e)` = 1, or `JEWEL.eliteShare` (1/3)
   for bosses and `toughFoe` (named elites, elites, keybearers/Uber Elites, crowned guardians). It scales every
   jewellery effect per foe: damage and crits in `damageEnemy`, the pass-through roll in `hitEnemy`, the kill
   effects in `jewelKill`. Lava and omen blasts (`noMod`) get nothing. One knob in `JEWEL` (data.js).
5. Gems never raise the chance of the planned Resonance procs: that chance stays a clock of depth.
6. Inventory: jewellery sockets join `sockets()` while open, so gem upgrades, the per-socket comparison, socket mode
   and the gem upgrade count include them; a gem's tooltip always lists its amulet and ring effect, with the rule.
   Compendium: the Resonance chapter explains the sockets with a per-colour table written from `GEMS`.

## Consequences

- Ruby, amethyst and sapphire are worth keeping again; throwaway locks (ADR 0070) may eat them if unlocked.
- Clear speed goes up a little for resonant heroes; boss and elite fights barely move (a third of small numbers).
  A pack-clear metric would be needed to tune them.
- Numbers on screen (2026-12-22): the hero's stats, the upgrade floaters and the Lab's gear sheet left these gems out,
  although they worked in fights (Chris: two tier II amethyst rings and an amethyst amulet still showed 5 % x 1.15
  instead of 13 % x 1.55). Now the stats show the value against normal foes, and beside it what is left against
  elites and bosses. The gear sheet counts them too, with *Elite or Unique boss* as a target.
- Check: `node tools/regress/jewel-sockets.mjs` (`ROOT=<dir>` to test another copy, e.g. the artifact files).
