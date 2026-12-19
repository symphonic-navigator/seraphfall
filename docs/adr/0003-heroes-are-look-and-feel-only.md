# ADR 0003: Six heroes, a he and a she per path, look and feel only

- Status: accepted
- Date: 2026-12-19

## Context

Chris wanted concept art for each path in a male and a female version, and then wanted the six heroes on the
start screen so a run can be about a person, not just a ruleset. Unlike the Four Sava myth, where the sexes differ in
what they can do, Seraphfall makes **no** difference in ability between a he and a she of the same path.

## Decision

1. Six heroes in `HEROES` (`js/data.js`): The Warrior and The Valkyrie (Blade), The Archer and The Ranger (Hunter),
   The Mage and The Witch (Mystic). Each hero names its path; `HERO_ORDER` is the order on the hero screen.
2. The hero screen keeps one card per path with both portraits on it, so it reads at a glance that the two heroes of
   a card are the same class. ◀ ▶ walks all six heroes, clicking a portrait picks it, a second click or confirm starts.
3. The player gets `p.hero`; only the HUD badge and the run stats use it (`heroName`). No tuning reads it.
4. Portraits are 480x640 JPEGs in `assets/heroes/`, made from the Higgsfield concept paintings (originals in the
   project files, `hero-concepts/`).

## Consequences

- Later "feel" variations per hero (voice lines, flavour text, effect colours, idle poses) can hang off `p.hero`.
  They must stay free of advantages and disadvantages; anything that changes numbers belongs to the path.
