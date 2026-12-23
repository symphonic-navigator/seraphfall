# ADR 0092: Post mortem on the death screen

- Status: accepted
- Date: 2026-12-22
- Context: death recap (`js/recap.js`), checkpoints and Hardcore (ADR 0086), fight recorder (ADR 0048, dev mode only)

## Context

Our boss tests showed deaths whose cause the player could not see: without mana on hit a lone boss leaves the hero
unable to pay for a heal for most of the fight. A normal run is the school and Hardcore the exam (Chris), so a death
in a normal run has to teach. The recap named the last hits, not the reasons. Chris asked for a post mortem with such
statistics: a list presented point by point, each fading in with a sound, showing only what was relevant.

## Decision

1. **`js/postmortem.js` counts one fight** for every player, not only in dev mode: from the first blow either way until
   6 s pass without one (never while a boss is awake). Small hooks in `entities.js`, one tick in `updatePlay`.
2. **A point appears only if it mattered in this death.** Each has a threshold (`PM`) and a weight. The killing blow and
   the state of the fight come first, then at most five more, weightiest first. A one-blow death shows one point.
   Possible points: no mana for a heal, where the mana went, a heal left unused or still recovering, a sudden fall from
   high life, life won back against damage taken, the attack that dealt most, the hardest hit, armor that stopped almost
   nothing, a crowd around the hero, upgrades and gems left in the bag, skills never used.
3. **Facts, not advice.** It says "of this fight you could not afford a heal", never which gem fixes that.
4. **One by one, with a toll** (`sfx/postMortem.mp3`), 0.8 s apart. The first press shows the rest at once, only the next
   press rises: mashing the attack button can't skip the lesson.
5. The last hits stay as the closing point. A death the hero rises from shows only depth and deaths beside it; the full
   run stats remain for the end of a run.

6. **"Underleveled active gems: N"** (Chris, 2026-12-23; a longer line naming the tiers was too "in your face"). A hero
   who neglects the gear may fail, and this says so in three words. It counts socketed gems below the tier that could be
   fused during **the depth before** (legendaries: refined), so a tier that opened a moment ago is never held against
   the hero: tier II is expected from depth 2, III from depth 4, IV from depth 8. The first depth of a harder difficulty
   is measured by the last depth of the one before. Empty and closed sockets don't count.

## Consequences

- A new way to spend mana or to be hurt needs `pmCast` / a `src` to be named; a new skill goes into `SKILLS`.
- Tests that die and press once must wait for `!window.__pm.revealing()`.
- Depth Trials and the Lab keep their own result screens.
- Check: `node tools/regress/post-mortem.mjs`.
