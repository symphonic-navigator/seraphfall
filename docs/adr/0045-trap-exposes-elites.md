# 0045: The snare trap exposes elites to extra damage

- Status: accepted (2026-12-20, Chris)

## Context

In the Balancing Lab Chris' Archer was too weak against a named hell elite ("Sablethorn the Flayer"). The
trap held the elite only about a second (`eliteHold` 1.1 s) and did nothing else to it, so it had no real
role in elite fights. An arrow bonus through the trap stays rejected (ADR 0036).

## Decision

`TRAP` in `js/data.js`, logic in `js/trap.js`, the bonus in `damageEnemy` (`js/entities.js`):

- **Small foes** are held `hold` 2.5 s (was 2.8 s); pulled foes `pull.time + pull.hold` = 2.5 s in all
  (was 2.4 s). They take no extra damage.
- **Named elites, keybearers and crowned guardians** are held `eliteHold` 1.5 s (was 1.1 s), or `breakHold`
  2.2 s when the emergency throw breaks their attack. For as long as the jaws hold them they are **exposed**:
  every hit deals `eliteBonus` (+32 %) more damage (`e.exposedT`). The Archon is still immune.
- **Feedback:** an "Exposed +32%" label on the snap; while exposed, the jaws glow with a pulsing green-gold
  halo and shed sparks; every exposed hit shows a large green damage number (`.num.exposed`) with a burst of
  green-gold shards and a flare.
- `eliteHold` and `eliteBonus` are plain `TRAP` numbers, so Lab experiments reach them (`TRAP.eliteHold`,
  `TRAP.eliteBonus`). Chris was unsure between 1.0 s and 1.5 s for elites.

## Lab comparison (2026-12-20, 10 seeds each)

Hunter L3 (depth 4 gear) vs "Sablethorn the Flayer" (warrior, Mighty + Swift, life x3) on a depth 6 hell
arena, alone and with three adds, average and expert bot:

| Variant | Solo avg | Solo expert | Adds avg | Adds expert |
|---|---|---|---|---|
| old (1.1 s, no bonus) | 17.1 s | 17.1 s | 17.3 s | 17.4 s |
| 1.0 s + 32 % | 16.1 s | 16.5 s | 16.6 s | 16.7 s |
| 1.5 s + 32 % | 15.9 s | 16.4 s | 16.5 s | 16.8 s |
| Blade / Mystic (reference) | 10.0 / 10.8 s | 10.1 / 10.8 s | 14.1 / 14.0 s | 13.9 / 13.8 s |

The bot catches the elite 1 to 2 times per fight (half of them emergency throws, which hold 2.2 s whatever
`eliteHold` says), so the elite is exposed 2 to 4 s per fight: about 4 to 7 % faster kills. 1.0 s vs 1.5 s
differs by about 1 %. We ship 1.5 s.

## Consequences

- The trap now has a job in elite fights, most of all with the emergency throw (2.2 s exposed).
- The trap alone does not close the Hunter's gap to Blade and Mystic against a lone tough elite; that needs
  a bigger lever (power, Fury, Multishot vs single targets) if Chris wants it closed.
- The balance simulator does not model the bonus; use the Lab.

## Amendment (2026-12-22): longer hold, two traps in a row

Chris wanted elites exposed half a second longer: `eliteHold` 1.5 -> 2.0 s, `breakHold` 2.2 -> 2.7 s. Uniques
(ADR 0088) follow the same numbers.

When a foe left one trap and stepped straight into a second one, the first trap still ran the exposed window down and
cleared it, so the second bite exposed the foe for about half its hold. Now only the trap that bit last
(`e.exposedBy`) owns the window. Test: `tools/regress/trap-exposed.mjs`.
