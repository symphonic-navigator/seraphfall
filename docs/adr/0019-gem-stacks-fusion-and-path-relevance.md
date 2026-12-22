# 0019: Gem stacks, gem fusion and gems a path can't use

- Status: accepted (Chris, 2026-12-19, voice call); the sapphire part of decision 3 is superseded by ADR 0094
- Context: gems flood the bag and force town trips; three Chipped Rubies are worth little apart. The "every gem is
  an upgrade" rule (PR #45) also marked gems a path never profits from, e.g. Sapphires (mana) on a Hunter.

## Decision

1. **Stacks.** Identical gems (same colour or colours, same tier) share one bag place; the item carries a count
   `n` (`bagAdd`, `takeOneGem`, `gemStackKey` in `js/data.js`). A full bag still accepts a gem that joins a stack.
   Socketing takes one, dropping or sacrificing moves the whole stack, `dustValue` multiplies by the count.
2. **Fusion.** At the Altar of Chance three identical gems of tier N become one of tier N+1 for a fixed price:
   `TOWN.fuse = [0, 30, 130, 340]` (I→II symbolic, II→III ~half a Grand offering, III→IV above the 260-dust
   gamble because it is certain). Capped by `altarGemCap(deepest)`, the same cap as the altar's gifts (one tier
   above the best dungeon drop of the deepest depth). Legendary gems fuse into legendaries of the same colours.
3. **Path relevance.** `DEAD_GEMS` lists colours per path and socket kind that do nothing: Blade and Hunter get no
   use from Sapphire (mana on hit, max mana) or from Amethyst in armor/shield (spell damage), the Mystic none from
   Ruby in the wand (wand bolts use the spell multiplier). `gemValue(gm, path, kind)` counts only useful colours;
   `compareItem` uses it per socket, so such gems are never upgrades and a socket holding one counts as empty.
   The per-socket comparison (PR #51) greys those stats out (`deadStat`) and stars sockets by `gemValue`.

## Consequences

- Fewer town trips; dust has a deterministic sink next to the gamble.
- The rule list is small and explicit; a new skill that uses mana on a Blade or Hunter must revisit `DEAD_GEMS`.
- The balance sim still sockets gems one by one and does not stack or fuse (no balance numbers depend on it yet).
