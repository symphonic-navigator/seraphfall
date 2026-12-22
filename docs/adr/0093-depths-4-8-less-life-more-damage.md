# ADR 0093: Depths 4-8: less foe life, a little more damage

- Status: proposed (Chris is still tuning depth 4 live; his last values count)
- Date: 2026-12-23
- Changes: ADR 0067 (the shipped values of depths 4-8)

## Context

On his first real run into Normal depth 4 Chris found trash and elites far too tanky, while the damage was low enough to
play half AFK. His fight logs (#846-#853) show three effects on top of each other:

- **The depth's own multiplier**: foe life x3.01 against x1.10 on depth 3.
- **The Ironhide omen**: another x1.5, on elites too. A brute had 1625 life and took 30 hits, against 8 to 10 on depth 3.
- **The hero of a real run hits softer** than the reference hero of the curve: weapon damage 53 against 90 in his depth 4
  trials of 2026-12-21 (level 2 instead of 3, other gems).

The Lab bot also needs 33 to 46 % longer per trash kill than when ADR 0067 was fitted.

## Decision

Depth 4 takes the values Chris set live. Depths 5-8 change by the same share: trash life -37 %, elite life -40 % (Uber
Elites with them), trash damage +3 %, elite damage +8 %. Pack sizes stay. With that the bot is back near the times ADR
0067 planned.

## Consequences

- Ironhide keeps its +50 %.
- Normal depth 8 is the anchor of the scaling test (ADR 0092), so its Nightmare values follow.
- Depths 5-8 are derived, not played yet.
