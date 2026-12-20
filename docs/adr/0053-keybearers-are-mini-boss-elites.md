# 0053: Keybearers are named elites with one affix more

- Status: proposed (2026-12-20, Chris asked for it; numbers open to tuning)

## Context

Chris assumed the Keybearers were elites and wanted them to be "almost mini-bosses". They were not: a
keybearer was a golden warrior or brute with 2.6x life, 1.2x damage, 4x XP, the key and one plain item. No
name, no affixes, no name plate, no announcement. A named elite (3.2x life, 1.2x damage, 1-3 affixes) was
the harder fight, so the foe that guards the way forward was weaker than the optional ones.

## Decision

The keybearer is built by `makeElite(..., { keybearer: true })` (`js/elites.js`) and is a full named elite:
name and epithet, affixes, name plate, announcement toast, elite loot, counted in the run's elite total for
the level 8 gate. On top of that, `ELITES.keybearer`:

| Knob | Value | Meaning |
|---|---:|---|
| `extraAffixes` | 1 | affixes beyond the depth's elite count (`ELITES.affixes(L)`): 3 at depth 1, 4 deep down |
| `hpMul` | 1.3 | life on top of the elite's `ELITES.hpMul` (3.2), so 4.16x a plain foe |
| `lifeFloor` | 0.7 | a warrior keybearer has at least 70 % of the life a brute keybearer would have |
| `dmgMul` | 1.1 | damage on top of `ELITES.dmgMul` |
| `scale` | 1.12 | size on top of `ELITES.scale` |
| `xpMul` | 10 | XP multiplier (elites 6x; was 4x) |
| `bonusItems` | 1 | items on top of the elite's 1-2 (rolled one depth deeper); the plain keybearer item is gone |

The look stays gold: gold tint, gold ring, gold life bar, a gold name plate ("Keybearer Skeleton · Swift ·
Mighty · Stoneskin") and the key floating above the plate. Name plates are wider now and shrink a long line
to fit. The type is still a warrior or brute (50/50 from threat 3).

All numbers are Lab knobs (Elites group, except `scale` and `xpMul`). In the Lab a foe can be a keybearer with
rolled affixes, or a named elite and a keybearer at once (it keeps the picked affixes).

## Simulator (80 runs per path, average skill, thorough, seed 7)

| Path | Reach the Archon before | after |
|---|---:|---:|
| Blade | 100 % | 100 % |
| Hunter | 79 % | 76 % |
| Mystic | 69 % | 55 % |

Median time to kill a keybearer, depths 1-8 (a named elite for comparison):

| Path | before | after | named elite |
|---|---:|---:|---:|
| Blade | 1.3-2.0 s | 3.8-5.0 s | 1.4-2.2 s |
| Hunter | 1.4-2.4 s | 3.9-6.4 s | 0.9-3.1 s |
| Mystic | 2.0-3.8 s | 4.4-8.9 s | 1.3-2.4 s |

The keybearer now takes two to three times as long as a named elite. The Mystic suffers most (Spellwarded
keybearers, more death on depths 3-6); watch that in playtests together with the open work on elites
(caster escape, amethyst vs elites, the proposal to raise elite life, which keybearers inherit through
`ELITES.hpMul`).

## Consequences

- Older autosaves of a depth with a keybearer no longer match the level signature: that depth is built
  afresh on load (the hero keeps everything).
- Anything that treats `e.named` as an elite (trap exposure, interrupts, amethyst, recap) now treats the
  keybearer the same; `e.keybearer` still marks it for the wisp, the minimap and the key drop.
