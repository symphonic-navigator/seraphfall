# 0056: Uber Elites, two per depth

- Status: accepted (2026-12-20, Chris)

## Context

Chris liked the keybearers as mini-boss elites (ADR 0053) and calls them **Uber Elites** from now on. He wants
one more on every depth, in the stairs hall, so each depth has its named elites plus two Uber Elites: the
keybearer and a stairs guardian.

## Decision

- The tuning table `ELITES.keybearer` is now `ELITES.uber` (same numbers: +1 affix, 1.3x elite life with a
  0.7 brute floor, 1.1x damage, 1.12x size, 10x XP, one extra item). `makeElite(..., { uber: true, key })`
  sets `e.uber`; `key` adds `e.keybearer`, the floating key and the key drop.
- The stairs hall (`r.stairs`, not the boss room) gets a second Uber Elite of a rolled type, **crowned** as a
  guardian: the stairs or portal open only once it falls together with the crowned guardians. It keeps its
  own name (no "Crowned" prefix), wears the crown and has no key.
- Both count towards the run's elite total. A named guardian does not get the guardians' 2x XP on top of its
  10x.
- Every player-facing text says "Uber Elite": name plate ("Uber Elite · Skeleton · Swift · ..."), the toast
  ("Uber Elite Agna Gravewarden (carries the key), ..."), the sealed-gate hint, the depth 1 hint, the
  Compendium, the Lab ("Uber Elite (key)"). Code keeps `keybearer` where it means the one with the key.
- The minimap shows both in gold. The balance report groups both as `uber`.

## Simulator (80 runs per path, average skill, thorough, seed 7)

| Path | Reach the Archon, one Uber Elite (0053) | two Uber Elites |
|---|---:|---:|
| Blade | 100 % | 99 % |
| Hunter | 76 % | 76 % |
| Mystic | 55 % | 35 % |

Hunter time to kill an Uber Elite: 3.5-5.8 s (a named elite 0.9-3.1 s). Chris balances the Hunter first and
tunes the other paths to it later, so the Mystic's numbers don't matter at this stage.
