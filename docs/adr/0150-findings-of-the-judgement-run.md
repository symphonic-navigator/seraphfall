# 0150: Findings of the first Judgement run

Date: 2026-12-28 · Status: accepted (Chris)

## Context

Chris played the game end to end on Judgement and reported five things that looked or felt unfinished.

## Decision

- **HUD line:** nothing in the line above the life bar may shrink. The global `min-width: 0` let the difficulty pill get
  narrower than the word Judgement.
- **No skills in town:** attack, off-hand skill, spell or trap, heal and roll do nothing in Emberhold (`TOWN_REST` in
  `js/entities.js`) and their slots are greyed. Talking is read before that, so the same button still talks. On a phone
  the attack button stays lit, because there it is the button that talks.
- **Throw away all gems:** a field beside the five colours of the Gems page (below them it cost the gem descriptions their room). It opens once every open socket holds a tier VI
  gem or a legendary, and then makes every normal gem throwaway (ADR 0070) without a lock. It replaces locking one
  worthless gem just to switch throwaway on. Locked gems and legendaries stay. When new gear has a socket that could use a
  gem, the switch waits and the gems stay. It is stored as an entry among the gem locks, so saves, trials and kept
  heroes carry it without a new field.
- **Companion in town:** a pet on its errand is back at the hero's side when the hero comes to town. Sent from
  within town, it does not leave at all: the altar is right there.
- **The Archon's spoils:** on Normal and Nightmare, where the hero goes on, all items in the sanctum fly to the hero after his
  end (`claimSpoils()`), at the latest when the win is counted. If the bag is too full, the companion's errand runs first,
  with exactly the errand's own rules, also while the pet is still away. If only upgrades and locked items are left in the
  bag, the relic is taken over the limit, other gear stays on the floor. On Judgement the run ends there, so nothing moves.

## Consequences

The bag can hold 17 pieces for a while, only through the relic, and the inventory shows them all. Regression:
`node tools/regress/judgement-findings.mjs`.
