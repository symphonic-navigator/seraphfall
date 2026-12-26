# ADR 0134: Nightmare and Judgement are earned, hero by hero

- Status: accepted
- Date: 2026-12-26

## Context

Beating the Archon opened the next difficulty for the whole browser. From then on every new hero could start straight on
Nightmare with level 1 gear. Chris (2026-12-26): the game has to be played from front to back, instead of starting right
away on Nightmare or Judgement.

The harder tiers are built for a hero who comes from the one before: levels 2 to 5 belong to Normal, items of Nightmare
ask for level 3 (ADR 0131), and Nightmare is tuned for the average hero who arrives there with Normal's gear.

## Decision

1. **Every new hero starts on Normal.** The hero screen has no difficulty choice any more. It says where the harder tiers
   are: slay the Archon and ascend with the same hero.
2. **The unlock counts per hero, not per player.** Ascending with the hero who won is the only way into the next tier.
   It already carried gear, levels, dust, Hardcore and the Uniques met.
3. **The winner is safe.** So far a victory emptied the slot, and the hero was gone if the page closed during the credits
   or on the win screen. With ascending as the only way up that would throw away the whole run. The slot now holds the
   hero at the start of the next tier from the moment the run is won (`keepWinner` in `js/save.js`). *Continue* or a
   reload takes them there. *Begin anew* on the win screen uses another slot and leaves the winner waiting. The victory on
   Judgement still empties the slot.
4. **Dev mode picks freely** among all three tiers, unlocked or not. The choice always opens on Normal, so a tier left
   over from the last run can't start a hero there by accident.

## Consequences

- Saved runs on Nightmare or Judgement resume as before, however their hero got there.
- Someone who won before this change and no longer has the hero plays Normal again.
- `seraphfall.unlocked` stays, but gates nothing: it tells a first victory from a later one (win screen) and seeded the
  achievements once.
- A waiting winner is a normal save with `ascend: true` and neither seed nor signature: `resumeRun` builds a fresh
  depth 1, and the first autosave drops the mark.
- main.js publishers keep `keepWinner(ascendedRun())` in `showWin` and the `s.ascend` parts of `resumeRun`.
- Test: `node tools/regress/front-to-back.mjs`. Supersedes the last point of ADR 0018.
