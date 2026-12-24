# 0094: Sapphire counts for every path

- Status: accepted (Chris, 2026-12-22)
- Context: ADR 0019 listed Sapphire as useless for the Blade and the Hunter. Since then their skills and heal have
  become mana-hungry, and the Unique boss play tests settled it: with a ruby instead of a sapphire in the bow the
  Hunter could not pay for a heal during most of the fight (ADR 0088). Yet the game still said "replaces a gem you have no use for"
  over a socketed sapphire, and offered any other gem, even a weaker one, as an upgrade over it.

## Decision

Sapphire leaves `DEAD_GEMS` for the Blade and the Hunter, in every socket: mana on hit and max mana both feed skills
they have. The only entry left is Ruby in the Mystic's wand, whose bolts ignore weapon damage; that one keeps saying so.

## Consequences

- Sapphires now count by tier like any other gem in ground labels, arrows, the Gems tab glow, the violet ◆+N, the star
  for the best socket and the comparison. A sapphire is only replaced "for free" by a gem of a higher tier.
- Heroes with weaker gems see more gem upgrades than before (their sapphires join in). Nothing is socketed by itself.
- The throwaway marking (ADR 0070) never used this list: it follows the locks on the Gems page alone.
- Check: `node tools/regress/gem-use.mjs`.
