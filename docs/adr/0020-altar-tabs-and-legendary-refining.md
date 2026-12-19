# 0020: Altar tabs, legendary refining and gem tiers above Seraphic

- Status: accepted (Chris, 2026-12-19, voice call)
- Amends: ADR 0019 (fusion moves from the Altar of Chance into the Fuse tab of the Altar of Sacrifice)

## Context

Legendary gems (two colours at ~71 % each) came only from Altar of Chance offerings, at whatever tier the
offering rolled. Once you had one there was nothing more to do with it, and dust had few sinks besides the
gamble. Chris wanted legendaries to be an investment you save up for, and the altar to explain costs and gains
the way the socket comparison (PR #51) does. On top, the harder difficulty tiers should each unlock a gem tier.

## Decision

1. **Altar of Sacrifice tabs.** One window, three tabs switched with LB/RB (Q/E): **Sacrifice** (items to dust,
   as before), **Fuse** (ADR 0019's fusion, moved here) and **Refine legendary**. Fuse and refine list each row's
   cost and show, for the selected row, the per-socket +/- stat comparison (`socketCompareLines`,
   `socketSwapLines` in js/inventory.js). The Altar of Chance keeps only its offerings.
2. **Legendary tier by depth.** A legendary from the Altar of Chance comes at a tier set by the deepest depth of
   the run, not by the offering's roll (`LEGENDARY.tierAt`, `legendaryTierFor`): depths 1-4 Chipped, 5-6
   Flawless, 7-8 Perfect. Harder tiers raise the floor (`DIFFICULTIES[].legendaryMin`): Nightmare Perfect,
   Judgement Seraphic from depth 1.
3. **Refining.** A legendary gem grows one tier per step for dust, in the bag or right in its socket
   (`refineLegendary` in js/town.js). Cost curve `LEGENDARY.refine = [0, 500, 1050, 2150, 4400, 9000]`:
   ~3700 dust from Chipped to Seraphic (a balance-sim run on Normal collects ~13-14k dust when it sells
   everything), roughly doubling each step.
4. **Gem tiers V and VI.** `GEM_TIERS` gains **Halcyonic** (V) and **Empyrean** (VI). They exist only on the
   harder tiers (`DIFFICULTIES[].high`): on Nightmare a dungeon gem drop is Halcyonic with 1 % on depth 1 rising
   0.5 % per depth (4.5 % on depth 8); on Judgement the same curve gives Empyrean, plus 3-10 % Halcyonic.
   Refining past Seraphic unlocks the same way (`refineTo`, `refineCap`, `refineUnlock`): Halcyonic from
   Nightmare depth 3, Empyrean from Judgement depth 3. Awakening stays additive (+1 / +2 power for every gem of
   tier IV and up), so each real tier stays above the one below it on every difficulty.
5. The Altar of Chance and fusion stay capped at Seraphic (`MAX_ALTAR_TIER`); tiers V and VI only drop or are
   refined.

## Consequences

- Dust gets a long-term sink next to the gamble; a full refine to Seraphic is about a quarter of a run's dust.
- Chris named the third difficulty "Hell" on the call; the game's third tier is Judgement, so the Empyrean
  rules hang on Judgement.
- The balance sim grants legendaries at the depth tier but does not refine or fuse; no balance numbers depend on
  refining yet. Tiers V/VI with awakening on Judgement are strong on purpose (endgame); revisit if the sim's
  Judgement runs get trivial.
